"""Unit and integration tests for account security, logout-all, self-deletion, and outbox (ADR-0018)."""
from datetime import datetime, timedelta, timezone
import json
import unittest
from unittest.mock import MagicMock
import uuid

from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.domain.models import AuditLog, Base, IdentityOutbox, PasswordRecoveryToken, RefreshSession, User
from app.infrastructure.email import InMemoryEmailSender, set_email_sender
from app.infrastructure.outbox import IdentityOutboxPublisher, claim_outbox_batch
from app.infrastructure.security import hash_password, hash_token
from app.infrastructure.tokens import TokenManager, generate_ed25519_keypair, set_token_manager
from app.main import app
from app.persistence import get_db
from tests.client import TestClient


class TestAccountSecurityAndDeletion(unittest.TestCase):
    def setUp(self):
        self.engine = create_engine(
            "sqlite:///:memory:",
            connect_args={"check_same_thread": False},
            poolclass=StaticPool,
        )
        Base.metadata.create_all(self.engine)
        self.TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=self.engine)

        def override_get_db():
            db = self.TestingSessionLocal()
            try:
                yield db
            finally:
                db.close()

        app.dependency_overrides[get_db] = override_get_db
        self.client = TestClient(app)

        priv, pub = generate_ed25519_keypair()
        self.token_manager = TokenManager(private_key_pem=priv, public_key_pem=pub)
        set_token_manager(self.token_manager)
        set_email_sender(InMemoryEmailSender())

    def tearDown(self):
        app.dependency_overrides.clear()
        Base.metadata.drop_all(self.engine)

    def _create_user(
        self,
        email: str,
        password: str = "ValidPassword123!",
        role: str = "USER",
        phone: str | None = "+51987654321",
    ) -> User:
        db = self.TestingSessionLocal()
        try:
            u = User(
                email=email,
                email_verified_at=datetime.now(timezone.utc),
                password_hash=hash_password(password),
                display_name="Usuario Prueba",
                phone_number=phone,
                role=role,
                status="ACTIVE",
            )
            db.add(u)
            db.commit()
            db.refresh(u)
            return u
        finally:
            db.close()

    def _login(self, email: str, password: str = "ValidPassword123!"):
        res = self.client.post(
            "/api/v1/auth/login",
            headers={"Origin": "http://localhost:8080"},
            json={"email": email, "password": password},
        )
        self.assertEqual(res.status_code, 200)
        return res

    def test_change_password_revokes_sessions_and_clears_cookies(self):
        self._create_user("pwuser@example.com")
        login_res = self._login("pwuser@example.com")
        access_token = login_res.json()["access_token"]
        csrf_token = login_res.json()["csrf_token"]
        refresh_cookie = login_res.cookies.get("__Secure-agro_refresh")
        self.assertTrue(refresh_cookie)

        res = self.client.put(
            "/api/v1/profile/password",
            headers={"Authorization": f"Bearer {access_token}"},
            json={
                "current_password": "ValidPassword123!",
                "new_password": "NewSecurePassword456!",
            },
        )
        self.assertEqual(res.status_code, 200)
        set_cookies = res.headers.get("set-cookie", "")
        self.assertIn("Max-Age=0", set_cookies)
        self.assertIn("csrf_token=", set_cookies)

        # Previous refresh cookie must be revoked
        ref_res = self.client.post(
            "/api/v1/auth/refresh",
            headers={
                "Origin": "http://localhost:8080",
                "X-CSRF-Token": csrf_token,
            },
            cookies={"__Secure-agro_refresh": refresh_cookie, "csrf_token": csrf_token},
        )
        self.assertEqual(ref_res.status_code, 401)

    def test_logout_all_revokes_all_devices_audits_and_clears_cookies(self):
        user = self._create_user("multi@example.com")
        sess1 = self._login("multi@example.com")
        sess2 = self._login("multi@example.com")

        # Unauthorized without Bearer
        r_no_auth = self.client.post(
            "/api/v1/auth/logout-all",
            headers={"Origin": "http://localhost:8080"},
        )
        self.assertEqual(r_no_auth.status_code, 401)

        # Forbidden with bad Origin
        r_bad_origin = self.client.post(
            "/api/v1/auth/logout-all",
            headers={
                "Authorization": f"Bearer {sess1.json()['access_token']}",
                "Origin": "https://evil.example.com",
            },
        )
        self.assertEqual(r_bad_origin.status_code, 403)

        # Valid logout-all
        r_ok = self.client.post(
            "/api/v1/auth/logout-all",
            headers={
                "Authorization": f"Bearer {sess1.json()['access_token']}",
                "Origin": "http://localhost:8080",
            },
        )
        self.assertEqual(r_ok.status_code, 204)
        set_cookies = r_ok.headers.get("set-cookie", "")
        self.assertIn("Max-Age=0", set_cookies)

        # Both refresh sessions must now fail refresh
        for sess in (sess1, sess2):
            csrf = sess.json()["csrf_token"]
            rc = sess.cookies.get("__Secure-agro_refresh")
            rr = self.client.post(
                "/api/v1/auth/refresh",
                headers={"Origin": "http://localhost:8080", "X-CSRF-Token": csrf},
                cookies={"__Secure-agro_refresh": rc, "csrf_token": csrf},
            )
            self.assertEqual(rr.status_code, 401)

        db = self.TestingSessionLocal()
        try:
            active_sessions = (
                db.query(RefreshSession)
                .filter(RefreshSession.user_id == user.id, RefreshSession.revoked_at.is_(None))
                .count()
            )
            self.assertEqual(active_sessions, 0)
            audit = (
                db.query(AuditLog)
                .filter(AuditLog.user_id == user.id, AuditLog.event_type == "LOGOUT_ALL")
                .first()
            )
            self.assertIsNotNone(audit)
            self.assertEqual(audit.details["revoked_sessions"], 2)
        finally:
            db.close()

    def test_delete_profile_anonymizes_emits_outbox_blocks_reuse_and_frees_pii(self):
        user = self._create_user("bye@example.com", phone="+51911222333")
        # Create an unused password recovery token as well
        db = self.TestingSessionLocal()
        try:
            raw_rec = "recovery_token_before_delete_12345"
            db.add(
                PasswordRecoveryToken(
                    user_id=user.id,
                    token_hash=hash_token(raw_rec),
                    expires_at=datetime.now(timezone.utc) + timedelta(minutes=20),
                )
            )
            db.commit()
        finally:
            db.close()

        sess = self._login("bye@example.com")
        access = sess.json()["access_token"]

        # Bad confirmation -> 400
        r_bad_conf = self.client.post(
            "/api/v1/profile/delete",
            headers={"Authorization": f"Bearer {access}", "Origin": "http://localhost:8080"},
            json={"current_password": "ValidPassword123!", "confirmation": "borrar"},
        )
        self.assertEqual(r_bad_conf.status_code, 400)

        # Wrong password -> 401
        r_bad_pw = self.client.post(
            "/api/v1/profile/delete",
            headers={"Authorization": f"Bearer {access}", "Origin": "http://localhost:8080"},
            json={"current_password": "WrongPassword123!", "confirmation": "ELIMINAR"},
        )
        self.assertEqual(r_bad_pw.status_code, 401)

        # Valid deletion -> 204
        r_del = self.client.post(
            "/api/v1/profile/delete",
            headers={"Authorization": f"Bearer {access}", "Origin": "http://localhost:8080"},
            json={"current_password": "ValidPassword123!", "confirmation": "ELIMINAR"},
        )
        self.assertEqual(r_del.status_code, 204)
        self.assertIn("Max-Age=0", r_del.headers.get("set-cookie", ""))

        # Verify anonymized row, revoked sessions/recovery, audit, and outbox envelope
        db = self.TestingSessionLocal()
        try:
            refreshed = db.query(User).filter(User.id == user.id).first()
            self.assertEqual(refreshed.status, "DELETED")
            self.assertIsNotNone(refreshed.deleted_at)
            self.assertEqual(refreshed.email, f"deleted-{user.id}@deleted.invalid")
            self.assertEqual(refreshed.display_name, "Usuario eliminado")
            self.assertIsNone(refreshed.phone_number)
            self.assertIsNone(refreshed.phone_verified_at)
            self.assertEqual(refreshed.password_hash, "!DELETED!")

            unused_rec = (
                db.query(PasswordRecoveryToken)
                .filter(PasswordRecoveryToken.user_id == user.id, PasswordRecoveryToken.used_at.is_(None))
                .count()
            )
            self.assertEqual(unused_rec, 0)

            audit = (
                db.query(AuditLog)
                .filter(AuditLog.user_id == user.id, AuditLog.event_type == "USER_DELETED")
                .first()
            )
            self.assertIsNotNone(audit)

            outbox = db.query(IdentityOutbox).filter(IdentityOutbox.user_id == user.id).first()
            self.assertIsNotNone(outbox)
            self.assertEqual(outbox.event_type, "UserAccountDeleted")
            self.assertEqual(outbox.schema_version, 1)
            self.assertEqual(outbox.routing_key, "identity.user-deleted.v1")
            self.assertIsNone(outbox.sent_at)
            env = outbox.envelope
            self.assertEqual(env["event_type"], "UserAccountDeleted")
            self.assertEqual(env["schema_version"], 1)
            self.assertEqual(env["payload"]["user_id"], str(user.id))
            self.assertNotIn("email", env["payload"])
            self.assertNotIn("phone_number", env["payload"])
        finally:
            db.close()

        # Existing bearer token is rejected immediately on Identity
        r_prof = self.client.get("/api/v1/profile", headers={"Authorization": f"Bearer {access}"})
        self.assertEqual(r_prof.status_code, 401)

        # Login with old email fails 401
        r_login = self.client.post(
            "/api/v1/auth/login",
            headers={"Origin": "http://localhost:8080"},
            json={"email": "bye@example.com", "password": "ValidPassword123!"},
        )
        self.assertEqual(r_login.status_code, 401)

        # Old email and phone can be registered fresh without collision
        r_rereg = self.client.post(
            "/api/v1/auth/register",
            json={
                "email": "bye@example.com",
                "password": "FreshPassword123!",
                "display_name": "Nuevo Registro",
                "phone_number": "+51911222333",
            },
        )
        self.assertEqual(r_rereg.status_code, 201)

    def test_last_admin_cannot_delete_and_admin_cannot_modify_deleted_account(self):
        admin1 = self._create_user("admin1@example.com", role="ADMIN", phone=None)
        sess_a1 = self._login("admin1@example.com")
        token_a1 = sess_a1.json()["access_token"]

        # Only 1 active admin -> blocked 409 LAST_ADMIN_CANNOT_DELETE
        r_blocked = self.client.post(
            "/api/v1/profile/delete",
            headers={"Authorization": f"Bearer {token_a1}", "Origin": "http://localhost:8080"},
            json={"current_password": "ValidPassword123!", "confirmation": "ELIMINAR"},
        )
        self.assertEqual(r_blocked.status_code, 409)
        self.assertEqual(r_blocked.json()["code"], "LAST_ADMIN_CANNOT_DELETE")

        # Add a second active admin -> now admin1 CAN delete
        self._create_user("admin2@example.com", role="ADMIN", phone=None)
        sess_a2 = self._login("admin2@example.com")
        token_a2 = sess_a2.json()["access_token"]

        r_ok = self.client.post(
            "/api/v1/profile/delete",
            headers={"Authorization": f"Bearer {token_a1}", "Origin": "http://localhost:8080"},
            json={"current_password": "ValidPassword123!", "confirmation": "ELIMINAR"},
        )
        self.assertEqual(r_ok.status_code, 204)

        # Admin2 cannot reactivate or block deleted admin1 -> 409 ACCOUNT_DELETED
        r_act = self.client.patch(
            f"/api/v1/admin/users/{admin1.id}/activate",
            headers={"Authorization": f"Bearer {token_a2}"},
        )
        self.assertEqual(r_act.status_code, 409)
        self.assertEqual(r_act.json()["code"], "ACCOUNT_DELETED")

        r_blk = self.client.patch(
            f"/api/v1/admin/users/{admin1.id}/block",
            headers={"Authorization": f"Bearer {token_a2}"},
        )
        self.assertEqual(r_blk.status_code, 409)
        self.assertEqual(r_blk.json()["code"], "ACCOUNT_DELETED")

    def test_identity_outbox_publisher_marks_sent_and_retries_on_failure(self):
        user = self._create_user("outbox@example.com", phone=None)
        sess = self._login("outbox@example.com")
        self.client.post(
            "/api/v1/profile/delete",
            headers={
                "Authorization": f"Bearer {sess.json()['access_token']}",
                "Origin": "http://localhost:8080",
            },
            json={"current_password": "ValidPassword123!", "confirmation": "ELIMINAR"},
        )

        db = self.TestingSessionLocal()
        try:
            # 1. Transient failure -> not marked sent
            claim1, items1 = claim_outbox_batch(db, batch_size=5)
            self.assertEqual(len(items1), 1)

            bad_ch = MagicMock()
            bad_ch.basic_publish.side_effect = RuntimeError("broker down")
            pub = IdentityOutboxPublisher()
            stats_fail = pub.publish_batch(db, items1, claim1, channel=bad_ch)
            self.assertEqual(stats_fail["failed"], 1)
            row = db.query(IdentityOutbox).filter(IdentityOutbox.user_id == user.id).first()
            self.assertIsNone(row.sent_at)

            # Force immediate availability for retry test
            row.available_at = datetime.now(timezone.utc) - timedelta(seconds=1)
            db.commit()

            # 2. Successful publish -> marked sent with mandatory=True and persistent delivery_mode=2
            claim2, items2 = claim_outbox_batch(db, batch_size=5)
            self.assertEqual(len(items2), 1)
            ok_ch = MagicMock()
            ok_ch.basic_publish.return_value = None
            stats_ok = pub.publish_batch(db, items2, claim2, channel=ok_ch)
            self.assertEqual(stats_ok["published"], 1)

            kwargs = ok_ch.basic_publish.call_args.kwargs
            self.assertEqual(kwargs["exchange"], "agrodiagnostico.events")
            self.assertEqual(kwargs["routing_key"], "identity.user-deleted.v1")
            self.assertTrue(kwargs["mandatory"])
            self.assertEqual(kwargs["properties"].delivery_mode, 2)
            payload = json.loads(kwargs["body"].decode("utf-8"))
            self.assertEqual(payload["event_type"], "UserAccountDeleted")
            self.assertEqual(payload["payload"]["user_id"], str(user.id))

            db.refresh(row)
            self.assertIsNotNone(row.sent_at)
        finally:
            db.close()


if __name__ == "__main__":
    unittest.main()
