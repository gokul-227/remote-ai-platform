"""Member list setting: users.listed_in_directory.

Signed-in members see each other in "People you may know" and the member list from
sign-up on. This column lets a member opt out, with or without a professional profile.

Revision ID: 101_member_listing
Revises: 100_four_plans

Rollback: `alembic downgrade 100_four_plans` drops the column (and members' choices).
"""

import sqlalchemy as sa

from alembic import op

revision = "101_member_listing"
down_revision = "100_four_plans"
branch_labels = None
depends_on = None


def upgrade() -> None:
    # Additive. A constant default does not rewrite the table (PostgreSQL 11+).
    op.add_column(
        "users",
        sa.Column("listed_in_directory", sa.Boolean(), nullable=False, server_default=sa.true()),
    )


def downgrade() -> None:
    op.drop_column("users", "listed_in_directory")
