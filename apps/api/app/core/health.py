"""
Enterprise Health & Diagnostic Subsystem — Remote AI Platform.

Provides distinct liveness, readiness, and dependency diagnostics endpoints:
- /health/live: Process liveness (fast, non-blocking 200 OK if FastAPI event loop is running)
- /health/ready: Readiness probe checking PostgreSQL and Redis broker connectivity
- /health/dependencies: Deep inspection of all backing services (DB, Redis, S3/MinIO, LiteLLM, Job Aggregators)
- /health: Backward-compatible alias for readiness check
"""

import asyncio
import time
from datetime import UTC, datetime
from typing import Any

import httpx
from fastapi import APIRouter, Depends, Response, status
from pydantic import BaseModel
from redis.asyncio import Redis
from sqlalchemy import func, select, text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.database import get_db
from app.core.logging import get_logger
from app.domains.auth.dependencies import require_role
from app.domains.auth.models import User, UserRole
from app.services.ai.models import AIUsageLog

router = APIRouter(tags=["Health & Operations"])


class ServiceCheckResult(BaseModel):
    service: str
    status: str  # HEALTHY, DEGRADED, DOWN, UNKNOWN
    latency_ms: float
    checked_at: str
    details: dict[str, Any] | None = None
    error: str | None = None


class HealthLiveResponse(BaseModel):
    status: str = "HEALTHY"
    version: str
    environment: str
    timestamp: str


class HealthVersionResponse(BaseModel):
    service: str = "remote-ai-platform-api"
    version: str
    git_sha: str
    environment: str
    timestamp: str


class HealthReadyResponse(BaseModel):
    status: str  # HEALTHY, DEGRADED, DOWN
    version: str
    environment: str
    timestamp: str
    services: dict[str, ServiceCheckResult]


# ── Dependency Check Helpers ──────────────────────────────────────────────────


async def _check_database(db: AsyncSession) -> ServiceCheckResult:
    started = time.perf_counter()
    checked_at = datetime.now(UTC).isoformat()
    try:
        await db.execute(text("SELECT 1"))
        latency_ms = round((time.perf_counter() - started) * 1000, 2)
        return ServiceCheckResult(
            service="PostgreSQL Database Pool",
            status="HEALTHY",
            latency_ms=latency_ms,
            checked_at=checked_at,
        )
    except Exception as exc:
        latency_ms = round((time.perf_counter() - started) * 1000, 2)
        return ServiceCheckResult(
            service="PostgreSQL Database Pool",
            status="DOWN",
            latency_ms=latency_ms,
            checked_at=checked_at,
            error=_public_error(exc),
        )


async def _check_redis() -> ServiceCheckResult:
    started = time.perf_counter()
    checked_at = datetime.now(UTC).isoformat()
    client: Redis | None = None
    try:
        client = Redis.from_url(
            settings.redis_url,
            socket_connect_timeout=1.5,
            socket_timeout=1.5,
        )
        if client is not None:
            await client.ping()
        latency_ms = round((time.perf_counter() - started) * 1000, 2)
        return ServiceCheckResult(
            service="Redis Broker & Cache",
            status="HEALTHY",
            latency_ms=latency_ms,
            checked_at=checked_at,
        )
    except Exception as exc:
        latency_ms = round((time.perf_counter() - started) * 1000, 2)
        return ServiceCheckResult(
            service="Redis Broker & Cache",
            status="DOWN",
            latency_ms=latency_ms,
            checked_at=checked_at,
            error=_public_error(exc),
        )
    finally:
        if client:
            await client.aclose()


def _probe_s3_storage_sync() -> None:
    from app.core.storage import _client, _endpoint_url

    timeouts: dict[str, Any] = {
        "connect_timeout": 1.5,
        "read_timeout": 1.5,
        "retries": {"max_attempts": 0},
    }
    if settings.STORAGE_PROVIDER == "r2":
        client = _client(
            _endpoint_url(),
            settings.R2_ACCESS_KEY_ID,
            settings.R2_SECRET_ACCESS_KEY,
            region="auto",
            timeouts=timeouts,
        )
        # R2 API tokens are scoped to buckets; head the files bucket instead of listing.
        from app.core.storage import primary_bucket

        client.head_bucket(Bucket=primary_bucket(settings.FILES_BUCKET))
        return
    client = _client(
        _endpoint_url(), settings.MINIO_ACCESS_KEY, settings.MINIO_SECRET_KEY, timeouts=timeouts
    )
    client.list_buckets()


