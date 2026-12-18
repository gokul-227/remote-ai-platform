"""Line comments on GitHub pull requests, kept in Remote AI.

Revision ID: 102_github_review_comments
Revises: 101_member_listing

Rollback: `alembic downgrade 101_member_listing` drops the table and its comments.
"""

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision = "102_github_review_comments"
down_revision = "101_member_listing"
branch_labels = None
depends_on = None


def upgrade() -> None:
    # Additive: a new table only.
    op.create_table(
        "github_review_comments",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("repo", sa.String(200), nullable=False),
        sa.Column("number", sa.Integer(), nullable=False),
        sa.Column("path", sa.String(500), nullable=False),
        sa.Column("line", sa.Integer(), nullable=False),
        sa.Column("side", sa.String(3), nullable=False, server_default="new"),
        sa.Column("body", sa.Text(), nullable=False),
        sa.Column("public", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("author_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )
    op.create_index("ix_github_review_comments_author_id", "github_review_comments", ["author_id"])
    op.create_index("ix_github_review_comments_pull", "github_review_comments", ["repo", "number"])
    # Like every public table (DATA-03): no direct Data API access; the app's own role is unaffected.
    if op.get_bind().dialect.name == "postgresql":
        op.execute("ALTER TABLE github_review_comments ENABLE ROW LEVEL SECURITY")


def downgrade() -> None:
    op.drop_table("github_review_comments")
