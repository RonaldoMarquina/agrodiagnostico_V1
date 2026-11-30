"""Unit and API integration tests for Hybrid Google OIDC Sign-In (ADR-0021)."""
from datetime import datetime, timedelta, timezone
import os
from types import SimpleNamespace
import unittest
from unittest.mock import patch

from cryptography.hazmat.primitives.asymmetric import rsa
import jwt
from jwt.exceptions import PyJWKClientConnectionError, PyJWKClientError
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.domain.models import AuditLog, Base, User
from app.infrastructure.email import InMemoryEmailSender, set_email_sender
from app.infrastructure.google_auth import (
    GoogleAuthUnavailableError,
    GoogleIdentityClaims,
    InvalidGoogleTokenError,
    PyJwtGoogleTokenVerifier,
    set_google_token_verifier,
)
from app.infrastructure.security import hash_password
from app.infrastructure.tokens import TokenManager, generate_ed25519_keypair, set_token_manager
from app.main import app
from app.persistence import get_db
from tests.client import TestClient


class _StubGoogleVerifier:
    def __init__(self, handler):
        self._handler = handler

    def verify_id_token(self, credential: str, client_id: str) -> GoogleIdentityClaims:
        return self._handler(credential, client_id)


class TestPyJwtGoogleTokenVerifier(unittest.TestCase):
    def setUp(self):
        self.private_key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
        self.public_key = self.private_key.public_key()
        self.client_id = "1234567890-test.apps.googleusercontent.com"
        self.verifier = PyJwtGoogleTokenVerifier(jwks_url="https://example.invalid/jwks")

    def _sign(self, claims: dict) -> str:
        return jwt.encode(
            claims,
            self.private_key,
            algorithm="RS256",
            headers={"kid": "test-kid-1"},
        )

    def _base_claims(self, **overrides) -> dict:
        now = datetime.now(timezone.utc)
        claims = {
            "iss": "https://accounts.google.com",
            "aud": self.client_id,
            "sub": "google-sub-12345",
            "email": "Agricultor@Example.COM",
            "email_verified": True,
            "name": "Agricultor Campo",
            "iat": int(now.timestamp()),
            "exp": int((now + timedelta(minutes=10)).timestamp()),
        }
        claims.update(overrides)
        return claims

    def test_valid_id_token_https_and_bare_issuer(self):
        fake_key = SimpleNamespace(key=self.public_key)
        for issuer in ("https://accounts.google.com", "accounts.google.com"):
            token = self._sign(self._base_claims(iss=issuer))
            with patch.object(
                self.verifier._jwk_client,
                "get_signing_key_from_jwt",
                return_value=fake_key,
            ):
                claims = self.verifier.verify_id_token(token, self.client_id)
            self.assertEqual(claims.sub, "google-sub-12345")
            self.assertEqual(claims.email, "agricultor@example.com")
            self.assertTrue(claims.email_verified)
            self.assertEqual(claims.name, "Agricultor Campo")

    def test_rejects_wrong_audience(self):
        fake_key = SimpleNamespace(key=self.public_key)
        token = self._sign(self._base_claims(aud="other-client.apps.googleusercontent.com"))
        with patch.object(
            self.verifier._jwk_client,
            "get_signing_key_from_jwt",
            return_value=fake_key,
        ):
            with self.assertRaises(InvalidGoogleTokenError):
                self.verifier.verify_id_token(token, self.client_id)

    def test_rejects_wrong_issuer(self):
        fake_key = SimpleNamespace(key=self.public_key)
        token = self._sign(self._base_claims(iss="https://evil.example.com"))
        with patch.object(
            self.verifier._jwk_client,
            "get_signing_key_from_jwt",
            return_value=fake_key,
        ):
            with self.assertRaises(InvalidGoogleTokenError):
                self.verifier.verify_id_token(token, self.client_id)

    def test_rejects_expired_token(self):
        fake_key = SimpleNamespace(key=self.public_key)
        past = datetime.now(timezone.utc) - timedelta(minutes=5)
        token = self._sign(self._base_claims(exp=int(past.timestamp())))
        with patch.object(
            self.verifier._jwk_client,
            "get_signing_key_from_jwt",
            return_value=fake_key,
        ):
            with self.assertRaises(InvalidGoogleTokenError):
                self.verifier.verify_id_token(token, self.client_id)

    def test_rejects_unverified_email(self):
        fake_key = SimpleNamespace(key=self.public_key)
        token = self._sign(self._base_claims(email_verified=False))
        with patch.object(
            self.verifier._jwk_client,
            "get_signing_key_from_jwt",
            return_value=fake_key,
        ):
            with self.assertRaises(InvalidGoogleTokenError):
                self.verifier.verify_id_token(token, self.client_id)

    def test_jwks_connection_error_raises_unavailable(self):
        token = self._sign(self._base_claims())
        with patch.object(
            self.verifier._jwk_client,
            "get_signing_key_from_jwt",
            side_effect=PyJWKClientConnectionError("network down"),
        ):
            with self.assertRaises(GoogleAuthUnavailableError):
                self.verifier.verify_id_token(token, self.client_id)

    def test_jwks_invalid_header_raises_invalid_token(self):
        with patch.object(
            self.verifier._jwk_client,
            "get_signing_key_from_jwt",
            side_effect=PyJWKClientError("unknown kid"),
        ):
            with self.assertRaises(InvalidGoogleTokenError):
                self.verifier.verify_id_token("not-a-valid-token", self.client_id)