async def _check_storage() -> ServiceCheckResult:
    started = time.perf_counter()
    checked_at = datetime.now(UTC).isoformat()
    try:
        await asyncio.wait_for(asyncio.to_thread(_probe_s3_storage_sync), timeout=2.0)
        latency_ms = round((time.perf_counter() - started) * 1000, 2)
        return ServiceCheckResult(
            service=f"Object Storage ({settings.STORAGE_PROVIDER.upper()})",
            status="HEALTHY",
            latency_ms=latency_ms,
            checked_at=checked_at,
        )
    except Exception as exc:
        latency_ms = round((time.perf_counter() - started) * 1000, 2)
        return ServiceCheckResult(
            service=f"Object Storage ({settings.STORAGE_PROVIDER.upper()})",
            status="DOWN",
            latency_ms=latency_ms,
            checked_at=checked_at,
            error=_public_error(exc),
        )


logger = get_logger("health")


def _public_error(exc: Exception) -> str:
    """Health endpoints are public: in production, log the detail and return a
    generic message so connection strings and internals never leak."""
    if settings.is_production:
        logger.warning("Health check failed", error=str(exc)[:300])
        return "unavailable"
    return str(exc)[:120]


async def _check_ai_provider() -> ServiceCheckResult:
    started = time.perf_counter()
    checked_at = datetime.now(UTC).isoformat()
    provider = settings.AI_PROVIDER.lower()
    if provider == "auto":
        from app.agents.model_config import configured_free_tier_models, provider_of

        models = configured_free_tier_models()
        providers = sorted({provider_of(m) for m in models})
        return ServiceCheckResult(
            service="AI Provider (free-tier chain)",
            status="HEALTHY" if models else "DOWN",
            latency_ms=round((time.perf_counter() - started) * 1000, 2),
            checked_at=checked_at,
            details={"providers": providers},
            error=None if models else "No AI provider key is configured",
        )
    if provider == "ollama":
        url = f"{settings.OLLAMA_BASE_URL}/api/tags"
        try:
            async with httpx.AsyncClient(timeout=2.0) as client:
                resp = await client.get(url)
            status_val = "HEALTHY" if resp.status_code == 200 else "DEGRADED"
            latency_ms = round((time.perf_counter() - started) * 1000, 2)
            return ServiceCheckResult(
                service=f"AI Provider ({provider})",
                status=status_val,
                latency_ms=latency_ms,
                checked_at=checked_at,
            )
        except Exception as exc:
            latency_ms = round((time.perf_counter() - started) * 1000, 2)
            return ServiceCheckResult(
                service=f"AI Provider ({provider})",
                status="DOWN",
                latency_ms=latency_ms,
                checked_at=checked_at,
                error=_public_error(exc),
            )
    else:
        # For cloud providers (Groq/OpenAI), verify API key presence
        latency_ms = round((time.perf_counter() - started) * 1000, 2)
        has_key = bool(settings.AI_API_KEY or settings.GROQ_API_KEY or settings.OPENAI_API_KEY)
        return ServiceCheckResult(
            service=f"AI Provider ({provider})",
            status="HEALTHY" if has_key else "DEGRADED",
            latency_ms=latency_ms,
            checked_at=checked_at,
            details={"configured": has_key},
            error=None if has_key else "No API key configured for cloud AI provider",
        )


# ── Health Route Definitions ──────────────────────────────────────────────────


@router.get(
    "/health/version",
    response_model=HealthVersionResponse,
    summary="Service version and git commit SHA",
)
async def health_version() -> HealthVersionResponse:
    """Return current service version, git commit SHA, and environment without secrets."""
    return HealthVersionResponse(
        service="remote-ai-platform-api",
        version=settings.APP_VERSION,
        git_sha=settings.GIT_SHA,
        environment=settings.APP_ENV,
        timestamp=datetime.now(UTC).isoformat(),
    )


@router.get("/health/live", response_model=HealthLiveResponse, summary="Process liveness check")
async def health_liveness() -> HealthLiveResponse:
    """Fast non-blocking liveness probe to verify FastAPI process event loop is active."""
    return HealthLiveResponse(
        status="HEALTHY",
        version=settings.APP_VERSION,
        environment=settings.APP_ENV,
        timestamp=datetime.now(UTC).isoformat(),
    )


