"""Each notification may carry the app address of the exact thing it is about."""

import sqlalchemy as sa

from alembic import op

revision = "136_notification_link"
down_revision = "135_contract_reviews"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("notifications", sa.Column("link", sa.String(300), nullable=True))


def downgrade() -> None:
    op.drop_column("notifications", "link")
