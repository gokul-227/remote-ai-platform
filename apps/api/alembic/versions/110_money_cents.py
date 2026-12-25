"""Exact money: contract rates and milestone amounts also in integer cents (RAP-F-008).

Additive only: adds `contracts.rate_amount_cents` and `contract_milestones.amount_cents` (BIGINT,
nullable). The float columns stay and stay written: the app writes both on every change, and reads
the cents only with MONEY_READ_CENTS on (falling back to the float while a row has none). Older rows
are filled by the idempotent worker task `contracts.backfill_money_cents` (no data rewrite here,
docs/development/migrations.md rule 4).

Revision ID: 110_money_cents
Revises: 109_launch_plans

Rollback: `alembic downgrade 109_launch_plans` drops only the two new columns.
"""

import sqlalchemy as sa

from alembic import op

revision = "110_money_cents"
down_revision = "109_launch_plans"
branch_labels = None
depends_on = None

TARGETS = (("contracts", "rate_amount_cents"), ("contract_milestones", "amount_cents"))


def upgrade() -> None:
    for table, cents in TARGETS:
        op.add_column(table, sa.Column(cents, sa.BigInteger(), nullable=True))


def downgrade() -> None:
    for table, cents in TARGETS:
        op.drop_column(table, cents)
