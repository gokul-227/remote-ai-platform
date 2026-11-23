"""Events: create, list upcoming, RSVP (going / interested), cancel."""
import uuid
from datetime import UTC, datetime
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, ConfigDict, Field, model_validator
from sqlalchemy import and_, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.core.schemas import HttpUrlIn
from app.domains.auth.dependencies import get_current_user, get_optional_user
from app.domains.auth.display import display_name
from app.domains.auth.models import User
from app.domains.events.models import Event, EventRsvp
from app.domains.groups.models import Group, GroupMembership

router = APIRouter(prefix="/events", tags=["events"])


class EventIn(BaseModel):
    title: str = Field(min_length=3, max_length=200)
    description: str | None = Field(default=None, max_length=10000)
    starts_at: datetime
    ends_at: datetime | None = None
    timezone: str = Field(default="UTC", max_length=64)
    location: str | None = Field(default=None, max_length=300)
    online_url: HttpUrlIn = None
    capacity: int | None = Field(default=None, ge=1, le=100000)
    group_id: uuid.UUID | None = None

    @model_validator(mode="after")
    def _check(self) -> "EventIn":
        if self.ends_at and self.ends_at <= self.starts_at:
            raise ValueError("The event must end after it starts")
        if not self.location and not self.online_url:
            raise ValueError("Add a place or an online link")
        return self


class EventUpdate(BaseModel):
    title: str | None = Field(default=None, min_length=3, max_length=200)
    description: str | None = Field(default=None, max_length=10000)
    starts_at: datetime | None = None
    ends_at: datetime | None = None
    location: str | None = Field(default=None, max_length=300)
    online_url: HttpUrlIn = None
    capacity: int | None = Field(default=None, ge=1, le=100000)
    is_cancelled: bool | None = None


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
    going: int = 0
    interested: int = 0
    my_rsvp: str | None = None
    is_full: bool = False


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


async def _out(db: AsyncSession, event: Event, user: User | None) -> EventOut:
    counts = dict(
        (
            await db.execute(
                select(EventRsvp.status, func.count()).where(EventRsvp.event_id == event.id).group_by(EventRsvp.status)
            )
        ).all()
    )
    mine = None
    if user is not None:
        mine = await db.scalar(
            select(EventRsvp.status).where(EventRsvp.event_id == event.id, EventRsvp.user_id == user.id)
        )
    organizer = await db.get(User, event.organizer_id)
    out = EventOut.model_validate(event)
    out.organizer_name = display_name(organizer.full_name) if organizer else ""
    out.going = int(counts.get("going", 0))
    out.interested = int(counts.get("interested", 0))
    out.my_rsvp = mine
    out.is_full = bool(event.capacity and out.going >= event.capacity)
    return out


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
        stmt = stmt.where(Event.starts_at < now).order_by(Event.starts_at.desc())
    else:
        stmt = stmt.where(
            or_(Event.ends_at >= now, and_(Event.ends_at.is_(None), Event.starts_at >= now)),
            Event.is_cancelled.is_(False),
        ).order_by(Event.starts_at.asc())
    if group_id is not None:
        stmt = stmt.where(Event.group_id == group_id)
    rows = (await db.scalars(stmt.limit(limit * 2))).all()
    out: list[EventOut] = []
    for e in rows:
        if await _can_see(db, e, user):
            out.append(await _out(db, e, user))
        if len(out) >= limit:
            break
    return out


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
    event = Event(organizer_id=user.id, **data.model_dump())
    db.add(event)
    await db.flush()
    # The organiser is going to their own event.
    db.add(EventRsvp(event_id=event.id, user_id=user.id, status="going"))
    await db.flush()
    return await _out(db, event, user)


@router.get("/{event_id}", response_model=EventOut)
async def get_event(
    event_id: uuid.UUID, user: User | None = Depends(get_optional_user), db: AsyncSession = Depends(get_db)
) -> EventOut:
    event = await db.get(Event, event_id)
    if event is None or not await _can_see(db, event, user):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Event not found")
    return await _out(db, event, user)


@router.patch("/{event_id}", response_model=EventOut)
async def update_event(
    event_id: uuid.UUID,
    data: EventUpdate,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> EventOut:
    event = await db.get(Event, event_id)
    if event is None or event.organizer_id != user.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Event not found")
    for k, v in data.model_dump(exclude_unset=True).items():
        setattr(event, k, v)
    if event.ends_at and event.ends_at <= event.starts_at:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "The event must end after it starts")
    await db.flush()
    return await _out(db, event, user)


@router.put("/{event_id}/rsvp", response_model=EventOut)
async def rsvp(
    event_id: uuid.UUID,
    data: RsvpIn,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> EventOut:
    event = await db.get(Event, event_id)
    if event is None or not await _can_see(db, event, user):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Event not found")
    if event.is_cancelled:
        raise HTTPException(status.HTTP_409_CONFLICT, "This event was cancelled")
    current = await db.scalar(
        select(EventRsvp).where(EventRsvp.event_id == event.id, EventRsvp.user_id == user.id)
    )
    if data.status == "none":
        if current is not None:
            await db.delete(current)
    else:
        if data.status == "going" and (current is None or current.status != "going") and event.capacity:
            going = await db.scalar(
                select(func.count()).select_from(EventRsvp).where(
                    EventRsvp.event_id == event.id, EventRsvp.status == "going"
                )
            )
            if (going or 0) >= event.capacity:
                raise HTTPException(status.HTTP_409_CONFLICT, "This event is full. Mark yourself as interested.")
        if current is None:
            db.add(EventRsvp(event_id=event.id, user_id=user.id, status=data.status))
        else:
            current.status = data.status
    await db.flush()
    return await _out(db, event, user)
