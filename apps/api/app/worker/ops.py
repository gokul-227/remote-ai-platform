"""
Owner-facing operational checks that post to Slack (app/services/slack.py).

    check_liveness        scheduler heartbeat loop: stale worker -> #alerts-critical
    daily_import_summary  07:00 UTC: runs, jobs saved and per-source import health
                          (ok/failed and last reason) -> #job-imports
    check_backups         08:00 UTC: missed backup / unverified restore -> #backups (+ critical)
    cost_guard            every 6 h: free-tier usage at COST_WARN/CRITICAL_PERCENT -> #costs
    daily_kpi_digest      07:05 UTC: users, sign-ups, jobs live, imports, revenue,
                          Postgres size -> #kpis (else #signups)
    seo_weekly_report     Mondays 07:30 UTC: Search Console clicks, impressions, top
                          queries/pages and sitemap coverage -> #seo (else #signups)

Each returns a plain dict for the task run log and never raises on a failed probe.
"""

import asyncio
import shutil
from datetime import UTC, datetime, timedelta
from typing import Any

from sqlalchemy import func, select, text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.logging import get_logger
from app.services import slack, slack_events

logger = get_logger(__name__)


def _now() -> datetime:
    return datetime.now(UTC)


async def check_liveness(db: AsyncSession) -> dict[str, Any]:
    from app.domains.tasks.service import TaskService

    liveness = await TaskService(db).liveness()
    # A kind appears once it has ever sent a heartbeat; none fresh means it is down (F088: also
    # when every heartbeat is older than a day and no longer counts as a running process).
    stale = [k for k, v in liveness.items() if v["fresh"] == 0]
    for kind in stale:
        await slack.post(
            "critical",
            f":red_circle: No fresh {kind} heartbeat "
            f"(newest {liveness[kind]['newest_age_seconds']}s old, "
            f"stale after {settings.WORKER_HEARTBEAT_STALE_SECONDS}s)",
            event="worker.heartbeat_stale",
            dedup_key=f"heartbeat:{kind}",
        )
    backlog = await queue_backlog(db)
    return {"stale": stale, "backlog": backlog}


async def queue_backlog(db: AsyncSession) -> int:
    """Tasks still QUEUED after SLACK_QUEUE_BACKLOG_MINUTES; at the threshold -> #alerts-errors."""
    from app.domains.tasks.models import TASK_QUEUED, TaskRun

    minutes = settings.SLACK_QUEUE_BACKLOG_MINUTES
    waiting = int(
        await db.scalar(
            select(func.count())
            .select_from(TaskRun)
            .where(
                TaskRun.status == TASK_QUEUED,
                TaskRun.created_at < _now() - timedelta(minutes=minutes),
            )
        )
        or 0
    )
    limit = slack_events.threshold("queue.backlog") or settings.SLACK_QUEUE_BACKLOG
    if waiting >= limit:
        await slack.post(
            "errors",
            f":hourglass: {waiting} tasks have waited over {minutes} minutes in the queue",
            event="queue.backlog",
            dedup_key=f"queue-backlog:{_now():%Y%m%d%H}",
            fields={"threshold": limit, "console": "background tasks screen"},
        )
    return waiting


