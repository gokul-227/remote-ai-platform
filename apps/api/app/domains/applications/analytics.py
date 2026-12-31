"""Recruitment analytics for the organisation the caller hires for (RAP-F-055).

    GET /companies/me/hiring-analytics?days=90&job_id=<optional>

Aggregates only, never names: computed from the same rows the pipeline (RAP-F-050) shows, so a stage
count here equals that stage's column there.

- totals: applications in the window; active, hired, rejected and closed (withdrawn or cancelled).
- funnel: per pipeline stage, how many applications are in it now and how many ever reached it
  (current stage or any recorded move; every application starts at Applied).
- time_to_stage: median days from applying to the first move into each stage.
- sources: applied directly or invited by the team.
- jobs: the same counts per job, with the median days to hire.

The window counts applications created in the last `days` days (1-365).
"""

import statistics
import uuid
from collections import defaultdict
from datetime import UTC, datetime, timedelta

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.domains.applications.models import ApplicationStageEvent, JobApplication
from app.domains.applications.pipeline import (
    DEFAULT_WORKING,
    FIRST,
    FIXED_LABELS,
    HIRED,
    REJECTED,
    effective_stage,
    stages_for,
)
from app.domains.auth.dependencies import require_role
from app.domains.auth.models import User, UserRole
from app.domains.billing.hiring import require_hiring
from app.domains.companies.access import resolve_company_for
from app.domains.companies.models import HIRING_ROLES
from app.domains.jobs.models import JobPost

router = APIRouter(prefix="/companies", tags=["Company Profiles"])

MAX_ROWS = 20_000


class Totals(BaseModel):
    applications: int = 0
    active: int = 0
    hired: int = 0
    rejected: int = 0
    closed: int = 0


class FunnelStage(BaseModel):
    key: str
    label: str
    current: int
    reached: int


class StageTime(BaseModel):
    key: str
    label: str
    median_days: float | None
    count: int


class Source(BaseModel):
    key: str
    label: str
    count: int


class JobStats(BaseModel):
    job_id: uuid.UUID
    title: str
    is_active: bool
    totals: Totals
    median_days_to_hire: float | None


class HiringAnalytics(BaseModel):
    days: int
    since: datetime
    job_id: uuid.UUID | None
    totals: Totals
    funnel: list[FunnelStage]
    time_to_stage: list[StageTime]
    sources: list[Source]
    jobs: list[JobStats]
    truncated: bool


def _median_days(values: list[float]) -> float | None:
    return round(statistics.median(values), 1) if values else None


def _aware(dt: datetime) -> datetime:
    return dt if dt.tzinfo else dt.replace(tzinfo=UTC)


@router.get("/me/hiring-analytics", response_model=HiringAnalytics)
async def hiring_analytics(
    days: int = Query(90, ge=1, le=365),
    job_id: uuid.UUID | None = Query(None),
    user: User = Depends(require_role(UserRole.COMPANY, UserRole.ADMIN)),
    db: AsyncSession = Depends(get_db),
) -> HiringAnalytics:
    company = await resolve_company_for(db, user, HIRING_ROLES)
    if company is None:
        raise HTTPException(404, "Create your organisation profile first")
    await require_hiring(db, user, company)
    since = datetime.now(UTC) - timedelta(days=days)

    job_query = select(JobPost).where(
        JobPost.company_id == company.id, JobPost.source == "DIRECT", JobPost.is_deleted.is_(False)
    )
    if job_id is not None:
        job_query = job_query.where(JobPost.id == job_id)
    jobs = {j.id: j for j in (await db.execute(job_query)).scalars()}
    if job_id is not None and not jobs:
        raise HTTPException(404, "Job not found")

    applications = list(
        (
            await db.execute(
                select(JobApplication)
                .where(JobApplication.job_id.in_(list(jobs)), JobApplication.created_at >= since)
                .order_by(JobApplication.created_at.desc())
                .limit(MAX_ROWS + 1)
            )
        ).scalars()
    )
    truncated = len(applications) > MAX_ROWS
    applications = applications[:MAX_ROWS]

    first_move: dict[uuid.UUID, dict[str, datetime]] = defaultdict(dict)
    ids = [a.id for a in applications]
    for start in range(0, len(ids), 1000):
        events = await db.execute(
            select(
                ApplicationStageEvent.application_id,
                ApplicationStageEvent.to_stage,
                ApplicationStageEvent.created_at,
            )
            .where(ApplicationStageEvent.application_id.in_(ids[start : start + 1000]))
            .order_by(ApplicationStageEvent.created_at)
        )
        for application_id, to_stage, at in events:
            first_move[application_id].setdefault(to_stage, _aware(at))

    # Stage order: the fixed ends around every job's working stages (default ones first).
    labels: dict[str, str] = {FIRST: FIXED_LABELS[FIRST]}
    for key, label in DEFAULT_WORKING if job_id is None else []:
        labels[key] = label
    for job in jobs.values():
        for s in stages_for(job):
            if s.key not in (HIRED, REJECTED):
                labels.setdefault(s.key, s.label)
    labels[HIRED] = FIXED_LABELS[HIRED]

    totals = Totals()
    per_job: dict[uuid.UUID, Totals] = defaultdict(Totals)
    current: dict[str, int] = defaultdict(int)
    reached: dict[str, int] = defaultdict(int)
    waits: dict[str, list[float]] = defaultdict(list)
    hire_waits: dict[uuid.UUID, list[float]] = defaultdict(list)
    invited = 0
    for a in applications:
        job = jobs[a.job_id]
        stage = effective_stage(a, job)
        for t in (totals, per_job[a.job_id]):
            t.applications += 1
            if stage is None:
                t.closed += 1
            elif stage == HIRED:
                t.hired += 1
            elif stage == REJECTED:
                t.rejected += 1
            else:
                t.active += 1
        if a.invite_expires_at is not None:
            invited += 1
        if stage is not None:
            current[stage] += 1
        moves = first_move.get(a.id, {})
        for key in {FIRST, *moves, *([stage] if stage else [])}:
            reached[key] += 1
        created = _aware(a.created_at)
        for key, at in moves.items():
            days_taken = max((at - created).total_seconds() / 86_400, 0.0)
            waits[key].append(days_taken)
            if key == HIRED:
                hire_waits[a.job_id].append(days_taken)

    funnel = [
        FunnelStage(key=k, label=v, current=current.get(k, 0), reached=reached.get(k, 0))
        for k, v in labels.items()
    ]
    time_to_stage = [
        StageTime(
            key=k, label=v, median_days=_median_days(waits.get(k, [])), count=len(waits.get(k, []))
        )
        for k, v in {**labels, REJECTED: FIXED_LABELS[REJECTED]}.items()
        if k != FIRST
    ]
    job_stats = sorted(
        (
            JobStats(
                job_id=j.id,
                title=j.title,
                is_active=bool(j.is_active),
                totals=per_job.get(j.id, Totals()),
                median_days_to_hire=_median_days(hire_waits.get(j.id, [])),
            )
            for j in jobs.values()
        ),
        key=lambda s: (-s.totals.applications, s.title),
    )
    return HiringAnalytics(
        days=days,
        since=since,
        job_id=job_id,
        totals=totals,
        funnel=funnel,
        time_to_stage=time_to_stage,
        sources=[
            Source(key="applied", label="Applied directly", count=len(applications) - invited),
            Source(key="invited", label="Invited by your team", count=invited),
        ],
        jobs=job_stats,
        truncated=truncated,
    )
