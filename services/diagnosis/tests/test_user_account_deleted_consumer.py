"""Unit tests for Diagnosis UserAccountDeleted v1 consumer (ADR-0018)."""
from datetime import datetime, timedelta, timezone
import json
import unittest
from unittest.mock import MagicMock
import uuid

from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.consumer import UserAccountDeletedConsumer
from app.domain.models import (
    Base,
    Diagnosis,
    DiagnosisAuditLog,
    DiagnosisFeedback,
    DiagnosisInbox,
    DiagnosisQuarantineMessage,
    IdempotencyKey,
    ImageUploadIntent,
)
from app.storage import StorageUnavailableError


class FakeStorage:
    def __init__(self, fail: bool = False):
        self.fail = fail
        self.deleted_keys: list[str] = []

    def delete_object(self, key: str) -> None:
        if self.fail:
            raise StorageUnavailableError("S3 unavailable")
        self.deleted_keys.append(key)


class TestDiagnosisUserAccountDeletedConsumer(unittest.TestCase):
    def setUp(self):
        self.engine = create_engine(
            "sqlite:///:memory:",
            connect_args={"check_same_thread": False},
            poolclass=StaticPool,
        )
        Base.metadata.create_all(self.engine)
        self.SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=self.engine)

    def tearDown(self):
        Base.metadata.drop_all(self.engine)

    def _seed_user_diagnoses(self, owner_id: uuid.UUID, prefix: str):
        now = datetime.now(timezone.utc)
        with self.SessionLocal() as db:
            d1 = Diagnosis(
                id=uuid.uuid4(),
                owner_id=owner_id,
                status="COMPLETADO",
                object_key=f"diagnoses/{prefix}-1.jpg",
                image_sha256="a" * 64,
                image_content_type="image/jpeg",
                image_size_bytes=1234,
            )
            d2 = Diagnosis(
                id=uuid.uuid4(),
                owner_id=owner_id,
                status="NO_CONCLUYENTE",
                object_key=f"diagnoses/{prefix}-2.jpg",
                image_sha256="b" * 64,
                image_content_type="image/jpeg",
                image_size_bytes=2345,
                deleted_at=now,  # tombstone must also be purged!
            )
            db.add_all([d1, d2])
            db.flush()
            db.add(
                DiagnosisFeedback(
                    diagnosis_id=d1.id,
                    owner_id=owner_id,
                    useful=True,
                    comment="Nota privada",
                )
            )
            db.add(
                IdempotencyKey(
                    owner_id=owner_id,
                    scope="diagnosis_create",
                    key=f"idem-{prefix}",
                    fingerprint="c" * 64,
                    diagnosis_id=d1.id,
                    expires_at=now + timedelta(hours=24),
                )
            )
            db.add(
                ImageUploadIntent(
                    diagnosis_id=uuid.uuid4(),
                    object_key=f"diagnoses/{prefix}-orphan.jpg",
                    owner_id=owner_id,
                )
            )
            db.commit()

    def _make_event(self, user_id: uuid.UUID, event_id: uuid.UUID | None = None) -> bytes:
        now_iso = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.%fZ")
        return json.dumps(
            {
                "event_id": str(event_id or uuid.uuid4()),
                "event_type": "UserAccountDeleted",
                "schema_version": 1,
                "occurred_at": now_iso,
                "correlation_id": str(uuid.uuid4()),
                "payload": {
                    "user_id": str(user_id),
                    "deleted_at": now_iso,
                },
            }
        ).encode("utf-8")

    def test_purges_owner_diagnoses_s3_objects_and_leaves_other_users_intact(self):
        target_user = uuid.uuid4()
        other_user = uuid.uuid4()
        self._seed_user_diagnoses(target_user, "target")
        self._seed_user_diagnoses(other_user, "other")

        storage = FakeStorage()
        consumer = UserAccountDeletedConsumer(self.SessionLocal, storage=storage)
        ch = MagicMock()
        evt_id = uuid.uuid4()
        body = self._make_event(target_user, event_id=evt_id)

        ok = consumer.process_message(ch, 1, body, "identity.user-deleted.v1")
        self.assertTrue(ok)
        ch.basic_ack.assert_called_once_with(delivery_tag=1)

        self.assertEqual(
            sorted(storage.deleted_keys),
            [
                "diagnoses/target-1.jpg",
                "diagnoses/target-2.jpg",
                "diagnoses/target-orphan.jpg",
            ],
        )

        with self.SessionLocal() as db:
            self.assertEqual(db.query(Diagnosis).filter(Diagnosis.owner_id == target_user).count(), 0)
            self.assertEqual(db.query(DiagnosisFeedback).filter(DiagnosisFeedback.owner_id == target_user).count(), 0)
            self.assertEqual(db.query(IdempotencyKey).filter(IdempotencyKey.owner_id == target_user).count(), 0)
            self.assertEqual(db.query(ImageUploadIntent).filter(ImageUploadIntent.owner_id == target_user).count(), 0)
            # Other user's data is completely untouched
            self.assertEqual(db.query(Diagnosis).filter(Diagnosis.owner_id == other_user).count(), 2)
            # Inbox + audit recorded
            self.assertEqual(
                db.query(DiagnosisInbox)
                .filter(DiagnosisInbox.consumer == "diagnosis-user-deleted", DiagnosisInbox.event_id == evt_id)
                .count(),
                1,
            )
            audit = (
                db.query(DiagnosisAuditLog)
                .filter(DiagnosisAuditLog.action == "USER_DATA_PURGED", DiagnosisAuditLog.target_id == str(target_user))
                .first()
            )
            self.assertIsNotNone(audit)
            self.assertEqual(audit.details["purged_diagnoses"], 2)
            self.assertEqual(audit.details["purged_objects"], 3)

        # Idempotent redelivery -> ACKs without re-deleting or failing
        ch2 = MagicMock()
        ok2 = consumer.process_message(ch2, 2, body, "identity.user-deleted.v1")
        self.assertTrue(ok2)
        ch2.basic_ack.assert_called_once_with(delivery_tag=2)
        self.assertEqual(len(storage.deleted_keys), 3)

    def test_transient_s3_error_defers_commit_and_ack(self):
        target_user = uuid.uuid4()
        self._seed_user_diagnoses(target_user, "retry")

        storage = FakeStorage(fail=True)
        consumer = UserAccountDeletedConsumer(self.SessionLocal, storage=storage)
        ch = MagicMock()
        body = self._make_event(target_user)

        ok = consumer.process_message(ch, 5, body, "identity.user-deleted.v1")
        self.assertFalse(ok)
        ch.basic_ack.assert_not_called()

        with self.SessionLocal() as db:
            # Nothing deleted and no inbox entry committed
            self.assertEqual(db.query(Diagnosis).filter(Diagnosis.owner_id == target_user).count(), 2)
            self.assertEqual(db.query(DiagnosisInbox).count(), 0)

    def test_invalid_schema_is_quarantined_and_acked(self):
        consumer = UserAccountDeletedConsumer(self.SessionLocal, storage=FakeStorage())
        ch = MagicMock()
        bad_body = json.dumps({"event_type": "UserAccountDeleted", "schema_version": 99}).encode("utf-8")

        ok = consumer.process_message(ch, 7, bad_body, "identity.user-deleted.v1")
        self.assertTrue(ok)
        ch.basic_ack.assert_called_once_with(delivery_tag=7)

        with self.SessionLocal() as db:
            self.assertEqual(db.query(DiagnosisQuarantineMessage).count(), 1)


if __name__ == "__main__":
    unittest.main()
