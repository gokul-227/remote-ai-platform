"""Project keys, item numbers, story points and column limits.

projects.key + project_tasks.number give every work item a stored name ("WEB-12") that no
longer depends on the project title or on the order of the list. project_tasks.story_points
holds an estimate in points; projects.wip_limits holds an optional limit for each board column
(there is no table of board columns, so the limits sit on the project).

Revision ID: 103_project_keys_points
Revises: 102_github_review_comments

Every column is nullable and only NULL values are filled in, so the previous release keeps
working on this schema: it inserts rows without a key or number, and the new code fills those
in later (app/domains/projects/numbering.py) under the same locks.

Every statement commits on its own. The column changes hold their exclusive lock for a moment,
not for the whole backfill, and the backfill locks a few rows at a time. The indexes are built
while the new columns are still empty. A run that stops half-way can simply be started again.

Rollback: `alembic downgrade 102_github_review_comments` drops the columns and their values.
"""

import re

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision = "103_project_keys_points"
down_revision = "102_github_review_comments"
branch_labels = None
depends_on = None

TASKS_INDEX = "uq_project_tasks_project_number"
KEYS_INDEX = "uq_projects_company_key"
BATCH = 100


def upgrade() -> None:
    json = sa.JSON().with_variant(postgresql.JSONB(), "postgresql")
    with op.get_context().autocommit_block():
        # A nullable column without a default does not rewrite the table.
        op.add_column("projects", sa.Column("key", sa.String(10), nullable=True), if_not_exists=True)
        op.add_column("projects", sa.Column("wip_limits", json, nullable=True), if_not_exists=True)
        op.add_column("project_tasks", sa.Column("number", sa.Integer(), nullable=True), if_not_exists=True)
        op.add_column("project_tasks", sa.Column("story_points", sa.Integer(), nullable=True), if_not_exists=True)
        # Not CONCURRENTLY: that waits for every open snapshot, including a second migrator
        # queued on the advisory lock, which is a deadlock. Both tables are small.
        op.create_index(KEYS_INDEX, "projects", ["company_id", "key"], unique=True, if_not_exists=True)
        op.create_index(TASKS_INDEX, "project_tasks", ["project_id", "number"], unique=True, if_not_exists=True)
        bind = op.get_bind()
        fill_keys(bind)
        fill_numbers(bind)


def key_base(title: str) -> str:
    """Initials of the title, or the first letters of a one-word title."""
    words = re.findall(r"[A-Z0-9]+", (title or "").upper())
    base = "".join(w[0] for w in words)[:4] if len(words) > 1 else "".join(words)[:3]
    base = base.lstrip("0123456789")
    return base if len(base) > 1 else "PRJ"


def fill_keys(bind: sa.Connection) -> None:
    """Oldest project first; a key already used in the organisation gets a number: WEB, WEB2."""
    taken: dict[object, set[str]] = {}
    for company, key in bind.execute(sa.text("SELECT company_id, key FROM projects WHERE key IS NOT NULL")):
        taken.setdefault(company, set()).add(key)
    missing = bind.execute(
        sa.text("SELECT id, company_id, title FROM projects WHERE key IS NULL ORDER BY created_at, id")
    ).all()
    for project, company, title in missing:
        used = taken.setdefault(company, set())
        base = key = key_base(title)
        n = 2
        while key in used:
            key, n = f"{base}{n}", n + 1
        used.add(key)
        bind.execute(
            sa.text("UPDATE projects SET key = :key WHERE id = :id AND key IS NULL"), {"key": key, "id": project}
        )


def fill_numbers(bind: sa.Connection) -> None:
    """1, 2, 3… inside each project, oldest item first."""
    projects = bind.execute(
        sa.text("SELECT DISTINCT project_id FROM project_tasks WHERE number IS NULL ORDER BY project_id")
    ).scalars().all()
    fill = sa.text(
        """
        UPDATE project_tasks SET number = n.number
        FROM (
            SELECT t.id,
                   row_number() OVER (PARTITION BY t.project_id ORDER BY t.created_at, t.id)
                   + COALESCE((SELECT max(m.number) FROM project_tasks m WHERE m.project_id = t.project_id), 0)
                   AS number
            FROM project_tasks t
            WHERE t.project_id IN :projects AND t.number IS NULL
        ) n
        WHERE project_tasks.id = n.id AND project_tasks.number IS NULL
        """
    ).bindparams(sa.bindparam("projects", expanding=True))
    for start in range(0, len(projects), BATCH):
        bind.execute(fill, {"projects": projects[start : start + BATCH]})


def downgrade() -> None:
    op.drop_index(TASKS_INDEX, table_name="project_tasks")
    op.drop_index(KEYS_INDEX, table_name="projects")
    op.drop_column("project_tasks", "story_points")
    op.drop_column("project_tasks", "number")
    op.drop_column("projects", "wip_limits")
    op.drop_column("projects", "key")
