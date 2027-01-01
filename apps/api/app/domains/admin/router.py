"""
API Router for Admin domain.
"""

import asyncio
import time
import uuid
from datetime import UTC, datetime, timedelta

import httpx
from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response, status
from redis.asyncio import Redis
from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.audit import record_audit_event
from app.core.config import settings
from app.core.database import get_db
from app.core.feature_flags import get_all_flags
from app.domains.admin.models import AuditEvent
from app.domains.admin.people import name_of, people
from app.domains.admin.repository import AdminRepository
from app.domains.admin.schemas import (
    ActivityLogResponse,
    AIUsageStatsResponse,
    ApiSyncLogResponse,
    AuditEventResponse,
    FeatureFlagsResponse,
    JobStatusUpdate,
    PlatformStatsResponse,
    ServiceHealthStatus,
    SessionRevoke,
    SystemHealthDetailResponse,
    UserRoleUpdate,
    UserStatusUpdate,
)
from app.domains.admin.service import AdminService
from app.domains.auth.dependencies import require_role
from app.domains.auth.erasure import erase_account, retry_pending_erasures
from app.domains.auth.models import User, UserRole
from app.domains.auth.repository import UserRepository
from app.domains.auth.retention import records_to_keep
from app.domains.auth.schemas import UserResponse
from app.domains.jobs.models import JobPost
from app.domains.jobs.repository import live_job_conditions
from app.domains.matching.quality import MatchQualityBand, match_quality
from app.services.ai.models import AIUsageLog

router = APIRouter(prefix="/admin", tags=["Admin Operations"])


async def get_admin_service(db: AsyncSession = Depends(get_db)) -> AdminService:
    return AdminService(db)


@router.get("/dashboard")
async def get_admin_dashboard(
    current_user: User = Depends(require_role(UserRole.ADMIN)),
    service: AdminService = Depends(get_admin_service),
):
    """Combined admin dashboard with stats, health, and recent activity."""
    stats = await service.get_platform_stats()
    return {
        "stats": stats,
        "status": "operational",
        "message": "Admin dashboard operational",
    }


@router.get("/stats", response_model=PlatformStatsResponse)
async def get_platform_stats(
    current_user: User = Depends(require_role(UserRole.ADMIN)),
    service: AdminService = Depends(get_admin_service),
) -> PlatformStatsResponse:
    """Get high-level platform statistics (Admin only)."""
    return await service.get_platform_stats()


@router.get("/kpis")
async def get_dashboard_kpis(
    current_user: User = Depends(require_role(UserRole.ADMIN)),
    db: AsyncSession = Depends(get_db),
) -> dict:
    """Dashboard KPI cards: users, sign-ups, live jobs, imports, revenue,
    subscriptions, posts and AI usage. Each figure is independent: one failing
    probe returns null for that card instead of failing the page."""
    from app.domains.billing.models import Invoice, Purchase, Subscription
    from app.domains.social.models import Post
    from app.domains.tasks.models import TaskRun
    from app.domains.tasks.service import TASK_IMPORT_SOURCE

    now = datetime.now(UTC)
    day, week, month = now - timedelta(days=1), now - timedelta(days=7), now - timedelta(days=30)

    async def one(stmt) -> int | None:  # noqa: ANN001
        try:
            return int(await db.scalar(stmt) or 0)
        except Exception:
            await db.rollback()
            return None

    def count(model, *where) -> object:  # noqa: ANN001
        return select(func.count()).select_from(model).where(*where)

    imports = (TaskRun.task_name == TASK_IMPORT_SOURCE, TaskRun.created_at >= day)
    purchases = await one(
        # Net of refunds, like the revenue screen: the two figures must agree.
        select(func.coalesce(func.sum(Purchase.amount_total - Purchase.amount_refunded), 0)).where(
            Purchase.paid_at >= month, Purchase.status.in_(["paid", "partially_refunded"])
        )
    )
    invoices = await one(
        select(func.coalesce(func.sum(Invoice.amount_paid), 0)).where(Invoice.created_at >= month)
    )
    return {
        "users": await one(count(User)),
        "signups_24h": await one(count(User, User.created_at >= day)),
        "signups_7d": await one(count(User, User.created_at >= week)),
        "jobs_live": await one(count(JobPost, *live_job_conditions())),
        "imports_ok_24h": await one(count(TaskRun, *imports, TaskRun.status == "SUCCEEDED")),
        "imports_failed_24h": await one(
            count(TaskRun, *imports, TaskRun.status.in_(["DEAD", "RETRYING", "FAILED"]))
        ),
        "revenue_30d_cents": (
            None if purchases is None or invoices is None else purchases + invoices
        ),
        "subscriptions_active": await one(
            count(Subscription, Subscription.status.in_(["active", "trialing"]))
        ),
        "posts": await one(count(Post)),
        "posts_24h": await one(count(Post, Post.created_at >= day)),
        "ai_tokens_24h": await one(
            select(func.coalesce(func.sum(AIUsageLog.total_tokens), 0)).where(
                AIUsageLog.created_at >= day
            )
        ),
        "ai_calls_24h": await one(count(AIUsageLog, AIUsageLog.created_at >= day)),
    }


