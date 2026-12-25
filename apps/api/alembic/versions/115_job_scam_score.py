"""Job scam score (RAP-F-046).

Additive only: three nullable columns on job_posts (no default, so PostgreSQL adds them without
rewriting the table): risk_score, risk_reasons, risk_status.

Revision ID: 115_job_scam_score
Revises: 114_risk_flags

Rollback: `alembic downgrade 114_risk_flags` drops the three columns.
"""

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision = "115_job_scam_score"
down_revision = "114_risk_flags"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("job_posts", sa.Column("risk_score", sa.SmallInteger(), nullable=True))
    op.add_column(
        "job_posts",
        sa.Column(
            "risk_reasons",
            sa.JSON().with_variant(postgresql.JSONB(), "postgresql"),
            nullable=True,
        ),
    )
    op.add_column("job_posts", sa.Column("risk_status", sa.String(10), nullable=True))


def downgrade() -> None:
    op.drop_column("job_posts", "risk_status")
    op.drop_column("job_posts", "risk_reasons")
    op.drop_column("job_posts", "risk_score")
