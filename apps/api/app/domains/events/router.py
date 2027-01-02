"""Events: create, list upcoming, RSVP (going / interested), cancel."""

import secrets
import uuid
from datetime import UTC, datetime
from typing import Literal
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import AwareDatetime, BaseModel, ConfigDict, Field, field_validator, model_validator
from sqlalchemy import and_, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.core.schemas import HttpUrlIn
from app.domains.auth.dependencies import get_current_user, get_optional_user
from app.domains.auth.display import display_name
from app.domains.auth.models import User
from app.domains.events.models import Event, EventRsvp
from app.domains.groups.models import Group, GroupMembership
from app.domains.groups.visibility import public_group_ids
from app.domains.meetings.router import JITSI_BASE
from app.domains.network.members import listed_member
from app.domains.network.models import UserBlock
from app.services.notifications import notify_user

router = APIRouter(prefix="/events", tags=["events"])


class EventFields(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True, extra="forbid")

    @field_validator("starts_at", "ends_at", check_fields=False)
    @classmethod
    def utc_time(cls, value: datetime | None) -> datetime | None:
        return value.astimezone(UTC) if value is not None else None

    @field_validator("timezone", check_fields=False)
    @classmethod
    def valid_timezone(cls, value: str | None) -> str | None:
        if value is not None:
            try:
                ZoneInfo(value)
            except (ZoneInfoNotFoundError, ValueError) as exc:
                raise ValueError("Use a valid IANA timezone") from exc
        return value


class EventIn(EventFields):
    title: str = Field(min_length=3, max_length=200)
    description: str | None = Field(default=None, max_length=10000)
    starts_at: AwareDatetime
    ends_at: AwareDatetime | None = None
    timezone: str = Field(default="UTC", max_length=64)
    location: str | None = Field(default=None, max_length=300)
    online_url: HttpUrlIn = Field(default=None, max_length=1000)
    capacity: int | None = Field(default=None, ge=1, le=100000)
    group_id: uuid.UUID | None = None
    # Online without an own link: the platform opens a video room for it, as it does for meetings.
    video_room: bool = False

    @model_validator(mode="after")
    def _check(self) -> "EventIn":
        if self.ends_at and self.ends_at <= self.starts_at:
            raise ValueError("The event must end after it starts")
        if not self.location and not self.online_url and not self.video_room:
            raise ValueError("Add a place or an online link")
        return self


class EventUpdate(EventFields):
    title: str | None = Field(default=None, min_length=3, max_length=200)
    description: str | None = Field(default=None, max_length=10000)
    starts_at: AwareDatetime | None = None
    ends_at: AwareDatetime | None = None
    location: str | None = Field(default=None, max_length=300)
    online_url: HttpUrlIn = Field(default=None, max_length=1000)
    capacity: int | None = Field(default=None, ge=1, le=100000)
    timezone: str | None = Field(default=None, min_length=1, max_length=64)
    is_cancelled: bool | None = None

    @model_validator(mode="after")
    def required_values(self) -> "EventUpdate":
        for key in ("title", "starts_at", "timezone", "is_cancelled"):
            if key in self.model_fields_set and getattr(self, key) is None:
                raise ValueError(f"{key} cannot be null")
        return self


class EventOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: uuid.UUID
    title: str
    description: str | None
    starts_at: datetime
    ends_at: datetime | None
    timezone: str
    location: str | None
    online_url: str | None
    capacity: int | None
    is_cancelled: bool
    group_id: uuid.UUID | None
    organizer_id: uuid.UUID
    organizer_name: str = ""
    public_page: bool = False
    going: int = 0
    interested: int = 0
    my_rsvp: str | None = None
    is_full: bool = False


class GuestOut(BaseModel):
    id: uuid.UUID
    full_name: str
    avatar_url: str | None = None


class RsvpIn(BaseModel):
    status: Literal["going", "interested", "none"]


async def _can_see(db: AsyncSession, event: Event, user: User | None) -> bool:
    if event.group_id is None:
        return True
    group = await db.get(Group, event.group_id)
    if group is None:
        return False
    if not group.is_private:
        return True
    if user is None:
        return False
    return bool(
        await db.scalar(
            select(GroupMembership.id).where(
                GroupMembership.group_id == group.id,
                GroupMembership.user_id == user.id,
                GroupMembership.status == "active",
            )
        )
    )


def _plan(event: Event) -> tuple[datetime, str | None, str | None]:
    """When and where, comparable whether the time came from the database (SQLite: naive) or a request."""
    at = event.starts_at
    return (at if at.tzinfo else at.replace(tzinfo=UTC), event.location, event.online_url)


async def _tell_guests(db: AsyncSession, event: Event, title: str, body: str) -> None:
    """Everyone who answered (except the host) hears about a change that affects their plans."""
    guests = await db.scalars(
        select(EventRsvp.user_id).where(EventRsvp.event_id == event.id, EventRsvp.user_id != event.organizer_id)
    )
    for user_id in guests.all():
        await notify_user(db, user_id, title, body, "event_update", link=f"events/{event.id}")


