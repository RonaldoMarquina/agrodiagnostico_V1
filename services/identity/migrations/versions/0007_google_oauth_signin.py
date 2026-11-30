"""Add users.google_sub and users.auth_provider for hybrid Google OIDC sign-in (ADR-0021)."""
from alembic import op
import sqlalchemy as sa

revision = "identity_0007"
down_revision = "identity_0006"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("users", sa.Column("google_sub", sa.String(255), nullable=True))
    op.add_column(
        "users",
        sa.Column(
            "auth_provider",
            sa.String(20),
            nullable=False,
            server_default="LOCAL",
        ),
    )
    op.create_index(
        "uq_users_google_sub_not_null",
        "users",
        ["google_sub"],
        unique=True,
        postgresql_where=sa.text("google_sub IS NOT NULL"),
        sqlite_where=sa.text("google_sub IS NOT NULL"),
    )


def downgrade():
    op.drop_index("uq_users_google_sub_not_null", table_name="users")
    op.drop_column("users", "auth_provider")
    op.drop_column("users", "google_sub")
