"""
Channels domain FastAPI router.

Access is re-checked on every request: PROJECT channels follow project access,
GROUP channels follow the active member list. Sends are idempotent via a
client token; history is keyset-paginated by (created_at, id) so polling never
skips or repeats messages; unread state is stored server-side per member.
"""

import uuid
from datetime import UTC, datetime
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, Field
from sqlalchemy import and_, delete, func, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.domains.auth.dependencies import get_current_user
from app.domains.auth.models import User
from app.domains.channels.models import (
    Channel,
    ChannelMember,
    ChannelMessage,
    ChannelMessageReaction,
    ChannelPin,
    ChannelSavedMessage,
)
from app.domains.channels.schemas import ChannelMembershipOut, ChannelOut
from app.domains.channels.typing import clear_typing, mark_typing, who_is_typing
from app.domains.companies.models import CompanyProfile
from app.domains.documents.schemas import CanvasOut
from app.domains.files.attachments import accessible_file as _file_for
from app.domains.files.attachments import accessible_files, share_for_viewing
from app.domains.files.schemas import DownloadLink
from app.domains.meetings.router import may_invite
from app.domains.meetings.schemas import MeetingResponse
from app.domains.projects.models import Project, ProjectMember
from app.domains.projects.router import accessible_project_ids, can_access
from app.services.notifications import notify_user

router = APIRouter(prefix="/channels", tags=["Channels"])

MAX_GROUP_MEMBERS = 50
MAX_PINS = 100
MAX_SAVED = 500


class ChannelCreate(BaseModel):
    kind: Literal["PROJECT", "GROUP"]
    name: str = Field(min_length=1, max_length=80)
    topic: str | None = Field(default=None, max_length=255)
    project_id: uuid.UUID | None = None
    member_ids: list[uuid.UUID] = Field(default_factory=list, max_length=MAX_GROUP_MEMBERS)


class MessageIn(BaseModel):
    body: str = Field(min_length=1, max_length=10_000)
    parent_id: uuid.UUID | None = None
    mentions: list[uuid.UUID] = Field(default_factory=list, max_length=20)
    client_token: str | None = Field(default=None, min_length=8, max_length=64)
    attachment_ids: list[uuid.UUID] = Field(default_factory=list, max_length=10)
    # Give the channel's members view access in Files to the attached files.
    share_attachments: bool = False


class EditIn(BaseModel):
    body: str = Field(min_length=1, max_length=10_000)


# A small fixed set keeps reactions meaningful and avoids storing arbitrary text.
ALLOWED_EMOJI = ("👍", "🎉", "❤️", "👀", "✅", "🙏", "😂", "🚀")


class MemberIn(BaseModel):
    user_id: uuid.UUID


class MuteIn(BaseModel):
    muted: bool


class NotifyIn(BaseModel):
    level: Literal["ALL", "MENTIONS", "NOTHING"]


class AttachmentOut(BaseModel):
    id: uuid.UUID
    name: str
    size: int
    mime: str | None


class MessageOut(BaseModel):
    id: uuid.UUID
    channel_id: uuid.UUID
    author_id: uuid.UUID | None
    author_name: str | None
    parent_id: uuid.UUID | None
    body: str
    mentions: list[str]
    attachments: list[AttachmentOut] = Field(default_factory=list)
    reply_count: int = 0
    reactions: dict[str, int] = Field(default_factory=dict)
    my_reactions: list[str] = Field(default_factory=list)
    edited: bool = False
    deleted: bool = False
    pinned: bool = False
    saved: bool = False
    created_at: datetime


class SavedOut(BaseModel):
    channel_id: uuid.UUID
    channel_name: str
    saved_at: datetime
    message: MessageOut


class ChannelPersonOut(BaseModel):
    user_id: uuid.UUID
    name: str | None
    avatar_url: str | None
    role: Literal["OWNER", "MEMBER"]


class SearchOut(BaseModel):
    items: list[MessageOut]
    has_more: bool


def _now() -> datetime:
    return datetime.now(UTC)


async def _has_access(db: AsyncSession, ch: Channel, user: User) -> bool:
    if ch.kind == "PROJECT":
        project = await db.get(Project, ch.project_id) if ch.project_id else None
        return project is not None and await can_access(project, user, db)
    member = await db.scalar(
        select(ChannelMember).where(ChannelMember.channel_id == ch.id, ChannelMember.user_id == user.id)
    )
    return bool(member and member.active)


async def _channel(db: AsyncSession, channel_id: uuid.UUID, user: User) -> Channel:
    ch = await db.get(Channel, channel_id)
    if ch is None or ch.archived or not await _has_access(db, ch, user):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Channel not found")
    return ch


async def _member_row(db: AsyncSession, ch: Channel, user_id: uuid.UUID) -> ChannelMember:
    row = await db.scalar(
        select(ChannelMember).where(ChannelMember.channel_id == ch.id, ChannelMember.user_id == user_id)
    )
    if row is None:
        row = ChannelMember(channel_id=ch.id, user_id=user_id)
        db.add(row)
        await db.flush()
    return row


def visible_channels(user: User):
    groups = select(ChannelMember.channel_id).where(
        ChannelMember.user_id == user.id, ChannelMember.active.is_(True)
    )
    return and_(Channel.archived.is_(False), or_(
        and_(Channel.kind == "GROUP", Channel.id.in_(groups)),
        and_(Channel.kind == "PROJECT", Channel.project_id.in_(accessible_project_ids(user))),
    ))


