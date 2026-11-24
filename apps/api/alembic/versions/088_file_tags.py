"""Private per-owner file colour tags.

Revision ID: 088_file_tags
Revises: 087_planning_tools
"""

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision = "088_file_tags"
down_revision = "087_planning_tools"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "file_node_tags",
        sa.Column(
            "node_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("file_nodes.id", ondelete="CASCADE"),
            primary_key=True,
        ),
        sa.Column("name", sa.String(40), primary_key=True),
        sa.Column("color", sa.String(16), nullable=False),
    )
    if op.get_bind().dialect.name == "postgresql":
        op.execute("ALTER TABLE file_node_tags ENABLE ROW LEVEL SECURITY")


def downgrade() -> None:
    op.drop_table("file_node_tags")
