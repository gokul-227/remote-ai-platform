"""Recurring series, channel huddles, file recording library and canvas links.

Revision ID: 086_collaboration_tools
Revises: 085_events
"""

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision = "086_collaboration_tools"
down_revision = "085_events"
branch_labels = None
depends_on = None

UUID = postgresql.UUID(as_uuid=True)


def upgrade() -> None:
    op.add_column("meetings", sa.Column("series_id", UUID, nullable=True))
    op.add_column("meetings", sa.Column("recurrence", sa.String(10), nullable=True))
    op.add_column("meetings", sa.Column("recurrence_timezone", sa.String(64), nullable=True))
    op.add_column("meetings", sa.Column("channel_id", UUID, sa.ForeignKey("channels.id", ondelete="CASCADE"), nullable=True))
    op.add_column("meetings", sa.Column("audio_only", sa.Boolean(), nullable=False, server_default=sa.false()))
    op.create_index("ix_meetings_series_id", "meetings", ["series_id"])
    op.create_index("ix_meetings_channel_id", "meetings", ["channel_id"])
    op.create_table(
        "meeting_recordings",
        sa.Column("id", UUID, primary_key=True),
        sa.Column("meeting_id", UUID, sa.ForeignKey("meetings.id", ondelete="CASCADE"), nullable=False),
        sa.Column("file_id", UUID, sa.ForeignKey("file_nodes.id", ondelete="CASCADE"), nullable=False),
        sa.Column("title", sa.String(255), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.UniqueConstraint("meeting_id", "file_id", name="uq_meeting_recording_file"),
    )
    op.create_index("ix_meeting_recordings_meeting_id", "meeting_recordings", ["meeting_id"])
    op.create_table(
        "channel_canvases",
        sa.Column("channel_id", UUID, sa.ForeignKey("channels.id", ondelete="CASCADE"), primary_key=True),
        sa.Column("document_id", UUID, sa.ForeignKey("documents.id", ondelete="CASCADE"), nullable=False, unique=True),
    )

    if op.get_bind().dialect.name == "postgresql":
        op.execute("ALTER TABLE channel_canvases ENABLE ROW LEVEL SECURITY")
        op.execute("ALTER TABLE meeting_recordings ENABLE ROW LEVEL SECURITY")


def downgrade() -> None:
    op.drop_table("channel_canvases")
    op.drop_index("ix_meeting_recordings_meeting_id", table_name="meeting_recordings")
    op.drop_table("meeting_recordings")
    op.drop_index("ix_meetings_channel_id", table_name="meetings")
    op.drop_index("ix_meetings_series_id", table_name="meetings")
    for column in ("audio_only", "channel_id", "recurrence_timezone", "recurrence", "series_id"):
        op.drop_column("meetings", column)
