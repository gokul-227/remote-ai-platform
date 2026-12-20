"""Persisted planning tools. Mounted by the existing projects router."""

import uuid
from datetime import UTC, datetime
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import event, inspect, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.domains.auth.dependencies import get_current_user
from app.domains.auth.models import User
from app.domains.marketplace.models import ProjectTask
from app.domains.projects.models import (
    Project,
    ProjectRelease,
    ReleaseTask,
    Sprint,
    SprintSnapshot,
    TaskSubItem,
)
from app.domains.projects.schemas import (
    BurndownOut,
    DeletedOut,
    ReleaseOut,
    ReleasesOut,
    TaskSubItemOut,
)

router = APIRouter()


@event.listens_for(Session, "before_flush")
def observe_sprint_changes(session: Session, flush_context, instances) -> None:
    """Capture ORM task writes, including reviews and assistant writes, in their transaction."""
    affected: set[uuid.UUID] = set()
    changed = [obj for obj in session.new | session.dirty if isinstance(obj, ProjectTask)]
    for task in changed:
        if task in session.new and task.id is None:
            task.id = uuid.uuid4()
        history = inspect(task).attrs.sprint_id.history
        affected.update(value for value in history.deleted if value is not None)
        if task.sprint_id:
            affected.add(task.sprint_id)
    transitioning = [
        obj
        for obj in session.dirty
        if isinstance(obj, Sprint) and inspect(obj).attrs.status.history.has_changes()
    ]
    affected.update(s.id for s in transitioning)
    for sprint_id in affected:
        sprint = session.get(Sprint, sprint_id)
        if not sprint or (sprint.status != "ACTIVE" and sprint not in transitioning):
            continue
        tasks = {
            t.id: t
            for t in session.scalars(select(ProjectTask).where(ProjectTask.sprint_id == sprint_id))
        }
        # Identity-map values already contain new field values; remove moved items.
        tasks = {key: t for key, t in tasks.items() if t.sprint_id == sprint_id}
        for task in changed:
            if task.sprint_id == sprint_id:
                tasks[task.id] = task
        rows = [t for t in tasks.values() if t not in session.deleted and not t.deleted_at]
        # Completing a sprint returns unfinished work to backlog. Preserve its final
        # outstanding scope rather than claiming that returning work burned it down.
        if sprint.status == "COMPLETED":
            for task in changed:
                if sprint_id in inspect(task).attrs.sprint_id.history.deleted and task not in rows:
                    rows.append(task)
        session.add(
            SprintSnapshot(
                sprint_id=sprint_id,
                observed_at=datetime.now(UTC),
                total_tasks=len(rows),
                remaining_tasks=sum(t.status != "COMPLETED" for t in rows),
                total_hours=sum(t.estimated_hours or 0 for t in rows),
                remaining_hours=sum(
                    t.estimated_hours or 0 for t in rows if t.status != "COMPLETED"
                ),
                unestimated_tasks=sum(t.estimated_hours is None for t in rows),
            )
        )


async def lock_project(db: AsyncSession, project_id: uuid.UUID) -> None:
    await db.scalar(select(Project).where(Project.id == project_id).with_for_update())


async def access(project_id: uuid.UUID, user: User, db: AsyncSession, *, owner=False):
    from app.domains.projects.router import require_project_access, require_project_owner

    project = await (require_project_owner if owner else require_project_access)(
        project_id, user, db
    )
    if project.is_deleted:
        raise HTTPException(404, "Project not found")
    return project


async def task_for(task_id: uuid.UUID, user: User, db: AsyncSession, *, write=False):
    task = await db.get(ProjectTask, task_id)
    if not task:
        raise HTTPException(404, "Task not found")
    await access(task.project_id, user, db)
    if write:
        await lock_project(db, task.project_id)
        await db.refresh(task)
        if task.deleted_at:
            raise HTTPException(404, "Task not found")
        if await db.scalar(
            select(ReleaseTask.task_id)
            .join(ProjectRelease)
            .where(ReleaseTask.task_id == task.id, ProjectRelease.status == "RELEASED")
        ):
            raise HTTPException(409, "Released work is immutable")
    return task


