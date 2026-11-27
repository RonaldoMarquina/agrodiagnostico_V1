"""Add optional unique E.164 phone_number and phone_verified_at to identity users (ADR-0017)."""
from alembic import op
import sqlalchemy as sa

revision = "identity_0004"
down_revision = "identity_0003"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("users", sa.Column("phone_number", sa.String(20), nullable=True))
    op.add_column("users", sa.Column("phone_verified_at", sa.DateTime(timezone=True), nullable=True))
    op.create_index(
        "uq_users_phone_number_not_null",
        "users",
        ["phone_number"],
        unique=True,
        postgresql_where=sa.text("phone_number IS NOT NULL"),
        sqlite_where=sa.text("phone_number IS NOT NULL"),
    )


def downgrade():
    op.drop_index("uq_users_phone_number_not_null", table_name="users")
    op.drop_column("users", "phone_verified_at")
    op.drop_column("users", "phone_number")
