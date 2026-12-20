"""Personal workspaces: a member's private boards without a public organization page."""

import sqlalchemy as sa

from alembic import op

revision = "107_personal_workspace"
down_revision = "106_member_referrals"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "company_profiles",
        sa.Column("is_personal", sa.Boolean(), nullable=False, server_default=sa.false()),
    )


def downgrade() -> None:
    op.drop_column("company_profiles", "is_personal")
