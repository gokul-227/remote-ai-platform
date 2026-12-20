"""Staff console directories and trends (read-only).

    GET /admin/companies                  organisations with owner, live jobs and followers
    GET /admin/users/{user_id}/overview   what one account has on the platform (counts only)
    GET /admin/staff-directory            active staff, for assigning tickets and incidents
    GET /admin/trends                     daily sign-ups, jobs, posts and AI calls

Every figure is counted from stored rows; no message, document or ticket text is returned.
"""

import uuid
from datetime import UTC, datetime, timedelta
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from pydantic import BaseModel
from sqlalchemy import String, cast, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.domains.admin.models import ModerationReport
from app.domains.auth.dependencies import require_role
from app.domains.auth.models import User, UserRole
from app.domains.companies.models import CompanyFollow, CompanyProfile
from app.domains.contracts.models import Contract
from app.domains.engineers.models import EngineerProfile
from app.domains.jobs.models import JobPost
from app.domains.jobs.repository import live_job_conditions
from app.domains.projects.models import Project
from app.domains.social.models import Post
from app.domains.support.models import SupportTicket
from app.domains.trust.models import UserVerification
from app.services.ai.models import AIUsageLog

router = APIRouter(prefix="/admin", tags=["Admin Operations"])
staff = require_role(UserRole.ADMIN)


class CompanyRowOut(BaseModel):
    id: uuid.UUID
    name: str
    industry: str | None = None
    location: str | None = None
    company_size: str | None = None
    website: str | None = None
    is_verified: bool
    owner_id: uuid.UUID
    owner_name: str | None = None
    owner_email: str | None = None
    live_jobs: int
    projects: int
    followers: int
    created_at: datetime


class UserOverviewOut(BaseModel):
    company_name: str | None = None
    has_professional_profile: bool
    projects: int
    contracts: int
    posts: int
    open_tickets: int
    tickets: int
    reports_about: int
    verified_badges: int
    ai_calls_30d: int


class StaffPersonOut(BaseModel):
    id: uuid.UUID
    name: str
    email: str


class TrendDayOut(BaseModel):
    day: str
    signups: int
    jobs: int
    posts: int
    ai_calls: int


async def _grouped(db: AsyncSession, key: Any, ids: list[uuid.UUID], *where: Any) -> dict[Any, int]:
    if not ids:
        return {}
    rows = await db.execute(select(key, func.count()).where(key.in_(ids), *where).group_by(key))
    return dict(rows.tuples().all())


@router.get("/companies", response_model=list[CompanyRowOut])
async def list_companies(
    response: Response,
    q: str = Query("", max_length=200, description="Name, industry, location or owner email"),
    verified: bool | None = Query(None),
    skip: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
    _: User = Depends(staff),
    db: AsyncSession = Depends(get_db),
) -> list[dict[str, Any]]:
    stmt = select(CompanyProfile, User).join(User, User.id == CompanyProfile.user_id)
    if q.strip():
        needle = q.strip()
        stmt = stmt.where(
            or_(
                *(
                    column.icontains(needle, autoescape=True)
                    for column in (
                        CompanyProfile.name,
                        CompanyProfile.industry,
                        CompanyProfile.location,
                        User.email,
                    )
                )
            )
        )
    if verified is not None:
        stmt = stmt.where(CompanyProfile.is_verified.is_(verified))
    total = await db.scalar(select(func.count()).select_from(stmt.subquery()))
    response.headers["X-Total-Count"] = str(total or 0)
    rows = (
        await db.execute(
            stmt.order_by(CompanyProfile.created_at.desc(), CompanyProfile.id)
            .offset(skip)
            .limit(limit)
        )
    ).all()
    ids = [c.id for c, _owner in rows]
    jobs = await _grouped(db, JobPost.company_id, ids, *live_job_conditions())
    projects = await _grouped(db, Project.company_id, ids, Project.is_deleted.is_(False))
    followers = await _grouped(db, CompanyFollow.company_id, ids)
    return [
        {
            "id": c.id,
            "name": c.name,
            "industry": c.industry,
            "location": c.location,
            "company_size": c.company_size,
            "website": c.website,
            "is_verified": c.is_verified,
            "owner_id": owner.id,
            "owner_name": owner.full_name,
            "owner_email": owner.email,
            "live_jobs": jobs.get(c.id, 0),
            "projects": projects.get(c.id, 0),
            "followers": followers.get(c.id, 0),
            "created_at": c.created_at,
        }
        for c, owner in rows
    ]