@router.get("/sync-logs", response_model=list[ApiSyncLogResponse])
async def get_sync_logs(
    limit: int = Query(50, ge=1, le=200),
    current_user: User = Depends(require_role(UserRole.ADMIN)),
    service: AdminService = Depends(get_admin_service),
) -> list[ApiSyncLogResponse]:
    """Recent job-aggregator sync runs — source, status, counts, duration (Admin only)."""
    logs = await service.get_recent_syncs(limit=limit)
    return [ApiSyncLogResponse.model_validate(log) for log in logs]


@router.get("/activity-logs", response_model=list[ActivityLogResponse])
async def get_activity_logs(
    limit: int = Query(50, ge=1, le=200),
    current_user: User = Depends(require_role(UserRole.ADMIN)),
    service: AdminService = Depends(get_admin_service),
) -> list[ActivityLogResponse]:
    logs = await service.get_activity_logs(limit=limit)
    return [ActivityLogResponse.model_validate(log) for log in logs]


@router.get("/users", response_model=list[UserResponse])
async def list_all_users(
    response: Response,
    skip: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
    role: UserRole | None = Query(None),
    is_active: bool | None = Query(None, description="false lists suspended accounts"),
    q: str | None = Query(None, max_length=100, description="Search email or name"),
    current_user: User = Depends(require_role(UserRole.ADMIN)),
    db: AsyncSession = Depends(get_db),
) -> list[UserResponse]:
    """List all registered platform users (Admin only)."""
    repo = UserRepository(db)
    response.headers["X-Total-Count"] = str(await repo.count(role=role, is_active=is_active, q=q))
    users = await repo.list_users(skip=skip, limit=limit, role=role, is_active=is_active, q=q)
    return [UserResponse.model_validate(u) for u in users]


@router.get("/audit-events", response_model=list[AuditEventResponse])
async def list_audit_events(
    response: Response,
    skip: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=200),
    action: str | None = Query(None),
    action_prefix: str | None = Query(
        None,
        max_length=200,
        description="One or more comma-separated prefixes, e.g. 'auth.,admin.user.'",
    ),
    resource_type: str | None = Query(None),
    q: str | None = Query(
        None, max_length=200, description="Part of an action, target, id or actor email"
    ),
    current_user: User = Depends(require_role(UserRole.ADMIN)),
    db: AsyncSession = Depends(get_db),
) -> list[AuditEventResponse]:
    """Retrieve immutable platform audit events (Admin only)."""
    stmt = select(AuditEvent).order_by(AuditEvent.created_at.desc())
    if action:
        stmt = stmt.where(AuditEvent.action == action)
    if action_prefix:
        prefixes = [p.strip() for p in action_prefix.split(",") if p.strip()]
        stmt = stmt.where(
            or_(*(AuditEvent.action.startswith(p, autoescape=True) for p in prefixes))
        )
    if resource_type:
        stmt = stmt.where(AuditEvent.resource_type == resource_type)
    if q and q.strip():
        needle = q.strip()
        # The console shows "admin.user.role" as "Admin user role"; both spellings find it.
        spellings = {needle, needle.replace(" ", "."), needle.replace(" ", "_")}
        actors = select(User.id).where(
            or_(
                User.email.icontains(needle, autoescape=True),
                User.full_name.icontains(needle, autoescape=True),
            )
        )
        stmt = stmt.where(
            or_(
                *(AuditEvent.action.icontains(s, autoescape=True) for s in spellings),
                *(AuditEvent.resource_type.icontains(s, autoescape=True) for s in spellings),
                AuditEvent.resource_id == needle,
                AuditEvent.actor_id.in_(actors),
            )
        )
    total = await db.scalar(select(func.count()).select_from(stmt.order_by(None).subquery()))
    response.headers["X-Total-Count"] = str(total or 0)
    stmt = stmt.offset(skip).limit(limit)
    result = await db.execute(stmt)
    events = result.scalars().all()

    def target(event: AuditEvent) -> uuid.UUID | None:
        if event.resource_type != "user" or not event.resource_id:
            return None
        try:
            return uuid.UUID(event.resource_id)
        except ValueError:
            return None

    who = await people(db, [i for e in events for i in (e.actor_id, target(e))])
    out = []
    for e in events:
        item = AuditEventResponse.model_validate(e)
        actor = who.get(e.actor_id) if e.actor_id else None
        subject = target(e)
        item.actor_name, item.actor_email = name_of(actor), actor.email if actor else None
        item.resource_label = name_of(who.get(subject)) if subject else None
        out.append(item)
    return out