async def channel_summaries(db: AsyncSession, channels: list[Channel], user: User) -> list[ChannelOut]:
    if not channels:
        return []
    ids = [ch.id for ch in channels]
    members = {row.channel_id: row for row in await db.scalars(select(ChannelMember).where(
        ChannelMember.channel_id.in_(ids), ChannelMember.user_id == user.id
    ))}
    msg = ChannelMessage
    unread = func.count(msg.id).filter(
        msg.author_id != user.id, msg.deleted_at.is_(None),
        or_(ChannelMember.last_read_at.is_(None), msg.created_at > ChannelMember.last_read_at),
    )
    stats = await db.execute(
        select(msg.channel_id, unread, func.max(msg.created_at))
        .outerjoin(ChannelMember, and_(
            ChannelMember.channel_id == msg.channel_id, ChannelMember.user_id == user.id
        ))
        .where(msg.channel_id.in_(ids)).group_by(msg.channel_id)
    )
    activity = {cid: (count, latest) for cid, count, latest in stats}
    out = []
    for ch in channels:
        row = members.get(ch.id)
        count, latest = activity.get(ch.id, (0, ch.created_at))
        out.append(ChannelOut(
            id=ch.id, kind=ch.kind, name=ch.name, topic=ch.topic, project_id=ch.project_id,
            owner_id=ch.owner_id, muted=bool(row and row.muted),
            notify_level=row.notify_level if row else "MENTIONS",
            unread=count, last_activity_at=latest,
        ))
    return out


async def _out(db: AsyncSession, ch: Channel, user: User) -> ChannelOut:
    return (await channel_summaries(db, [ch], user))[0]


@router.post("", response_model=ChannelOut, status_code=status.HTTP_201_CREATED)
async def create_channel(
    payload: ChannelCreate, current_user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)
) -> ChannelOut:
    if payload.kind == "PROJECT":
        project = await db.get(Project, payload.project_id) if payload.project_id else None
        if project is None or not await can_access(project, current_user, db):
            raise HTTPException(status.HTTP_404_NOT_FOUND, "Project not found")
    elif payload.project_id is not None:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Group channels are not tied to a project")
    ch = Channel(kind=payload.kind, project_id=payload.project_id, owner_id=current_user.id,
                 name=payload.name.strip(), topic=payload.topic)
    db.add(ch)
    await db.flush()
    db.add(ChannelMember(channel_id=ch.id, user_id=current_user.id, last_read_at=_now()))
    if payload.kind == "GROUP":
        for uid in dict.fromkeys(payload.member_ids):
            if uid == current_user.id:
                continue
            invitee = await db.get(User, uid)
            if invitee is None or not invitee.is_active or not await may_invite(db, current_user.id, uid, None):
                raise HTTPException(
                    status.HTTP_422_UNPROCESSABLE_CONTENT, "You can only add people you are connected with"
                )
            db.add(ChannelMember(channel_id=ch.id, user_id=uid))
    await db.flush()
    return await _out(db, ch, current_user)


