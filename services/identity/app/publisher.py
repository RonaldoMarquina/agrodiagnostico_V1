"""Identity Outbox Publisher process (ADR-0018).

Runs decoupled transactional outbox publication loop for Identity service:
- Claims pending IdentityOutbox batches using FOR UPDATE SKIP LOCKED.
- Publishes UserAccountDeleted v1 events to RabbitMQ with confirms and mandatory=True.
- Handles SIGTERM/SIGINT gracefully and maintains /tmp/identity_publisher_ready.
"""
import logging
import os
from pathlib import Path
import signal
import sys
import time

from app.infrastructure.outbox import publish_pending_outbox_batches
from app.persistence import get_sessionmaker

logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(name)s: %(message)s")
logger = logging.getLogger("identity_publisher")

READY_FILE = Path("/tmp/identity_publisher_ready")


def read_secret(path_env: str, fallback_file: str = "") -> str:
    path_val = os.environ.get(path_env, fallback_file)
    if path_val and Path(path_val).is_file():
        return Path(path_val).read_text().strip()
    return os.environ.get(path_env.replace("_FILE", ""), "")


def main() -> int:
    running = True

    def sig_handler(signum, frame):
        nonlocal running
        logger.info("Received signal %d; initiating graceful shutdown...", signum)
        running = False

    signal.signal(signal.SIGTERM, sig_handler)
    signal.signal(signal.SIGINT, sig_handler)

    rabbit_host = os.environ.get("RABBITMQ_HOST", "rabbitmq")
    rabbit_user = os.environ.get("RABBITMQ_USER", "rabbit_identity")
    rabbit_pw = read_secret("RABBITMQ_PASSWORD_FILE", "/run/secrets/rabbit_identity_password")

    poll_interval = float(os.environ.get("PUBLISHER_POLL_INTERVAL_SECONDS", "1.0"))
    batch_size = int(os.environ.get("PUBLISHER_BATCH_SIZE", "20"))

    logger.info("Starting Identity Outbox Publisher (host=%s, user=%s)...", rabbit_host, rabbit_user)
    READY_FILE.touch()

    try:
        while running:
            db = None
            try:
                db = get_sessionmaker()()
                published = publish_pending_outbox_batches(
                    db=db,
                    batch_size=batch_size,
                    host=rabbit_host,
                    user=rabbit_user,
                    password=rabbit_pw,
                )
                if published == 0:
                    time.sleep(poll_interval)
            except Exception as loop_err:
                logger.error("Error in identity publisher loop: %s; sleeping before retry", loop_err)
                time.sleep(min(poll_interval * 2, 5.0))
            finally:
                if db is not None:
                    db.close()
    finally:
        if READY_FILE.exists():
            try:
                READY_FILE.unlink()
            except OSError:
                pass
        logger.info("Identity Outbox Publisher stopped cleanly.")

    return 0


if __name__ == "__main__":
    sys.exit(main())
