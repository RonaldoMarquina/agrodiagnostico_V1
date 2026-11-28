"""Transactional Outbox repository and publisher for Identity events (ADR-0018).

Guarantees:
- Short DB claim transaction using FOR UPDATE SKIP LOCKED on PostgreSQL.
- Expirable durable lease on claimed rows.
- Publisher confirms with mandatory=True and persistent delivery_mode=2.
- basic.return (unroutable) or broker NACK schedules retry without marking sent_at.
"""
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
import json
import logging
from typing import Any, Dict, List, Optional, Tuple
import uuid

import pika
from sqlalchemy import or_, select, update
from sqlalchemy.orm import Session

from app.domain.models import IdentityOutbox

logger = logging.getLogger("identity_outbox")

EXCHANGE_NAME = "agrodiagnostico.events"


def get_utc_now() -> datetime:
    return datetime.now(timezone.utc)


@dataclass
class IdentityOutboxItem:
    id: uuid.UUID
    event_id: uuid.UUID
    event_type: str
    schema_version: int
    routing_key: str
    envelope: Dict[str, Any]
    user_id: Optional[uuid.UUID]
    claim_token: uuid.UUID


def claim_outbox_batch(
    db: Session,
    batch_size: int = 10,
    lease_seconds: int = 30,
    claim_token: Optional[uuid.UUID] = None,
) -> Tuple[uuid.UUID, List[IdentityOutboxItem]]:
    """Select and lease publishable outbox rows, committing immediately before network I/O."""
    token = claim_token or uuid.uuid4()
    now = get_utc_now()
    expires_at = now + timedelta(seconds=lease_seconds)

    stmt = (
        select(IdentityOutbox)
        .where(
            IdentityOutbox.sent_at.is_(None),
            IdentityOutbox.available_at <= now,
            or_(
                IdentityOutbox.claim_expires_at.is_(None),
                IdentityOutbox.claim_expires_at < now,
            ),
        )
        .order_by(IdentityOutbox.created_at.asc())
        .limit(batch_size)
    )

    if db.bind is not None and db.bind.dialect.name == "postgresql":
        stmt = stmt.with_for_update(skip_locked=True)
    else:
        stmt = stmt.with_for_update()

    records = db.execute(stmt).scalars().all()
    items: List[IdentityOutboxItem] = []

    for rec in records:
        rec.claim_token = token
        rec.claim_expires_at = expires_at
        items.append(
            IdentityOutboxItem(
                id=rec.id,
                event_id=rec.event_id,
                event_type=rec.event_type,
                schema_version=rec.schema_version,
                routing_key=rec.routing_key,
                envelope=rec.envelope,
                user_id=rec.user_id,
                claim_token=token,
            )
        )

    db.commit()
    return token, items


def mark_outbox_sent(db: Session, outbox_id: uuid.UUID, claim_token: uuid.UUID) -> bool:
    """Mark an outbox row sent after broker publisher confirmation."""
    now = get_utc_now()
    result = db.execute(
        update(IdentityOutbox)
        .where(
            IdentityOutbox.id == outbox_id,
            IdentityOutbox.claim_token == claim_token,
            IdentityOutbox.sent_at.is_(None),
        )
        .values(sent_at=now, claim_token=None, claim_expires_at=None)
    )
    db.commit()
    return result.rowcount == 1


def mark_outbox_failed(
    db: Session,
    outbox_id: uuid.UUID,
    claim_token: uuid.UUID,
    backoff_seconds: int = 5,
) -> None:
    """Release claim and schedule retry after transient broker or routing failure."""
    now = get_utc_now()
    db.execute(
        update(IdentityOutbox)
        .where(
            IdentityOutbox.id == outbox_id,
            IdentityOutbox.claim_token == claim_token,
            IdentityOutbox.sent_at.is_(None),
        )
        .values(
            available_at=now + timedelta(seconds=backoff_seconds),
            claim_token=None,
            claim_expires_at=None,
        )
    )
    db.commit()


class IdentityOutboxPublisher:
    """Publishes claimed IdentityOutbox rows to RabbitMQ with confirms and mandatory=True."""

    def __init__(self, connection_parameters: Optional[pika.ConnectionParameters] = None):
        self.parameters = connection_parameters

    def publish_batch(
        self,
        db: Session,
        items: List[IdentityOutboxItem],
        claim_token: uuid.UUID,
        channel: Optional[Any] = None,
    ) -> Dict[str, int]:
        stats = {"published": 0, "unroutable": 0, "failed": 0}
        if not items:
            return stats

        managed_conn = None
        pub_channel = channel

        if pub_channel is None:
            if not self.parameters:
                raise ValueError("ConnectionParameters required when channel is not supplied")
            managed_conn = pika.BlockingConnection(self.parameters)
            pub_channel = managed_conn.channel()

        try:
            pub_channel.confirm_delivery()
            returned_events = set()

            def on_return(ch, method, properties, body):
                msg_id = properties.message_id
                logger.warning(
                    "Identity outbox message unroutable: reply_code=%s routing_key=%s msg_id=%s",
                    method.reply_code,
                    method.routing_key,
                    msg_id,
                )
                if msg_id:
                    returned_events.add(msg_id)

            pub_channel.add_on_return_callback(on_return)

            for item in items:
                msg_body = json.dumps(item.envelope).encode("utf-8")
                props = pika.BasicProperties(
                    delivery_mode=2,
                    content_type="application/json",
                    message_id=str(item.event_id),
                    correlation_id=str(item.envelope.get("correlation_id", "")),
                )

                try:
                    published = pub_channel.basic_publish(
                        exchange=EXCHANGE_NAME,
                        routing_key=item.routing_key,
                        body=msg_body,
                        properties=props,
                        mandatory=True,
                    )

                    if str(item.event_id) in returned_events:
                        stats["unroutable"] += 1
                        mark_outbox_failed(db, item.id, claim_token, backoff_seconds=10)
                    elif published is not False:
                        mark_outbox_sent(db, item.id, claim_token)
                        stats["published"] += 1
                    else:
                        stats["failed"] += 1
                        mark_outbox_failed(db, item.id, claim_token, backoff_seconds=5)
                except Exception as exc:
                    logger.error("Error publishing identity outbox event %s: %s", item.event_id, exc)
                    stats["failed"] += 1
                    mark_outbox_failed(db, item.id, claim_token, backoff_seconds=5)

            return stats
        finally:
            if managed_conn is not None:
                try:
                    managed_conn.close()
                except Exception:
                    pass


def publish_pending_outbox_batches(
    db: Session,
    batch_size: int = 10,
    host: str = "rabbitmq",
    user: str = "rabbit_identity",
    password: str = "",
) -> int:
    """Claim pending Identity outbox events and publish them to RabbitMQ."""
    claim_token, items = claim_outbox_batch(db, batch_size=batch_size)
    if not items:
        return 0

    credentials = pika.PlainCredentials(user, password) if password else None
    params = pika.ConnectionParameters(
        host=host,
        credentials=credentials,
        connection_attempts=3,
        retry_delay=1.0,
    )
    publisher = IdentityOutboxPublisher(connection_parameters=params)
    stats = publisher.publish_batch(db=db, items=items, claim_token=claim_token)
    return stats.get("published", 0)