@router.get("", response_model=list[ChannelOut])
async def my_channels(
    project_id: uuid.UUID | None = None,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[ChannelOut]:
    if project_id is not None:
        project = await db.get(Project, project_id)
        if project is None or not await can_access(project, current_user, db):
            raise HTTPException(status.HTTP_404_NOT_FOUND, "Project not found")
    query = select(Channel).where(visible_channels(current_user)).order_by(Channel.name, Channel.id)
    if project_id is not None:
        query = query.where(Channel.project_id == project_id)
    else:
        query = query.limit(500)
    return await channel_summaries(db, list(await db.scalars(query)), current_user)


async def _messages_out(
    db: AsyncSession, rows: list[ChannelMessage], viewer: uuid.UUID | None = None
) -> list[MessageOut]:
    ids = [m.id for m in rows]
    reactions: dict[uuid.UUID, dict[str, int]] = {}
    mine: dict[uuid.UUID, list[str]] = {}
    if ids:
        for mid, emoji, n in (await db.execute(
            select(ChannelMessageReaction.message_id, ChannelMessageReaction.emoji, func.count())
            .where(ChannelMessageReaction.message_id.in_(ids))
            .group_by(ChannelMessageReaction.message_id, ChannelMessageReaction.emoji)
        )).tuples():
            reactions.setdefault(mid, {})[emoji] = n
        if viewer is not None:
            for mid, emoji in (await db.execute(
                select(ChannelMessageReaction.message_id, ChannelMessageReaction.emoji).where(
                    ChannelMessageReaction.message_id.in_(ids), ChannelMessageReaction.user_id == viewer
                )
            )).tuples():
                mine.setdefault(mid, []).append(emoji)
    counts = dict(
        (await db.execute(
            select(ChannelMessage.parent_id, func.count()).where(ChannelMessage.parent_id.in_(ids)).group_by(ChannelMessage.parent_id)
        )).all()
    ) if ids else {}
    pinned: set[uuid.UUID] = set()
    saved: set[uuid.UUID] = set()
    if ids:
        pinned = set((await db.scalars(select(ChannelPin.message_id).where(ChannelPin.message_id.in_(ids)))).all())
        if viewer is not None:
            saved = set((await db.scalars(select(ChannelSavedMessage.message_id).where(
                ChannelSavedMessage.message_id.in_(ids), ChannelSavedMessage.user_id == viewer
            ))).all())
    authors = {u.id: u.full_name for u in (await db.execute(
        select(User).where(User.id.in_({m.author_id for m in rows if m.author_id}))
    )).scalars()} if rows else {}
    attachment_map: dict[uuid.UUID, list[AttachmentOut]] = {}
    viewer_user = await db.get(User, viewer) if viewer else None
    if viewer_user:
        files = await accessible_files(db, {
            uuid.UUID(i) for m in rows if not m.deleted_at for i in m.attachment_ids or []
        }, viewer_user)
        for m in rows:
            if m.deleted_at:
                continue
            for node_id in m.attachment_ids or []:
                node = files.get(uuid.UUID(node_id))
                if node:
                    attachment_map.setdefault(m.id, []).append(AttachmentOut(
                        id=node.id, name=node.name, size=node.size, mime=node.mime,
                    ))
    return [
        MessageOut(
            id=m.id, channel_id=m.channel_id, author_id=m.author_id, author_name=authors.get(m.author_id) if m.author_id else None,
            parent_id=m.parent_id, attachments=attachment_map.get(m.id, []),
            body="" if m.deleted_at else m.body,
            mentions=[] if m.deleted_at else list(m.mentions or []),
            reply_count=int(counts.get(m.id, 0)),
            reactions={} if m.deleted_at else reactions.get(m.id, {}),
            my_reactions=mine.get(m.id, []),
            edited=m.edited_at is not None,
            deleted=m.deleted_at is not None,
            pinned=m.id in pinned,
            saved=m.id in saved,
            created_at=m.created_at,
        )
        for m in rows
    ]


@router.get("/{channel_id}/messages", response_model=list[MessageOut])
async def history(
    channel_id: uuid.UUID,
    after: datetime | None = Query(None, description="Only messages newer than this (polling)"),
    before: datetime | None = Query(None, description="Only messages older than this (scroll back)"),
    after_id: uuid.UUID | None = Query(None, description="Last message id paired with after for equal-timestamp pagination"),
    before_id: uuid.UUID | None = Query(None, description="First message id paired with before for equal-timestamp pagination"),
    thread: uuid.UUID | None = Query(None, description="Replies to this root message"),
    limit: int = Query(50, ge=1, le=100),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[MessageOut]:
    ch = await _channel(db, channel_id, current_user)
    if (after_id is not None and after is None) or (before_id is not None and before is None):
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "A message-id cursor needs its paired timestamp")
    if thread is not None:
        root = await _message_in(db, ch, thread)
        if root.parent_id is not None:
            raise HTTPException(422, "Thread must refer to a root message")
    q = select(ChannelMessage).where(ChannelMessage.channel_id == ch.id)
    q = q.where(ChannelMessage.parent_id == thread) if thread else q.where(ChannelMessage.parent_id.is_(None))
    if after is not None:
        newer = ChannelMessage.created_at > after
        if after_id is not None:
            newer = or_(newer, and_(ChannelMessage.created_at == after, ChannelMessage.id > after_id))
        rows = (await db.execute(q.where(newer)
                                 .order_by(ChannelMessage.created_at, ChannelMessage.id).limit(limit))).scalars().all()
    else:
        if before is not None:
            older = ChannelMessage.created_at < before
            if before_id is not None:
                older = or_(older, and_(ChannelMessage.created_at == before, ChannelMessage.id < before_id))
            q = q.where(older)
        rows = list(reversed((await db.execute(
            q.order_by(ChannelMessage.created_at.desc(), ChannelMessage.id.desc()).limit(limit)
        )).scalars().all()))
    return await _messages_out(db, list(rows), current_user.id)


@router.get("/{channel_id}/threads", response_model=list[MessageOut])
async def threads(
    channel_id: uuid.UUID,
    page: int = Query(1, ge=1),
    limit: int = Query(50, ge=1, le=100),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[MessageOut]:
    ch = await _channel(db, channel_id, current_user)
    activity = select(
        ChannelMessage.parent_id.label("root_id"),
        func.max(ChannelMessage.created_at).label("latest"),
    ).where(ChannelMessage.channel_id == ch.id, ChannelMessage.parent_id.is_not(None)).group_by(
        ChannelMessage.parent_id
    ).subquery()
    rows = (await db.scalars(select(ChannelMessage).join(
        activity, activity.c.root_id == ChannelMessage.id
    ).where(ChannelMessage.channel_id == ch.id).order_by(
        activity.c.latest.desc(), ChannelMessage.id.desc()
    ).offset((page - 1) * limit).limit(limit))).all()
    return await _messages_out(db, list(rows), current_user.id)


@router.get("/{channel_id}/messages/{message_id}/attachments/{node_id}/download", response_model=DownloadLink)
async def download_attachment(
    channel_id: uuid.UUID, message_id: uuid.UUID, node_id: uuid.UUID,
    current_user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db),
):
    ch = await _channel(db, channel_id, current_user)
    message = await _message_in(db, ch, message_id)
    if message.deleted_at or str(node_id) not in (message.attachment_ids or []):
        raise HTTPException(404, "Attachment not found")
    if not await _file_for(db, node_id, current_user):
        raise HTTPException(404, "Attachment not found")
    from app.domains.files.router import download
    return await download(node_id, current_user, db)


@router.get("/{channel_id}/search", response_model=SearchOut)
async def search_messages(
    channel_id: uuid.UUID,
    q: str = Query(min_length=2, max_length=200, description="Literal text in messages and thread replies"),
    before: datetime | None = None,
    before_id: uuid.UUID | None = None,
    limit: int = Query(25, ge=1, le=50),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> SearchOut:
    ch = await _channel(db, channel_id, current_user)
    term = q.strip()
    if len(term) < 2:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Enter at least two characters")
    if (before is None) != (before_id is None):
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Search pagination needs both timestamp and message id")
    query = select(ChannelMessage).where(
        ChannelMessage.channel_id == ch.id,
        ChannelMessage.deleted_at.is_(None),
        ChannelMessage.body.icontains(term, autoescape=True),
    )
    if before is not None:
        query = query.where(or_(
            ChannelMessage.created_at < before,
            and_(ChannelMessage.created_at == before, ChannelMessage.id < before_id),
        ))
    rows = list((await db.execute(query.order_by(
        ChannelMessage.created_at.desc(), ChannelMessage.id.desc()
    ).limit(limit + 1))).scalars())
    return SearchOut(items=await _messages_out(db, rows[:limit], current_user.id), has_more=len(rows) > limit)


@router.post("/{channel_id}/messages", response_model=MessageOut, status_code=status.HTTP_201_CREATED)
async def post_message(
    channel_id: uuid.UUID,
    payload: MessageIn,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> MessageOut:
    ch = await _channel(db, channel_id, current_user)
    if payload.client_token:
        existing = await db.scalar(
            select(ChannelMessage).where(
                ChannelMessage.author_id == current_user.id, ChannelMessage.client_token == payload.client_token
            )
        )
        if existing is not None:
            if existing.channel_id != ch.id:
                raise HTTPException(status.HTTP_409_CONFLICT, "This retry token was already used in another channel")
            return (await _messages_out(db, [existing], current_user.id))[0]
    if payload.parent_id is not None:
        parent = await db.get(ChannelMessage, payload.parent_id)
        if parent is None or parent.channel_id != ch.id or parent.parent_id is not None:
            raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Replies go on a top-level message in this channel")
    attachment_ids = list(dict.fromkeys(payload.attachment_ids))
    attached = []
    for node_id in attachment_ids:
        node = await _file_for(db, node_id, current_user)
        if not node:
            raise HTTPException(404, "Attachment not found")
        attached.append(node)
    if payload.share_attachments and attached:
        if ch.kind == "PROJECT":
            await share_for_viewing(db, attached, current_user, project_id=ch.project_id)
        else:
            members = list(await db.scalars(select(ChannelMember.user_id).where(
                ChannelMember.channel_id == ch.id, ChannelMember.active.is_(True)
            )))
            await share_for_viewing(db, attached, current_user, user_ids=members)
    mentioned: list[uuid.UUID] = []
    for uid in dict.fromkeys(payload.mentions):
        user = await db.get(User, uid)
        if user is not None and uid != current_user.id and await _has_access(db, ch, user):
            mentioned.append(uid)
    msg = ChannelMessage(
        channel_id=ch.id, author_id=current_user.id, parent_id=payload.parent_id, body=payload.body,
        mentions=[str(u) for u in mentioned], attachment_ids=[str(n) for n in attachment_ids], client_token=payload.client_token, created_at=_now(),
    )
    try:
        async with db.begin_nested():
            db.add(msg)
            await db.flush()
    except IntegrityError:
        # A concurrent retry with the same client_token won the insert.
        existing = await db.scalar(
            select(ChannelMessage).where(
                ChannelMessage.author_id == current_user.id, ChannelMessage.client_token == payload.client_token
            )
        )
        if existing is None:
            raise
        if existing.channel_id != ch.id:
            raise HTTPException(status.HTTP_409_CONFLICT, "This retry token was already used in another channel") from None
        return (await _messages_out(db, [existing], current_user.id))[0]
    await clear_typing(ch.id, current_user.id)
    # Sending marks the channel read for the sender.
    (await _member_row(db, ch, current_user.id)).last_read_at = msg.created_at
    await db.flush()
    # Muted channels and NOTHING suppress everything, mentions included; ALL also
    # hears about new top-level messages (thread replies only notify mentions).
    prefs = {
        m.user_id: ("NOTHING" if m.muted else m.notify_level)
        for m in (await db.execute(select(ChannelMember).where(ChannelMember.channel_id == ch.id))).scalars()
    }
    preview = f"{current_user.full_name or 'Someone'}: {payload.body[:140]}"
    for uid in mentioned:
        if prefs.get(uid, "MENTIONS") != "NOTHING":
            await notify_user(db, uid, f"Mentioned in #{ch.name}", preview, "channel", link=f"channels/{ch.id}")
    if payload.parent_id is None:
        for uid, level in prefs.items():
            if level == "ALL" and uid != current_user.id and uid not in mentioned:
                member = await db.get(User, uid)
                if member is not None and await _has_access(db, ch, member):
                    await notify_user(db, uid, f"New in #{ch.name}", preview, "channel", link=f"channels/{ch.id}")
    return (await _messages_out(db, [msg], current_user.id))[0]


async def _message_in(db: AsyncSession, ch: Channel, message_id: uuid.UUID) -> ChannelMessage:
    msg = await db.get(ChannelMessage, message_id)
    if msg is None or msg.channel_id != ch.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Message not found")
    return msg


@router.patch("/{channel_id}/messages/{message_id}", response_model=MessageOut)
async def edit_message(
    channel_id: uuid.UUID, message_id: uuid.UUID, payload: EditIn,
    current_user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db),
) -> MessageOut:
    ch = await _channel(db, channel_id, current_user)
    msg = await _message_in(db, ch, message_id)
    if msg.author_id != current_user.id:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "You can only edit your own messages")
    if msg.deleted_at is not None:
        raise HTTPException(status.HTTP_409_CONFLICT, "This message was deleted")
    msg.body = payload.body
    msg.edited_at = _now()
    await db.flush()
    return (await _messages_out(db, [msg], current_user.id))[0]


@router.delete("/{channel_id}/messages/{message_id}", response_model=MessageOut)
async def delete_message(
    channel_id: uuid.UUID, message_id: uuid.UUID,
    current_user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db),
) -> MessageOut:
    ch = await _channel(db, channel_id, current_user)
    msg = await _message_in(db, ch, message_id)
    if msg.author_id != current_user.id and ch.owner_id != current_user.id:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Only the author or the channel owner can delete this")
    if msg.deleted_at is None:
        msg.deleted_at = _now()
        msg.body = ""
        msg.mentions = []
        await db.execute(delete(ChannelPin).where(ChannelPin.message_id == msg.id))
        await db.execute(delete(ChannelSavedMessage).where(ChannelSavedMessage.message_id == msg.id))
        await db.flush()
    return (await _messages_out(db, [msg], current_user.id))[0]