@router.patch("/users/{user_id}/status", response_model=UserResponse)
async def update_user_status(
    user_id: uuid.UUID,
    body: UserStatusUpdate,
    request: Request,
    current_user: User = Depends(require_role(UserRole.ADMIN)),
    db: AsyncSession = Depends(get_db),
) -> UserResponse:
    """Toggle user active / suspended status (Admin only)."""
    if user_id == current_user.id and not body.is_active:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST, detail="You cannot suspend your own account"
        )
    repo = UserRepository(db)
    user = await repo.get_by_id(user_id)
    if not user:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")
    user.is_active = body.is_active
    if not body.is_active:
        # Suspension also ends every existing session immediately.
        user.sessions_revoked_at = datetime.now(UTC)
    await AdminRepository(db).log_activity(
        current_user.id, "USER_STATUS_UPDATED", "USER", str(user.id), {"is_active": body.is_active}
    )
    await record_audit_event(
        db,
        "admin.user.status",
        "user",
        str(user.id),
        current_user.id,
        current_user.role.value,
        {"is_active": body.is_active, "reason": body.reason},
        request,
    )
    await db.commit()
    await db.refresh(user)
    return UserResponse.model_validate(user)


@router.patch("/users/{user_id}/role", response_model=UserResponse)
async def update_user_role(
    user_id: uuid.UUID,
    body: UserRoleUpdate,
    request: Request,
    current_user: User = Depends(require_role(UserRole.ADMIN)),
    db: AsyncSession = Depends(get_db),
) -> UserResponse:
    """Change a user's role, including promoting to ADMIN (Admin only).

    Distinct from PATCH /auth/role, which is self-service onboarding and
    explicitly forbids self-assigning ADMIN.
    """
    if user_id == current_user.id and body.role != UserRole.ADMIN:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST, detail="You cannot remove your own admin role"
        )
    repo = UserRepository(db)
    user = await repo.get_by_id(user_id)
    if not user:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")
    previous_role = user.role
    user.role = body.role
    if previous_role != body.role:
        # A role change takes effect on the next sign-in, not with an old session.
        user.sessions_revoked_at = datetime.now(UTC)
    await record_audit_event(
        db,
        "admin.user.role",
        "user",
        str(user.id),
        current_user.id,
        current_user.role.value,
        {"previous_role": previous_role.value, "new_role": body.role.value, "reason": body.reason},
        request,
    )
    await AdminRepository(db).log_activity(
        current_user.id,
        "USER_ROLE_UPDATED",
        "USER",
        str(user.id),
        {"previous_role": previous_role.value, "new_role": body.role.value},
    )
    await db.commit()
    await db.refresh(user)
    return UserResponse.model_validate(user)


@router.post("/users/{user_id}/revoke-sessions", response_model=UserResponse)
async def revoke_user_sessions(
    user_id: uuid.UUID,
    body: SessionRevoke,
    request: Request,
    current_user: User = Depends(require_role(UserRole.ADMIN)),
    db: AsyncSession = Depends(get_db),
) -> UserResponse:
    """Sign a user out everywhere: tokens issued before now stop working."""
    user = await UserRepository(db).get_by_id(user_id)
    if not user:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")
    user.sessions_revoked_at = datetime.now(UTC)
    await record_audit_event(
        db,
        "admin.user.revoke_sessions",
        "user",
        str(user.id),
        current_user.id,
        current_user.role.value,
        {"reason": body.reason},
        request,
    )
    await db.commit()
    await db.refresh(user)
    return UserResponse.model_validate(user)