@router.get("/health/ready", response_model=HealthReadyResponse, summary="Service readiness check")
async def health_readiness(
    response: Response,
    db: AsyncSession = Depends(get_db),
) -> HealthReadyResponse:
    """Readiness probe checking core database and broker connectivity."""
    db_result, redis_result = await asyncio.gather(
        _check_database(db),
        _check_redis(),
        return_exceptions=False,
    )

    services = {
        "database": db_result,
        "redis": redis_result,
    }
    # Informational: background worker/scheduler liveness from PostgreSQL heartbeats.
    # Never changes the overall verdict (the API serves without workers).
    try:
        from app.domains.tasks.service import TaskService

        liveness = await TaskService(db).liveness()
        for kind in ("worker", "scheduler"):
            entry = liveness.get(kind)
            if entry is None:
                hb_status, detail = "UNKNOWN", {"heartbeats": 0}
            elif entry["fresh"] > 0:
                hb_status, detail = "HEALTHY", entry
            else:
                hb_status, detail = "DEGRADED", entry
            services[kind] = ServiceCheckResult(
                service=f"Background {kind}",
                status=hb_status,
                latency_ms=0.0,
                checked_at=datetime.now(UTC).isoformat(),
                details=detail,
            )
    except Exception as exc:  # table missing before migration, etc.
        logger.debug("worker liveness unavailable", error=type(exc).__name__)

    if db_result.status == "DOWN":
        overall = "DOWN"
        response.status_code = status.HTTP_503_SERVICE_UNAVAILABLE
    elif redis_result.status == "DOWN":
        overall = "DEGRADED"
        response.status_code = status.HTTP_200_OK
    else:
        overall = "HEALTHY"
        response.status_code = status.HTTP_200_OK

    _alert_degradations(services)
    return HealthReadyResponse(
        status=overall,
        version=settings.APP_VERSION,
        environment=settings.APP_ENV,
        timestamp=datetime.now(UTC).isoformat(),
        services=services,
    )


@router.get(
    "/health/dependencies",
    response_model=HealthReadyResponse,
    summary="Deep dependencies diagnostic",
)
async def health_dependencies(
    response: Response,
    db: AsyncSession = Depends(get_db),
    _admin: User = Depends(require_role(UserRole.ADMIN)),
) -> HealthReadyResponse:
    """Deep dependency inspection checking DB, Redis, S3 Storage, and AI provider.

    Administrators only: every call probes each backing service and names the
    configured providers. Load balancers use /health/ready.
    """
    db_result, redis_result, storage_result, ai_result = await asyncio.gather(
        _check_database(db),
        _check_redis(),
        _check_storage(),
        _check_ai_provider(),
        return_exceptions=False,
    )
    # "Configured" is not "working": add when AI calls last succeeded and failed.
    last_success = await db.scalar(
        select(func.max(AIUsageLog.created_at)).where(AIUsageLog.status == "SUCCESS")
    )
    last_failure = await db.scalar(
        select(func.max(AIUsageLog.created_at)).where(AIUsageLog.status == "FAILED")
    )
    ai_result.details = {
        **(ai_result.details or {}),
        "last_success_at": last_success.isoformat() if last_success else None,
        "last_failure_at": last_failure.isoformat() if last_failure else None,
    }

    services = {
        "database": db_result,
        "redis": redis_result,
        "storage": storage_result,
        "ai_provider": ai_result,
    }

    if db_result.status == "DOWN":
        overall = "DOWN"
        response.status_code = status.HTTP_503_SERVICE_UNAVAILABLE
    elif any(s.status == "DOWN" for s in services.values()):
        overall = "DEGRADED"
        response.status_code = status.HTTP_200_OK
    else:
        overall = "HEALTHY"
        response.status_code = status.HTTP_200_OK

    _alert_degradations(services)
    return HealthReadyResponse(
        status=overall,
        version=settings.APP_VERSION,
        environment=settings.APP_ENV,
        timestamp=datetime.now(UTC).isoformat(),
        services=services,
    )