@router.put("/{channel_id}/messages/{message_id}/reactions/{emoji}", response_model=MessageOut)
async def add_reaction(
    channel_id: uuid.UUID, message_id: uuid.UUID, emoji: str,
    current_user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db),
) -> MessageOut:
    ch = await _channel(db, channel_id, current_user)
    msg = await _message_in(db, ch, message_id)
    if emoji not in ALLOWED_EMOJI:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Unsupported reaction")
    if msg.deleted_at is not None:
        raise HTTPException(status.HTTP_409_CONFLICT, "This message was deleted")
    try:
        async with db.begin_nested():
            db.add(ChannelMessageReaction(message_id=msg.id, user_id=current_user.id, emoji=emoji))
    except IntegrityError:
        pass  # already reacted with this emoji
    return (await _messages_out(db, [msg], current_user.id))[0]


@router.delete("/{channel_id}/messages/{message_id}/reactions/{emoji}", response_model=MessageOut)
async def remove_reaction(
    channel_id: uuid.UUID, message_id: uuid.UUID, emoji: str,
    current_user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db),
) -> MessageOut:
    ch = await _channel(db, channel_id, current_user)
    msg = await _message_in(db, ch, message_id)
    await db.execute(
        delete(ChannelMessageReaction).where(
            ChannelMessageReaction.message_id == msg.id,
            ChannelMessageReaction.user_id == current_user.id,
            ChannelMessageReaction.emoji == emoji,
        )
    )
    return (await _messages_out(db, [msg], current_user.id))[0]


