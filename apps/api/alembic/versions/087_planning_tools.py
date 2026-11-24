"""Persist board sub-items, release scope and observed sprint burndown.

Revision ID: 087_planning_tools
Revises: 086_collaboration_tools
"""

import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import UUID

from alembic import op

revision = "087_planning_tools"
down_revision = "086_collaboration_tools"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "task_sub_items",
        sa.Column("id", UUID(as_uuid=True), primary_key=True),
        sa.Column(
            "task_id",
            UUID(as_uuid=True),
            sa.ForeignKey("project_tasks.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("title", sa.String(255), nullable=False),
        sa.Column("completed", sa.Boolean(), nullable=False),
        sa.Column("version", sa.Integer(), nullable=False),
        sa.CheckConstraint("version > 0", name="ck_sub_item_version"),
    )
    op.create_index("ix_task_sub_items_task_id", "task_sub_items", ["task_id"])
    op.create_table(
        "project_releases",
        sa.Column("id", UUID(as_uuid=True), primary_key=True),
        sa.Column(
            "project_id",
            UUID(as_uuid=True),
            sa.ForeignKey("projects.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("name", sa.String(120), nullable=False),
        sa.Column("notes", sa.Text(), nullable=False),
        sa.Column("target_date", sa.DateTime(timezone=True), nullable=True),
        sa.Column("status", sa.String(20), nullable=False),
        sa.Column("version", sa.Integer(), nullable=False),
        sa.Column("released_at", sa.DateTime(timezone=True), nullable=True),
        sa.UniqueConstraint("project_id", "name", name="uq_project_release_name"),
        sa.CheckConstraint("status IN ('PLANNED', 'RELEASED')", name="ck_release_status"),
    )
    op.create_index("ix_project_releases_project_id", "project_releases", ["project_id"])
    op.create_table(
        "project_release_tasks",
        sa.Column(
            "release_id",
            UUID(as_uuid=True),
            sa.ForeignKey("project_releases.id", ondelete="CASCADE"),
            primary_key=True,
        ),
        sa.Column(
            "task_id",
            UUID(as_uuid=True),
            sa.ForeignKey("project_tasks.id", ondelete="CASCADE"),
            primary_key=True,
        ),
    )
    op.create_table(
        "sprint_snapshots",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column(
            "sprint_id",
            UUID(as_uuid=True),
            sa.ForeignKey("project_sprints.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("observed_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("total_tasks", sa.Integer(), nullable=False),
        sa.Column("remaining_tasks", sa.Integer(), nullable=False),
        sa.Column("total_hours", sa.Float(), nullable=False),
        sa.Column("remaining_hours", sa.Float(), nullable=False),
        sa.Column("unestimated_tasks", sa.Integer(), nullable=False),
    )
    op.create_index("ix_sprint_snapshots_sprint_id", "sprint_snapshots", ["sprint_id"])

    if op.get_bind().dialect.name == "postgresql":
        for table in ("task_sub_items", "project_releases", "project_release_tasks", "sprint_snapshots"):
            op.execute(f"ALTER TABLE {table} ENABLE ROW LEVEL SECURITY")


def downgrade() -> None:
    op.drop_table("sprint_snapshots")
    op.drop_table("project_release_tasks")
    op.drop_table("project_releases")
    op.drop_table("task_sub_items")
