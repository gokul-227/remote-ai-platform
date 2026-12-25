"""Company domain verification (RAP-F-047).

Additive only: `company_profiles.verified_domain` and `.domain_verified_at` (nullable), the new table
`company_domain_checks`, and `email_outbox.to_address` (nullable; NULL keeps sending to the account).

Revision ID: 113_domain_verification
Revises: 112_follow_up_reminders

Rollback: `alembic downgrade 112_follow_up_reminders` drops only what this added.
"""

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision = "113_domain_verification"
down_revision = "112_follow_up_reminders"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("company_profiles", sa.Column("verified_domain", sa.String(253), nullable=True))
    op.add_column(
        "company_profiles",
        sa.Column("domain_verified_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.add_column("email_outbox", sa.Column("to_address", sa.String(320), nullable=True))
    op.create_table(
        "company_domain_checks",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column(
            "company_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("company_profiles.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "created_by",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("users.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("domain", sa.String(253), nullable=False),
        sa.Column("method", sa.String(10), nullable=False),
        sa.Column("dns_value", sa.String(100), nullable=True),
        sa.Column("email", sa.String(320), nullable=True),
        sa.Column("token_hash", sa.String(64), nullable=True),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("used_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
    )
    op.create_index("ix_company_domain_checks_company_id", "company_domain_checks", ["company_id"])
    op.create_index("ix_company_domain_checks_token_hash", "company_domain_checks", ["token_hash"])
    # DATA-03: every public table has row level security (the API connects as the owner role).
    if op.get_bind().dialect.name == "postgresql":
        op.execute("ALTER TABLE company_domain_checks ENABLE ROW LEVEL SECURITY")


def downgrade() -> None:
    op.drop_index("ix_company_domain_checks_token_hash", table_name="company_domain_checks")
    op.drop_index("ix_company_domain_checks_company_id", table_name="company_domain_checks")
    op.drop_table("company_domain_checks")
    op.drop_column("email_outbox", "to_address")
    op.drop_column("company_profiles", "domain_verified_at")
    op.drop_column("company_profiles", "verified_domain")