@router.delete("/users/{user_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_user(
    user_id: uuid.UUID,
    current_user: User = Depends(require_role(UserRole.ADMIN)),
    db: AsyncSession = Depends(get_db),
) -> None:
    """Permanently delete a user and all dependent data (Admin only).

    Every FK to users.id is ON DELETE CASCADE at the database level, so
    this removes the user's profile, applications, notifications, etc.
    along with the row. Irreversible — intended for removing test/demo
    accounts, not for routine account closure (use status suspension for
    that).
    """
    if user_id == current_user.id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST, detail="Cannot delete your own account"
        )
    repo = UserRepository(db)
    user = await repo.get_by_id(user_id)
    if not user:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")
    kept = await records_to_keep(db, user.id)
    if kept:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"This account has {' and '.join(kept)} the other party relies on; suspend it instead.",
        )
    # The id identifies the account in the audit trail; no email is kept after deletion.
    await AdminRepository(db).log_activity(
        current_user.id, "USER_DELETED", "USER", str(user.id), {}
    )
    # Same erasure as self-service deletion: tombstone (the deleted user's
    # tokens can't re-create the account), resume file and Supabase user.
    await erase_account(db, user)
    return None


@router.post("/erasures/retry", response_model=dict[str, int])
async def retry_identity_erasures(
    current_user: User = Depends(require_role(UserRole.ADMIN)),
    db: AsyncSession = Depends(get_db),
) -> dict[str, int]:
    """Retry erasing Supabase users whose deletion failed when the account was
    deleted (Admin only). Returns how many were erased and how many remain."""
    result = await retry_pending_erasures(db)
    await AdminRepository(db).log_activity(
        current_user.id, "IDENTITY_ERASURE_RETRIED", "USER", "-", result
    )
    await db.commit()
    return result


@router.get("/jobs")
async def list_all_jobs(
    response: Response,
    q: str | None = Query(None, description="Title or company contains"),
    active: bool | None = Query(None),
    skip: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=200),
    current_user: User = Depends(require_role(UserRole.ADMIN)),
    db: AsyncSession = Depends(get_db),
):
    """All jobs for moderation — unlike GET /jobs this includes hidden (inactive) ones."""
    query = select(JobPost)
    if q:
        needle = q.strip()
        query = query.where(
            JobPost.title.icontains(needle, autoescape=True)
            | JobPost.company_name.icontains(needle, autoescape=True)
        )
    if active is not None:
        query = query.where(JobPost.is_active.is_(active))
    total = await db.scalar(query.with_only_columns(func.count(JobPost.id)))
    response.headers["X-Total-Count"] = str(total or 0)
    rows = (
        (await db.execute(query.order_by(JobPost.created_at.desc()).offset(skip).limit(limit)))
        .scalars()
        .all()
    )
    return [
        {
            "id": j.id,
            "title": j.title,
            "company_name": j.company_name,
            "location": j.location,
            "source": j.source,
            "is_active": j.is_active,
            "posted_at": j.posted_at,
        }
        for j in rows
    ]


@router.patch("/jobs/{job_id}/status")
async def update_job_status(
    job_id: uuid.UUID,
    body: JobStatusUpdate,
    request: Request,
    current_user: User = Depends(require_role(UserRole.ADMIN)),
    db: AsyncSession = Depends(get_db),
):
    job = await db.get(JobPost, job_id)
    if not job:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Job not found")
    job.is_active = body.is_active
    await AdminRepository(db).log_activity(
        current_user.id,
        "JOB_STATUS_UPDATED",
        "JOB",
        str(job.id),
        {"is_active": body.is_active, "source": job.source},
    )
    await record_audit_event(
        db,
        "admin.job.status",
        "job",
        str(job.id),
        current_user.id,
        current_user.role.value,
        {"title": job.title, "is_active": body.is_active, "reason": body.reason},
        request,
    )
    await db.commit()
    await db.refresh(job)
    return {"id": job.id, "is_active": job.is_active}


@router.delete("/jobs/{job_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_job(
    job_id: uuid.UUID,
    request: Request,
    reason: str | None = Query(None, max_length=500, description="Recorded in the audit log"),
    current_user: User = Depends(require_role(UserRole.ADMIN)),
    db: AsyncSession = Depends(get_db),
) -> None:
    """Permanently delete a job posting (Admin only).

    Distinct from PATCH /jobs/{id}/status (pause/activate, keeps the row):
    this actually removes the row, for cleaning up test/demo listings that
    should not exist in production at all.
    """
    job = await db.get(JobPost, job_id)
    if not job:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Job not found")
    await AdminRepository(db).log_activity(
        current_user.id,
        "JOB_DELETED",
        "JOB",
        str(job.id),
        {"title": job.title, "source": job.source},
    )
    await record_audit_event(
        db,
        "admin.job.delete",
        "job",
        str(job.id),
        current_user.id,
        current_user.role.value,
        {"title": job.title, "source": job.source, "reason": reason},
        request,
    )
    await db.delete(job)
    await db.commit()
    return None