async def daily_import_summary(db: AsyncSession) -> dict[str, Any]:
    from app.domains.tasks.models import JobImportCheckpoint, TaskRun
    from app.domains.tasks.service import TASK_IMPORT_SOURCE

    since = _now() - timedelta(days=1)
    rows = (
        await db.execute(
            select(TaskRun.status, func.count())
            .where(TaskRun.task_name == TASK_IMPORT_SOURCE, TaskRun.created_at >= since)
            .group_by(TaskRun.status)
        )
    ).all()
    counts = {str(s): int(n) for s, n in rows}
    results: Any = (
        await db.execute(
            select(TaskRun.result).where(
                TaskRun.task_name == TASK_IMPORT_SOURCE,
                TaskRun.created_at >= since,
                TaskRun.status == "SUCCEEDED",
            )
        )
    ).scalars()
    per_source: dict[str, int] = {}
    for r in results:
        name = str((r or {}).get("source") or "?")
        per_source[name] = per_source.get(name, 0) + int((r or {}).get("saved", 0) or 0)
    saved = sum(per_source.values())
    # Import health per source: runs ok / failed in 24 h and the latest reason.
    health: dict[str, list[Any]] = {}
    health_rows: Any = (
        await db.execute(
            select(TaskRun.status, TaskRun.args, TaskRun.error)
            .where(TaskRun.task_name == TASK_IMPORT_SOURCE, TaskRun.created_at >= since)
            .order_by(TaskRun.created_at)
        )
    ).all()
    for row in health_rows:
        status, run_args, error = row[0], row[1] or {}, row[2]
        name = str(run_args.get("source") or "?")
        h: list[Any] = health.setdefault(name, [0, 0, ""])
        if status == "SUCCEEDED":
            h[0] += 1
        elif status in ("DEAD", "RETRYING", "FAILED"):
            h[1] += 1
            h[2] = (error or "")[:80]
    unhealthy = sorted(
        (
            f"{k} {ok} ok / {bad} failed ({why or 'no reason'})"
            for k, (ok, bad, why) in health.items()
            if bad
        ),
    )
    failing = [
        f"{cp.source} ({cp.consecutive_failures}x: {(cp.last_error or '')[:80]})"
        for cp in (await db.execute(select(JobImportCheckpoint))).scalars()
        if cp.consecutive_failures > 0
    ]
    summary = ", ".join(f"{k.lower()} {v}" for k, v in sorted(counts.items())) or "no runs"
    await slack.post(
        "job_imports",
        f":bar_chart: Job imports, last 24 h: {summary}; {saved} jobs saved",
        event="imports.daily_summary",
        dedup_key=f"import-summary:{_now():%Y%m%d}",
        fields={
            "failing sources": "; ".join(failing) if failing else "none",
            "import health (24 h)": (
                f"{len(health) - len(unhealthy)}/{len(health)} sources clean"
                + ("; " + "; ".join(unhealthy) if unhealthy else "")
            ),
            # Every source that ran, new ones included, busiest first.
            "by source": ", ".join(
                f"{k} {v}" for k, v in sorted(per_source.items(), key=lambda kv: (-kv[1], kv[0]))
            )
            or "none",
        },
    )
    return {
        "counts": counts,
        "saved": saved,
        "failing": len(failing),
        "by_source": per_source,
        "unhealthy": len(unhealthy),
    }


async def check_backups(db: AsyncSession) -> dict[str, Any]:
    from app.domains.admin.backup_router import backup_summary

    summary = await backup_summary(db)
    state = summary["status"]
    messages = {
        "no_evidence": ":x: No successful backup has ever been reported",
        "backup_stale": ":x: Backup missed: no successful backup in the last 26 h",
        "restore_unverified": ":warning: No verified restore in the last 35 days",
    }
    if state in messages:
        fields = {
            "environment": summary["environment"],
            "last backup": summary["last_backup_at"],
            "last restore check": summary["last_restore_verified_at"],
            "runbook": summary["runbook"],
        }
        day = f"{_now():%Y%m%d}"
        await slack.post(
            "backups",
            messages[state],
            event="backup.result",
            dedup_key=f"backup:{state}:{day}",
            fields=fields,
        )
        if state != "restore_unverified":
            await slack.post(
                "critical",
                messages[state],
                event="backup.failed",
                dedup_key=f"backup:{state}:{day}",
                fields=fields,
            )
    return {"status": state}


# ── free-tier guard ─────────────────────────────────────────────────────────


def _bucket_bytes() -> dict[str, int]:
    import boto3

    if not (settings.OCI_S3_ACCESS_KEY_ID and settings.OCI_S3_SECRET_ACCESS_KEY):
        return {}
    s3 = boto3.client(
        "s3",
        endpoint_url=settings.OCI_S3_ENDPOINT,
        region_name=settings.OCI_S3_REGION,
        aws_access_key_id=settings.OCI_S3_ACCESS_KEY_ID,
        aws_secret_access_key=settings.OCI_S3_SECRET_ACCESS_KEY,
    )
    names = [b.strip() for b in settings.COST_BUCKETS.split(",") if b.strip()] or [
        b["Name"] for b in s3.list_buckets().get("Buckets", [])
    ]
    sizes: dict[str, int] = {}
    for name in names:
        total = 0
        for page in s3.get_paginator("list_objects_v2").paginate(Bucket=name):
            total += sum(int(o.get("Size", 0)) for o in page.get("Contents", []))
        sizes[name] = total
    return sizes


