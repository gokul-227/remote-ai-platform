"""
Unified search.

One query, typed result groups, every group filtered by what the caller may see:

- jobs           public listings (anyone)
- people         public professional profiles (anyone)
- organisations  organisation pages (anyone)
- projects       projects the caller owns (organisation) or is a member of
- documents      documents the caller owns, is shared on, or that belong to their projects
- channels       channels the caller is an active member of (name/topic; message bodies via the
                 channel's own permission-checked search)
- posts          PUBLIC posts by active members (same rule as /social/posts/public)
- groups         public communities, plus private ones the caller belongs to
- events         not cancelled; standalone, in a public community, or in one the caller belongs to
- files          the caller's own files and folders, not in the trash
- members        signed-in only: the member list (same rule as /members: listed, named, not
                 blocked), minus anyone already found by their public professional profile

Matching is case-insensitive substring (`ILIKE`); on PostgreSQL the trigram GIN
indexes from migration 060 make those scans cheap. Signed-out callers only get
the public groups. Literal `%` and `_` in the query are escaped.

Signed-out answers are the same for everyone, so they are shared for
SIGNED_OUT_CACHE_SECONDS through the job list cache (single flight, cleared by job
changes); signed-in answers include private groups and are never cached.
"""

import uuid
from typing import Any

from fastapi import APIRouter, Depends, Query, Response
from pydantic import BaseModel
from sqlalchemy import or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.domains.auth.dependencies import get_optional_user
from app.domains.auth.models import User
from app.domains.channels.models import Channel, ChannelMember
from app.domains.companies.models import CompanyProfile
from app.domains.companies.schemas import CompanyProfileResponse
from app.domains.documents.models import Document, DocumentShare
from app.domains.engineers.models import EngineerProfile
from app.domains.engineers.repository import EngineerRepository
from app.domains.engineers.schemas import EngineerPublicProfileResponse, EngineerSearchQuery
from app.domains.events.models import Event
from app.domains.files.models import FileNode
from app.domains.groups.models import Group, GroupMembership
from app.domains.jobs import list_cache
from app.domains.jobs.repository import JobRepository
from app.domains.jobs.router import job_for_viewer, job_read_headers
from app.domains.jobs.schemas import JobPostResponse
from app.domains.marketplace.models import ProjectTask
from app.domains.network.members import visible_members
from app.domains.projects.models import Project, ProjectMember
from app.domains.social.models import Post

router = APIRouter(prefix="/search", tags=["Global Search"])

PRIVATE_GROUPS = ("projects", "tasks", "documents", "channels", "files")
PUBLIC_GROUPS = ("posts", "groups", "events")


class SearchHit(BaseModel):
    id: uuid.UUID
    title: str
    subtitle: str | None = None
    route: str


class GlobalSearchResponse(BaseModel):
    query: str
    total_jobs: int
    total_engineers: int
    total_companies: int = 0
    total_projects: int = 0
    total_documents: int = 0
    total_channels: int = 0
    jobs: list[JobPostResponse]
    engineers: list[EngineerPublicProfileResponse]
    companies: list[CompanyProfileResponse] = []
    projects: list[SearchHit] = []
    documents: list[SearchHit] = []
    channels: list[SearchHit] = []
    total_posts: int = 0
    total_groups: int = 0
    total_events: int = 0
    total_files: int = 0
    total_tasks: int = 0
    tasks: list[SearchHit] = []
    posts: list[SearchHit] = []
    groups: list[SearchHit] = []
    events: list[SearchHit] = []
    files: list[SearchHit] = []
    total_members: int = 0
    members: list[SearchHit] = []
    signed_in: bool = False


def _pattern(q: str) -> str:
    escaped = q.strip().replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
    return f"%{escaped}%"


def _snippet(text: str, n: int = 80) -> str:
    text = " ".join(text.split())
    return text if len(text) <= n else text[: n - 1].rstrip() + "…"


