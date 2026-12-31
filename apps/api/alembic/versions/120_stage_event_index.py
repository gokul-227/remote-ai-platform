"""Index for recruitment analytics (RAP-F-055).

Additive only: an index on application_stage_events (application_id, to_stage, created_at), which the
analytics read to find each application's first move into a stage.

Revision ID: 120_stage_event_index
Revises: 119_scorecards

Rollback: `alembic downgrade 119_scorecards` drops the index.
"""

from alembic import op

revision = "120_stage_event_index"
down_revision = "119_scorecards"
branch_labels = None
depends_on = None

NAME = "ix_application_stage_events_app_stage_at"


def upgrade() -> None:
    op.create_index(NAME, "application_stage_events", ["application_id", "to_stage", "created_at"])


def downgrade() -> None:
    op.drop_index(NAME, table_name="application_stage_events")