class TestGoogleAuthApi(unittest.TestCase):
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
        set_token_manager(TokenManager(private_key_pem=priv, public_key_pem=pub))

        self.email_sender = InMemoryEmailSender()
        set_email_sender(self.email_sender)

        self.allowed_origin = "http://localhost:3000"
        self.google_client_id = "test-google-client-id.apps.googleusercontent.com"

    def tearDown(self):
        set_google_token_verifier(None)
        app.dependency_overrides.clear()
        Base.metadata.drop_all(self.engine)

    def _set_stub_claims(self, claims: GoogleIdentityClaims):
        def handler(credential: str, client_id: str) -> GoogleIdentityClaims:
            self.assertEqual(client_id, self.google_client_id)
            return claims

        set_google_token_verifier(_StubGoogleVerifier(handler))

    def test_providers_endpoint_reflects_env(self):
        with patch.dict(os.environ, {"GOOGLE_CLIENT_ID": ""}, clear=False):
            res = self.client.get("/api/v1/auth/providers")
            self.assertEqual(res.status_code, 200)
            self.assertEqual(res.json(), {"google_enabled": False, "google_client_id": None})

        with patch.dict(os.environ, {"GOOGLE_CLIENT_ID": self.google_client_id}, clear=False):
            res = self.client.get("/api/v1/auth/providers")
            self.assertEqual(res.status_code, 200)
            self.assertEqual(
                res.json(),
                {"google_enabled": True, "google_client_id": self.google_client_id},
            )

    def test_google_login_returns_503_when_unconfigured(self):
        with patch.dict(os.environ, {"GOOGLE_CLIENT_ID": ""}, clear=False):
            res = self.client.post(
                "/api/v1/auth/google",
                json={"credential": "a" * 30},
                headers={"Origin": self.allowed_origin},
            )
            self.assertEqual(res.status_code, 503)
            self.assertEqual(res.json()["code"], "GOOGLE_AUTH_UNAVAILABLE")

    def test_google_login_requires_allowed_origin(self):
        with patch.dict(os.environ, {"GOOGLE_CLIENT_ID": self.google_client_id}, clear=False):
            res = self.client.post(
                "/api/v1/auth/google",
                json={"credential": "a" * 30},
                headers={"Origin": "https://evil.example.com"},
            )
            self.assertEqual(res.status_code, 403)

    def test_google_login_invalid_token_returns_401(self):
        def fail_invalid(_cred, _cid):
            raise InvalidGoogleTokenError("bad signature")

        set_google_token_verifier(_StubGoogleVerifier(fail_invalid))
        with patch.dict(os.environ, {"GOOGLE_CLIENT_ID": self.google_client_id}, clear=False):
            res = self.client.post(
                "/api/v1/auth/google",
                json={"credential": "a" * 30},
                headers={"Origin": self.allowed_origin},
            )
            self.assertEqual(res.status_code, 401)
            self.assertEqual(res.json()["code"], "INVALID_GOOGLE_TOKEN")

    def test_google_login_jwks_outage_returns_503(self):
        def fail_jwks(_cred, _cid):
            raise GoogleAuthUnavailableError("timeout")

        set_google_token_verifier(_StubGoogleVerifier(fail_jwks))
        with patch.dict(os.environ, {"GOOGLE_CLIENT_ID": self.google_client_id}, clear=False):
            res = self.client.post(
                "/api/v1/auth/google",
                json={"credential": "a" * 30},
                headers={"Origin": self.allowed_origin},
            )
            self.assertEqual(res.status_code, 503)
            self.assertEqual(res.json()["code"], "GOOGLE_AUTH_UNAVAILABLE")

    def test_google_signup_repeat_login_and_lifecycle(self):
        self._set_stub_claims(
            GoogleIdentityClaims(
                sub="sub-farmer-001",
                email="google.farmer@example.com",
                email_verified=True,
                name="María Productora",
            )
        )
        with patch.dict(os.environ, {"GOOGLE_CLIENT_ID": self.google_client_id}, clear=False):
            # 1. First login creates a verified GOOGLE-only account
            res = self.client.post(
                "/api/v1/auth/google",
                json={"credential": "valid-google-id-token-001"},
                headers={"Origin": self.allowed_origin},
            )
            self.assertEqual(res.status_code, 200)
            body = res.json()
            self.assertIn("access_token", body)
            self.assertEqual(body["token_type"], "Bearer")
            self.assertIn("__Secure-agro_refresh", res.cookies)
            self.assertIn("csrf_token", res.cookies)
            access_token = body["access_token"]

            # 2. Profile reflects GOOGLE provider and has_password=False
            prof = self.client.get(
                "/api/v1/profile",
                headers={"Authorization": f"Bearer {access_token}"},
            )
            self.assertEqual(prof.status_code, 200)
            prof_data = prof.json()
            self.assertEqual(prof_data["email"], "google.farmer@example.com")
            self.assertTrue(prof_data["email_verified"])
            self.assertEqual(prof_data["auth_provider"], "GOOGLE")
            self.assertFalse(prof_data["has_password"])
            self.assertEqual(prof_data["role"], "USER")

            # 3. Local password login fails safely on sentinel hash
            local_login = self.client.post(
                "/api/v1/auth/login",
                json={"email": "google.farmer@example.com", "password": "!GOOGLE_ONLY!"},
                headers={"Origin": self.allowed_origin},
            )
            self.assertEqual(local_login.status_code, 401)

            # 4. Direct password change fails with 400 (no local password yet)
            pw_change = self.client.put(
                "/api/v1/profile/password",
                json={
                    "current_password": "AnyPassword123!",
                    "new_password": "BrandNewPassword123!",
                },
                headers={"Authorization": f"Bearer {access_token}"},
            )
            self.assertEqual(pw_change.status_code, 400)

            # 5. Repeat Google login finds same user by google_sub
            res2 = self.client.post(
                "/api/v1/auth/google",
                json={"credential": "valid-google-id-token-002"},
                headers={"Origin": self.allowed_origin},
            )
            self.assertEqual(res2.status_code, 200)

            with self.TestingSessionLocal() as db:
                self.assertEqual(db.query(User).count(), 1)
                event_types = [row.event_type for row in db.query(AuditLog).all()]
                self.assertIn("USER_REGISTERED_GOOGLE", event_types)
                self.assertIn("GOOGLE_LOGIN_SUCCESS", event_types)

            # 6. Deleting Google-only account succeeds WITHOUT current_password and clears google_sub
            del_res = self.client.post(
                "/api/v1/profile/delete",
                json={"confirmation": "ELIMINAR"},
                headers={
                    "Authorization": f"Bearer {res2.json()['access_token']}",
                    "Origin": self.allowed_origin,
                },
            )
            self.assertEqual(del_res.status_code, 204)

            with self.TestingSessionLocal() as db:
                deleted_user = db.query(User).first()
                self.assertEqual(deleted_user.status, "DELETED")
                self.assertIsNone(deleted_user.google_sub)

    def test_google_only_account_can_add_local_password_via_recovery(self):
        self._set_stub_claims(
            GoogleIdentityClaims(
                sub="sub-farmer-002",
                email="upgrade.user@example.com",
                email_verified=True,
                name="Carlos Upgrade",
            )
        )
        with patch.dict(os.environ, {"GOOGLE_CLIENT_ID": self.google_client_id}, clear=False):
            res = self.client.post(
                "/api/v1/auth/google",
                json={"credential": "valid-google-id-token-003"},
                headers={"Origin": self.allowed_origin},
            )
            self.assertEqual(res.status_code, 200)

            req = self.client.post(
                "/api/v1/auth/password-recovery",
                json={"email": "upgrade.user@example.com"},
            )
            self.assertEqual(req.status_code, 202)
            recovery_token = self.email_sender.sent_messages[-1]["token"]

            confirm = self.client.post(
                "/api/v1/auth/password-recovery/confirm",
                json={"token": recovery_token, "new_password": "NewLocalPassword123!"},
            )
            self.assertEqual(confirm.status_code, 200)

            # Now user can log in with local password and profile shows BOTH + has_password=True
            local_res = self.client.post(
                "/api/v1/auth/login",
                json={
                    "email": "upgrade.user@example.com",
                    "password": "NewLocalPassword123!",
                },
                headers={"Origin": self.allowed_origin},
            )
            self.assertEqual(local_res.status_code, 200)
            prof = self.client.get(
                "/api/v1/profile",
                headers={"Authorization": f"Bearer {local_res.json()['access_token']}"},
            )
            self.assertEqual(prof.status_code, 200)
            self.assertEqual(prof.json()["auth_provider"], "BOTH")
            self.assertTrue(prof.json()["has_password"])

    def test_google_links_existing_active_local_user(self):
        # Register local user (unverified initially)
        reg = self.client.post(
            "/api/v1/auth/register",
            json={
                "email": "existing.user@example.com",
                "password": "LocalPassword123!",
                "display_name": "Usuario Local",
            },
        )
        self.assertEqual(reg.status_code, 201)
        self.assertEqual(reg.json()["auth_provider"], "LOCAL")
        self.assertTrue(reg.json()["has_password"])

        self._set_stub_claims(
            GoogleIdentityClaims(
                sub="sub-linked-001",
                email="existing.user@example.com",
                email_verified=True,
                name="Usuario Google",
            )
        )
        with patch.dict(os.environ, {"GOOGLE_CLIENT_ID": self.google_client_id}, clear=False):
            res = self.client.post(
                "/api/v1/auth/google",
                json={"credential": "valid-google-link-token"},
                headers={"Origin": self.allowed_origin},
            )
            self.assertEqual(res.status_code, 200)
            access_token = res.json()["access_token"]

            prof = self.client.get(
                "/api/v1/profile",
                headers={"Authorization": f"Bearer {access_token}"},
            )
            self.assertEqual(prof.status_code, 200)
            data = prof.json()
            self.assertTrue(data["email_verified"])
            self.assertEqual(data["auth_provider"], "BOTH")
            self.assertTrue(data["has_password"])

            # Local account deletion MUST still require current_password
            bad_del = self.client.post(
                "/api/v1/profile/delete",
                json={"confirmation": "ELIMINAR"},
                headers={
                    "Authorization": f"Bearer {access_token}",
                    "Origin": self.allowed_origin,
                },
            )
            self.assertEqual(bad_del.status_code, 401)
            self.assertEqual(bad_del.json()["code"], "INVALID_CREDENTIALS")

        with self.TestingSessionLocal() as db:
            event_types = [row.event_type for row in db.query(AuditLog).all()]
            self.assertIn("GOOGLE_ACCOUNT_LINKED", event_types)

    def test_google_blocks_admin_auto_link_with_403(self):
        with self.TestingSessionLocal() as db:
            db.add(
                User(
                    email="admin@example.com",
                    password_hash=hash_password("AdminSecretPass123!"),
                    display_name="Admin",
                    role="ADMIN",
                    status="ACTIVE",
                    email_verified_at=datetime.now(timezone.utc),
                )
            )
            db.commit()

        self._set_stub_claims(
            GoogleIdentityClaims(
                sub="sub-admin-attempt",
                email="admin@example.com",
                email_verified=True,
                name="Admin Google",
            )
        )
        with patch.dict(os.environ, {"GOOGLE_CLIENT_ID": self.google_client_id}, clear=False):
            res = self.client.post(
                "/api/v1/auth/google",
                json={"credential": "valid-google-admin-token"},
                headers={"Origin": self.allowed_origin},
            )
            self.assertEqual(res.status_code, 403)
            self.assertEqual(res.json()["code"], "ADMIN_LOCAL_LOGIN_REQUIRED")
            self.assertNotIn("__Secure-agro_refresh", res.cookies)

        with self.TestingSessionLocal() as db:
            admin = db.query(User).filter(User.email == "admin@example.com").first()
            self.assertIsNone(admin.google_sub)
            self.assertEqual(admin.auth_provider, "LOCAL")

    def test_google_blocks_blocked_and_deleted_accounts_with_401(self):
        with self.TestingSessionLocal() as db:
            db.add(
                User(
                    email="blocked@example.com",
                    password_hash=hash_password("BlockedPass123!"),
                    display_name="Blocked",
                    role="USER",
                    status="BLOCKED",
                    google_sub="sub-blocked-001",
                    auth_provider="BOTH",
                )
            )
            db.commit()

        self._set_stub_claims(
            GoogleIdentityClaims(
                sub="sub-blocked-001",
                email="blocked@example.com",
                email_verified=True,
                name="Blocked",
            )
        )
        with patch.dict(os.environ, {"GOOGLE_CLIENT_ID": self.google_client_id}, clear=False):
            res = self.client.post(
                "/api/v1/auth/google",
                json={"credential": "valid-google-blocked-token"},
                headers={"Origin": self.allowed_origin},
            )
            self.assertEqual(res.status_code, 401)
            self.assertEqual(res.json()["code"], "INVALID_CREDENTIALS")

    def test_google_rejects_conflicting_google_sub_for_existing_email(self):
        with self.TestingSessionLocal() as db:
            db.add(
                User(
                    email="conflict@example.com",
                    password_hash="!GOOGLE_ONLY!",
                    display_name="Conflict User",
                    role="USER",
                    status="ACTIVE",
                    email_verified_at=datetime.now(timezone.utc),
                    google_sub="sub-original-111",
                    auth_provider="GOOGLE",
                )
            )
            db.commit()

        self._set_stub_claims(
            GoogleIdentityClaims(
                sub="sub-different-222",
                email="conflict@example.com",
                email_verified=True,
                name="Conflict Attempt",
            )
        )
        with patch.dict(os.environ, {"GOOGLE_CLIENT_ID": self.google_client_id}, clear=False):
            res = self.client.post(
                "/api/v1/auth/google",
                json={"credential": "valid-google-conflict-token"},
                headers={"Origin": self.allowed_origin},
            )
            self.assertEqual(res.status_code, 409)
            self.assertEqual(res.json()["code"], "ACCOUNT_UNAVAILABLE")


if __name__ == "__main__":
    unittest.main()