async def _posts(db: AsyncSession, pattern: str, limit: int) -> list[SearchHit]:
    rows = (
        await db.execute(
            select(Post, User.full_name)
            .join(User, User.id == Post.author_id)
            .where(
                Post.visibility == "PUBLIC",
                User.is_active.is_(True),
                Post.content.ilike(pattern, escape="\\"),
            )
            .order_by(Post.created_at.desc())
            .limit(limit)
        )
    ).all()
    return [
        SearchHit(
            id=p.id, title=_snippet(p.content), subtitle=name or "Member", route=f"/posts/{p.id}"
        )
        for p, name in rows
    ]


async def _groups(db: AsyncSession, user: User | None, pattern: str, limit: int) -> list[SearchHit]:
    visible = [Group.is_private.is_(False)]
    if user is not None:
        visible.append(
            Group.id.in_(
                select(GroupMembership.group_id).where(
                    GroupMembership.user_id == user.id, GroupMembership.status == "active"
                )
            )
        )
    rows = (
        (
            await db.execute(
                select(Group)
                .where(
                    or_(*visible),
                    or_(
                        Group.name.ilike(pattern, escape="\\"),
                        Group.description.ilike(pattern, escape="\\"),
                    ),
                )
                .order_by(Group.name)
                .limit(limit)
            )
        )
        .scalars()
        .all()
    )
    return [
        SearchHit(
            id=g.id,
            title=g.name,
            subtitle="Private community" if g.is_private else "Community",
            route=f"#group/{g.id}",
        )
        for g in rows
    ]


async def _events(db: AsyncSession, user: User | None, pattern: str, limit: int) -> list[SearchHit]:
    public_group = select(Group.id).where(Group.is_private.is_(False))
    visible = [Event.group_id.is_(None), Event.group_id.in_(public_group)]
    if user is not None:
        visible.append(
            Event.group_id.in_(
                select(GroupMembership.group_id).where(
                    GroupMembership.user_id == user.id, GroupMembership.status == "active"
                )
            )
        )
    rows = (
        (
            await db.execute(
                select(Event)
                .where(
                    Event.is_cancelled.is_(False),
                    or_(*visible),
                    Event.title.ilike(pattern, escape="\\"),
                )
                .order_by(Event.starts_at.desc())
                .limit(limit)
            )
        )
        .scalars()
        .all()
    )
    return [
        SearchHit(
            id=e.id, title=e.title, subtitle=e.starts_at.strftime("%d %b %Y"), route="#events"
        )
        for e in rows
    ]


async def _files(db: AsyncSession, user: User, pattern: str, limit: int) -> list[SearchHit]:
    rows = (
        (
            await db.execute(
                select(FileNode)
                .where(
                    FileNode.owner_id == user.id,
                    FileNode.trashed_at.is_(None),
                    FileNode.name.ilike(pattern, escape="\\"),
                )
                .order_by(FileNode.name)
                .limit(limit)
            )
        )
        .scalars()
        .all()
    )
    return [
        SearchHit(
            id=f.id,
            title=f.name,
            subtitle="Folder" if f.kind == "folder" else "File",
            route="#files",
        )
        for f in rows
    ]


def _board_access(user: User) -> list[Any]:
    """Only direct board membership or ownership grants personal search access."""
    return [
        Project.id.in_(select(ProjectMember.project_id).where(ProjectMember.user_id == user.id)),
        Project.company_id.in_(select(CompanyProfile.id).where(CompanyProfile.user_id == user.id)),
    ]


async def _projects(db: AsyncSession, user: User, pattern: str, limit: int) -> list[SearchHit]:
    access = _board_access(user)
    rows = (
        (
            await db.execute(
                select(Project)
                .where(
                    Project.is_deleted.is_(False),
                    or_(*access),
                    or_(
                        Project.title.ilike(pattern, escape="\\"),
                        Project.description.ilike(pattern, escape="\\"),
                    ),
                )
                .order_by(Project.title)
                .limit(limit)
            )
        )
        .scalars()
        .all()
    )
    return [
        SearchHit(id=p.id, title=p.title, subtitle=p.status, route=f"#project/{p.id}") for p in rows
    ]


