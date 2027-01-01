"""Enable row level security on the Slack tables added by 131 and 132.

Revision ID: 133_slack_rls
Revises: 132_slack_connections
"""

from alembic import op

revision = "133_slack_rls"
down_revision = "132_slack_connections"
branch_labels = None
depends_on = None

TABLES = (
    "slack_event_policies",
    "staff_devices",
    "slack_connections",
    "slack_oauth_states",
    "slack_event_receipts",
)


def upgrade() -> None:
    # DATA-03: every public table has row level security. The API connects as the
    # owner role, so it keeps access; no policies expose these tables to Data API
    # roles (slack_connections holds encrypted organisation tokens and webhooks).
    if op.get_bind().dialect.name != "postgresql":
        return
    for table in TABLES:
        op.execute(f'ALTER TABLE "{table}" ENABLE ROW LEVEL SECURITY')


def downgrade() -> None:
    # Keep the protection when rolling application versions back (as in 096):
    # disabling RLS would expose organisation Slack tokens to any granted role.
    pass