async def measure(db: AsyncSession) -> dict[str, dict[str, Any]]:
    """metric -> {used, limit, unit}. A probe that fails is left out (and logged)."""
    out: dict[str, dict[str, Any]] = {}
    start_day = _now().replace(hour=0, minute=0, second=0, microsecond=0)
    start_month = start_day.replace(day=1)

    try:
        if db.bind is not None and db.bind.dialect.name == "postgresql":
            size = await db.scalar(text("SELECT pg_database_size(current_database())"))
            out["database"] = {
                "used": round(int(size or 0) / 1_048_576, 1),
                "limit": settings.COST_DB_LIMIT_MB,
                "unit": "MB",
            }
    except Exception as exc:
        logger.warning("cost guard: database size failed", error=type(exc).__name__)

    try:
        buckets = await asyncio.to_thread(_bucket_bytes)
        if buckets:
            out["object_storage"] = {
                "used": round(sum(buckets.values()) / 1_073_741_824, 2),
                "limit": settings.COST_STORAGE_LIMIT_GB,
                "unit": "GB",
                "detail": {k: round(v / 1_048_576, 1) for k, v in buckets.items()},
            }
    except Exception as exc:
        logger.warning("cost guard: bucket sizes failed", error=type(exc).__name__)

    try:
        disk = shutil.disk_usage(settings.COST_DISK_PATH)
        out["vm_disk"] = {
            "used": round(disk.used / 1_073_741_824, 1),
            "limit": round(disk.total / 1_073_741_824, 1),
            "unit": "GB",
        }
    except Exception as exc:
        logger.warning("cost guard: disk usage failed", error=type(exc).__name__)

    try:
        from app.services.ai.models import AIUsageLog

        tokens = await db.scalar(
            select(func.coalesce(func.sum(AIUsageLog.total_tokens), 0)).where(
                AIUsageLog.created_at >= start_day
            )
        )
        out["ai_tokens_today"] = {
            "used": int(tokens or 0),
            "limit": settings.AI_GLOBAL_DAILY_TOKENS,
            "unit": "tokens",
        }
    except Exception as exc:
        logger.warning("cost guard: AI usage failed", error=type(exc).__name__)

    try:
        from app.domains.notifications.models import EmailOutbox

        async def sent_since(ts: datetime) -> int:
            return int(
                await db.scalar(
                    select(func.count())
                    .select_from(EmailOutbox)
                    .where(EmailOutbox.status == "SENT", EmailOutbox.sent_at >= ts)
                )
                or 0
            )

        out["email_today"] = {
            "used": await sent_since(start_day),
            "limit": settings.COST_EMAIL_DAILY_LIMIT,
            "unit": "emails",
        }
        out["email_month"] = {
            "used": await sent_since(start_month),
            "limit": settings.COST_EMAIL_MONTHLY_LIMIT,
            "unit": "emails",
        }
    except Exception as exc:
        logger.warning("cost guard: email count failed", error=type(exc).__name__)
    return out


async def cost_guard(db: AsyncSession) -> dict[str, Any]:
    metrics = await measure(db)
    alerts: list[str] = []
    for name, m in metrics.items():
        limit = float(m["limit"] or 0)
        if limit <= 0:
            continue
        pct = 100.0 * float(m["used"]) / limit
        m["percent"] = round(pct, 1)
        if pct >= settings.COST_CRITICAL_PERCENT:
            level, icon = "critical", ":rotating_light:"
        elif pct >= (slack_events.threshold("cost.threshold") or settings.COST_WARN_PERCENT):
            level, icon = "warning", ":warning:"
        else:
            continue
        alerts.append(name)
        await slack.post(
            "costs",
            f"{icon} {name.replace('_', ' ')} at {pct:.0f}% of the free limit "
            f"({m['used']} / {m['limit']} {m['unit']})",
            event="cost.threshold",
            dedup_key=f"cost:{name}:{level}:{_now():%Y%m%d}",
            fields={"detail": m.get("detail")} if m.get("detail") else None,
        )
    return {"metrics": metrics, "alerts": alerts}