async def _tasks(db: AsyncSession, user: User, pattern: str, limit: int) -> list[SearchHit]:
    """Work items on boards the caller can open (member or owner), by title or description."""
    access = _board_access(user)
    rows = (
        await db.execute(
            select(ProjectTask, Project.title)
            .join(Project, Project.id == ProjectTask.project_id)
            .where(
                Project.is_deleted.is_(False),
                ProjectTask.deleted_at.is_(None),
                or_(*access),
                or_(
                    ProjectTask.title.ilike(pattern, escape="\\"),
                    ProjectTask.description.ilike(pattern, escape="\\"),
                ),
            )
            .order_by(ProjectTask.created_at.desc())
            .limit(limit)
        )
    ).all()
    return [
        SearchHit(id=t.id, title=t.title, subtitle=board, route=f"#projects/{t.project_id}?item={t.id}")
        for t, board in rows
    ]


async def _documents(db: AsyncSession, user: User, pattern: str, limit: int) -> list[SearchHit]:
    shared_ids = select(DocumentShare.document_id).where(DocumentShare.user_id == user.id)
    project_ids = select(ProjectMember.project_id).where(ProjectMember.user_id == user.id)
    rows = (
        (
            await db.execute(
                select(Document)
                .where(
                    Document.is_deleted.is_(False),
                    or_(
                        Document.owner_id == user.id,
                        Document.id.in_(shared_ids),
                        Document.project_id.in_(project_ids),
                    ),
                    Document.title.ilike(pattern, escape="\\"),
                )
                .order_by(Document.title)
                .limit(limit)
            )
        )
        .scalars()
        .all()
    )
    route_for = {"DOC": "docs", "SHEET": "sheets", "SLIDES": "slides"}
    label = {"DOC": "Document", "SHEET": "Spreadsheet", "SLIDES": "Presentation"}
    return [
        SearchHit(
            id=d.id,
            title=d.title,
            subtitle=label.get(d.kind.upper(), d.kind),
            route=f"#{route_for.get(d.kind.upper(), 'docs')}/{d.id}",
        )
        for d in rows
    ]


async def _members(
    db: AsyncSession, user: User, pattern: str, limit: int, skip_users: set[uuid.UUID]
) -> list[SearchHit]:
    """Members People lists to this caller, by name or headline."""
    rows = (
        await db.execute(
            visible_members(user.id)
            .where(
                User.id.not_in(skip_users),
                or_(
                    User.full_name.ilike(pattern, escape="\\"),
                    EngineerProfile.headline.ilike(pattern, escape="\\"),
                    EngineerProfile.primary_role.ilike(pattern, escape="\\"),
                ),
            )
            .order_by(User.full_name)
            .limit(limit)
        )
    ).all()
    return [
        SearchHit(
            id=member.id,
            title=member.full_name.strip(),
            subtitle=(profile.headline or profile.primary_role) if profile else None,
            route=f"#member/{member.id}",
        )
        for member, profile in rows
    ]


async def _channels(db: AsyncSession, user: User, pattern: str, limit: int) -> list[SearchHit]:
    rows = (
        (
            await db.execute(
                select(Channel)
                .join(ChannelMember, ChannelMember.channel_id == Channel.id)
                .where(
                    ChannelMember.user_id == user.id,
                    ChannelMember.active.is_(True),
                    Channel.archived.is_(False),
                    or_(
                        Channel.name.ilike(pattern, escape="\\"),
                        Channel.topic.ilike(pattern, escape="\\"),
                    ),
                )
                .order_by(Channel.name)
                .limit(limit)
            )
        )
        .scalars()
        .all()
    )
    return [
        SearchHit(id=c.id, title=c.name, subtitle=c.topic, route=f"#channels/{c.id}") for c in rows
    ]


