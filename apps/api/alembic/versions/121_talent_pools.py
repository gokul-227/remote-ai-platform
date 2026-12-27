"""Talent pools and tags (RAP-F-056).

Additive only: two new tables, talent_pools and talent_pool_members. Nothing existing changes.

Revision ID: 121_talent_pools
Revises: 120_stage_event_index

Rollback: `alembic downgrade 120_stage_event_index` drops the two tables.
"""

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision = "121_talent_pools"
down_revision = "120_stage_event_index"
branch_labels = None
depends_on = None


def _fk(name: str, target: str, ondelete: str, nullable: bool) -> sa.Column:
    return sa.Column(
        name,
        postgresql.UUID(as_uuid=True),
        sa.ForeignKey(target, ondelete=ondelete),
        nullable=nullable,
    )


def _created() -> sa.Column:
    return sa.Column(
        "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
    )


def upgrade() -> None:
    op.create_table(
        "talent_pools",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        _fk("company_id", "company_profiles.id", "CASCADE", False),
        sa.Column("name", sa.String(80), nullable=False),
        _fk("created_by", "users.id", "SET NULL", True),
        _created(),
        sa.UniqueConstraint("company_id", "name", name="uq_talent_pool_name"),
    )
    op.create_index("ix_talent_pools_company_id", "talent_pools", ["company_id"])
    op.create_table(
        "talent_pool_members",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        _fk("pool_id", "talent_pools.id", "CASCADE", False),
        _fk("user_id", "users.id", "CASCADE", False),
        _fk("added_by", "users.id", "SET NULL", True),
        sa.Column("tags", sa.JSON().with_variant(postgresql.JSONB(), "postgresql"), nullable=False),
        _created(),
        sa.UniqueConstraint("pool_id", "user_id", name="uq_talent_pool_member"),
    )
    op.create_index("ix_talent_pool_members_pool_id", "talent_pool_members", ["pool_id"])
    op.create_index("ix_talent_pool_members_user_id", "talent_pool_members", ["user_id"])
    # DATA-03: every public table has row level security (the API connects as the owner role).
    if op.get_bind().dialect.name == "postgresql":
        op.execute("ALTER TABLE talent_pools ENABLE ROW LEVEL SECURITY")
        op.execute("ALTER TABLE talent_pool_members ENABLE ROW LEVEL SECURITY")


def downgrade() -> None:
    op.drop_index("ix_talent_pool_members_user_id", table_name="talent_pool_members")
    op.drop_index("ix_talent_pool_members_pool_id", table_name="talent_pool_members")
    op.drop_table("talent_pool_members")
    op.drop_index("ix_talent_pools_company_id", table_name="talent_pools")
    op.drop_table("talent_pools")