@router.get("/health", summary="Standard health check (Readiness alias)")
async def health_check_legacy(
    response: Response,
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    """Legacy health check endpoint returning format expected by Docker and monitoring."""
    ready_resp = await health_readiness(response, db)
    return {
        "status": "ok" if ready_resp.status in ("HEALTHY", "DEGRADED") else "down",
        "version": ready_resp.version,
        "environment": ready_resp.environment,
        "services": {
            k: v.status.lower()
            if v.status == "HEALTHY"
            else f"{v.status.lower()}: {v.error or ''}".strip()
            for k, v in ready_resp.services.items()
        },
    }


@router.get("/health/ingestion", summary="Job ingestion freshness per source (OBS-01/OBS-03)")
async def ingestion_health(db: AsyncSession = Depends(get_db)) -> dict[str, Any]:
    """Per configured job source: last attempt and its outcome, last success and
    what it fetched, and failures since. Every configured source is listed even
    with no recent log, so a source that never succeeded or stopped running is
    visible (`last_success_at` null) rather than silently missing. Public:
    source names and counts are already public; nothing about any person is
    returned (erasures are a count)."""
    from datetime import timedelta

    from app.domains.admin.models import ApiSyncLog
    from app.domains.auth.models import DeletedIdentity
    from app.domains.jobs.service import AGGREGATORS

    def _aware(ts: datetime) -> datetime:
        return ts if ts.tzinfo is not None else ts.replace(tzinfo=UTC)  # SQLite drops the offset

    now = datetime.now(UTC)
    since = now - timedelta(days=14)
    configured = [a.source_name for a in AGGREGATORS]
    sources: dict[str, dict[str, Any]] = {
        name: {
            "configured": True,
            "last_attempt_at": None,
            "last_status": None,
            "last_success_at": None,
            "last_success_fetched": None,
            "failures_since_success": 0,
            "hours_since_success": None,
        }
        for name in configured
    }
    rows = (
        await db.execute(
            select(
                ApiSyncLog.source, ApiSyncLog.status, ApiSyncLog.jobs_fetched, ApiSyncLog.created_at
            )
            .where(ApiSyncLog.created_at >= since)
            .order_by(ApiSyncLog.created_at.desc())
        )
    ).all()
    for source, status_, fetched, created_at in rows:
        created_at = _aware(created_at)
        entry = sources.setdefault(
            source,
            {
                "configured": False,
                "last_attempt_at": None,
                "last_status": None,
                "last_success_at": None,
                "last_success_fetched": None,
                "failures_since_success": 0,
                "hours_since_success": None,
            },
        )
        if entry["last_attempt_at"] is None:
            entry["last_attempt_at"] = created_at.isoformat()
            entry["last_status"] = status_
        if entry["last_success_at"] is not None:
            continue  # newest first: everything older than the last success is history
        if status_ == "SUCCESS":
            entry["last_success_at"] = created_at.isoformat()
            entry["last_success_fetched"] = fetched
            entry["hours_since_success"] = round((now - created_at).total_seconds() / 3600, 1)
        elif status_ != "DISABLED":
            entry["failures_since_success"] += 1
    # A configured source with no success in the window: look further back, so
    # "failing for 15 days" and "never succeeded" are told apart.
    missing = [n for n in configured if sources[n]["last_success_at"] is None]
    if missing:
        older = (
            await db.execute(
                select(ApiSyncLog.source, func.max(ApiSyncLog.created_at))
                .where(ApiSyncLog.source.in_(missing), ApiSyncLog.status == "SUCCESS")
                .group_by(ApiSyncLog.source)
            )
        ).all()
        for source, created_at in older:
            created_at = _aware(created_at)
            sources[source]["last_success_at"] = created_at.isoformat()
            sources[source]["hours_since_success"] = round(
                (now - created_at).total_seconds() / 3600, 1
            )
    overdue = await db.scalar(
        select(func.count())
        .select_from(DeletedIdentity)
        .where(
            DeletedIdentity.pending_subject.is_not(None),
            DeletedIdentity.deleted_at < now - timedelta(hours=24),
        )
    )
    return {
        "checked_at": now.isoformat(),
        "sources": sources,
        "identity_erasures_overdue": int(overdue or 0),
    }


def _alert_degradations(services: dict[str, ServiceCheckResult]) -> None:
    """#alerts-critical when a health component is DOWN/DEGRADED (deduplicated per
    component by SLACK_DEDUP_SECONDS). A stale worker/scheduler heartbeat shows up here
    because the uptime monitors poll /health/ready every minute."""
    from app.services import slack

    for key, result in services.items():
        if result.status in ("DOWN", "DEGRADED"):
            detail = result.error or (result.details or {}).get("newest_age_seconds")
            slack.notify(
                "critical",
                f":red_circle: {result.service} is {result.status}",
                event="health.degraded",
                dedup_key=f"health:{key}:{result.status}",
                fields={"component": key, "detail": detail, "env": settings.APP_ENV},
            )
