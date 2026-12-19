"""Pinned channel messages and each member's saved messages.

Revision ID: 104_channel_pins_saved
Revises: 103_project_keys_points

Additive: two new tables, so the previous release keeps working on this schema.

Rollback: `alembic downgrade 103_project_keys_points` drops both tables (pins and saved marks
are lost; the messages themselves are untouched).
"""

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision = "104_channel_pins_saved"
down_revision = "103_project_keys_points"
branch_labels = None
depends_on = None

UUID = postgresql.UUID(as_uuid=True)


def upgrade() -> None:
    op.create_table(
        "channel_pins",
        sa.Column("message_id", UUID, sa.ForeignKey("channel_messages.id", ondelete="CASCADE"), primary_key=True),
        sa.Column("channel_id", UUID, sa.ForeignKey("channels.id", ondelete="CASCADE"), nullable=False),
        sa.Column("pinned_by_id", UUID, sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )
    op.create_index("ix_channel_pins_channel_id", "channel_pins", ["channel_id"])
    op.create_index("ix_channel_pins_pinned_by_id", "channel_pins", ["pinned_by_id"])
    op.create_table(
        "channel_saved_messages",
        sa.Column("user_id", UUID, sa.ForeignKey("users.id", ondelete="CASCADE"), primary_key=True),
        sa.Column("message_id", UUID, sa.ForeignKey("channel_messages.id", ondelete="CASCADE"), primary_key=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )
    op.create_index("ix_channel_saved_messages_message_id", "channel_saved_messages", ["message_id"])
    # Like every public table (DATA-03): no direct Data API access; the app's own role is unaffected.
    if op.get_bind().dialect.name == "postgresql":
        op.execute("ALTER TABLE channel_pins ENABLE ROW LEVEL SECURITY")
        op.execute("ALTER TABLE channel_saved_messages ENABLE ROW LEVEL SECURITY")


def downgrade() -> None:
    op.drop_table("channel_saved_messages")
    op.drop_table("channel_pins")
