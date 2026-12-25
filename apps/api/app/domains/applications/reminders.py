"""Follow-up reminders for applications with no reply (RAP-F-033).

A daily worker task (`applications.follow_up_reminders`) reminds a member once per application when
the employer has not moved it from SUBMITTED within the member's chosen number of days (Settings ›
Notifications; default 7, or never). The reminder goes through `notify_user` with kind
"application_follow_up", so the member's preferences for the "application" category decide in-app,
email and push. `reminded_at` makes it once: an application is never reminded twice, and one the
employer has answered is never reminded.
"""

from datetime import UTC, datetime, timedelta
from typing import Any

from sqlalchemy import select, tuple_
from sqlalchemy.ext.asyncio import AsyncSession

from app.domains.applications.models import JobApplication
from app.domains.jobs.models import JobPost
from app.domains.notifications.models import (
    FOLLOW_UP_CHOICES,
    FOLLOW_UP_DEFAULT_DAYS,
    NotificationPreference,
)

BATCH = 500
MAX_PER_RUN = 20000
WAITING = "SUBMITTED"  # the employer has not reviewed, shortlisted, answered or closed it


async def send_follow_up_reminders(db: AsyncSession, now: datetime | None = None) -> dict[str, Any]:
    from app.services.notifications.service import notify_user

    now = now or datetime.now(UTC)
    # Only applications older than the shortest choice can be due.
    cutoff = now - timedelta(days=min(d for d in FOLLOW_UP_CHOICES if d))
    checked = sent = 0
    after: tuple[datetime, Any] | None = None
    while checked < MAX_PER_RUN:
        stmt = (
            select(JobApplication, JobPost, NotificationPreference.follow_up_days)
            .join(JobPost, JobPost.id == JobApplication.job_id)
            .outerjoin(
                NotificationPreference, NotificationPreference.user_id == JobApplication.user_id
            )
            .where(
                JobApplication.status == WAITING,
                JobApplication.reminded_at.is_(None),
                JobApplication.created_at <= cutoff,
                JobPost.is_deleted.is_(False),
            )
            .order_by(JobApplication.created_at, JobApplication.id)
            .limit(BATCH)
        )
        if after is not None:
            stmt = stmt.where(tuple_(JobApplication.created_at, JobApplication.id) > after)
        rows = (await db.execute(stmt)).all()
        if not rows:
            break
        for application, job, chosen in rows:
            checked += 1
            days = FOLLOW_UP_DEFAULT_DAYS if chosen is None else chosen
            created = application.created_at
            if created.tzinfo is None:
                created = created.replace(tzinfo=UTC)
            if not days or created > now - timedelta(days=days):
                continue  # never, or not yet: looked at again tomorrow
            application.reminded_at = now
            waited = (now - created).days
            await notify_user(
                db,
                application.user_id,
                f"No reply yet about {job.title}",
                f"You applied to {job.company_name} {waited} days ago. A short, polite follow-up "
                "message can help, and it is worth keeping other applications going.",
                kind="application_follow_up",
                email_event_key=f"application_follow_up:{application.id}",
                email_link="#applications",
            )
            sent += 1
        await db.commit()
        last = rows[-1][0]
        after = (last.created_at, last.id)
        if len(rows) < BATCH:
            break
    return {"checked": checked, "sent": sent}
