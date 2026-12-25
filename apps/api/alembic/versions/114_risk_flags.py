"""Risk flags for the staff review queue (RAP-F-029).

Additive only: the new table `risk_flags`.

Revision ID: 114_risk_flags
Revises: 113_domain_verification

Rollback: `alembic downgrade 113_domain_verification` drops the table.
"""

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision = "114_risk_flags"
down_revision = "113_domain_verification"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "risk_flags",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("target_type", sa.String(10), nullable=False),
        sa.Column("target_id", sa.String(64), nullable=False),
        sa.Column("rule", sa.String(40), nullable=False),
        sa.Column("reason", sa.Text(), nullable=False),
        sa.Column("score", sa.Integer(), nullable=True),
        sa.Column("status", sa.String(12), nullable=False, server_default="OPEN"),
        sa.Column("note", sa.Text(), nullable=True),
        sa.Column(
            "reviewed_by_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("users.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.Column("resolved_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.create_index("ix_risk_flags_target_id", "risk_flags", ["target_id"])
    op.create_index("ix_risk_flags_status", "risk_flags", ["status"])
    # DATA-03: every public table has row level security (the API connects as the owner role).
    if op.get_bind().dialect.name == "postgresql":
        op.execute("ALTER TABLE risk_flags ENABLE ROW LEVEL SECURITY")


def downgrade() -> None:
    op.drop_index("ix_risk_flags_status", table_name="risk_flags")
    op.drop_index("ix_risk_flags_target_id", table_name="risk_flags")
    op.drop_table("risk_flags")