@router.get("/users/{user_id}/overview", response_model=UserOverviewOut)
async def user_overview(
    user_id: uuid.UUID, _: User = Depends(staff), db: AsyncSession = Depends(get_db)
) -> dict[str, Any]:
    if await db.get(User, user_id) is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "User not found")
    company = await db.scalar(select(CompanyProfile).where(CompanyProfile.user_id == user_id))
    month = datetime.now(UTC) - timedelta(days=30)

    async def count(model: Any, *where: Any) -> int:
        return int(await db.scalar(select(func.count()).select_from(model).where(*where)) or 0)

    tickets = SupportTicket.requester_id == user_id
    return {
        "company_name": company.name if company else None,
        "has_professional_profile": bool(
            await count(EngineerProfile, EngineerProfile.user_id == user_id)
        ),
        "projects": await count(
            Project, Project.company_id == company.id, Project.is_deleted.is_(False)
        )
        if company
        else 0,
        "contracts": await count(
            Contract,
            or_(Contract.client_id == user_id, Contract.worker_id == user_id),
            Contract.is_deleted.is_(False),
        ),
        "posts": await count(Post, Post.author_id == user_id),
        "open_tickets": await count(
            SupportTicket, tickets, SupportTicket.status.not_in(("RESOLVED", "CLOSED"))
        ),
        "tickets": await count(SupportTicket, tickets),
        "reports_about": await count(
            ModerationReport,
            ModerationReport.target_type == "USER",
            ModerationReport.target_id == str(user_id),
        ),
        "verified_badges": await count(
            UserVerification,
            UserVerification.user_id == user_id,
            UserVerification.status == "VERIFIED",
        ),
        "ai_calls_30d": await count(
            AIUsageLog, AIUsageLog.user_id == user_id, AIUsageLog.created_at >= month
        ),
    }


@router.get("/staff-directory", response_model=list[StaffPersonOut])
async def staff_directory(
    _: User = Depends(staff), db: AsyncSession = Depends(get_db)
) -> list[dict[str, Any]]:
    """Active staff only: the people a ticket or an incident can be assigned to."""
    rows = await db.execute(
        select(User)
        .where(User.role == UserRole.ADMIN, User.is_active.is_(True))
        .order_by(User.full_name, User.email)
    )
    return [
        {"id": u.id, "name": u.full_name or u.email, "email": u.email} for u in rows.scalars().all()
    ]


@router.get("/trends", response_model=list[TrendDayOut])
async def trends(
    days: int = Query(14, ge=7, le=90),
    _: User = Depends(staff),
    db: AsyncSession = Depends(get_db),
) -> list[dict[str, Any]]:
    """One row per UTC day, oldest first, today included. Days without activity are zero."""
    today = datetime.now(UTC).replace(hour=0, minute=0, second=0, microsecond=0)
    start = today - timedelta(days=days - 1)
    postgres = db.bind is not None and db.bind.dialect.name == "postgresql"

    async def per_day(column: Any) -> dict[str, int]:
        utc = func.timezone("UTC", column) if postgres else column
        day = func.substr(cast(utc, String), 1, 10)
        rows = await db.execute(
            select(day.label("day"), func.count()).where(column >= start).group_by("day")
        )
        return {str(d): n for d, n in rows.tuples().all()}

    signups = await per_day(User.created_at)
    jobs = await per_day(JobPost.created_at)
    posts = await per_day(Post.created_at)
    ai_calls = await per_day(AIUsageLog.created_at)
    keys = [(start + timedelta(days=i)).strftime("%Y-%m-%d") for i in range(days)]
    return [
        {
            "day": k,
            "signups": signups.get(k, 0),
            "jobs": jobs.get(k, 0),
            "posts": posts.get(k, 0),
            "ai_calls": ai_calls.get(k, 0),
        }
        for k in keys
    ]