async def _out(db: AsyncSession, event: Event, user: User | None) -> EventOut:
    return (await _summaries(db, [event], user))[0]


async def _summaries(db: AsyncSession, events: list[Event], user: User | None) -> list[EventOut]:
    if not events:
        return []
    ids = [e.id for e in events]
    counts = {(eid, status): count for eid, status, count in await db.execute(
        select(EventRsvp.event_id, EventRsvp.status, func.count())
        .where(EventRsvp.event_id.in_(ids)).group_by(EventRsvp.event_id, EventRsvp.status)
    )}
    mine = {}
    if user:
        mine = dict((await db.execute(select(EventRsvp.event_id, EventRsvp.status).where(
            EventRsvp.event_id.in_(ids), EventRsvp.user_id == user.id
        ))).tuples().all())
    organizers = {u.id: u for u in await db.scalars(
        select(User).where(User.id.in_({e.organizer_id for e in events}))
    )}
    groups = {e.group_id for e in events if e.group_id}
    public = set(await db.scalars(public_group_ids().where(Group.id.in_(groups)))) if groups else set()
    result = []
    for event in events:
        organizer = organizers.get(event.organizer_id)
        out = EventOut.model_validate(event)
        out.public_page = bool(not event.is_cancelled and organizer and organizer.is_active
                               and (event.group_id is None or event.group_id in public))
        out.organizer_name = display_name(organizer.full_name) if organizer else ""
        out.going = counts.get((event.id, "going"), 0)
        out.interested = counts.get((event.id, "interested"), 0)
        out.my_rsvp = mine.get(event.id)
        out.is_full = bool(event.capacity and out.going >= event.capacity)
        result.append(out)
    return result


@router.get("", response_model=list[EventOut])
async def list_events(
    when: Literal["upcoming", "past", "mine"] = "upcoming",
    group_id: uuid.UUID | None = None,
    limit: int = Query(30, ge=1, le=100),
    user: User | None = Depends(get_optional_user),
    db: AsyncSession = Depends(get_db),
) -> list[EventOut]:
    now = datetime.now(UTC)
    stmt = select(Event)
    if when == "mine":
        if user is None:
            raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Sign in to see your events")
        rsvped = select(EventRsvp.event_id).where(EventRsvp.user_id == user.id)
        stmt = stmt.where(or_(Event.organizer_id == user.id, Event.id.in_(rsvped)))
        stmt = stmt.order_by(Event.starts_at.desc())
    elif when == "past":
        stmt = stmt.where(func.coalesce(Event.ends_at, Event.starts_at) < now).order_by(
            Event.starts_at.desc()
        )
    else:
        stmt = stmt.where(
            or_(Event.ends_at >= now, and_(Event.ends_at.is_(None), Event.starts_at >= now)),
            Event.is_cancelled.is_(False),
        ).order_by(Event.starts_at.asc())
    if group_id is not None:
        stmt = stmt.where(Event.group_id == group_id)
    # Filter in SQL before LIMIT: private events must not crowd public ones out.
    public_group = select(Group.id).where(Group.is_private.is_(False))
    visible = or_(Event.group_id.is_(None), Event.group_id.in_(public_group))
    if user is not None:
        member_groups = select(GroupMembership.group_id).where(
            GroupMembership.user_id == user.id, GroupMembership.status == "active"
        )
        visible = or_(visible, Event.group_id.in_(member_groups))
    rows = (await db.scalars(stmt.where(visible).limit(limit))).all()
    return await _summaries(db, list(rows), user)


@router.post("", response_model=EventOut, status_code=status.HTTP_201_CREATED)
async def create_event(
    data: EventIn, user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)
) -> EventOut:
    if data.group_id is not None:
        member = await db.scalar(
            select(GroupMembership.id).where(
                GroupMembership.group_id == data.group_id,
                GroupMembership.user_id == user.id,
                GroupMembership.status == "active",
            )
        )
        if not member:
            raise HTTPException(status.HTTP_403_FORBIDDEN, "Join the group to host an event in it")
    fields = data.model_dump(exclude={"video_room"})
    if data.video_room and not fields["online_url"]:
        fields["online_url"] = f"{JITSI_BASE}RemoteAI-{secrets.token_hex(18)}"
    event = Event(organizer_id=user.id, **fields)
    db.add(event)
    await db.flush()
    # The organiser is going to their own event.
    db.add(EventRsvp(event_id=event.id, user_id=user.id, status="going"))
    await db.flush()
    return await _out(db, event, user)