class SubItemCreate(BaseModel):
    title: str = Field(min_length=1, max_length=255)

    @field_validator("title")
    @classmethod
    def clean_title(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("A title is required")
        return value.strip()


class SubItemUpdate(SubItemCreate):
    completed: bool
    expected_version: int = Field(ge=1)


class VersionInput(BaseModel):
    expected_version: int = Field(ge=1)


@router.get("/tasks/{task_id}/sub-items", response_model=list[TaskSubItemOut])
async def sub_items(
    task_id: uuid.UUID, user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)
):
    await task_for(task_id, user, db)
    return (
        await db.scalars(
            select(TaskSubItem).where(TaskSubItem.task_id == task_id).order_by(TaskSubItem.id)
        )
    ).all()


@router.post("/tasks/{task_id}/sub-items", status_code=201, response_model=TaskSubItemOut)
async def create_sub_item(
    task_id: uuid.UUID,
    data: SubItemCreate,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    task = await task_for(task_id, user, db, write=True)
    if task.status == "COMPLETED":
        raise HTTPException(409, "Reopen the parent task before adding unfinished work")
    item = TaskSubItem(task_id=task.id, title=data.title)
    db.add(item)
    await db.flush()
    return item


@router.patch("/tasks/{task_id}/sub-items/{item_id}", response_model=TaskSubItemOut)
async def update_sub_item(
    task_id: uuid.UUID,
    item_id: uuid.UUID,
    data: SubItemUpdate,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    task = await task_for(task_id, user, db, write=True)
    item = await db.get(TaskSubItem, item_id)
    if not item or item.task_id != task.id:
        raise HTTPException(404, "Sub-item not found")
    if item.version != data.expected_version:
        raise HTTPException(409, "Sub-item changed; reload and try again")
    if task.status == "COMPLETED" and not data.completed:
        raise HTTPException(409, "Reopen the parent task first")
    item.title, item.completed = data.title, data.completed
    item.version += 1
    return item


@router.delete("/tasks/{task_id}/sub-items/{item_id}", response_model=DeletedOut)
async def delete_sub_item(
    task_id: uuid.UUID,
    item_id: uuid.UUID,
    data: VersionInput,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    await task_for(task_id, user, db, write=True)
    item = await db.get(TaskSubItem, item_id)
    if not item or item.task_id != task_id:
        raise HTTPException(404, "Sub-item not found")
    if item.version != data.expected_version:
        raise HTTPException(409, "Sub-item changed; reload and try again")
    await db.delete(item)
    return {"deleted": True}


@router.get("/sprints/{sprint_id}/burndown", response_model=BurndownOut)
async def burndown(
    sprint_id: uuid.UUID, user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)
):
    sprint = await db.get(Sprint, sprint_id)
    if not sprint:
        raise HTTPException(404, "Sprint not found")
    await access(sprint.project_id, user, db)
    rows = (
        await db.scalars(
            select(SprintSnapshot)
            .where(SprintSnapshot.sprint_id == sprint.id)
            .order_by(SprintSnapshot.id)
        )
    ).all()
    return {
        "sprint_id": sprint.id,
        "status": sprint.status,
        "points": rows,
        "history_note": "Observations begin when tracking is installed or the sprint starts. No earlier history is inferred.",
    }


class ReleaseCreate(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    notes: str = Field(default="", max_length=20000)
    target_date: datetime | None = None
    task_ids: list[uuid.UUID] = Field(default_factory=list, max_length=500)

    @field_validator("name")
    @classmethod
    def clean_name(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("A release name is required")
        return value.strip()


class ReleaseUpdate(ReleaseCreate):
    expected_version: int = Field(ge=1)
    status: Literal["PLANNED", "RELEASED"] = "PLANNED"


async def release_out(release: ProjectRelease, db: AsyncSession):
    return (await release_summaries([release], db))[0]


async def release_summaries(releases: list[ProjectRelease], db: AsyncSession):
    if not releases:
        return []
    rows = await db.execute(
        select(ReleaseTask.release_id, ProjectTask)
        .join(ProjectTask, ReleaseTask.task_id == ProjectTask.id)
        .where(ReleaseTask.release_id.in_([r.id for r in releases]))
        .order_by(ProjectTask.created_at)
    )
    grouped: dict[uuid.UUID, list[ProjectTask]] = {}
    for rid, task in rows:
        grouped.setdefault(rid, []).append(task)
    return [_release_summary(r, grouped.get(r.id, [])) for r in releases]


def _release_summary(release: ProjectRelease, tasks: list[ProjectTask]):
    return {
        "id": release.id,
        "name": release.name,
        "notes": release.notes,
        "target_date": release.target_date,
        "status": release.status,
        "version": release.version,
        "released_at": release.released_at,
        "tasks": [{"id": t.id, "title": t.title, "status": t.status} for t in tasks],
        "completed_tasks": sum(t.status == "COMPLETED" for t in tasks),
        "total_tasks": len(tasks),
    }


async def set_release_tasks(release: ProjectRelease, task_ids: list[uuid.UUID], db: AsyncSession):
    ids = set(task_ids)
    tasks = (
        await db.scalars(
            select(ProjectTask).where(
                ProjectTask.id.in_(ids), ProjectTask.project_id == release.project_id
            )
        )
    ).all()
    if len(tasks) != len(ids):
        raise HTTPException(422, "All release tasks must belong to this project")
    if release.status == "RELEASED":
        if not tasks or any(t.status != "COMPLETED" for t in tasks):
            raise HTTPException(409, "A release needs at least one task and all tasks completed")
        if await db.scalar(
            select(TaskSubItem.id).where(
                TaskSubItem.task_id.in_(ids), TaskSubItem.completed.is_(False)
            )
        ):
            raise HTTPException(409, "Complete all release sub-items first")
    existing = (
        await db.scalars(select(ReleaseTask).where(ReleaseTask.release_id == release.id))
    ).all()
    for link in existing:
        if link.task_id not in ids:
            await db.delete(link)
    old = {link.task_id for link in existing}
    db.add_all(ReleaseTask(release_id=release.id, task_id=task_id) for task_id in ids - old)


@router.get("/{project_id}/releases", response_model=ReleasesOut)
async def releases(
    project_id: uuid.UUID,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    project = await access(project_id, user, db)
    from app.domains.auth.models import UserRole
    from app.domains.projects.router import _owns_project

    rows = (
        await db.scalars(
            select(ProjectRelease)
            .where(ProjectRelease.project_id == project_id)
            .order_by(ProjectRelease.name)
        )
    ).all()
    return {
        "can_manage": user.role == UserRole.ADMIN or await _owns_project(db, user, project),
        "releases": await release_summaries(list(rows), db),
    }


@router.post("/{project_id}/releases", status_code=201, response_model=ReleaseOut)
async def create_release(
    project_id: uuid.UUID,
    data: ReleaseCreate,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    await access(project_id, user, db, owner=True)
    await lock_project(db, project_id)
    if await db.scalar(
        select(ProjectRelease.id).where(
            ProjectRelease.project_id == project_id, ProjectRelease.name == data.name
        )
    ):
        raise HTTPException(409, "Release name already exists")
    release = ProjectRelease(
        project_id=project_id, name=data.name, notes=data.notes, target_date=data.target_date
    )
    db.add(release)
    await db.flush()
    await set_release_tasks(release, data.task_ids, db)
    await db.flush()
    return await release_out(release, db)


@router.patch("/{project_id}/releases/{release_id}", response_model=ReleaseOut)
async def update_release(
    project_id: uuid.UUID,
    release_id: uuid.UUID,
    data: ReleaseUpdate,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    await access(project_id, user, db, owner=True)
    await lock_project(db, project_id)
    release = await db.get(ProjectRelease, release_id)
    if not release or release.project_id != project_id:
        raise HTTPException(404, "Release not found")
    if release.version != data.expected_version:
        raise HTTPException(409, "Release changed; reload and try again")
    if release.status == "RELEASED":
        raise HTTPException(409, "Published releases are immutable")
    if await db.scalar(
        select(ProjectRelease.id).where(
            ProjectRelease.project_id == project_id,
            ProjectRelease.name == data.name,
            ProjectRelease.id != release.id,
        )
    ):
        raise HTTPException(409, "Release name already exists")
    release.name, release.notes, release.target_date = data.name, data.notes, data.target_date
    release.status = data.status
    await set_release_tasks(release, data.task_ids, db)
    release.version += 1
    if release.status == "RELEASED":
        release.released_at = datetime.now(UTC)
    await db.flush()
    return await release_out(release, db)
