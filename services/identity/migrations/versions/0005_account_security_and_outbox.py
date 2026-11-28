"""Add users.deleted_at and identity_outbox table for account security and deletion (ADR-0018)."""
from alembic import op
import sqlalchemy as sa

revision = "identity_0005"
down_revision = "identity_0004"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("users", sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True))

    op.create_table(
        "identity_outbox",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("event_id", sa.Uuid(), nullable=False, unique=True),
        sa.Column("event_type", sa.String(64), nullable=False),
        sa.Column("schema_version", sa.Integer(), nullable=False, server_default="1"),
        sa.Column("routing_key", sa.String(128), nullable=False),
        sa.Column("envelope", sa.JSON(), nullable=False),
        sa.Column("user_id", sa.Uuid(), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("available_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("sent_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("claim_token", sa.Uuid(), nullable=True),
        sa.Column("claim_expires_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.create_index(
        "ix_identity_outbox_publishable",
        "identity_outbox",
        ["sent_at", "available_at", "claim_expires_at"],
    )
    op.create_index("ix_identity_outbox_user_id", "identity_outbox", ["user_id"])


def downgrade():
    op.drop_index("ix_identity_outbox_user_id", table_name="identity_outbox")
    op.drop_index("ix_identity_outbox_publishable", table_name="identity_outbox")
    op.drop_table("identity_outbox")
    op.drop_column("users", "deleted_at")