@router.get("/{event_id}", response_model=EventOut)
async def get_event(
    event_id: uuid.UUID,
    user: User | None = Depends(get_optional_user),
    db: AsyncSession = Depends(get_db),
) -> EventOut:
    event = await db.get(Event, event_id)
    if event is None or not await _can_see(db, event, user):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Event not found")
    return await _out(db, event, user)


@router.get("/{event_id}/guests", response_model=list[GuestOut])
async def event_guests(
    event_id: uuid.UUID,
    limit: int = Query(24, ge=1, le=100),
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[GuestOut]:
    """Who is going, for signed-in members. Members who left the member list are shown only to the host."""
    event = await db.get(Event, event_id)
    if event is None or not await _can_see(db, event, user):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Event not found")
    stmt = (
        select(User)
        .join(EventRsvp, EventRsvp.user_id == User.id)
        .where(EventRsvp.event_id == event.id, EventRsvp.status == "going", User.is_active.is_(True))
        .order_by(EventRsvp.created_at, User.id)
        .limit(limit)
    )
    if user.id != event.organizer_id:
        stmt = stmt.where(
            or_(listed_member(), User.id == user.id),
            User.id.not_in(select(UserBlock.blocked_id).where(UserBlock.blocker_id == user.id)),
            User.id.not_in(select(UserBlock.blocker_id).where(UserBlock.blocked_id == user.id)),
        )
    return [
        GuestOut(id=u.id, full_name=display_name(u.full_name), avatar_url=u.avatar_url)
        for u in await db.scalars(stmt)
    ]


@router.patch("/{event_id}", response_model=EventOut)
async def update_event(
    event_id: uuid.UUID,
    data: EventUpdate,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> EventOut:
    event = await db.scalar(select(Event).where(Event.id == event_id).with_for_update())
    if event is None or event.organizer_id != user.id or not await _can_see(db, event, user):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Event not found")
    changes = data.model_dump(exclude_unset=True)
    # Validate the complete resulting resource before mutating it. SQLite returns
    # naive stored datetimes; PostgreSQL preserves their UTC offset.
    values = {key: getattr(event, key) for key in EventIn.model_fields if key != "video_room"}
    for key in ("starts_at", "ends_at"):
        value = values[key]
        if value is not None and value.tzinfo is None:
            values[key] = value.replace(tzinfo=UTC)
    values.update({key: value for key, value in changes.items() if key != "is_cancelled"})
    try:
        EventIn.model_validate(values)
    except ValueError as exc:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Invalid event details") from exc
    capacity = values["capacity"]
    if capacity is not None:
        going = await db.scalar(
            select(func.count())
            .select_from(EventRsvp)
            .where(EventRsvp.event_id == event.id, EventRsvp.status == "going")
        )
        if (going or 0) > capacity:
            raise HTTPException(
                status.HTTP_409_CONFLICT, "Capacity cannot be below the going count"
            )
    before = _plan(event)
    was_cancelled = event.is_cancelled
    for key, value in changes.items():
        setattr(event, key, value)
    await db.flush()
    if event.is_cancelled != was_cancelled:
        if event.is_cancelled:
            await _tell_guests(db, event, f"Cancelled: {event.title}", "The host cancelled this event.")
        else:
            await _tell_guests(db, event, f"Back on: {event.title}", "The host restored this event. See the details.")
    elif not event.is_cancelled and _plan(event) != before:
        what = "a new time" if _plan(event)[0] != before[0] else "a new place or link"
        await _tell_guests(db, event, f"Changed: {event.title}", f"This event has {what}. See the details.")
    return await _out(db, event, user)


@router.put("/{event_id}/rsvp", response_model=EventOut)
async def rsvp(
    event_id: uuid.UUID,
    data: RsvpIn,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> EventOut:
    # All RSVP changes and capacity edits serialize on this parent row, even
    # when no RSVP row exists yet. The request transaction holds it to commit.
    event = await db.scalar(select(Event).where(Event.id == event_id).with_for_update())
    if event is None or not await _can_see(db, event, user):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Event not found")
    if event.is_cancelled and data.status != "none":
        raise HTTPException(status.HTTP_409_CONFLICT, "This event was cancelled")
    current = await db.scalar(
        select(EventRsvp).where(EventRsvp.event_id == event.id, EventRsvp.user_id == user.id)
    )
    if data.status == "none":
        if current is not None:
            await db.delete(current)
    else:
        if (
            data.status == "going"
            and (current is None or current.status != "going")
            and event.capacity
        ):
            going = await db.scalar(
                select(func.count())
                .select_from(EventRsvp)
                .where(EventRsvp.event_id == event.id, EventRsvp.status == "going")
            )
            if (going or 0) >= event.capacity:
                raise HTTPException(
                    status.HTTP_409_CONFLICT, "This event is full. Mark yourself as interested."
                )
        if current is None:
            db.add(EventRsvp(event_id=event.id, user_id=user.id, status=data.status))
        else:
            current.status = data.status
    await db.flush()
    return await _out(db, event, user)
