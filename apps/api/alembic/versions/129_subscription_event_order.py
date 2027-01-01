"""Stripe subscription events in order: `subscriptions.last_event_at` (nullable).

Stripe does not deliver webhook events in order. The time of the newest subscription event applied
to a row is kept, so an older `customer.subscription.updated` that arrives later (for example the
plan before a plan change) is ignored. Additive: one nullable column, no default, no rewrite; the
previous release ignores it.

Revision ID: 129_subscription_event_order
Revises: 128_money_numeric

Rollback: `alembic downgrade 128_money_numeric` drops the column.
"""

import sqlalchemy as sa

from alembic import op

revision = "129_subscription_event_order"
down_revision = "128_money_numeric"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("subscriptions", sa.Column("last_event_at", sa.DateTime(timezone=True), nullable=True))


def downgrade() -> None:
    op.drop_column("subscriptions", "last_event_at")
