"""First-party referral attribution on account creation."""

import sqlalchemy as sa

from alembic import op

revision = "106_member_referrals"
down_revision = "105_workspace_trash"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("users", sa.Column("referral_code", sa.String(24), nullable=True))
    op.create_index("ix_users_referral_code", "users", ["referral_code"], unique=True)
    op.create_table(
        "member_referrals",
        sa.Column("member_id", sa.Uuid(), sa.ForeignKey("users.id", ondelete="CASCADE"), primary_key=True),
        sa.Column("inviter_id", sa.Uuid(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("joined_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.CheckConstraint("member_id <> inviter_id", name="ck_referral_distinct"),
    )
    op.create_index("ix_member_referrals_inviter_id", "member_referrals", ["inviter_id"])
    if op.get_bind().dialect.name == "postgresql":
        op.execute("ALTER TABLE member_referrals ENABLE ROW LEVEL SECURITY")


def downgrade() -> None:
    raise RuntimeError("Additive migration. Retain the referral records on application rollback.")
