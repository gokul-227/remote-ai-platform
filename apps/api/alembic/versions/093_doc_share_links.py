"""Document share links: view/comment/edit scope, anyone-with-link or organisation-only, expiry, revoke.

Revision ID: 093_doc_share_links
Revises: 092_post_images
"""

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision = "093_doc_share_links"
down_revision = "092_post_images"
branch_labels = None
depends_on = None


def upgrade() -> None:
    # Additive: one new table; existing documents and shares are untouched.
    op.create_table(
        "document_share_links",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column(
            "document_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("documents.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "created_by_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("users.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("token_hash", sa.String(64), nullable=False),
        sa.Column("role", sa.String(10), nullable=False),
        sa.Column("audience", sa.String(10), nullable=False),
        sa.Column(
            "company_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("company_profiles.id", ondelete="CASCADE"),
            nullable=True,
        ),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("revoked_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.UniqueConstraint("token_hash", name="uq_document_share_links_token_hash"),
    )
    op.create_index("ix_document_share_links_document_id", "document_share_links", ["document_id"])
    op.create_index("ix_document_share_links_created_by_id", "document_share_links", ["created_by_id"])
    op.create_index("ix_document_share_links_company_id", "document_share_links", ["company_id"])
    if op.get_bind().dialect.name == "postgresql":
        op.execute("ALTER TABLE document_share_links ENABLE ROW LEVEL SECURITY")


def downgrade() -> None:
    op.drop_index("ix_document_share_links_company_id", table_name="document_share_links")
    op.drop_index("ix_document_share_links_created_by_id", table_name="document_share_links")
    op.drop_index("ix_document_share_links_document_id", table_name="document_share_links")
    op.drop_table("document_share_links")