@router.get("", response_model=GlobalSearchResponse)
async def global_search(
    response: Response,
    q: str = Query(..., min_length=1, max_length=120, description="Keywords"),
    is_remote: bool = Query(True),
    skip: int = Query(0, ge=0),
    limit: int = Query(10, ge=1, le=50),
    user: User | None = Depends(get_optional_user),
    db: AsyncSession = Depends(get_db),
) -> GlobalSearchResponse:
    """Unified search across public jobs, people and organisations, plus the caller's
    own projects, documents and channels when signed in."""
    job_read_headers(response)
    if user is not None:
        return await _search(db, user, q, is_remote, skip, limit)

    async def compute() -> dict[str, Any]:
        return (await _search(db, None, q, is_remote, skip, limit)).model_dump(mode="json")

    key = ("global-search:v1", q, is_remote, skip, limit)
    return GlobalSearchResponse.model_validate(
        await list_cache.cached(key, compute, shared_ttl=SIGNED_OUT_CACHE_SECONDS)
    )


SIGNED_OUT_CACHE_SECONDS = 60


async def _search(
    db: AsyncSession, user: User | None, q: str, is_remote: bool, skip: int, limit: int
) -> GlobalSearchResponse:
    job_repo = JobRepository(db)
    engineer_repo = EngineerRepository(db)
    pattern = _pattern(q)

    jobs = await job_repo.search(diverse=True, query=q, is_remote=is_remote, skip=skip, limit=limit)
    engineers = await engineer_repo.search(query=q, skip=skip, limit=limit)
    companies = (
        (
            await db.execute(
                select(CompanyProfile)
                .join(User, User.id == CompanyProfile.user_id)
                .where(
                    CompanyProfile.is_personal.is_(False),
                    User.is_active.is_(True),
                    or_(
                        CompanyProfile.name.ilike(pattern, escape="\\"),
                        CompanyProfile.industry.ilike(pattern, escape="\\"),
                        CompanyProfile.location.ilike(pattern, escape="\\"),
                    )
                )
                .order_by(CompanyProfile.is_verified.desc(), CompanyProfile.name)
                .offset(skip)
                .limit(limit)
            )
        )
        .scalars()
        .all()
    )

    private: dict[str, list[SearchHit]] = {g: [] for g in PRIVATE_GROUPS}
    if user is not None:
        private["projects"] = await _projects(db, user, pattern, limit)
        private["tasks"] = await _tasks(db, user, pattern, limit)
        private["documents"] = await _documents(db, user, pattern, limit)
        private["channels"] = await _channels(db, user, pattern, limit)
        private["files"] = await _files(db, user, pattern, limit)
    members: list[SearchHit] = []
    if user is not None and skip == 0:
        members = await _members(db, user, pattern, limit, {e.user_id for e in engineers} | {user.id})
    public = {
        "posts": await _posts(db, pattern, limit),
        "groups": await _groups(db, user, pattern, limit),
        "events": await _events(db, user, pattern, limit),
    }

    payload: dict[str, Any] = {
        "query": q,
        "total_jobs": len(jobs),
        "total_engineers": await engineer_repo.count_profiles(EngineerSearchQuery(query=q)),
        "total_companies": len(companies),
        "jobs": [job_for_viewer(j, user) for j in jobs],
        "engineers": [EngineerPublicProfileResponse.model_validate(e) for e in engineers],
        "companies": [CompanyProfileResponse.model_validate(c) for c in companies],
        "signed_in": user is not None,
        "members": members,
        "total_members": len(members),
    }
    for group in PRIVATE_GROUPS:
        payload[group] = private[group]
        payload[f"total_{group}"] = len(private[group])
    for group in PUBLIC_GROUPS:
        payload[group] = public[group]
        payload[f"total_{group}"] = len(public[group])
    return GlobalSearchResponse(**payload)
