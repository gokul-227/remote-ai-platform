"""Index notifications by age for the nightly retention clean-up."""

from alembic import op

revision = "116_retention_indexes"
down_revision = "115_profile_private_default"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_index("ix_notifications_created_at", "notifications", ["created_at"])


def downgrade() -> None:
    op.drop_index("ix_notifications_created_at", table_name="notifications")
