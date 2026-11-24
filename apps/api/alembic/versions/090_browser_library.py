"""In-app browser library: per-member bookmarks, private history and downloads.

Revision ID: 090_browser_library
Revises: 089_company_posts
"""

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision = "090_browser_library"
down_revision = "089_company_posts"
branch_labels = None
depends_on = None

_UUID = postgresql.UUID(as_uuid=True)


def _user_fk() -> sa.Column:
    return sa.Column(
        "user_id", _UUID, sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )


def _now(name: str) -> sa.Column:
    return sa.Column(name, sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False)


def upgrade() -> None:
    op.create_table(
        "browser_bookmarks",
        sa.Column("id", _UUID, primary_key=True),
        _user_fk(),
        sa.Column("title", sa.String(300), nullable=False),
        sa.Column("url", sa.Text(), nullable=False),
        sa.Column("folder", sa.String(80), nullable=True),
        _now("created_at"),
    )
    op.create_index("ix_browser_bookmarks_user_id", "browser_bookmarks", ["user_id"])
    op.create_table(
        "browser_history",
        sa.Column("id", _UUID, primary_key=True),
        _user_fk(),
        sa.Column("url", sa.Text(), nullable=False),
        sa.Column("title", sa.String(300), nullable=True),
        _now("visited_at"),
    )
    op.create_index("ix_browser_history_user_visited", "browser_history", ["user_id", "visited_at"])
    op.create_table(
        "browser_downloads",
        sa.Column("id", _UUID, primary_key=True),
        _user_fk(),
        sa.Column(
            "file_id",
            _UUID,
            sa.ForeignKey("file_nodes.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("source_url", sa.Text(), nullable=True),
        _now("created_at"),
        sa.UniqueConstraint("user_id", "file_id", name="uq_browser_downloads_user_file"),
    )
    op.create_index("ix_browser_downloads_user_id", "browser_downloads", ["user_id"])
    if op.get_bind().dialect.name == "postgresql":
        for table in ("browser_bookmarks", "browser_history", "browser_downloads"):
            op.execute(f"ALTER TABLE {table} ENABLE ROW LEVEL SECURITY")  # DATA-03


def downgrade() -> None:
    op.drop_table("browser_downloads")
    op.drop_table("browser_history")
    op.drop_table("browser_bookmarks")