async def _live_message(db: AsyncSession, ch: Channel, message_id: uuid.UUID) -> ChannelMessage:
    msg = await _message_in(db, ch, message_id)
    if msg.deleted_at is not None:
        raise HTTPException(status.HTTP_409_CONFLICT, "This message was deleted")
    return msg


@router.put("/{channel_id}/messages/{message_id}/pin", response_model=MessageOut)
async def pin_message(
    channel_id: uuid.UUID, message_id: uuid.UUID,
    current_user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db),
) -> MessageOut:
    """Pin a message for everyone in the channel. Any member can pin."""
    ch = await _channel(db, channel_id, current_user)
    msg = await _live_message(db, ch, message_id)
    if await db.get(ChannelPin, msg.id) is None:
        count = await db.scalar(select(func.count()).select_from(ChannelPin).where(ChannelPin.channel_id == ch.id))
        if (count or 0) >= MAX_PINS:
            raise HTTPException(status.HTTP_409_CONFLICT, f"A channel can have up to {MAX_PINS} pinned messages")
        try:
            async with db.begin_nested():
                db.add(ChannelPin(message_id=msg.id, channel_id=ch.id, pinned_by_id=current_user.id))
        except IntegrityError:
            pass  # someone else pinned it at the same moment
    return (await _messages_out(db, [msg], current_user.id))[0]


@router.delete("/{channel_id}/messages/{message_id}/pin", response_model=MessageOut)
async def unpin_message(
    channel_id: uuid.UUID, message_id: uuid.UUID,
    current_user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db),
) -> MessageOut:
    ch = await _channel(db, channel_id, current_user)
    msg = await _message_in(db, ch, message_id)
    await db.execute(delete(ChannelPin).where(ChannelPin.message_id == msg.id))
    return (await _messages_out(db, [msg], current_user.id))[0]


