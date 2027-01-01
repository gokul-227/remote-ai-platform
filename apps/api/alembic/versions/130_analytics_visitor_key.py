"""Count people, not events (F065): `analytics_events.visitor_key` (nullable).

Events from a browser without an account carry the same salted daily hash content views use (no IP
or user agent stored), so the staff funnel can show how many people did something next to how
many times it happened. Additive: one nullable column, no rewrite; the previous release ignores it.

Revision ID: 130_analytics_visitor_key
Revises: 129_subscription_event_order

Rollback: `alembic downgrade 129_subscription_event_order` drops the column.
"""

import sqlalchemy as sa

from alembic import op

revision = "130_analytics_visitor_key"
down_revision = "129_subscription_event_order"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("analytics_events", sa.Column("visitor_key", sa.String(64), nullable=True))


def downgrade() -> None:
    op.drop_column("analytics_events", "visitor_key")
