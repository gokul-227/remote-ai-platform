"""Company page follows: company_follows (user_id, company_id), one row per pair.

Revision ID: 091_company_follows
Revises: 090_browser_library
"""

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision = "091_company_follows"
down_revision = "090_browser_library"
branch_labels = None
depends_on = None

_UUID = postgresql.UUID(as_uuid=True)


def upgrade() -> None:
    # Additive: a new table only; nothing existing changes.
    op.create_table(
        "company_follows",
        sa.Column("id", _UUID, primary_key=True),
        sa.Column("user_id", _UUID, sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column(
            "company_id",
            _UUID,
            sa.ForeignKey("company_profiles.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.UniqueConstraint("user_id", "company_id", name="uq_company_follows_user_company"),
    )
    op.create_index("ix_company_follows_user_id", "company_follows", ["user_id"])
    op.create_index("ix_company_follows_company_id", "company_follows", ["company_id"])
    if op.get_bind().dialect.name == "postgresql":
        op.execute("ALTER TABLE company_follows ENABLE ROW LEVEL SECURITY")  # DATA-03


def downgrade() -> None:
    op.drop_table("company_follows")
