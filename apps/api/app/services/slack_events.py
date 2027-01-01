"""
Slack event registry and staff policies (on/off, thresholds) for owner notifications.

Every post through `app.services.slack` names one event from `EVENTS`: the event
decides the default channel, the severity shown in the Block Kit header and the
default threshold (a `Settings` attribute) where the event has one. Staff change
them in the console (`PUT /admin/slack/events/{event}`, audited); the overrides
live in `slack_event_policies` and are cached per process:

    API     refreshed every 60 s by the lifespan loop and after each change
    worker  refreshed lazily (at most every 60 s) through the loader the Celery
            worker registers on start (`set_loader`)

A missing or unreadable table leaves the defaults (every event on, env thresholds).
Events that are posted outside the API (deploy notices from GitHub Actions, VM
health and security watches) are listed in `EXTERNAL_EVENTS` for the console and
are governed by the environment switches (SLACK_OPS_ENABLED, SLACK_DRY_RUN) only.
"""

import time
from collections.abc import Callable
from dataclasses import dataclass
from typing import Any

from app.core.config import settings
from app.core.logging import get_logger

logger = get_logger(__name__)

SEVERITIES = ("critical", "error", "warning", "info")


@dataclass(frozen=True)
class Event:
    channel: str
    severity: str
    label: str
    threshold_setting: str | None = None  # Settings attribute holding the default threshold
    threshold_unit: str = ""
    billing: bool = False  # quiet while BILLING_ENABLED is false


EVENTS: dict[str, Event] = {
    # production incidents and outages
    "incident.opened": Event("critical", "critical", "Incident opened in the staff console"),
    "incident.resolved": Event("critical", "info", "Incident resolved"),
    "health.degraded": Event("critical", "critical", "A dependency health check failed"),
    "monitor.uptime": Event("critical", "critical", "External uptime monitor up/down"),
    "worker.heartbeat_stale": Event("critical", "critical", "Worker or scheduler heartbeat stale"),
    # errors
    "errors.sentry": Event("errors", "error", "Error tracker alert (elevated error rate)"),
    "errors.scheduled_task": Event("errors", "error", "Scheduled task failed"),
    "errors.email_dead": Event("errors", "error", "Email given up after every attempt"),
    "ai.provider_failure": Event(
        "errors",
        "error",
        "Every AI provider in the chain failed",
        "SLACK_AI_FAILURE_BURST",
        "failures in 10 minutes",
    ),
    # queues and jobs
    "queue.dead_letter": Event("critical", "critical", "Task moved to dead letters"),
    "queue.backlog": Event(
        "errors", "error", "Queued tasks waiting too long", "SLACK_QUEUE_BACKLOG", "tasks"
    ),
    "imports.failing": Event("job_imports", "warning", "Job import source failing"),
    "imports.discovery": Event("job_imports", "info", "Board discovery result"),
    "imports.daily_summary": Event("job_imports", "info", "Daily import summary"),
    # database and backups
    "backup.result": Event("backups", "info", "Backup or restore drill reported"),
    "backup.failed": Event("critical", "critical", "Backup or restore drill failed or missed"),
    # costs
    "cost.threshold": Event(
        "costs",
        "warning",
        "Free-tier usage threshold (database, storage, disk, AI tokens/spend, email)",
        "COST_WARN_PERCENT",
        "percent",
    ),
    # payments (billing is off in production: wired, quiet)
    "payment.event": Event("payments", "info", "Purchase, subscription or refund", billing=True),
    "payment.provider_failure": Event("errors", "error", "Payment provider failure", billing=True),
    # security
    "security.auth_failures": Event(
        "security",
        "warning",
        "Repeated rejected sign-in tokens",
        "SLACK_AUTH_FAILURE_BURST",
        "rejections in 10 minutes",
    ),
    "security.staff_denied": Event(
        "security", "warning", "Non-staff account tried a staff endpoint"
    ),
    "security.staff_new_device": Event("security", "warning", "Staff sign-in from a new device"),
    "security.permission_change": Event("security", "warning", "Roles, status or flags changed"),
    "security.identity_conflict": Event("security", "warning", "Sign-in identity conflict"),
    "security.slack_denied": Event("security", "warning", "Unlinked Slack user ran /rap"),
    # Detected with the growth.signup_spike threshold; this is the #security copy.
    "security.signup_spike": Event("security", "warning", "Sign-up spike (possible automation)"),
    # support
    "support.critical": Event("support", "critical", "Urgent or safety support ticket"),
    "growth.inquiry": Event("support", "info", "Enterprise inquiry"),
    # business digests and growth
    "growth.signup_spike": Event(
        "signups", "info", "Sign-up spike", "SLACK_SIGNUP_SPIKE_PER_HOUR", "sign-ups per hour"
    ),
    "growth.milestone": Event(
        "kpis", "info", "Member count milestone reached", "SLACK_USER_MILESTONE_STEP", "members"
    ),
    "digest.daily": Event("kpis", "info", "Daily business summary"),
    "digest.weekly": Event("kpis", "info", "Weekly growth summary"),
    "digest.seo_weekly": Event("seo", "info", "Weekly Search Console summary"),
}

