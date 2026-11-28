"""Unit tests for Notification UserAccountDeleted v1 consumer (ADR-0018)."""
from datetime import datetime, timezone
import json
import unittest
from unittest.mock import MagicMock
import uuid

from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.consumer import UserAccountDeletedNotificationConsumer
from app.domain.models import (
    Base,
    Notification,
    NotificationDeliveryAttempt,
    NotificationInbox,
    NotificationPreference,
    NotificationQuarantineMessage,
)


class TestNotificationUserAccountDeletedConsumer(unittest.TestCase):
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

    def _seed_owner(self, owner_id: uuid.UUID):
        with self.SessionLocal() as db:
            n = Notification(
                id=uuid.uuid4(),
                owner_id=owner_id,
                diagnosis_id=uuid.uuid4(),
                final_status="COMPLETADO",
                correlation_id=uuid.uuid4(),
            )
            db.add(n)
            db.flush()
            db.add(
                NotificationDeliveryAttempt(
                    notification_id=n.id,
                    owner_id=owner_id,
                    channel="EMAIL",
                    status="SENT",
                    attempt_count=1,
                )
            )
            db.add(NotificationPreference(owner_id=owner_id, email_enabled=True))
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

    def test_purges_owner_notifications_attempts_and_preferences_idempotently(self):
        target_user = uuid.uuid4()
        other_user = uuid.uuid4()
        self._seed_owner(target_user)
        self._seed_owner(other_user)

        consumer = UserAccountDeletedNotificationConsumer(self.SessionLocal)
        ch = MagicMock()
        evt_id = uuid.uuid4()
        body = self._make_event(target_user, event_id=evt_id)

        ok = consumer.process_message(ch, 1, body, "identity.user-deleted.v1")
        self.assertTrue(ok)
        ch.basic_ack.assert_called_once_with(delivery_tag=1)

        with self.SessionLocal() as db:
            self.assertEqual(db.query(Notification).filter(Notification.owner_id == target_user).count(), 0)
            self.assertEqual(
                db.query(NotificationDeliveryAttempt).filter(NotificationDeliveryAttempt.owner_id == target_user).count(),
                0,
            )
            self.assertEqual(
                db.query(NotificationPreference).filter(NotificationPreference.owner_id == target_user).count(),
                0,
            )
            # Other user's data remains intact
            self.assertEqual(db.query(Notification).filter(Notification.owner_id == other_user).count(), 1)
            self.assertEqual(db.query(NotificationPreference).filter(NotificationPreference.owner_id == other_user).count(), 1)
            # Inbox recorded with diagnosis_id=None
            inbox = db.query(NotificationInbox).filter(NotificationInbox.event_id == evt_id).first()
            self.assertIsNotNone(inbox)
            self.assertIsNone(inbox.diagnosis_id)

        # Idempotent redelivery
        ch2 = MagicMock()
        ok2 = consumer.process_message(ch2, 2, body, "identity.user-deleted.v1")
        self.assertTrue(ok2)
        ch2.basic_ack.assert_called_once_with(delivery_tag=2)

    def test_invalid_payload_is_quarantined_and_acked(self):
        consumer = UserAccountDeletedNotificationConsumer(self.SessionLocal)
        ch = MagicMock()
        bad = json.dumps({"event_type": "UserAccountDeleted", "schema_version": 2}).encode("utf-8")

        ok = consumer.process_message(ch, 3, bad, "identity.user-deleted.v1")
        self.assertTrue(ok)
        ch.basic_ack.assert_called_once_with(delivery_tag=3)

        with self.SessionLocal() as db:
            self.assertEqual(db.query(NotificationQuarantineMessage).count(), 1)


if __name__ == "__main__":
    unittest.main()