@router.post("/jobs/reclean-text")
async def reclean_job_text(
    current_user: User = Depends(require_role(UserRole.ADMIN)),
    db: AsyncSession = Depends(get_db),
) -> dict:
    """Re-run HTML-entity/mojibake cleanup over existing job rows (Admin only).

    JobRepository.upsert_external_job always re-cleans title/company_name/
    description on every sync, so this only matters for legacy rows whose
    source listing has since expired from the aggregator's feed and will
    therefore never be re-synced -- a small, permanently-stale tail from
    before clean_text() covered every field it does today.
    """
    from app.domains.jobs.aggregators.base import BaseAggregator

    result = await db.execute(select(JobPost))
    jobs = result.scalars().all()
    changed = 0
    for job in jobs:
        new_title = BaseAggregator.clean_text(job.title)
        new_company = BaseAggregator.clean_text(job.company_name)
        new_description = BaseAggregator.clean_rich_text(job.description)
        if (
            new_title != job.title
            or new_company != job.company_name
            or new_description != job.description
        ):
            job.title = new_title
            job.company_name = new_company
            job.description = new_description
            changed += 1
    await AdminRepository(db).log_activity(
        current_user.id,
        "JOBS_TEXT_RECLEANED",
        "JOB",
        "bulk",
        {"scanned": len(jobs), "changed": changed},
    )
    await db.commit()
    return {"scanned": len(jobs), "changed": changed}


@router.get("/feature-flags", response_model=FeatureFlagsResponse)
async def get_feature_flags(
    current_user: User = Depends(require_role(UserRole.ADMIN)),
) -> FeatureFlagsResponse:
    """Current on/off state of every registered feature flag (Admin only).

    Read-only: flag values come from process env vars / `.env` only (see
    app.core.feature_flags) -- there is no runtime toggle endpoint yet. Lets
    an admin confirm what's actually enabled without redeploying or reading
    server env vars directly.
    """
    return FeatureFlagsResponse(flags=get_all_flags())


@router.get("/matching/quality", response_model=list[MatchQualityBand])
async def get_match_quality(
    current_user: User = Depends(require_role(UserRole.ADMIN)),
    db: AsyncSession = Depends(get_db),
) -> list[MatchQualityBand]:
    """Match quality by score band from members' own actions (A-10): saved, applied, not relevant."""
    return await match_quality(db)


@router.get("/ai-usage", response_model=AIUsageStatsResponse)
async def get_ai_usage_stats(
    current_user: User = Depends(require_role(UserRole.ADMIN)),
    db: AsyncSession = Depends(get_db),
) -> AIUsageStatsResponse:
    """Get aggregated AI LLM usage metrics, token counts, model distribution, and cost estimates (Admin only).

    Reads `app.services.ai.models.AIUsageLog` -- the row `AIService._record_usage` writes for
    every completion attempt made through `LLMClient` -- rather than `ActivityLog`. The
    ActivityLog-based version of this endpoint queried `details["prompt_tokens"]` on
    "AI_%"-prefixed activity rows, but nothing ever wrote that field onto those rows, so it
    always reported ~0 tokens/cost, and its `model_breakdown`/`feature_breakdown` were
    hardcoded literals (`{"qwen2.5": total_calls}`, `{"resume_parser": ..., "project_planner": 2}`)
    unrelated to any actual call -- a dashboard number that looked real but wasn't.
    """
    result = await db.execute(
        select(
            func.count(AIUsageLog.id),
            func.coalesce(func.sum(AIUsageLog.prompt_tokens), 0),
            func.coalesce(func.sum(AIUsageLog.completion_tokens), 0),
        )
    )
    total_calls, prompt_tokens, completion_tokens = result.one()
    total_tokens = prompt_tokens + completion_tokens
    # Blended flat-rate estimate (@ $0.002/1k tokens) -- AIUsageLog doesn't persist the
    # per-call LiteLLM cost (that's logged, not stored -- see LLMClient.complete()'s
    # "AI completion succeeded" log line), so this is a conservative aggregate, not an
    # exact bill.
    estimated_cost = round((total_tokens / 1000.0) * 0.002, 4)

    model_rows = (
        await db.execute(
            select(AIUsageLog.provider_model, func.count(AIUsageLog.id)).group_by(
                AIUsageLog.provider_model
            )
        )
    ).all()
    model_breakdown = {(model or "unknown"): count for model, count in model_rows}

    feature_rows = (
        await db.execute(
            select(AIUsageLog.prompt_key, func.count(AIUsageLog.id)).group_by(AIUsageLog.prompt_key)
        )
    ).all()
    feature_breakdown = {(key or "uncategorized"): count for key, count in feature_rows}

    now = datetime.now(UTC)
    month = now.replace(day=1, hour=0, minute=0, second=0, microsecond=0)

    async def total(expr, *where) -> int:  # noqa: ANN001
        return int(await db.scalar(select(expr).where(*where)) or 0)

    calls = func.count(AIUsageLog.id)
    tokens = func.coalesce(func.sum(AIUsageLog.total_tokens), 0)
    last_day = AIUsageLog.created_at >= now - timedelta(days=1)

    return AIUsageStatsResponse(
        total_calls=total_calls or 0,
        total_prompt_tokens=prompt_tokens or 0,
        total_completion_tokens=completion_tokens or 0,
        total_tokens=total_tokens or 0,
        estimated_cost_usd=estimated_cost,
        model_breakdown=model_breakdown,
        feature_breakdown=feature_breakdown,
        failed_calls=await total(calls, func.upper(AIUsageLog.status).in_(("FAILED", "ERROR"))),
        calls_24h=await total(calls, last_day),
        tokens_24h=await total(tokens, last_day),
        # The platform cap counts per UTC day, so use against it must too.
        tokens_today=await total(
            tokens, AIUsageLog.created_at >= now.replace(hour=0, minute=0, second=0, microsecond=0)
        ),
        tokens_this_month=await total(tokens, AIUsageLog.created_at >= month),
        global_daily_tokens=settings.AI_GLOBAL_DAILY_TOKENS,
        free_calls_per_week=settings.AI_FREE_CALLS_PER_WEEK,
    )


