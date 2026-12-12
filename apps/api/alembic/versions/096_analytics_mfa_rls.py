"""Enable RLS on the member analytics and MFA tables added by 094 and 095.

Revision ID: 096_analytics_mfa_rls
Revises: 095_user_mfa
"""

from alembic import op

revision = "096_analytics_mfa_rls"
down_revision = "095_user_mfa"
branch_labels = None
depends_on = None

TABLES = ("content_views", "user_mfa", "mfa_sessions")


def upgrade() -> None:
    # Deny direct Data API access; application connections retain their existing
    # owner/service-role permissions. No policies exposing these tables to members.
    for table in TABLES:
        op.execute(f'ALTER TABLE "{table}" ENABLE ROW LEVEL SECURITY')


def downgrade() -> None:
    # Keep the protection when rolling application versions back. Disabling RLS
    # would expose browsing and MFA data to any granted Data API role.
    pass
