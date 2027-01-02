"""Reviews for finished contracts that have no project."""

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision = "135_contract_reviews"
down_revision = "134_domain_method"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "project_reviews",
        sa.Column(
            "contract_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("contracts.id", ondelete="CASCADE"),
            nullable=True,
        ),
    )
    op.create_index("ix_project_reviews_contract_id", "project_reviews", ["contract_id"])
    op.create_unique_constraint(
        "uq_contract_review_reviewer", "project_reviews", ["contract_id", "reviewer_id"]
    )
    op.alter_column("project_reviews", "project_id", existing_type=postgresql.UUID(), nullable=True)


def downgrade() -> None:
    op.execute("DELETE FROM project_reviews WHERE project_id IS NULL")
    op.alter_column("project_reviews", "project_id", existing_type=postgresql.UUID(), nullable=False)
    op.drop_constraint("uq_contract_review_reviewer", "project_reviews", type_="unique")
    op.drop_index("ix_project_reviews_contract_id", table_name="project_reviews")
    op.drop_column("project_reviews", "contract_id")