def _delta(now: float, before: float) -> str:
    if not before:
        return ""
    pct = (now - before) / before * 100
    return f" ({pct:+.0f}% vs previous 7 days)"


async def seo_weekly_report(db: AsyncSession | None = None) -> dict[str, Any]:
    """Weekly Search Console summary to Slack, behind SEO_WEEKLY_REPORT_ENABLED.
    Uses the Indexing API service account (it needs read access to the
    property; see docs/operations/seo.md). Never raises."""
    from app.services.search.indexing import search_console_report

    if not settings.SEO_WEEKLY_REPORT_ENABLED:
        return {"skipped": "disabled"}
    try:
        # Search Console data lags ~2-3 days: compare the latest full week with the one before.
        cur = await search_console_report(days=7, offset_days=3)
        prev = await search_console_report(days=7, offset_days=10)
    except Exception as exc:
        logger.warning("Search Console report failed", error=type(exc).__name__)
        await slack.post(
            "seo" if slack.channel_id("seo") else "signups",
            f":warning: Weekly Search Console report failed ({type(exc).__name__}). "
            "Check that the service account can read the property.",
            event="digest.seo_weekly",
            dedup_key=f"seo-weekly-failed:{_now():%Y%W}",
        )
        return {"error": type(exc).__name__}
    if not cur.get("configured"):
        return {"skipped": "no credentials"}
    sitemaps = cur.get("sitemaps", [])
    submitted = sum(m["submitted"] for m in sitemaps)
    errors = sum(m["errors"] for m in sitemaps)

    def top(rows: list[dict[str, Any]], n: int = 5) -> str:
        return (
            "; ".join(
                f"{r['key']} ({r['clicks']} clicks, {r['impressions']} impr., pos {r['position']})"
                for r in rows[:n]
            )
            or "none yet"
        )

    channel = "seo" if slack.channel_id("seo") else "signups"
    await slack.post(
        channel,
        ":mag: Search Console, last 7 days: "
        f"{cur['clicks']} clicks{_delta(cur['clicks'], prev.get('clicks', 0))}, "
        f"{cur['impressions']} impressions{_delta(cur['impressions'], prev.get('impressions', 0))}, "
        f"average position {cur['average_position']}",
        event="digest.seo_weekly",
        dedup_key=f"seo-weekly:{_now():%Y%W}",
        fields={
            "top queries": top(cur.get("top_queries", [])),
            "top pages": top(cur.get("top_pages", []), 3),
            # Google retired the per-sitemap indexed count (F089): the indexed figure is in
            # Search Console > Pages, not here.
            "sitemaps": f"{len(sitemaps)} read, {submitted} URLs submitted, {errors} errors "
            "(indexed pages: Search Console > Pages)",
        },
    )
    return {
        "clicks": cur["clicks"],
        "impressions": cur["impressions"],
        "submitted": submitted,
    }


