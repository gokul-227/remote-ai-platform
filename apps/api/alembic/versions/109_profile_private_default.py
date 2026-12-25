"""New professional profiles start private (owner decision OD-7, 2026-12-25).

Only the column default changes: existing profiles keep the visibility their
members chose.
"""

import sqlalchemy as sa

from alembic import op

revision = "109_profile_private_default"
down_revision = "108_milestone_position"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.alter_column(
        "engineer_profiles", "is_public", existing_type=sa.Boolean(), server_default=sa.false()
    )


def downgrade() -> None:
    op.alter_column(
        "engineer_profiles", "is_public", existing_type=sa.Boolean(), server_default=sa.true()
    )
