"""Résumé parsing on the worker (A-07): per-profile parse status and upload token.

`resume_parse_status` is processing | parsed | failed | no_text | quota_exceeded (null before
any upload). `resume_parse_token` identifies the upload a worker run belongs to: a run writes
its result only while the token still matches, so a slower parse of an older upload never
overwrites a newer one. `resume_parse_started_at` lets the API report a run that never
finished as failed.

Revision ID: 099_resume_parse_job
Revises: 098_five_plans

Rollback: `alembic downgrade 098_five_plans` drops the three columns. Parsed drafts
(`parsed_resume_data`) are untouched; uploads after the rollback parse inline again only
if the code is rolled back too.
"""

import sqlalchemy as sa

from alembic import op

revision = "099_resume_parse_job"
down_revision = "098_five_plans"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("engineer_profiles", sa.Column("resume_parse_status", sa.String(20), nullable=True))
    op.add_column("engineer_profiles", sa.Column("resume_parse_token", sa.String(32), nullable=True))
    op.add_column(
        "engineer_profiles", sa.Column("resume_parse_started_at", sa.DateTime(timezone=True), nullable=True)
    )


def downgrade() -> None:
    op.drop_column("engineer_profiles", "resume_parse_started_at")
    op.drop_column("engineer_profiles", "resume_parse_token")
    op.drop_column("engineer_profiles", "resume_parse_status")
