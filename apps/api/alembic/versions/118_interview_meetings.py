"""Interviews linked to applications (RAP-F-051).

Additive only: the nullable column meetings.application_id (with an index).

Revision ID: 118_interview_meetings
Revises: 117_pipeline_stages

Rollback: `alembic downgrade 117_pipeline_stages` drops the column.
"""

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision = "118_interview_meetings"
down_revision = "117_pipeline_stages"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "meetings",
        sa.Column(
            "application_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("job_applications.id", ondelete="SET NULL"),
            nullable=True,
        ),
    )
    op.create_index("ix_meetings_application_id", "meetings", ["application_id"])


def downgrade() -> None:
    op.drop_index("ix_meetings_application_id", table_name="meetings")
    op.drop_column("meetings", "application_id")
