"""Private calendar feeds (RAP-F-088).

Additive only: the table calendar_feeds (one per member; only a hash of the token is stored).

Revision ID: 124_calendar_feeds
Revises: 123_application_forms

Rollback: `alembic downgrade 123_application_forms` drops the table (every feed link stops working).
"""

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision = "124_calendar_feeds"
down_revision = "123_application_forms"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "calendar_feeds",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column(
            "user_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            nullable=False,
            unique=True,
        ),
        sa.Column("token_hash", sa.String(64), nullable=False, unique=True),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.Column("last_used_at", sa.DateTime(timezone=True), nullable=True),
    )
    # DATA-03: every public table has row level security (the API connects as the owner role).
    if op.get_bind().dialect.name == "postgresql":
        op.execute("ALTER TABLE calendar_feeds ENABLE ROW LEVEL SECURITY")


def downgrade() -> None:
    op.drop_table("calendar_feeds")
