"""Scheduled data-retention clean-up (owner decision, 2026-12-25).

Retention periods (configurable in settings, defaults shown):

    safety reports and moderation records    2 years   (resolved reports; open ones are kept)
    staff audit logs                         3 years
    security and sign-in logs                1 year
    notifications                            6 months
    closed support requests                  1 year    (with their messages; open ones are kept)

Messages are kept until the member or the account deletes them, and deleted
accounts are purged after their grace period by the account-erasure flow, so
neither is handled here. Only the tables named below are touched, and within
`audit_events` only the staff and security categories: organisation team
history and assistant action records are left alone.

Deletes run in batches of `RETENTION_BATCH_SIZE` rows, each committed on its
own, so a run never holds long locks and can be stopped and re-run at any time
(idempotent: a second run finds nothing left to delete).
"""

from __future__ import annotations

from collections.abc import Sequence
from datetime import UTC, datetime, timedelta
from typing import Any

from sqlalchemy import ColumnElement, and_, delete, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.domains.admin.models import AuditEvent, ModerationReport
from app.domains.notifications.models import Notification
from app.domains.social.models import NewsReport
from app.domains.support.models import SupportTicket

# audit_events actions that are security or sign-in records for a member's own account.
SECURITY_ACTIONS: tuple[str, ...] = (
    "LOGOUT_ALL_SESSIONS",
    "ROLE_SWITCHED",
    "DATA_EXPORTED",
    "team.invite_requested",
)
# audit_events written by staff (console, Slack /rap, background operations).
STAFF_ACTION_PREFIXES: tuple[str, ...] = (
    "admin.",
    "staff.",
    "background.",
    "feature_flag.",
    "support.",
    "slack.",
    "trust.verification.",
)


def security_log_filter() -> ColumnElement[bool]:
    return AuditEvent.action.in_(SECURITY_ACTIONS)


def staff_log_filter() -> ColumnElement[bool]:
    return and_(
        AuditEvent.action.not_in(SECURITY_ACTIONS),
        or_(
            AuditEvent.actor_role == "ADMIN",
            *[AuditEvent.action.startswith(prefix) for prefix in STAFF_ACTION_PREFIXES],
        ),
    )


async def _purge(
    db: AsyncSession, model: Any, conditions: Sequence[ColumnElement[bool]], batch: int
) -> int:
    total = 0
    while True:
        ids: list[Any] = list((await db.scalars(select(model.id).where(*conditions).limit(batch))).all())
        if not ids:
            return total
        await db.execute(delete(model).where(model.id.in_(ids)))
        await db.commit()
        total += len(ids)
        if len(ids) < batch:
            return total


async def purge_expired(db: AsyncSession, now: datetime | None = None) -> dict[str, int]:
    """Delete records past their retention period. Returns rows deleted per category."""
    now = now or datetime.now(UTC)
    batch = max(1, settings.RETENTION_BATCH_SIZE)

    def cutoff(days: int) -> datetime:
        return now - timedelta(days=days)

    reports_before = cutoff(settings.RETENTION_SAFETY_REPORT_DAYS)
    out: dict[str, int] = {}
    plan: list[tuple[str, Any, list[ColumnElement[bool]], int]] = [
        (
            "moderation_reports",
            ModerationReport,
            [
                ModerationReport.status != "OPEN",
                or_(
                    ModerationReport.resolved_at < reports_before,
                    and_(
                        ModerationReport.resolved_at.is_(None),
                        ModerationReport.created_at < reports_before,
                    ),
                ),
            ],
            settings.RETENTION_SAFETY_REPORT_DAYS,
        ),
        (
            "news_reports",
            NewsReport,
            [NewsReport.created_at < reports_before],
            settings.RETENTION_SAFETY_REPORT_DAYS,
        ),
        (
            "staff_audit_events",
            AuditEvent,
            [staff_log_filter(), AuditEvent.created_at < cutoff(settings.RETENTION_STAFF_AUDIT_DAYS)],
            settings.RETENTION_STAFF_AUDIT_DAYS,
        ),
        (
            "security_audit_events",
            AuditEvent,
            [
                security_log_filter(),
                AuditEvent.created_at < cutoff(settings.RETENTION_SECURITY_LOG_DAYS),
            ],
            settings.RETENTION_SECURITY_LOG_DAYS,
        ),
        (
            "notifications",
            Notification,
            [Notification.created_at < cutoff(settings.RETENTION_NOTIFICATION_DAYS)],
            settings.RETENTION_NOTIFICATION_DAYS,
        ),
        (
            "support_tickets",  # messages go with their ticket (ON DELETE CASCADE)
            SupportTicket,
            [
                SupportTicket.status.in_(("RESOLVED", "CLOSED")),
                SupportTicket.updated_at < cutoff(settings.RETENTION_SUPPORT_DAYS),
            ],
            settings.RETENTION_SUPPORT_DAYS,
        ),
    ]
    for name, model, conditions, days in plan:
        # 0 or less turns a category off.
        out[name] = await _purge(db, model, conditions, batch) if days > 0 else 0
    return out
