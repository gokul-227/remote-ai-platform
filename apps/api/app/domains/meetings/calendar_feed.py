"""A member's private calendar feed (RAP-F-088): one ICS link that calendar apps subscribe to.

It lists the meetings the member organises or was invited to and has not declined (interviews are
meetings), and community events they said they are going to, from 30 days ago to a year ahead (at most
500 entries). Entries carry times, titles, agendas and a link back to the app; never the video-room
link, participant names or email addresses. The token is 32 random bytes; only its SHA-256 is stored,
so the link is shown once. Making a new link or turning the feed off revokes the old one at once.

    GET    /calendar/feed           is there a feed, since when, last fetched
    POST   /calendar/feed           make a new link (revokes the old one); returns the URL once
    DELETE /calendar/feed           turn the feed off
    GET    /calendar/{token}.ics    the feed itself (no sign-in; the token is the key)
"""

import hashlib
import secrets
from datetime import UTC, datetime, timedelta

from fastapi import APIRouter, Depends, HTTPException, Response
from pydantic import BaseModel
from sqlalchemy import or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.database import get_db
from app.domains.auth.dependencies import get_current_user
from app.domains.auth.models import User
from app.domains.events.models import Event, EventRsvp
from app.domains.groups.models import Group, GroupMembership
from app.domains.meetings.ics import event_vevent, feed_ics, meeting_vevent
from app.domains.meetings.models import CalendarFeed, Meeting
from app.domains.meetings.router import meeting_access

router = APIRouter(prefix="/calendar", tags=["Meetings"])

PAST = timedelta(days=30)
AHEAD = timedelta(days=365)
MAX_ENTRIES = 500


def _hash(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def feed_url(token: str) -> str:
    return f"{settings.API_URL.rstrip('/')}/api/v1/calendar/{token}.ics"


class FeedStatus(BaseModel):
    active: bool
    created_at: datetime | None = None
    last_used_at: datetime | None = None


class FeedCreated(FeedStatus):
    url: str


@router.get("/feed", response_model=FeedStatus)
async def feed_status(
    user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)
) -> FeedStatus:
    feed = await db.scalar(select(CalendarFeed).where(CalendarFeed.user_id == user.id))
    if feed is None:
        return FeedStatus(active=False)
    return FeedStatus(active=True, created_at=feed.created_at, last_used_at=feed.last_used_at)


@router.post("/feed", response_model=FeedCreated)
async def make_feed(
    user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)
) -> FeedCreated:
    token = secrets.token_urlsafe(32)
    feed = await db.scalar(select(CalendarFeed).where(CalendarFeed.user_id == user.id))
    if feed is None:
        feed = CalendarFeed(user_id=user.id, token_hash=_hash(token))
        db.add(feed)
    else:
        feed.token_hash = _hash(token)
        feed.created_at = datetime.now(UTC)
        feed.last_used_at = None
    from app.domains.analytics.service import emit_analytics_event

    await emit_analytics_event(db, "integration_used", user.id, {"integration": "calendar_feed", "action": "connected"})
    await db.commit()
    await db.refresh(feed)
    return FeedCreated(active=True, created_at=feed.created_at, url=feed_url(token))


@router.delete("/feed", status_code=204)
async def delete_feed(
    user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)
) -> Response:
    feed = await db.scalar(select(CalendarFeed).where(CalendarFeed.user_id == user.id))
    if feed is not None:
        await db.delete(feed)
        await db.commit()
    return Response(status_code=204)


@router.get("/{token}.ics", include_in_schema=True)
async def calendar(token: str, db: AsyncSession = Depends(get_db)) -> Response:
    if not 20 <= len(token) <= 100:
        raise HTTPException(404, "Not found")
    feed = await db.scalar(select(CalendarFeed).where(CalendarFeed.token_hash == _hash(token)))
    user = await db.get(User, feed.user_id) if feed else None
    if feed is None or user is None or not user.is_active:
        raise HTTPException(404, "Not found")
    now = datetime.now(UTC)
    window = (Meeting.starts_at >= now - PAST, Meeting.starts_at <= now + AHEAD)
    meetings = (
        await db.execute(
            select(Meeting)
            .where(meeting_access(user, recordings=True), *window)
            .order_by(Meeting.starts_at)
            .limit(MAX_ENTRIES)
        )
    ).scalars()
    # Private-group events only while the member is still an active member of that group.
    member_groups = select(GroupMembership.group_id).where(
        GroupMembership.user_id == user.id, GroupMembership.status == "active"
    )
    visible = or_(
        Event.group_id.is_(None),
        Event.group_id.in_(select(Group.id).where(Group.is_private.is_(False))),
        Event.group_id.in_(member_groups),
    )
    events = (
        await db.execute(
            select(Event)
            .join(EventRsvp, EventRsvp.event_id == Event.id)
            .where(
                EventRsvp.user_id == user.id,
                EventRsvp.status == "going",
                visible,
                Event.starts_at >= now - PAST,
                Event.starts_at <= now + AHEAD,
            )
            .order_by(Event.starts_at)
            .limit(MAX_ENTRIES)
        )
    ).scalars()
    site = (settings.FRONTEND_URL or "").rstrip("/")
    vevents = [meeting_vevent(m, f"{site}/#meetings", now) for m in meetings]
    vevents += [event_vevent(e, f"{site}/#events", now) for e in events]
    feed.last_used_at = now
    await db.commit()
    return Response(
        feed_ics(vevents[:MAX_ENTRIES]),
        media_type="text/calendar; charset=utf-8",
        headers={"Cache-Control": "private, no-store", "X-Robots-Tag": "noindex"},
    )