@router.get("/{channel_id}/pins", response_model=list[MessageOut])
async def pinned_messages(
    channel_id: uuid.UUID, current_user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)
) -> list[MessageOut]:
    """Pinned messages, most recently pinned first."""
    ch = await _channel(db, channel_id, current_user)
    rows = (await db.scalars(
        select(ChannelMessage).join(ChannelPin, ChannelPin.message_id == ChannelMessage.id)
        .where(ChannelPin.channel_id == ch.id)
        .order_by(ChannelPin.created_at.desc(), ChannelMessage.id.desc()).limit(MAX_PINS)
    )).all()
    return await _messages_out(db, list(rows), current_user.id)


@router.put("/{channel_id}/messages/{message_id}/save", response_model=MessageOut)
async def save_message(
    channel_id: uuid.UUID, message_id: uuid.UUID,
    current_user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db),
) -> MessageOut:
    """Save a message for later. Only the member who saved it can see that."""
    ch = await _channel(db, channel_id, current_user)
    msg = await _live_message(db, ch, message_id)
    if await db.get(ChannelSavedMessage, (current_user.id, msg.id)) is None:
        count = await db.scalar(
            select(func.count()).select_from(ChannelSavedMessage).where(ChannelSavedMessage.user_id == current_user.id)
        )
        if (count or 0) >= MAX_SAVED:
            raise HTTPException(status.HTTP_409_CONFLICT, f"You can save up to {MAX_SAVED} messages")
        try:
            async with db.begin_nested():
                db.add(ChannelSavedMessage(user_id=current_user.id, message_id=msg.id))
        except IntegrityError:
            pass  # saved from another tab at the same moment
    return (await _messages_out(db, [msg], current_user.id))[0]


@router.delete("/{channel_id}/messages/{message_id}/save", response_model=MessageOut)
async def unsave_message(
    channel_id: uuid.UUID, message_id: uuid.UUID,
    current_user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db),
) -> MessageOut:
    ch = await _channel(db, channel_id, current_user)
    msg = await _message_in(db, ch, message_id)
    await db.execute(delete(ChannelSavedMessage).where(
        ChannelSavedMessage.user_id == current_user.id, ChannelSavedMessage.message_id == msg.id
    ))
    return (await _messages_out(db, [msg], current_user.id))[0]


@router.get("/saved", response_model=list[SavedOut])
async def saved_messages(
    current_user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)
) -> list[SavedOut]:
    """The member's saved messages, newest first, only from channels they can still open."""
    rows = (await db.execute(
        select(ChannelSavedMessage.created_at, ChannelMessage, Channel)
        .join(ChannelMessage, ChannelMessage.id == ChannelSavedMessage.message_id)
        .join(Channel, Channel.id == ChannelMessage.channel_id)
        .where(ChannelSavedMessage.user_id == current_user.id, visible_channels(current_user))
        .order_by(ChannelSavedMessage.created_at.desc(), ChannelMessage.id.desc()).limit(MAX_SAVED)
    )).tuples().all()
    visible = rows
    messages = await _messages_out(db, [msg for _, msg, _ in visible], current_user.id)
    return [
        SavedOut(channel_id=ch.id, channel_name=ch.name, saved_at=at, message=out)
        for (at, _, ch), out in zip(visible, messages, strict=True)
    ]


@router.get("/{channel_id}/members", response_model=list[ChannelPersonOut])
async def channel_members(
    channel_id: uuid.UUID, current_user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)
) -> list[ChannelPersonOut]:
    """Everyone who can read the channel: the group's active members, or the project's people."""
    ch = await _channel(db, channel_id, current_user)
    ids = {ch.owner_id}
    if ch.kind == "PROJECT":
        project = await db.get(Project, ch.project_id)
        ids = set((await db.scalars(select(ProjectMember.user_id).where(ProjectMember.project_id == ch.project_id))).all())
        owner = await db.scalar(select(CompanyProfile.user_id).where(CompanyProfile.id == project.company_id)) if project else None
        if owner:
            ids.add(owner)
    else:
        owner = ch.owner_id
        ids |= set((await db.scalars(
            select(ChannelMember.user_id).where(ChannelMember.channel_id == ch.id, ChannelMember.active.is_(True))
        )).all())
    people = (await db.scalars(
        select(User).where(User.id.in_(ids), User.is_active.is_(True)).order_by(func.lower(User.full_name), User.id)
    )).all()
    out = [
        ChannelPersonOut(
            user_id=u.id, name=u.full_name, avatar_url=u.avatar_url, role="OWNER" if u.id == owner else "MEMBER"
        )
        for u in people
    ]
    return sorted(out, key=lambda p: p.role != "OWNER")


@router.post("/{channel_id}/read", response_model=ChannelOut)
async def mark_read(channel_id: uuid.UUID, current_user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)) -> ChannelOut:
    ch = await _channel(db, channel_id, current_user)
    (await _member_row(db, ch, current_user.id)).last_read_at = _now()
    await db.flush()
    return await _out(db, ch, current_user)


class TypingPersonOut(BaseModel):
    user_id: uuid.UUID
    name: str | None


class TypingOut(BaseModel):
    typing: list[TypingPersonOut]


@router.post("/{channel_id}/typing", status_code=status.HTTP_204_NO_CONTENT)
async def report_typing(
    channel_id: uuid.UUID, current_user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)
) -> None:
    """The member is typing: shown to others in the channel for a few seconds."""
    ch = await _channel(db, channel_id, current_user)
    await mark_typing(ch.id, current_user.id, current_user.full_name)


