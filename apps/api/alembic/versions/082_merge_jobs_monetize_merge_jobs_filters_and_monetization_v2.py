"""merge jobs filters and monetization v2

Revision ID: 082_merge_jobs_monetize
Revises: 081_job_filters_v2, 081_monetize_v2
Create Date: 2026-11-23 19:02:25.343520

"""

from collections.abc import Sequence

# revision identifiers, used by Alembic.
revision: str = "082_merge_jobs_monetize"
down_revision: tuple[str, str] = ("081_job_filters_v2", "081_monetize_v2")
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    pass


def downgrade() -> None:
    pass
