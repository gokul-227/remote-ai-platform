"""Nightly data-retention clean-up (owner decision 2026-12-25)."""

import uuid
from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import func, select

from app.core.config import settings
from app.domains.admin.models import AuditEvent, ModerationReport
from app.domains.auth.models import User
from app.domains.notifications.models import Notification
from app.domains.social.models import NewsItem, NewsReport
from app.domains.support.models import SupportTicket
from app.services.retention import purge_expired

NOW = datetime(2026, 12, 25, 4, 15, tzinfo=UTC)


def ago(days: int) -> datetime:
    return NOW - timedelta(days=days)


def audit(action: str, days: int, role: str | None = "ENGINEER", rtype: str = "user") -> AuditEvent:
    return AuditEvent(action=action, resource_type=rtype, actor_role=role, payload={}, created_at=ago(days))


async def _seed(db, user: User) -> None:
    item = NewsItem(
        source="test", url="https://news.example/1", url_hash=uuid.uuid4().hex, title="Item",
        published_at=ago(900), fetched_at=ago(900),
    )
    db.add(item)
    await db.flush()
    db.add_all(
        [
            Notification(user_id=user.id, title="old", body="x", created_at=ago(200)),
            Notification(user_id=user.id, title="new", body="x", created_at=ago(100)),
            ModerationReport(reporter_id=user.id, target_type="post", target_id="old-resolved", reason="r",
                             status="RESOLVED", created_at=ago(900), resolved_at=ago(800)),
            ModerationReport(reporter_id=user.id, target_type="post", target_id="recently-resolved", reason="r",
                             status="RESOLVED", created_at=ago(900), resolved_at=ago(100)),
            ModerationReport(reporter_id=user.id, target_type="post", target_id="old-open", reason="r",
                             status="OPEN", created_at=ago(900)),
            NewsReport(item_id=item.id, reporter_id=user.id, reason="spam", created_at=ago(800)),
            *[
                SupportTicket(requester_id=user.id, subject=subject, category="ACCOUNT", status=status,
                              sla_due_at=ago(days), created_at=ago(900), updated_at=ago(days))
                for subject, status, days in (
                    ("old-closed", "CLOSED", 400), ("old-resolved", "RESOLVED", 400),
                    ("recently-closed", "CLOSED", 300), ("old-open", "OPEN", 800),
                )
            ],
            # staff: 3 years
            audit("admin.user.status", 1200, "ADMIN"),
            audit("admin.user.status", 1000, "ADMIN"),
            audit("background.source.update", 1200, None, "job_source"),
            # security: 1 year
            audit("LOGOUT_ALL_SESSIONS", 400),
            audit("LOGOUT_ALL_SESSIONS", 300),
            audit("team.invite_requested", 400, "COMPANY", "organisation_team"),
            # other categories: never touched
            audit("team.invited", 2000, "COMPANY", "organisation_team"),
            audit("assistant.open_screen", 2000, "ENGINEER", "assistant_action"),
        ]
    )
    await db.commit()


@pytest.mark.asyncio
async def test_purge_deletes_only_expired_records_in_scope_and_is_idempotent(db, test_user, monkeypatch):
    monkeypatch.setattr(settings, "RETENTION_BATCH_SIZE", 1)  # exercise batching
    await _seed(db, test_user)

    result = await purge_expired(db, now=NOW)
    assert result == {
        "moderation_reports": 1,
        "news_reports": 1,
        "staff_audit_events": 2,
        "security_audit_events": 2,
        "notifications": 1,
        "support_tickets": 2,
    }
    assert set(await db.scalars(select(SupportTicket.subject))) == {"recently-closed", "old-open"}
    assert set(await db.scalars(select(Notification.title))) == {"new"}
    assert set(await db.scalars(select(ModerationReport.target_id))) == {"recently-resolved", "old-open"}
    assert await db.scalar(select(func.count()).select_from(NewsReport)) == 0
    left = sorted(await db.scalars(select(AuditEvent.action)))
    # The 1000-day staff record and the 300-day security record stay; other categories are never touched.
    assert left == sorted(["admin.user.status", "LOGOUT_ALL_SESSIONS", "team.invited", "assistant.open_screen"])
    assert await db.get(User, test_user.id) is not None

    again = await purge_expired(db, now=NOW)
    assert set(again.values()) == {0}


@pytest.mark.asyncio
async def test_a_zero_period_turns_a_category_off(db, test_user, monkeypatch):
    monkeypatch.setattr(settings, "RETENTION_NOTIFICATION_DAYS", 0)
    db.add(Notification(user_id=test_user.id, title="ancient", body="x", created_at=ago(5000)))
    await db.commit()
    assert (await purge_expired(db, now=NOW))["notifications"] == 0
    assert await db.scalar(select(func.count()).select_from(Notification)) == 1


def test_purge_is_scheduled_nightly():
    from app.worker.celery_app import celery_app

    entry = celery_app.conf.beat_schedule["purge-expired-records"]
    assert entry["task"] == "retention.purge_expired"
    from app.worker import tasks

    assert tasks.purge_expired_records.name == "retention.purge_expired"
