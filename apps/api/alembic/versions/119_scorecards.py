"""Interview scorecards and team notes (RAP-F-052).

Additive only: two new tables, interview_scorecards and application_notes. Nothing existing changes.

Revision ID: 119_scorecards
Revises: 118_interview_meetings

Rollback: `alembic downgrade 118_interview_meetings` drops the two tables.
"""

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision = "119_scorecards"
down_revision = "118_interview_meetings"
branch_labels = None
depends_on = None


def _uuid_fk(name: str, target: str, ondelete: str, nullable: bool) -> sa.Column:
    return sa.Column(
        name,
        postgresql.UUID(as_uuid=True),
        sa.ForeignKey(target, ondelete=ondelete),
        nullable=nullable,
    )


def upgrade() -> None:
    op.create_table(
        "interview_scorecards",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        _uuid_fk("application_id", "job_applications.id", "CASCADE", False),
        _uuid_fk("meeting_id", "meetings.id", "CASCADE", False),
        _uuid_fk("author_id", "users.id", "SET NULL", True),
        sa.Column(
            "ratings", sa.JSON().with_variant(postgresql.JSONB(), "postgresql"), nullable=False
        ),
        sa.Column("recommendation", sa.String(12), nullable=True),
        sa.Column("notes", sa.Text(), nullable=True),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.UniqueConstraint("meeting_id", "author_id", name="uq_interview_scorecard_author"),
    )
    op.create_index(
        "ix_interview_scorecards_application_id", "interview_scorecards", ["application_id"]
    )
    op.create_index("ix_interview_scorecards_meeting_id", "interview_scorecards", ["meeting_id"])
    op.create_table(
        "application_notes",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        _uuid_fk("application_id", "job_applications.id", "CASCADE", False),
        _uuid_fk("author_id", "users.id", "SET NULL", True),
        sa.Column("body", sa.Text(), nullable=False),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
    )
    op.create_index("ix_application_notes_application_id", "application_notes", ["application_id"])
    # DATA-03: every public table has row level security (the API connects as the owner role).
    if op.get_bind().dialect.name == "postgresql":
        op.execute("ALTER TABLE interview_scorecards ENABLE ROW LEVEL SECURITY")
        op.execute("ALTER TABLE application_notes ENABLE ROW LEVEL SECURITY")


def downgrade() -> None:
    op.drop_index("ix_application_notes_application_id", table_name="application_notes")
    op.drop_table("application_notes")
    op.drop_index("ix_interview_scorecards_meeting_id", table_name="interview_scorecards")
    op.drop_index("ix_interview_scorecards_application_id", table_name="interview_scorecards")
    op.drop_table("interview_scorecards")
