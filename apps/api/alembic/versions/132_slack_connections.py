"""Customer Slack app: organisation connections, one-time OAuth states, event receipts."""

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision = "132_slack_connections"
down_revision = "131_slack_event_policies"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "slack_connections",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column(
            "company_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("company_profiles.id", ondelete="CASCADE"),
            nullable=False,
            unique=True,
        ),
        sa.Column("team_id", sa.String(32), nullable=False),
        sa.Column("team_name", sa.String(120), nullable=False, server_default=""),
        sa.Column("channel_id", sa.String(32), nullable=False, server_default=""),
        sa.Column("channel_name", sa.String(120), nullable=False, server_default=""),
        sa.Column("scopes", sa.String(300), nullable=False, server_default=""),
        sa.Column("token_encrypted", sa.Text(), nullable=True),
        sa.Column("webhook_encrypted", sa.Text(), nullable=True),
        sa.Column("status", sa.String(16), nullable=False, server_default="active"),
        sa.Column("kinds", sa.JSON(), nullable=False, server_default=sa.text("'{}'")),
        sa.Column(
            "installed_by_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("users.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.Column("revoked_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("last_delivery_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("last_error", sa.String(120), nullable=True),
    )
    op.create_index("ix_slack_connections_team_id", "slack_connections", ["team_id"])
    op.create_index("ix_slack_connections_status", "slack_connections", ["status"])
    op.create_table(
        "slack_oauth_states",
        sa.Column("state_hash", sa.String(64), primary_key=True),
        sa.Column(
            "company_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("company_profiles.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "user_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_slack_oauth_states_user_id", "slack_oauth_states", ["user_id"])
    op.create_table(
        "slack_event_receipts",
        sa.Column("event_id", sa.String(64), primary_key=True),
        sa.Column("team_id", sa.String(32), nullable=False, server_default=""),
        sa.Column(
            "received_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
    )
    op.create_index("ix_slack_event_receipts_received_at", "slack_event_receipts", ["received_at"])


def downgrade() -> None:
    op.drop_table("slack_event_receipts")
    op.drop_table("slack_oauth_states")
    op.drop_table("slack_connections")
