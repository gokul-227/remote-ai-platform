"""Project keys and work item numbers ("WEB-12").

Both are stored. A key is unique inside the owning organisation and a number inside its project.
The previous release inserts rows without them, so the gaps are filled here the next time the
project is opened or gets a new item, oldest first, in the order the board already lists them.

Locks are taken organisation first, then project.
"""

import re
import uuid

from sqlalchemy import bindparam, func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.domains.companies.models import CompanyProfile
from app.domains.marketplace.models import ProjectTask
from app.domains.projects.models import Project

KEY_PATTERN = r"^[A-Z][A-Z0-9]{1,9}$"


def key_from_title(title: str) -> str:
    """Initials of the title, or the first letters of a one-word title."""
    words = re.findall(r"[A-Z0-9]+", title.upper())
    base = "".join(w[0] for w in words)[:4] if len(words) > 1 else "".join(words)[:3]
    base = base.lstrip("0123456789")
    return base if len(base) > 1 else "PRJ"


async def lock_keys(db: AsyncSession, company_id: uuid.UUID) -> set[str]:
    """Hold the organisation's keys still until commit, and return those in use."""
    # NO KEY UPDATE: other requests can still insert rows that point at the organisation.
    await db.scalar(
        select(CompanyProfile.id).where(CompanyProfile.id == company_id).with_for_update(key_share=True)
    )
    rows = await db.scalars(
        select(Project.key).where(Project.company_id == company_id, Project.key.is_not(None))
    )
    return {key for key in rows if key}


async def free_key(db: AsyncSession, company_id: uuid.UUID, title: str) -> str:
    used = await lock_keys(db, company_id)
    base = key = key_from_title(title)
    n = 2
    while key in used:
        key, n = f"{base}{n}", n + 1
    return key


async def ensure_key(db: AsyncSession, project: Project) -> None:
    if project.key is not None:
        return
    key = await free_key(db, project.company_id, project.title)
    await db.refresh(project, ["key"])  # another request may have filled it while we waited
    if project.key is None:
        project.key = key
        await db.flush()


async def next_number(db: AsyncSession, project_id: uuid.UUID) -> int:
    """The number for the project's next item, after numbering any that have none.

    Holds the project's row lock until commit, so two new items never get the same number.
    Deleted items keep their original numbers.
    """
    await db.scalar(select(Project.id).where(Project.id == project_id).with_for_update())
    last = (
        await db.scalar(select(func.max(ProjectTask.number)).where(ProjectTask.project_id == project_id)
                        .execution_options(include_deleted_tasks=True))
    ) or 0
    missing = (
        await db.scalars(
            select(ProjectTask.id)
            .where(ProjectTask.project_id == project_id, ProjectTask.number.is_(None))
            .order_by(ProjectTask.created_at, ProjectTask.id)
        )
    ).all()
    if missing:
        # A plain UPDATE: numbering is not an edit, so versions and sprint history stay as they are.
        table = ProjectTask.metadata.tables[ProjectTask.__tablename__]
        await db.execute(
            update(table).where(table.c.id == bindparam("item")).values(number=bindparam("given")),
            [{"item": item, "given": last + n} for n, item in enumerate(missing, 1)],
        )
    return last + len(missing) + 1


async def ensure_numbers(db: AsyncSession, project_id: uuid.UUID) -> None:
    if await db.scalar(
        select(ProjectTask.id)
        .where(ProjectTask.project_id == project_id, ProjectTask.number.is_(None))
        .limit(1)
    ):
        await next_number(db, project_id)
