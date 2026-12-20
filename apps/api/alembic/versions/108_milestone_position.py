"""Contract milestones keep the order they were agreed in."""

import sqlalchemy as sa

from alembic import op

revision = "108_milestone_position"
down_revision = "107_personal_workspace"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "contract_milestones",
        sa.Column("position", sa.Integer(), nullable=False, server_default="0"),
    )


def downgrade() -> None:
    op.drop_column("contract_milestones", "position")