# Posted outside the API; shown in the console, switched by environment only.
EXTERNAL_EVENTS: dict[str, Event] = {
    "deploy.workflow": Event(
        "deploys", "info", "Deploy/CI started, succeeded, failed, rolled back"
    ),
    "vm.health": Event("critical", "critical", "VM disk, memory, load, TLS, 5xx and Postgres size"),
    "vm.security_watch": Event("security", "warning", "VM and GitHub security watch"),
}

_policies: dict[str, tuple[bool | None, int | None]] = {}
_loaded_at = 0.0
_loader: Callable[[], Any] | None = None  # returns an async_sessionmaker (worker only)
REFRESH_SECONDS = 60


def default_threshold(event: str) -> int | None:
    spec = EVENTS.get(event)
    if spec is None or spec.threshold_setting is None:
        return None
    return int(getattr(settings, spec.threshold_setting))


def is_enabled(event: str) -> bool:
    spec = EVENTS.get(event)
    if spec is None:
        return True  # an unregistered name is a bug, caught by tests; never drop an alert for it
    if spec.billing and not settings.BILLING_ENABLED:
        return False
    override = _policies.get(event, (None, None))[0]
    return True if override is None else override


def threshold(event: str) -> int | None:
    override = _policies.get(event, (None, None))[1]
    return override if override is not None else default_threshold(event)


def severity(event: str | None, channel: str) -> str:
    spec = EVENTS.get(event or "")
    if spec is not None:
        return spec.severity
    return {
        "critical": "critical",
        "support": "critical",
        "errors": "error",
        "security": "warning",
        "costs": "warning",
    }.get(channel, "info")


def set_policies(rows: dict[str, tuple[bool | None, int | None]]) -> None:
    global _loaded_at
    _policies.clear()
    _policies.update({k: v for k, v in rows.items() if k in EVENTS})
    _loaded_at = time.monotonic()


async def refresh(db: Any) -> None:
    from sqlalchemy import select

    from app.domains.admin.slack_policy_models import SlackEventPolicy

    rows = (await db.execute(select(SlackEventPolicy))).scalars().all()
    set_policies({r.event: (r.enabled, r.threshold) for r in rows})


def set_loader(loader: Callable[[], Any] | None) -> None:
    global _loader
    _loader = loader


async def refresh_if_stale() -> None:
    """Worker side: reload the policies at most every REFRESH_SECONDS. Never raises."""
    global _loaded_at
    if _loader is None or time.monotonic() - _loaded_at < REFRESH_SECONDS:
        return
    _loaded_at = time.monotonic()
    try:
        async with _loader()() as db:
            await refresh(db)
    except Exception as exc:  # table missing before migration, DB down: keep what we have
        logger.debug("Slack policy refresh skipped", error=type(exc).__name__)


def reset() -> None:
    """Forget overrides (tests)."""
    global _loaded_at
    _policies.clear()
    _loaded_at = 0.0