@router.delete("/{channel_id}/typing", status_code=status.HTTP_204_NO_CONTENT)
async def stop_typing(
    channel_id: uuid.UUID, current_user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)
) -> None:
    ch = await _channel(db, channel_id, current_user)
    await clear_typing(ch.id, current_user.id)


@router.get("/{channel_id}/typing", response_model=TypingOut)
async def typing_now(
    channel_id: uuid.UUID, current_user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)
) -> TypingOut:
    """Other members typing in the last few seconds (never the caller)."""
    ch = await _channel(db, channel_id, current_user)
    people = await who_is_typing(ch.id, exclude=current_user.id)
    return TypingOut(typing=[TypingPersonOut.model_validate(p) for p in people])


@router.post("/{channel_id}/mute", response_model=ChannelOut)
async def set_mute(
    channel_id: uuid.UUID, payload: MuteIn, current_user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)
) -> ChannelOut:
    ch = await _channel(db, channel_id, current_user)
    (await _member_row(db, ch, current_user.id)).muted = payload.muted
    await db.flush()
    return await _out(db, ch, current_user)


@router.post("/{channel_id}/notifications", response_model=ChannelOut)
async def set_notify_level(
    channel_id: uuid.UUID, payload: NotifyIn, current_user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)
) -> ChannelOut:
    ch = await _channel(db, channel_id, current_user)
    (await _member_row(db, ch, current_user.id)).notify_level = payload.level
    await db.flush()
    return await _out(db, ch, current_user)


@router.post("/{channel_id}/members", status_code=status.HTTP_201_CREATED, response_model=ChannelMembershipOut)
async def add_member(
    channel_id: uuid.UUID, payload: MemberIn, current_user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)
) -> dict[str, object]:
    ch = await _channel(db, channel_id, current_user)
    if ch.kind != "GROUP":
        raise HTTPException(status.HTTP_409_CONFLICT, "Project channel members follow the project's members")
    if ch.owner_id != current_user.id:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Only the channel owner adds members")
    user = await db.get(User, payload.user_id)
    if user is None or not user.is_active or not await may_invite(db, current_user.id, payload.user_id, None):
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "You can only add people you are connected with")
    active = await db.scalar(
        select(func.count()).select_from(ChannelMember).where(ChannelMember.channel_id == ch.id, ChannelMember.active.is_(True))
    )
    if (active or 0) >= MAX_GROUP_MEMBERS:
        raise HTTPException(status.HTTP_409_CONFLICT, "This channel is full")
    row = await _member_row(db, ch, payload.user_id)
    row.active = True
    await _canvas_member_access(db, ch, payload.user_id, grant=True)
    return {"channel_id": str(ch.id), "user_id": str(payload.user_id), "active": True}


@router.delete("/{channel_id}/members/{user_id}", response_model=ChannelMembershipOut)
async def remove_member(
    channel_id: uuid.UUID, user_id: uuid.UUID, current_user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)
) -> dict[str, object]:
    ch = await _channel(db, channel_id, current_user)
    if ch.kind != "GROUP":
        raise HTTPException(status.HTTP_409_CONFLICT, "Project channel members follow the project's members")
    if user_id != current_user.id and ch.owner_id != current_user.id:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Only the channel owner removes other members")
    if user_id == ch.owner_id:
        raise HTTPException(status.HTTP_409_CONFLICT, "The owner cannot leave their own channel")
    row = await db.scalar(select(ChannelMember).where(ChannelMember.channel_id == ch.id, ChannelMember.user_id == user_id))
    if row is not None:
        row.active = False
        await _canvas_member_access(db, ch, user_id, grant=False)
    return {"channel_id": str(ch.id), "user_id": str(user_id), "active": False}


async def _canvas_member_access(db: AsyncSession, ch: Channel, user_id: uuid.UUID, *, grant: bool) -> None:
    """Use Docs' existing grant API and its ownership check."""
    from app.domains.channels.models import ChannelCanvas
    from app.domains.documents.models import Document
    from app.domains.documents.router import ShareIn, share_document, unshare_document

    link = await db.get(ChannelCanvas, ch.id)
    if not link or ch.kind != "GROUP" or user_id == ch.owner_id:
        return
    doc = await db.get(Document, link.document_id)
    if not doc or doc.is_deleted or doc.owner_id != ch.owner_id:
        return
    owner = await db.get(User, ch.owner_id)
    if owner is None:
        return
    if grant:
        await share_document(doc.id, ShareIn(user_id=user_id, role="EDIT"), owner, db)
    else:
        await unshare_document(doc.id, user_id, owner, db)


class CanvasIn(BaseModel):
    document_id: uuid.UUID


