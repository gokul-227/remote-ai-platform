"""Post images: posts.image_file_id (nullable), an uploaded file shown on a PUBLIC post.

Revision ID: 092_post_images
Revises: 091_company_follows
"""

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision = "092_post_images"
down_revision = "091_company_follows"
branch_labels = None
depends_on = None


def upgrade() -> None:
    # Additive and nullable: existing posts are untouched. The posts table
    # already has row level security enabled; adding a column keeps it.
    op.add_column(
        "posts",
        sa.Column(
            "image_file_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("file_nodes.id", ondelete="SET NULL", name="fk_posts_image_file_id"),
            nullable=True,
        ),
    )
    op.create_index("ix_posts_image_file_id", "posts", ["image_file_id"])


def downgrade() -> None:
    op.drop_index("ix_posts_image_file_id", table_name="posts")
    with op.batch_alter_table("posts") as batch:
        batch.drop_column("image_file_id")
