"""Profile images: engineer_profiles.cover_file_id and users.avatar_file_id (both nullable).

Both point at a member's own uploaded file (Files: same size, type and quota limits).
The file stays private; it is reached only through a redirect route that checks
ownership and type on every request (app/domains/engineers/images.py).

Revision ID: 097_profile_images
Revises: 096_analytics_mfa_rls

Rollback: `alembic downgrade 096_analytics_mfa_rls` drops both columns. Uploaded files
stay in Files; members lose only the link to them, and profiles fall back to the
gradient cover and the provider photo or initials.
"""

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision = "097_profile_images"
down_revision = "096_analytics_mfa_rls"
branch_labels = None
depends_on = None


def upgrade() -> None:
    # Additive and nullable: nothing changes for existing members.
    op.add_column(
        "engineer_profiles",
        sa.Column(
            "cover_file_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("file_nodes.id", ondelete="SET NULL", name="fk_engineer_profiles_cover_file_id"),
            nullable=True,
        ),
    )
    op.add_column(
        "users",
        sa.Column(
            "avatar_file_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("file_nodes.id", ondelete="SET NULL", name="fk_users_avatar_file_id"),
            nullable=True,
        ),
    )


def downgrade() -> None:
    op.drop_constraint("fk_users_avatar_file_id", "users", type_="foreignkey")
    op.drop_column("users", "avatar_file_id")
    op.drop_constraint("fk_engineer_profiles_cover_file_id", "engineer_profiles", type_="foreignkey")
    op.drop_column("engineer_profiles", "cover_file_id")
