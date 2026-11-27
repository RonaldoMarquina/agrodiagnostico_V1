"""Unit and integration tests for optional unique E.164 phone_number (ADR-0017)."""
from datetime import datetime, timezone
import unittest
from sqlalchemy import create_engine, inspect
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.domain.models import Base, User
from app.infrastructure.email import InMemoryEmailSender, set_email_sender
from app.infrastructure.security import hash_password
from app.infrastructure.tokens import TokenManager, generate_ed25519_keypair, set_token_manager
from app.main import app
from app.persistence import get_db
from tests.client import TestClient


class TestUserPhoneNumber(unittest.TestCase):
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

    def test_register_without_phone_and_multiple_nulls_allowed(self):
        r1 = self.client.post(
            "/api/v1/auth/register",
            json={
                "email": "nophone1@example.com",
                "password": "ValidPassword123!",
                "display_name": "Sin Telefono 1",
            },
        )
        r2 = self.client.post(
            "/api/v1/auth/register",
            json={
                "email": "nophone2@example.com",
                "password": "ValidPassword123!",
                "display_name": "Sin Telefono 2",
                "phone_number": None,
            },
        )
        self.assertEqual(r1.status_code, 201)
        self.assertEqual(r2.status_code, 201)
        self.assertIsNone(r1.json()["phone_number"])
        self.assertFalse(r1.json()["phone_verified"])
        self.assertIsNone(r2.json()["phone_number"])

    def test_register_with_valid_e164_phone_and_duplicate_anti_enumeration(self):
        r1 = self.client.post(
            "/api/v1/auth/register",
            json={
                "email": "farmer1@example.com",
                "password": "ValidPassword123!",
                "display_name": "Agricultor Uno",
                "phone_number": "+51987654321",
            },
        )
        self.assertEqual(r1.status_code, 201)
        d1 = r1.json()
        self.assertEqual(d1["phone_number"], "+51987654321")
        self.assertFalse(d1["phone_verified"])

        # Duplicate phone with different email -> 409 ACCOUNT_UNAVAILABLE identical message to email dup
        r_dup_phone = self.client.post(
            "/api/v1/auth/register",
            json={
                "email": "farmer2@example.com",
                "password": "ValidPassword123!",
                "display_name": "Agricultor Dos",
                "phone_number": "+51987654321",
            },
        )
        r_dup_email = self.client.post(
            "/api/v1/auth/register",
            json={
                "email": "farmer1@example.com",
                "password": "ValidPassword123!",
                "display_name": "Agricultor Tres",
            },
        )
        self.assertEqual(r_dup_phone.status_code, 409)
        self.assertEqual(r_dup_email.status_code, 409)
        self.assertEqual(r_dup_phone.json()["code"], "ACCOUNT_UNAVAILABLE")
        self.assertEqual(r_dup_phone.json()["message"], r_dup_email.json()["message"])

    def test_register_rejects_invalid_phone_formats(self):
        for bad in ("987654321", "+0123456789", "+51 987 654 321", "+51abc12345", "", "+51123"):
            res = self.client.post(
                "/api/v1/auth/register",
                json={
                    "email": "badphone@example.com",
                    "password": "ValidPassword123!",
                    "display_name": "Bad Phone",
                    "phone_number": bad,
                },
            )
            self.assertEqual(res.status_code, 400, f"Expected 400 for phone={bad!r}")
            self.assertEqual(res.json()["code"], "INVALID_REQUEST")

    def test_profile_patch_phone_lifecycle_collision_and_verified_reset(self):
        with self.TestingSessionLocal() as db:
            u1 = User(
                email="u1@example.com",
                password_hash=hash_password("ValidPassword123!"),
                display_name="Usuario Uno",
                phone_number="+51911111111",
                phone_verified_at=datetime.now(timezone.utc),
                role="USER",
                status="ACTIVE",
            )
            u2 = User(
                email="u2@example.com",
                password_hash=hash_password("ValidPassword123!"),
                display_name="Usuario Dos",
                phone_number="+51922222222",
                role="USER",
                status="ACTIVE",
            )
            admin = User(
                email="admin@example.com",
                password_hash=hash_password("ValidPassword123!"),
                display_name="Admin Soporte",
                role="ADMIN",
                status="ACTIVE",
            )
            db.add_all([u1, u2, admin])
            db.commit()
            db.refresh(u1)
            db.refresh(admin)
            u1_id = u1.id
            admin_id = admin.id

        u1_headers = {"Authorization": f"Bearer {self.token_manager.create_access_token(u1_id, 'USER')}"}
        admin_headers = {"Authorization": f"Bearer {self.token_manager.create_access_token(admin_id, 'ADMIN')}"}

        # GET profile exposes phone_number and phone_verified
        g = self.client.get("/api/v1/profile", headers=u1_headers)
        self.assertEqual(g.status_code, 200)
        self.assertEqual(g.json()["phone_number"], "+51911111111")
        self.assertTrue(g.json()["phone_verified"])

        # Updating only display_name preserves phone_number and phone_verified
        p_name = self.client.patch(
            "/api/v1/profile",
            headers=u1_headers,
            json={"display_name": "Usuario Uno Editado"},
        )
        self.assertEqual(p_name.status_code, 200)
        self.assertEqual(p_name.json()["phone_number"], "+51911111111")
        self.assertTrue(p_name.json()["phone_verified"])

        # Collision with u2's phone -> 409 ACCOUNT_UNAVAILABLE without modifying u1
        p_col = self.client.patch(
            "/api/v1/profile",
            headers=u1_headers,
            json={"phone_number": "+51922222222"},
        )
        self.assertEqual(p_col.status_code, 409)
        self.assertEqual(p_col.json()["code"], "ACCOUNT_UNAVAILABLE")

        # Attempt to inject phone_verified -> 400
        p_inj = self.client.patch(
            "/api/v1/profile",
            headers=u1_headers,
            json={"phone_verified": True},
        )
        self.assertEqual(p_inj.status_code, 400)

        # Empty PATCH body -> 400
        p_empty = self.client.patch("/api/v1/profile", headers=u1_headers, json={})
        self.assertEqual(p_empty.status_code, 400)

        # Change phone -> resets phone_verified to False
        p_new = self.client.patch(
            "/api/v1/profile",
            headers=u1_headers,
            json={"phone_number": "+51933333333"},
        )
        self.assertEqual(p_new.status_code, 200)
        self.assertEqual(p_new.json()["phone_number"], "+51933333333")
        self.assertFalse(p_new.json()["phone_verified"])

        # Admin list users sees phone_number and phone_verified read-only
        adm = self.client.get("/api/v1/admin/users", headers=admin_headers)
        self.assertEqual(adm.status_code, 200)
        by_email = {row["email"]: row for row in adm.json()["items"]}
        self.assertEqual(by_email["u1@example.com"]["phone_number"], "+51933333333")
        self.assertFalse(by_email["u1@example.com"]["phone_verified"])
        self.assertIsNone(by_email["admin@example.com"]["phone_number"])

        # Clear phone_number with null
        p_clear = self.client.patch(
            "/api/v1/profile",
            headers=u1_headers,
            json={"phone_number": None},
        )
        self.assertEqual(p_clear.status_code, 200)
        self.assertIsNone(p_clear.json()["phone_number"])
        self.assertFalse(p_clear.json()["phone_verified"])

    def test_partial_unique_index_exists_on_users_table(self):
        indexes = {idx["name"]: idx for idx in inspect(self.engine).get_indexes("users")}
        self.assertIn("uq_users_phone_number_not_null", indexes)
        self.assertTrue(indexes["uq_users_phone_number_not_null"]["unique"])


if __name__ == "__main__":
    unittest.main()
