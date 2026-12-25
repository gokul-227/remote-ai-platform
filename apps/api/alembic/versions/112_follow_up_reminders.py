"""Application follow-up reminders (RAP-F-033).

Additive only: `job_applications.reminded_at` (nullable: when the member was reminded to follow up)
and `notification_preferences.follow_up_days` (nullable: NULL means the default, 0 means never).

Revision ID: 112_follow_up_reminders
Revises: 111_match_alerts

Rollback: `alembic downgrade 111_match_alerts` drops only the two new columns.
"""

import sqlalchemy as sa

from alembic import op

revision = "112_follow_up_reminders"
down_revision = "111_match_alerts"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "job_applications", sa.Column("reminded_at", sa.DateTime(timezone=True), nullable=True)
    )
    op.add_column(
        "notification_preferences", sa.Column("follow_up_days", sa.Integer(), nullable=True)
    )


def downgrade() -> None:
    op.drop_column("notification_preferences", "follow_up_days")
    op.drop_column("job_applications", "reminded_at")
