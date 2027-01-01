"""Keep the evidence type alongside the company confirmation date."""

import sqlalchemy as sa

from alembic import op

revision = "131_domain_method"
down_revision = "130_analytics_visitor_key"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("company_profiles", sa.Column("domain_method", sa.String(10), nullable=True))


def downgrade() -> None:
    op.drop_column("company_profiles", "domain_method")
