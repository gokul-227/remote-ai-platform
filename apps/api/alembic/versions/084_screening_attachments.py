"""Screening questions on jobs; answers and attachments on applications.

Revision ID: 084_screening_attachments
Revises: 083_merge_feed_v2
"""

import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import JSONB

from alembic import op

revision = "084_screening_attachments"
down_revision = "083_merge_feed_v2"
branch_labels = None
depends_on = None


def _json() -> sa.types.TypeEngine:
    return sa.JSON().with_variant(JSONB(), "postgresql")


def upgrade() -> None:
    op.add_column(
        "job_posts", sa.Column("screening_questions", _json(), nullable=False, server_default="[]")
    )
    op.add_column(
        "job_applications", sa.Column("answers", _json(), nullable=False, server_default="[]")
    )
    op.add_column(
        "job_applications",
        sa.Column("attachment_ids", _json(), nullable=False, server_default="[]"),
    )


def downgrade() -> None:
    op.drop_column("job_applications", "attachment_ids")
    op.drop_column("job_applications", "answers")
    op.drop_column("job_posts", "screening_questions")
