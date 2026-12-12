"""Member analytics: deduplicated daily views of profiles, jobs and posts.

Revision ID: 094_content_views
Revises: 093_doc_share_links
"""

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision = "094_content_views"
down_revision = "093_doc_share_links"
branch_labels = None
depends_on = None


def upgrade() -> None:
    # Additive: one new table; nothing existing changes.
    op.create_table(
        "content_views",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("kind", sa.String(10), nullable=False),
        sa.Column("target_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column(
            "viewer_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("users.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("viewer_key", sa.String(64), nullable=False),
        sa.Column("day", sa.Date(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.UniqueConstraint("kind", "target_id", "viewer_key", "day", name="uq_content_view_daily"),
    )
    op.create_index("ix_content_views_target_id", "content_views", ["target_id"])
    op.create_index("ix_content_views_viewer_id", "content_views", ["viewer_id"])
    op.create_index("ix_content_views_day", "content_views", ["day"])


def downgrade() -> None:
    op.drop_table("content_views")
