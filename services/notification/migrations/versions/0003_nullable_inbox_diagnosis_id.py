"""Make notification_inbox.diagnosis_id nullable for account-level events (ADR-0018)."""
from alembic import op
import sqlalchemy as sa

revision = "notification_0003"
down_revision = "notification_0002"
branch_labels = None
depends_on = None


def upgrade():
    op.alter_column(
        "notification_inbox",
        "diagnosis_id",
        existing_type=sa.Uuid(),
        nullable=True,
    )


def downgrade():
    op.execute(sa.text("DELETE FROM notification_inbox WHERE diagnosis_id IS NULL"))
    op.alter_column(
        "notification_inbox",
        "diagnosis_id",
        existing_type=sa.Uuid(),
        nullable=False,
    )