async def _check_postgres(db: AsyncSession) -> ServiceHealthStatus:
    started = time.monotonic()
    try:
        await db.execute(select(1))
        return ServiceHealthStatus(
            service="PostgreSQL Database Pool",
            status="OPERATIONAL",
            latency_ms=round((time.monotonic() - started) * 1000, 1),
        )
    except Exception:
        return ServiceHealthStatus(
            service="PostgreSQL Database Pool",
            status="DOWN",
            latency_ms=round((time.monotonic() - started) * 1000, 1),
        )


async def _check_redis() -> ServiceHealthStatus:
    started = time.monotonic()
    client: Redis = Redis.from_url(settings.redis_url, socket_connect_timeout=1, socket_timeout=1)
    try:
        await client.ping()
        return ServiceHealthStatus(
            service="Redis Cache & Session Broker",
            status="OPERATIONAL",
            latency_ms=round((time.monotonic() - started) * 1000, 1),
        )
    except Exception:
        return ServiceHealthStatus(
            service="Redis Cache & Session Broker",
            status="DOWN",
            latency_ms=round((time.monotonic() - started) * 1000, 1),
        )
    finally:
        await client.aclose()


def _storage_ping():
    # Use the app's real, shared S3 client rather than a fresh one-off
    # client. Three earlier attempts here each built a dedicated client
    # with disabled retries and an explicit short timeout (to bound the
    # check's latency, since wrapping the real cached client in
    # asyncio.wait_for only abandons *waiting* client-side while the
    # blocking call keeps running against botocore's tens-of-seconds
    # default -- the original cause of this endpoint's 4-6s production bug,
    # see 9fa91fd) -- but every one of them then failed in production even
    # though real resume uploads succeeded via this exact client at the
    # exact same time. The remaining difference: retries={"max_attempts": 0}
    # meant a single transient connection hiccup failed the check outright,
    # where the real client's default retry behavior recovers from exactly
    # that. Bounding the *outer* wait instead (see _check_minio) keeps the
    # dashboard responsive while still letting a slow-but-working
    # connection succeed the way real traffic does.
    from app.core.storage import get_s3_client, primary_bucket

    client = get_s3_client()
    bucket = primary_bucket(settings.MINIO_BUCKET_RESUMES)
    # The resumes bucket accepts only PDF/DOCX (DATA-01), so the probe is a
    # PDF-typed object.
    key = "_health/ping.pdf"
    client.put_object(
        Bucket=bucket, Key=key, Body=b"%PDF-1.4 health check", ContentType="application/pdf"
    )
    client.get_object(Bucket=bucket, Key=key)


