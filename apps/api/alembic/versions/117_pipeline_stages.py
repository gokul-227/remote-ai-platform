"""Hiring pipeline stages with history (RAP-F-050).

Additive only: job_applications.stage, job_posts.stages (both nullable, no default) and the new table
application_stage_events. Existing applications get the stage their status maps to; their status is
not touched.

Revision ID: 117_pipeline_stages
Revises: 116_mock_interviews

Rollback: `alembic downgrade 116_mock_interviews` drops the table and the two columns.
"""

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision = "117_pipeline_stages"
down_revision = "116_mock_interviews"
branch_labels = None
depends_on = None

STAGE_OF_STATUS = {
    "SUBMITTED": "applied",
    "APPLIED": "applied",
    "INVITED": "applied",
    "REVIEWING": "screen",
    "SHORTLISTED": "interview",
    "ACCEPTED": "hired",
    "REJECTED": "rejected",
}


def upgrade() -> None:
    op.add_column("job_applications", sa.Column("stage", sa.String(24), nullable=True))
    op.add_column(
        "job_posts",
        sa.Column(
            "stages", sa.JSON().with_variant(postgresql.JSONB(), "postgresql"), nullable=True
        ),
    )
    op.create_table(
        "application_stage_events",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column(
            "application_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("job_applications.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "actor_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("users.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("from_stage", sa.String(24), nullable=True),
        sa.Column("to_stage", sa.String(24), nullable=False),
        sa.Column("note", sa.Text(), nullable=True),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
    )
    op.create_index(
        "ix_application_stage_events_application_id", "application_stage_events", ["application_id"]
    )
    cases = " ".join(f"WHEN '{s}' THEN '{st}'" for s, st in STAGE_OF_STATUS.items())
    op.execute(
        f"UPDATE job_applications SET stage = CASE upper(status) {cases} END "
        "WHERE stage IS NULL AND upper(status) IN ("
        + ", ".join(f"'{s}'" for s in STAGE_OF_STATUS)
        + ")"
    )
    # DATA-03: every public table has row level security (the API connects as the owner role).
    if op.get_bind().dialect.name == "postgresql":
        op.execute("ALTER TABLE application_stage_events ENABLE ROW LEVEL SECURITY")


def downgrade() -> None:
    op.drop_index(
        "ix_application_stage_events_application_id", table_name="application_stage_events"
    )
    op.drop_table("application_stage_events")
    op.drop_column("job_posts", "stages")
    op.drop_column("job_applications", "stage")
