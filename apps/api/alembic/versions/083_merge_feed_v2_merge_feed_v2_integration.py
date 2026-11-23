"""merge feed v2 integration

Revision ID: 083_merge_feed_v2
Revises: 082_merge_jobs_monetize, 081_feed_v2
Create Date: 2026-11-23 19:11:26.546346

"""

from collections.abc import Sequence

# revision identifiers, used by Alembic.
revision: str = "083_merge_feed_v2"
down_revision: tuple[str, str] = ("082_merge_jobs_monetize", "081_feed_v2")
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    pass


def downgrade() -> None:
    pass
