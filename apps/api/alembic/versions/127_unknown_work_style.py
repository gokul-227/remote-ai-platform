"""Allow missing source work style."""

import sqlalchemy as sa

from alembic import op

revision = "127_unknown_work_style"
down_revision = "126_retention_indexes"


def upgrade() -> None:
    op.alter_column("job_posts", "is_remote", existing_type=sa.Boolean(), nullable=True)


def downgrade() -> None:
    op.execute("UPDATE job_posts SET is_remote = false WHERE is_remote IS NULL")
    op.alter_column("job_posts", "is_remote", existing_type=sa.Boolean(), nullable=False)
