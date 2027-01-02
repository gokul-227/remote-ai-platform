"""The member list: everyone who joined, shown to signed-in members only.

A member appears from sign-up on, with or without a professional profile. A hidden
profile (is_public = false) adds nothing to the card: name and photo only, no link.
Never listed: staff, inactive accounts, accounts still without a real name, members who
turned the setting off (users.listed_in_directory), and blocked pairs. Guests and search
engines only ever see public professional profiles (/engineers).
"""

import uuid
from datetime import datetime
from typing import Any, Literal

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from sqlalchemy import ColumnElement, Select, Text, cast, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.domains.auth.dependencies import get_current_user
from app.domains.auth.display import PLACEHOLDER
from app.domains.auth.models import User, UserRole
from app.domains.engineers.models import EngineerProfile
from app.domains.network.models import Connection, UserBlock
from app.domains.network.schemas import MemberCardOut

router = APIRouter(prefix="/members", tags=["Network"])


def listed_member() -> ColumnElement[bool]:
    name = func.trim(User.full_name)
    return (
        User.is_active.is_(True)
        & (User.role != UserRole.ADMIN)
        & User.listed_in_directory.is_(True)
        & (name != "")
        & (func.lower(name) != PLACEHOLDER.lower())
        # Some sign-in providers send the email address as the name; never publish it.
        & ~name.contains("@")
    )


def visible_members(me: uuid.UUID) -> Select[User, EngineerProfile]:
    blocked = select(UserBlock.blocked_id).where(UserBlock.blocker_id == me)
    blocked_by = select(UserBlock.blocker_id).where(UserBlock.blocked_id == me)
    return (
        select(User, EngineerProfile)
        # Joining public profiles only: a hidden one can neither be shown nor searched.
        .outerjoin(
            EngineerProfile, (EngineerProfile.user_id == User.id) & EngineerProfile.is_public.is_(True)
        )
        .where(listed_member(), User.id != me, User.id.not_in(blocked), User.id.not_in(blocked_by))
    )


async def _cards(db: AsyncSession, me: uuid.UUID, rows: list[Any]) -> list[MemberCardOut]:
    ids = [user.id for user, _ in rows]
    state: dict[uuid.UUID, Literal["none", "sent", "received", "declined", "connected"]] = {}
    if ids:
        for sender, receiver, status in (await db.execute(
            select(Connection.sender_id, Connection.receiver_id, Connection.status).where(
                or_(
                    (Connection.sender_id == me) & Connection.receiver_id.in_(ids),
                    (Connection.receiver_id == me) & Connection.sender_id.in_(ids),
                )
            )
        )).all():
            other = receiver if sender == me else sender
            if status == "ACCEPTED":
                state[other] = "connected"
            elif status == "PENDING":
                state[other] = "sent" if sender == me else "received"
            else:
                # A declined request stays "sent" for its sender, as everywhere else.
                state[other] = "sent" if sender == me else "declined"
    return [
        MemberCardOut(
            id=user.id,
            full_name=user.full_name.strip(),
            avatar_url=user.avatar_url,
            joined_at=user.created_at,
            engineer_profile_id=profile.id if profile else None,
            headline=(profile.headline or profile.primary_role) if profile else None,
            location=profile.location if profile else None,
            skills=list(profile.skills or [])[:5] if profile else [],
            connection=state.get(user.id, "none"),
        )
        for user, profile in rows
    ]


@router.get("", response_model=list[MemberCardOut], summary="Everyone on the platform (signed-in members only)")
async def list_members(
    response: Response,
    q: str | None = Query(None, max_length=100, description="Name, headline, role, skill or location"),
    sort: Literal["suggested", "newest"] = "suggested",
    exclude_connected: bool = False,
    joined_before: datetime | None = Query(None, description="Keeps pages stable while new members join"),
    skip: int = Query(0, ge=0),
    limit: int = Query(24, ge=1, le=60),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[MemberCardOut]:
    me = current_user.id
    stmt = visible_members(me)
    if joined_before:
        stmt = stmt.where(User.created_at <= joined_before)
    if exclude_connected:
        sent = select(Connection.receiver_id).where(Connection.sender_id == me)
        received = select(Connection.sender_id).where(Connection.receiver_id == me)
        stmt = stmt.where(User.id.not_in(sent), User.id.not_in(received))
    if q and (term := q.strip().lower()):
        stmt = stmt.where(or_(*(
            func.lower(func.coalesce(column, "")).contains(term, autoescape=True)
            for column in (
                User.full_name, EngineerProfile.headline, EngineerProfile.primary_role, EngineerProfile.location,
                cast(EngineerProfile.skills, Text),
            )
        )))
    total = await db.scalar(select(func.count()).select_from(stmt.with_only_columns(User.id).subquery()))
    response.headers["X-Total-Count"] = str(total or 0)
    if sort == "suggested":
        # People who filled in a profile first; the newest members lead each half.
        stmt = stmt.order_by(EngineerProfile.id.is_(None), User.created_at.desc(), User.id)
    else:
        stmt = stmt.order_by(User.created_at.desc(), User.id)
    rows = (await db.execute(stmt.offset(skip).limit(limit))).all()
    return await _cards(db, me, list(rows))


@router.get("/{user_id}", response_model=MemberCardOut, summary="One member's card (signed-in members only)")
async def get_member(
    user_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> MemberCardOut:
    row = (await db.execute(visible_members(current_user.id).where(User.id == user_id))).first()
    # Hidden, blocked and unknown members all answer the same way.
    if row is None:
        raise HTTPException(status_code=404, detail="Member not found")
    return (await _cards(db, current_user.id, [row]))[0]
