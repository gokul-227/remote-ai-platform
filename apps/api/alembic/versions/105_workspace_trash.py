"""Keep task tombstones and distinguish recoverable documents from prior deletions."""

import sqlalchemy as sa

from alembic import op

revision = "105_workspace_trash"
down_revision = "104_channel_pins_saved"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("project_tasks", sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True))
    op.add_column("documents", sa.Column("trashed_at", sa.DateTime(timezone=True), nullable=True))


def downgrade() -> None:
    op.drop_column("documents", "trashed_at")
    op.drop_column("project_tasks", "deleted_at")
