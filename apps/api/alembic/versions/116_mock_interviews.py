"""Text mock interviews (RAP-F-043).

Additive only: the new tables `mock_interviews` and `mock_interview_turns`.

Revision ID: 116_mock_interviews
Revises: 115_job_scam_score

Rollback: `alembic downgrade 115_job_scam_score` drops the two tables.
"""

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision = "116_mock_interviews"
down_revision = "115_job_scam_score"
branch_labels = None
depends_on = None

JSONB = sa.JSON().with_variant(postgresql.JSONB(), "postgresql")


def upgrade() -> None:
    op.create_table(
        "mock_interviews",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column(
            "user_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "application_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("job_applications.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column(
            "job_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("job_posts.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("role", sa.String(255), nullable=False),
        sa.Column("question_count", sa.Integer(), nullable=False),
        sa.Column("status", sa.String(12), nullable=False, server_default="ACTIVE"),
        sa.Column("tokens_used", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("ai_calls", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("summary", JSONB, nullable=True),
        sa.Column("prompt_version", sa.String(32), nullable=False),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.Column("completed_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.create_index("ix_mock_interviews_user_id", "mock_interviews", ["user_id"])
    op.create_table(
        "mock_interview_turns",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column(
            "interview_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("mock_interviews.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "user_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("position", sa.Integer(), nullable=False),
        sa.Column("category", sa.String(12), nullable=False),
        sa.Column("question", sa.Text(), nullable=False),
        sa.Column("answer", sa.Text(), nullable=True),
        sa.Column("feedback", JSONB, nullable=True),
        sa.Column("answered_at", sa.DateTime(timezone=True), nullable=True),
        sa.UniqueConstraint("interview_id", "position", name="uq_mock_turn_position"),
    )
    op.create_index(
        "ix_mock_interview_turns_interview_id", "mock_interview_turns", ["interview_id"]
    )
    op.create_index("ix_mock_interview_turns_user_id", "mock_interview_turns", ["user_id"])
    # DATA-03: every public table has row level security (the API connects as the owner role).
    if op.get_bind().dialect.name == "postgresql":
        op.execute("ALTER TABLE mock_interviews ENABLE ROW LEVEL SECURITY")
        op.execute("ALTER TABLE mock_interview_turns ENABLE ROW LEVEL SECURITY")


def downgrade() -> None:
    op.drop_table("mock_interview_turns")
    op.drop_table("mock_interviews")
