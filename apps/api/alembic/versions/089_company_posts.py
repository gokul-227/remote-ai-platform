"""Company page posts: posts.company_id (nullable; set when published as an organisation).

Revision ID: 089_company_posts
Revises: 088_file_tags
"""

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision = "089_company_posts"
down_revision = "088_file_tags"
branch_labels = None
depends_on = None


def upgrade() -> None:
    # Additive and nullable: existing member posts are untouched. The posts
    # table already has row level security enabled; adding a column keeps it.
    op.add_column(
        "posts",
        sa.Column(
            "company_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("company_profiles.id", ondelete="CASCADE", name="fk_posts_company_id"),
            nullable=True,
        ),
    )
    op.create_index("ix_posts_company_id", "posts", ["company_id"])


def downgrade() -> None:
    op.drop_index("ix_posts_company_id", table_name="posts")
    with op.batch_alter_table("posts") as batch:
        batch.drop_column("company_id")