async def _check_minio() -> ServiceHealthStatus:
    started = time.monotonic()
    try:
        # boto3 is sync — run in a thread so it doesn't block the event loop.
        # A generous outer bound (matching how long a legitimate but slow
        # connection has taken in production) keeps a true outage from
        # hanging the dashboard, while giving a merely-slow-but-working
        # connection room to actually succeed.
        await asyncio.wait_for(asyncio.to_thread(_storage_ping), timeout=8.0)
        return ServiceHealthStatus(
            service=_storage_label(),
            status="OPERATIONAL",
            latency_ms=round((time.monotonic() - started) * 1000, 1),
        )
    except Exception:
        return ServiceHealthStatus(
            service=_storage_label(),
            status="DOWN",
            latency_ms=round((time.monotonic() - started) * 1000, 1),
        )


async def _check_supabase_auth() -> ServiceHealthStatus:
    """Supabase Auth's public JWKS — what the API needs to verify every sign-in token."""
    started = time.monotonic()
    name = "Supabase Auth"
    if not settings.SUPABASE_URL:
        return ServiceHealthStatus(service=name, status="DOWN", latency_ms=0.0)
    try:
        url = f"{settings.SUPABASE_URL.rstrip('/')}/auth/v1/.well-known/jwks.json"
        async with httpx.AsyncClient(timeout=1.5) as client:
            resp = await client.get(url)
        healthy = resp.status_code == 200 and bool(resp.json().get("keys"))
        return ServiceHealthStatus(
            service=name,
            status="OPERATIONAL" if healthy else "DOWN",
            latency_ms=round((time.monotonic() - started) * 1000, 1),
        )
    except Exception:
        return ServiceHealthStatus(
            service=name, status="DOWN", latency_ms=round((time.monotonic() - started) * 1000, 1)
        )


async def _check_brevo() -> ServiceHealthStatus:
    """Brevo's account endpoint with the API key; DISABLED when email is not Brevo."""
    started = time.monotonic()
    name = "Brevo (email)"
    if not settings.BREVO_API_KEY:
        return ServiceHealthStatus(service=name, status="DISABLED", latency_ms=0.0)
    try:
        async with httpx.AsyncClient(timeout=1.5) as client:
            resp = await client.get(
                "https://api.brevo.com/v3/account", headers={"api-key": settings.BREVO_API_KEY}
            )
        status_ = "OPERATIONAL" if resp.status_code == 200 else "DOWN"
    except Exception:
        status_ = "DOWN"
    return ServiceHealthStatus(
        service=name, status=status_, latency_ms=round((time.monotonic() - started) * 1000, 1)
    )


def _storage_label() -> str:
    if settings.OCI_S3_ENDPOINT:
        return "Oracle Object Storage"
    return f"Object Storage ({settings.STORAGE_PROVIDER.upper()})"


async def _check_workos_auth() -> ServiceHealthStatus:
    """WorkOS AuthKit's JWKS: what the API needs to verify staff and member sign-ins."""
    started = time.monotonic()
    name = "WorkOS AuthKit"
    try:
        async with httpx.AsyncClient(timeout=1.5) as client:
            resp = await client.get(settings.WORKOS_JWKS_URL)
        healthy = resp.status_code == 200 and bool(resp.json().get("keys"))
        status_ = "OPERATIONAL" if healthy else "DOWN"
    except Exception:
        status_ = "DOWN"
    return ServiceHealthStatus(
        service=name, status=status_, latency_ms=round((time.monotonic() - started) * 1000, 1)
    )


# Containers of the production compose stack the API can reach on the internal
# network (infra/docker/docker-compose.prod.yml). Worker and scheduler have no
# HTTP port: their PostgreSQL heartbeats stand in for a probe.
DEPLOY_PROBES: tuple[tuple[str, str], ...] = (
    ("web", "http://web:3000/api/version"),
    ("admin", "http://admin:8080/"),
    ("caddy", "http://caddy:80/"),
)