async def daily_kpi_digest(db: AsyncSession) -> dict[str, Any]:
    """One morning message with the numbers the owner checks first."""
    if not settings.SLACK_KPI_DIGEST_ENABLED:
        return {"skipped": True}
    from app.domains.analytics.models import AnalyticsEvent
    from app.domains.auth.models import User
    from app.domains.billing.models import Invoice, Purchase, Subscription
    from app.domains.jobs.models import JobPost
    from app.domains.jobs.repository import live_job_conditions
    from app.domains.support.models import SupportTicket
    from app.domains.tasks.models import TaskRun
    from app.domains.tasks.service import TASK_IMPORT_SOURCE

    now = _now()
    since = now - timedelta(days=1)

    async def count(stmt: Any) -> int:
        return int(await db.scalar(stmt) or 0)

    async def growth(start: datetime, label: str) -> dict[str, int]:
        first_profile = (
            select(func.min(AnalyticsEvent.created_at).label("completed"))
            .where(AnalyticsEvent.event_name == "profile_completed", AnalyticsEvent.user_id.is_not(None))
            .group_by(AnalyticsEvent.user_id)
            .subquery()
        )
        return {
            f"new sign-ups ({label})": await count(
                select(func.count()).select_from(User).where(User.created_at >= start)
            ),
            f"first profile completions ({label})": await count(
                select(func.count()).select_from(first_profile).where(first_profile.c.completed >= start)
            ),
            f"support tickets ({label})": await count(
                select(func.count()).select_from(SupportTicket).where(SupportTicket.created_at >= start)
            ),
            **{
                f"{kind} ({label})": await count(
                    select(func.count()).select_from(SupportTicket).where(
                        SupportTicket.created_at >= start,
                        func.lower(SupportTicket.subject) == subject,
                    )
                )
                for kind, subject in (("feedback", "feedback"), ("enterprise inquiries", "enterprise inquiry"))
            },
        }

    if now.weekday() == 0:
        await slack.post(
            "kpis", "Weekly growth", dedup_key=f"weekly:{now:%Y%m%d}",
            event="digest.weekly",
            fields=await growth(now - timedelta(days=7), "7 d"),
        )

    kpis: dict[str, Any] = {
        **await growth(since, "24 h"),
        "users": await count(select(func.count()).select_from(User)),
        "jobs live": await count(
            select(func.count()).select_from(JobPost).where(*live_job_conditions())
        ),
        "imports ok (24 h)": await count(
            select(func.count())
            .select_from(TaskRun)
            .where(
                TaskRun.task_name == TASK_IMPORT_SOURCE,
                TaskRun.created_at >= since,
                TaskRun.status == "SUCCEEDED",
            )
        ),
        "imports failed (24 h)": await count(
            select(func.count())
            .select_from(TaskRun)
            .where(
                TaskRun.task_name == TASK_IMPORT_SOURCE,
                TaskRun.created_at >= since,
                TaskRun.status.in_(["DEAD", "RETRYING", "FAILED"]),
            )
        ),
        "active subscriptions": await count(
            select(func.count())
            .select_from(Subscription)
            .where(Subscription.status.in_(["active", "trialing"]))
        ),
    }
    purchases = await count(
        select(func.coalesce(func.sum(Purchase.amount_total), 0)).where(
            Purchase.paid_at >= since, Purchase.status.in_(["paid", "partially_refunded"])
        )
    )
    invoices = await count(
        select(func.coalesce(func.sum(Invoice.amount_paid), 0)).where(Invoice.created_at >= since)
    )
    kpis["revenue (24 h)"] = f"€{(purchases + invoices) / 100:,.2f} (purchases + invoices)"
    try:
        if db.bind is not None and db.bind.dialect.name == "postgresql":
            size = await db.scalar(text("SELECT pg_database_size(current_database())"))
            kpis["postgres size"] = (
                f"{int(size or 0) / 1_048_576:,.0f} MB of {settings.COST_DB_LIMIT_MB} MB"
            )
    except Exception as exc:
        logger.warning("kpi digest: database size failed", error=type(exc).__name__)
    step = slack_events.threshold("growth.milestone") or 0
    if step > 0:
        before = await count(select(func.count()).select_from(User).where(User.created_at < since))
        reached = (kpis["users"] // step) * step
        if (
            kpis["users"] // step > before // step
            and reached > 0
            and await slack.claim(f"milestone:{reached}", 40 * 86400)  # once, across processes
        ):
            await slack.post(
                "kpis",
                f":tada: {reached:,} members reached",
                event="growth.milestone",
                dedup_key=f"milestone:{reached}",
                fields={"members now": kpis["users"], "milestone step": step},
            )
    await slack.post(
        "kpis",
        f":sunrise: Daily KPIs, {_now():%a %d %b}",
        event="digest.daily",
        dedup_key=f"kpis:{_now():%Y%m%d}",
        fields=kpis,
    )
    return kpis
