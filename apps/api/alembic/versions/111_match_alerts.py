"""Match alerts: a saved search can alert on new jobs above a match score (RAP-F-032).

Additive only: `saved_job_searches.kind` (nullable; 'filters' for every existing row, through the
server default; 'matches' for a member's match alert; NULL is read as 'filters') and
`saved_job_searches.min_score` (nullable).

Revision ID: 111_match_alerts
Revises: 110_money_cents

Rollback: `alembic downgrade 110_money_cents` drops only the two new columns.
"""

import sqlalchemy as sa

from alembic import op

revision = "111_match_alerts"
down_revision = "110_money_cents"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "saved_job_searches",
        sa.Column("kind", sa.String(10), nullable=True, server_default="filters"),
    )
    op.add_column("saved_job_searches", sa.Column("min_score", sa.Integer(), nullable=True))


def downgrade() -> None:
    op.drop_column("saved_job_searches", "min_score")
    op.drop_column("saved_job_searches", "kind")