@router.get("/deploy/status")
async def get_deploy_status(
    current_user: User = Depends(require_role(UserRole.ADMIN)),
    db: AsyncSession = Depends(get_db),
) -> dict:
    """Read-only deploy view: the live git SHAs (API and web) and per-container
    health. Used by `/rap deploy status` and the console's System status."""
    from app.domains.tasks.service import TaskService

    async def probe(name: str, url: str) -> dict:
        started = time.monotonic()
        try:
            async with httpx.AsyncClient(timeout=2.0, follow_redirects=False) as client:
                resp = await client.get(url)
            body: dict = {}
            if "json" in resp.headers.get("content-type", ""):
                try:
                    body = resp.json() if isinstance(resp.json(), dict) else {}
                except ValueError:
                    body = {}
            healthy = resp.status_code < 500
            return {
                "name": name,
                "status": "healthy" if healthy else "unhealthy",
                "detail": f"HTTP {resp.status_code}",
                "git_sha": body.get("git_sha") or body.get("sha") or body.get("commit"),
                "latency_ms": round((time.monotonic() - started) * 1000, 1),
            }
        except Exception as exc:
            return {
                "name": name,
                "status": "unreachable",
                "detail": type(exc).__name__,
                "git_sha": None,
                "latency_ms": round((time.monotonic() - started) * 1000, 1),
            }

    pg, rd, *http = await asyncio.gather(
        asyncio.wait_for(_check_postgres(db), timeout=3.0),
        asyncio.wait_for(_check_redis(), timeout=3.0),
        *(probe(n, u) for n, u in DEPLOY_PROBES),
        return_exceptions=True,
    )
    containers: list[dict] = [
        {
            "name": "api",
            "status": "healthy",
            "detail": "answering this request",
            "git_sha": settings.GIT_SHA,
        },
    ]
    for name, res in (("postgres", pg), ("redis", rd)):
        ok = isinstance(res, ServiceHealthStatus) and res.status == "OPERATIONAL"
        containers.append({"name": name, "status": "healthy" if ok else "unhealthy"})
    containers += [r for r in http if isinstance(r, dict)]
    try:
        liveness = await TaskService(db).liveness()
    except Exception:
        liveness = {}
    for kind in ("worker", "scheduler"):
        live = liveness.get(kind) or {}
        fresh = int(live.get("fresh", 0) or 0)
        containers.append(
            {
                "name": kind,
                # Known kind (it has sent heartbeats) with none fresh: down. Never heard from: unknown.
                "status": "healthy" if fresh else ("unhealthy" if live else "unknown"),
                "detail": f"{fresh}/{live.get('count', 0)} fresh heartbeats",
            }
        )
    return {
        "environment": settings.APP_ENV,
        "containers": containers,
        "healthy": all(c["status"] == "healthy" for c in containers),
        "checked_at": datetime.now(UTC).isoformat(),
    }


@router.get("/health/details", response_model=SystemHealthDetailResponse)
async def get_system_health_details(
    current_user: User = Depends(require_role(UserRole.ADMIN)),
    db: AsyncSession = Depends(get_db),
) -> SystemHealthDetailResponse:
    """Detailed health check for the core subsystems (Postgres, Redis, object storage, sign-in).

    Each subsystem is checked directly (a real Postgres query, a real Redis PING,
    a real S3 list-buckets call, a real Supabase Auth health call) rather than reported
    as a static value — a prior version of this endpoint hardcoded every non-Postgres
    row to "OPERATIONAL", which meant it could never reflect a real outage.
    """
    checks = [
        ("PostgreSQL Database Pool", _check_postgres(db)),
        ("Redis Cache & Session Broker", _check_redis()),
        ("Object Storage", _check_minio()),
        ("Brevo (email)", _check_brevo()),
    ]
    # Sign-in: WorkOS AuthKit. Supabase is checked only while it is still the
    # primary provider; once WorkOS is primary it is not part of the stack.
    if settings.workos_enabled:
        checks.append(("WorkOS AuthKit", _check_workos_auth()))
    if (
        settings.AUTH_ACCEPT_SUPABASE
        and settings.SUPABASE_URL
        and settings.AUTH_PRIMARY_PROVIDER != "workos"
    ):
        checks.append(("Supabase Auth", _check_supabase_auth()))
    # Belt-and-suspenders cap on top of each check's own internal timeout —
    # a slow/misbehaving dependency should never be able to push this
    # admin-only diagnostics endpoint anywhere near the frontend's request
    # timeout, regardless of what any individual check does internally.
    results = await asyncio.gather(
        *(asyncio.wait_for(coro, timeout=3.0) for _, coro in checks),
        return_exceptions=True,
    )
    services = [
        r
        if isinstance(r, ServiceHealthStatus)
        else ServiceHealthStatus(service=name, status="DOWN", latency_ms=3000.0)
        for (name, _), r in zip(checks, results, strict=False)
    ]
    # A provider that is deliberately not configured reports DISABLED and does
    # not count against the overall status.
    overall_status = (
        "OPERATIONAL"
        if all(s.status in ("OPERATIONAL", "UNKNOWN", "DISABLED") for s in services)
        else "DEGRADED"
    )

    return SystemHealthDetailResponse(
        overall_status=overall_status,
        services=services,
        timestamp=datetime.now(UTC),
    )
