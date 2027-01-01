"""Exact money columns (F075): contract, milestone, project and payment amounts become NUMERIC(12, 2).

The five amounts were double precision, so 0.1 + 0.2 was stored as 0.30000000000000004. This
changes only their type; values are rounded to the cent (half away from zero, as PostgreSQL rounds
numeric). The tables are small, so the rewrite is quick; `lock_timeout` makes the migration give
up (and the deploy fail, old containers still serving) instead of queueing behind a long
transaction and blocking other queries on these tables meanwhile.

Works with the previous release still running: its Float columns read NUMERIC values as floats and
write floats that PostgreSQL rounds to the cent. An amount above 9,999,999,999.99 makes the
migration fail without changing anything (the API already refuses such amounts).

Revision ID: 128_money_numeric
Revises: 128_job_location_search

Rollback: `alembic downgrade 128_job_location_search` turns them back into double precision.
"""

import sqlalchemy as sa

from alembic import op

revision = "128_money_numeric"
down_revision = "128_job_location_search"
branch_labels = None
depends_on = None

COLUMNS = (
    ("contracts", "rate_amount"),
    ("contract_milestones", "amount"),
    ("projects", "budget"),
    ("milestones", "amount"),
    ("payment_transactions", "amount"),
)
LOCK_TIMEOUT = "5s"


def _alter(to_sql: str, to_type: sa.types.TypeEngine) -> None:
    if op.get_bind().dialect.name == "postgresql":
        op.execute(f"SET LOCAL lock_timeout = '{LOCK_TIMEOUT}'")
        for table, column in COLUMNS:
            op.execute(
                f"ALTER TABLE {table} ALTER COLUMN {column} TYPE {to_sql} USING {column}::{to_sql}"
            )
        return
    for table, column in COLUMNS:
        with op.batch_alter_table(table) as batch:
            batch.alter_column(column, type_=to_type)


def upgrade() -> None:
    _alter("numeric(12, 2)", sa.Numeric(12, 2))


def downgrade() -> None:
    _alter("double precision", sa.Float())