@router.get("/{channel_id}/canvas", response_model=CanvasOut)
async def channel_canvas(
    channel_id: uuid.UUID, current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    from app.domains.channels.models import ChannelCanvas
    from app.domains.documents.router import _doc, _summary

    ch = await _channel(db, channel_id, current_user)
    link = await db.get(ChannelCanvas, ch.id)
    if link is None:
        return {"document": None, "linked": False}
    # Linking never grants access. Both channel and document grants are required.
    try:
        doc, role = await _doc(db, link.document_id, current_user)
    except HTTPException as exc:
        if exc.status_code == 404:
            return {"document": None, "linked": True}
        raise
    return {"document": _summary(doc, role), "linked": True}


@router.put("/{channel_id}/canvas", response_model=CanvasOut)
async def link_canvas(
    channel_id: uuid.UUID, payload: CanvasIn,
    current_user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db),
):
    from app.domains.channels.models import ChannelCanvas
    from app.domains.documents.router import _doc, _summary

    ch = await _channel(db, channel_id, current_user)
    await db.execute(select(Channel.id).where(Channel.id == ch.id).with_for_update())
    if ch.owner_id != current_user.id:
        raise HTTPException(403, "Only the channel owner manages its canvas")
    doc, role = await _doc(db, payload.document_id, current_user, "OWNER")
    if doc.kind != "DOC" or doc.project_id != ch.project_id or doc.contract_id is not None:
        raise HTTPException(422, "Use a document owned by you in this channel's workspace")
    other = await db.scalar(select(ChannelCanvas).where(
        ChannelCanvas.document_id == doc.id, ChannelCanvas.channel_id != ch.id))
    if other:
        raise HTTPException(409, "This document is already another channel's canvas")
    link = await db.get(ChannelCanvas, ch.id)
    if ch.kind == "GROUP":
        from app.domains.documents.models import DocumentShare

        active_ids = set(await db.scalars(select(ChannelMember.user_id).where(
            ChannelMember.channel_id == ch.id, ChannelMember.active.is_(True))))
        shares = await db.scalars(select(DocumentShare).where(DocumentShare.document_id == doc.id))
        if any(share.user_id not in active_ids for share in shares):
            raise HTTPException(422, "Remove document shares outside this private channel before linking")
        if link and link.document_id != doc.id:
            for uid in active_ids:
                await _canvas_member_access(db, ch, uid, grant=False)
    else:
        from app.domains.documents.models import DocumentShare

        if await db.scalar(select(DocumentShare.id).where(DocumentShare.document_id == doc.id).limit(1)):
            raise HTTPException(422, "Project canvases must use project access, not persistent document shares")
    if link:
        link.document_id = doc.id
    else:
        db.add(ChannelCanvas(channel_id=ch.id, document_id=doc.id))
    await db.flush()
    if ch.kind == "GROUP":
        for uid in active_ids:
            await _canvas_member_access(db, ch, uid, grant=True)
    return {"document": _summary(doc, role), "linked": True}


@router.delete("/{channel_id}/canvas", status_code=204)
async def unlink_canvas(
    channel_id: uuid.UUID, current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    from app.domains.channels.models import ChannelCanvas

    ch = await _channel(db, channel_id, current_user)
    if ch.owner_id != current_user.id:
        raise HTTPException(403, "Only the channel owner manages its canvas")
    link = await db.get(ChannelCanvas, ch.id)
    if link:
        ids = list(await db.scalars(select(ChannelMember.user_id).where(
            ChannelMember.channel_id == ch.id, ChannelMember.active.is_(True))))
        for uid in ids:
            await _canvas_member_access(db, ch, uid, grant=False)
        await db.delete(link)


@router.delete("/{channel_id}", status_code=204)
async def delete_channel(
    channel_id: uuid.UUID, current_user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)
) -> None:
    ch = await _channel(db, channel_id, current_user)
    if ch.owner_id != current_user.id:
        raise HTTPException(403, "Only the owner can delete this channel")
    await unlink_canvas(channel_id, current_user, db)
    ch.archived = True


@router.post("/{channel_id}/huddle", response_model=MeetingResponse)
async def join_huddle(
    channel_id: uuid.UUID, current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    import secrets
    from datetime import timedelta

    from app.domains.meetings.models import Meeting, MeetingParticipant
    from app.domains.meetings.router import JITSI_BASE, _build, _check_meeting_block

    ch = await _channel(db, channel_id, current_user)
    # Serialize starts: simultaneous requests reuse one actual meeting.
    await db.execute(select(Channel.id).where(Channel.id == ch.id).with_for_update())
    meeting = await db.scalar(select(Meeting).where(
        Meeting.channel_id == ch.id, Meeting.status == "SCHEDULED", Meeting.ends_at > _now()
    ).order_by(Meeting.created_at.desc()).limit(1))
    if meeting is None:
        meeting = Meeting(
            organizer_id=current_user.id, channel_id=ch.id, title=f"Huddle: #{ch.name}",
            starts_at=_now(), ends_at=_now() + timedelta(hours=2),
            provider="JITSI", join_url=f"{JITSI_BASE}RemoteAI-{secrets.token_hex(18)}",
            audio_only=True,
        )
        db.add(meeting)
        await db.flush()
    await _check_meeting_block(db, meeting, current_user.id)
    if meeting.organizer_id != current_user.id:
        participant = await db.scalar(select(MeetingParticipant).where(
            MeetingParticipant.meeting_id == meeting.id, MeetingParticipant.user_id == current_user.id))
        if participant is None:
            count = await db.scalar(select(func.count()).select_from(MeetingParticipant).where(
                MeetingParticipant.meeting_id == meeting.id))
            if (count or 0) >= 25:
                raise HTTPException(409, "This huddle is full")
            db.add(MeetingParticipant(meeting_id=meeting.id, user_id=current_user.id, response="ACCEPTED"))
        else:
            participant.response = "ACCEPTED"
    await db.flush()
    return await _build(db, meeting)
