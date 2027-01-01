"""Staff switches and thresholds for Slack owner notifications; known staff devices."""

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision = "131_slack_event_policies"
down_revision = "130_analytics_visitor_key"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "slack_event_policies",
        sa.Column("event", sa.String(60), primary_key=True),
        sa.Column("enabled", sa.Boolean(), nullable=True),
        sa.Column("threshold", sa.Integer(), nullable=True),
        sa.Column("reason", sa.String(500), nullable=False),
        sa.Column("updated_by", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
    )
    op.create_table(
        "staff_devices",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column(
            "user_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("fingerprint", sa.String(64), nullable=False),
        sa.Column("label", sa.String(60), nullable=False, server_default=""),
        sa.Column(
            "first_seen_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.UniqueConstraint("user_id", "fingerprint", name="uq_staff_devices_user_fp"),
    )
    op.create_index("ix_staff_devices_user_id", "staff_devices", ["user_id"])


def downgrade() -> None:
    op.drop_index("ix_staff_devices_user_id", table_name="staff_devices")
    op.drop_table("staff_devices")
    op.drop_table("slack_event_policies")
