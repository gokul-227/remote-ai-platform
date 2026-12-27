"""Reusable application forms (RAP-F-058).

Additive only: the table application_forms. Screening question types live in the existing
job_posts.screening_questions JSON (new keys, old rows read as text questions).

Revision ID: 123_application_forms
Revises: 122_hiring_email_templates

Rollback: `alembic downgrade 122_hiring_email_templates` drops the table.
"""

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision = "123_application_forms"
down_revision = "122_hiring_email_templates"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "application_forms",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column(
            "company_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("company_profiles.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("name", sa.String(80), nullable=False),
        sa.Column(
            "questions", sa.JSON().with_variant(postgresql.JSONB(), "postgresql"), nullable=False
        ),
        sa.Column(
            "updated_by",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("users.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.UniqueConstraint("company_id", "name", name="uq_application_form_name"),
    )
    op.create_index("ix_application_forms_company_id", "application_forms", ["company_id"])
    # DATA-03: every public table has row level security (the API connects as the owner role).
    if op.get_bind().dialect.name == "postgresql":
        op.execute("ALTER TABLE application_forms ENABLE ROW LEVEL SECURITY")


def downgrade() -> None:
    op.drop_index("ix_application_forms_company_id", table_name="application_forms")
    op.drop_table("application_forms")
