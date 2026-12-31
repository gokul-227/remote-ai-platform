"""Automatic candidate status emails (RAP-F-057).

Additive only: the table hiring_email_templates and the nullable column job_posts.status_emails
(no default: existing jobs keep sending, None means on).

Revision ID: 122_hiring_email_templates
Revises: 121_talent_pools

Rollback: `alembic downgrade 121_talent_pools` drops the table and the column.
"""

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision = "122_hiring_email_templates"
down_revision = "121_talent_pools"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("job_posts", sa.Column("status_emails", sa.Boolean(), nullable=True))
    op.create_table(
        "hiring_email_templates",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column(
            "company_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("company_profiles.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("event", sa.String(20), nullable=False),
        sa.Column("subject", sa.String(150), nullable=False),
        sa.Column("body", sa.Text(), nullable=False),
        sa.Column("enabled", sa.Boolean(), server_default=sa.true(), nullable=False),
        sa.Column(
            "updated_by",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("users.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.UniqueConstraint("company_id", "event", name="uq_hiring_email_event"),
    )
    op.create_index(
        "ix_hiring_email_templates_company_id", "hiring_email_templates", ["company_id"]
    )
    # DATA-03: every public table has row level security (the API connects as the owner role).
    if op.get_bind().dialect.name == "postgresql":
        op.execute("ALTER TABLE hiring_email_templates ENABLE ROW LEVEL SECURITY")


def downgrade() -> None:
    op.drop_index("ix_hiring_email_templates_company_id", table_name="hiring_email_templates")
    op.drop_table("hiring_email_templates")
    op.drop_column("job_posts", "status_emails")
