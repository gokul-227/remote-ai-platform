import asyncio
import json
import time
import uuid
from collections import defaultdict
from datetime import UTC, datetime, timedelta
from typing import Any

import redis.asyncio as aioredis
from fastapi import APIRouter, Depends, HTTPException, Query, WebSocket, WebSocketDisconnect, status
from pydantic import BaseModel, Field
from sqlalchemy import case, func, or_, select, update
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import aliased

from app.core.config import settings
from app.core.database import AsyncSessionFactory, get_db
from app.core.feature_flags import is_feature_enabled
from app.domains.analytics.service import emit_analytics_event
from app.domains.auth.dependencies import authenticate_bearer_token, get_current_user
from app.domains.auth.display import display_name, has_real_name
from app.domains.auth.models import User
from app.domains.engineers.models import EngineerProfile
from app.domains.files.attachments import accessible_file, accessible_files, share_for_viewing
from app.domains.files.schemas import DownloadLink
from app.domains.network.models import Connection, Conversation, MemberInvite, Message, UserBlock
from app.domains.network.schemas import (
    BlockCreatedOut,
    BlockedOut,
    ConnectionOut,
    ConnectionWithPeopleOut,
    ConversationListOut,
    ConversationOut,
    CountOut,
    InviteAcceptedOut,
    InviteCreatedOut,
    InviteOut,
    InviteResolveOut,
    MessageOut,
    SuggestionOut,
)
from app.domains.notifications.models import Notification
from app.services.notifications import notify_user as send_notification

router = APIRouter(tags=["Network"])


class ConnectionCreate(BaseModel):
    receiver_id: uuid.UUID


class ConnectionStatusUpdate(BaseModel):
    status: str = Field(pattern="^(ACCEPTED|REJECTED|BLOCKED)$")


class ConversationCreate(BaseModel):
    participant_id: uuid.UUID


class MessageCreate(BaseModel):
    content: str = Field(min_length=1, max_length=10000)
    attachment_ids: list[uuid.UUID] = Field(default_factory=list, max_length=10)
    # Give the other person view access in Files to the attached files they could not open yet.
    share_attachments: bool = False


async def notify(
    db: AsyncSession,
    user_id: uuid.UUID,
    title: str,
    body: str,
    kind: str,
    email_event_key: str | None = None,
    email_link: str | None = None,
    link: str | None = None,
) -> None:
    await send_notification(
        db, user_id, title, body, kind, email_event_key=email_event_key, email_link=email_link, link=link
    )


async def user_summaries(db: AsyncSession, ids: set[uuid.UUID]) -> dict[uuid.UUID, dict[str, Any]]:
    """Public-safe display info for other users (never email), keyed by user id."""
    if not ids:
        return {}
    rows = await db.execute(
        select(User.id, User.full_name, User.avatar_url, User.role, EngineerProfile.id, EngineerProfile.headline)
        .outerjoin(EngineerProfile, EngineerProfile.user_id == User.id)
        .where(User.id.in_(ids))
    )
    return {
        uid: {
            "id": uid,
            "full_name": name,
            "display_name": display_name(name),
            "avatar_url": avatar,
            "role": role.value if hasattr(role, "value") else role,
            "engineer_profile_id": profile_id,
            "headline": headline,
        }
        for uid, name, avatar, role, profile_id, headline in rows.all()
    }


def _connection_out(c: Connection, users: dict[uuid.UUID, dict[str, Any]]) -> dict[str, Any]:
    return {
        "id": c.id,
        "sender_id": c.sender_id,
        "receiver_id": c.receiver_id,
        "status": c.status,
        "created_at": c.created_at,
        "updated_at": c.updated_at,
        "sender": users.get(c.sender_id),
        "receiver": users.get(c.receiver_id),
    }


async def _blocked_between(db: AsyncSession, a: uuid.UUID, b: uuid.UUID) -> bool:
    return (
        await db.scalar(
            select(UserBlock.id).where(
                or_(
                    (UserBlock.blocker_id == a) & (UserBlock.blocked_id == b),
                    (UserBlock.blocker_id == b) & (UserBlock.blocked_id == a),
                )
            ).limit(1)
        )
        is not None
    )


# Deliberately doesn't say who blocked whom.
_BLOCKED = HTTPException(status_code=403, detail="You can't contact this member.")


class BlockCreate(BaseModel):
    user_id: uuid.UUID


class BlockOut(BaseModel):
    user_id: str
    created_at: datetime | None = None


@router.get("/blocks", response_model=list[BlockOut])
async def list_blocks(current_user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    """People the signed-in user has blocked (never who blocked them)."""
    rows = (await db.scalars(select(UserBlock).where(UserBlock.blocker_id == current_user.id))).all()
    return [{"user_id": str(b.blocked_id), "created_at": b.created_at} for b in rows]


@router.post("/blocks", status_code=status.HTTP_201_CREATED, response_model=BlockCreatedOut)
async def block_user(
    data: BlockCreate, current_user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)
):
    if data.user_id == current_user.id or not await db.get(User, data.user_id):
        raise HTTPException(status_code=400, detail="A valid different member is required")
    exists = await db.scalar(
        select(UserBlock.id).where(UserBlock.blocker_id == current_user.id, UserBlock.blocked_id == data.user_id)
    )
    if exists is None:
        db.add(UserBlock(blocker_id=current_user.id, blocked_id=data.user_id))
    # A block ends any connection or pending request between the two.
    for connection in (
        await db.scalars(
            select(Connection).where(
                or_(
                    (Connection.sender_id == current_user.id) & (Connection.receiver_id == data.user_id),
                    (Connection.sender_id == data.user_id) & (Connection.receiver_id == current_user.id),
                )
            )
        )
    ).all():
        await db.delete(connection)
    await db.flush()
    return {"user_id": str(data.user_id)}


@router.delete("/blocks/{user_id}", status_code=status.HTTP_204_NO_CONTENT)
async def unblock_user(
    user_id: uuid.UUID, current_user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)
):
    block = await db.scalar(
        select(UserBlock).where(UserBlock.blocker_id == current_user.id, UserBlock.blocked_id == user_id)
    )
    if block is None:
        raise HTTPException(status_code=404, detail="Block not found")
    await db.delete(block)


@router.get("/connections", response_model=list[ConnectionWithPeopleOut])
async def list_connections(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
    skip: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=200),
    status_filter: str | None = Query(None, alias="status", pattern="^(PENDING|ACCEPTED|REJECTED|BLOCKED)$"),
):
    query = select(Connection).where(
        or_(
            Connection.sender_id == current_user.id,
            Connection.receiver_id == current_user.id,
        )
    )
    if status_filter:
        query = query.where(Connection.status == status_filter)
    result = await db.execute(query.order_by(Connection.created_at.desc()).offset(skip).limit(limit))
    connections = result.scalars().all()
    users = await user_summaries(db, {c.sender_id for c in connections} | {c.receiver_id for c in connections})
    return [_connection_out(c, users) for c in connections]


@router.post("/connections", status_code=status.HTTP_201_CREATED, response_model=ConnectionOut)
async def send_connection(
    data: ConnectionCreate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    if data.receiver_id == current_user.id or not await db.get(User, data.receiver_id):
        raise HTTPException(status_code=400, detail="A valid different recipient is required")
    if await _blocked_between(db, current_user.id, data.receiver_id):
        raise _BLOCKED
    existing = await db.scalar(
        select(Connection).where(
            or_(
                (Connection.sender_id == current_user.id)
                & (Connection.receiver_id == data.receiver_id),
                (Connection.sender_id == data.receiver_id)
                & (Connection.receiver_id == current_user.id),
            )
        )
    )
    if existing:
        raise HTTPException(status_code=409, detail="Connection already exists")
    sent_today = await db.scalar(
        select(func.count()).select_from(Connection).where(
            Connection.sender_id == current_user.id,
            Connection.created_at >= datetime.now(UTC) - timedelta(days=1),
        )
    )
    if (sent_today or 0) >= settings.CONNECTION_REQUESTS_PER_DAY:
        raise HTTPException(
            status_code=429,
            detail="You've sent a lot of connection requests today. Try again tomorrow.",
        )
    connection = Connection(
        sender_id=current_user.id,
        receiver_id=data.receiver_id,
        status="PENDING",
    )
    db.add(connection)
    await notify(
        db,
        data.receiver_id,
        "New connection request",
        f"{current_user.full_name} wants to connect.",
        "connection_request",
        link="invitations",
    )
    await db.flush()
    await db.flush()
    await db.refresh(connection)  # server-set columns (updated_at) are expired after a write
    return connection


@router.patch("/connections/{connection_id}", response_model=ConnectionOut | BlockedOut)
async def update_connection(
    connection_id: uuid.UUID,
    data: ConnectionStatusUpdate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    connection = await db.get(Connection, connection_id)
    if not connection or current_user.id not in (connection.sender_id, connection.receiver_id):
        raise HTTPException(status_code=404, detail="Connection not found")
    if data.status in {"ACCEPTED", "REJECTED"} and current_user.id != connection.receiver_id:
        raise HTTPException(status_code=403, detail="Only the recipient can respond")
    if data.status == "BLOCKED":
        other_id = connection.receiver_id if current_user.id == connection.sender_id else connection.sender_id
        return await block_user(BlockCreate(user_id=other_id), current_user, db)
    connection.status = data.status
    recipient = (
        connection.sender_id
        if current_user.id == connection.receiver_id
        else connection.receiver_id
    )
    await notify(
        db,
        recipient,
        f"Connection {data.status.lower()}",
        f"{current_user.full_name} accepted your connection request."
        if data.status == "ACCEPTED"
        else f"{current_user.full_name} updated your connection request.",
        "connection_update",
        link=f"member/{current_user.id}",
    )
    await db.flush()
    await db.flush()
    await db.refresh(connection)  # server-set columns (updated_at) are expired after a write
    return connection


@router.delete("/connections/{connection_id}", status_code=status.HTTP_204_NO_CONTENT)
async def remove_connection(
    connection_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    connection = await db.get(Connection, connection_id)
    if not connection or current_user.id not in (connection.sender_id, connection.receiver_id):
        raise HTTPException(status_code=404, detail="Connection not found")
    await db.delete(connection)


@router.get("/conversations", response_model=list[ConversationListOut])
async def list_conversations(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
    skip: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=200),
):
    result = await db.execute(
        select(Conversation)
        .where(
            or_(
                Conversation.participant_one_id == current_user.id,
                Conversation.participant_two_id == current_user.id,
            )
        )
        .order_by(Conversation.updated_at.desc())
        .offset(skip)
        .limit(limit)
    )
    conversations = result.scalars().all()
    if not conversations:
        return []
    conv_ids = [c.id for c in conversations]
    others = {
        c.id: c.participant_two_id if c.participant_one_id == current_user.id else c.participant_one_id
        for c in conversations
    }
    users = await user_summaries(db, set(others.values()))

    latest = (
        select(Message.conversation_id, func.max(Message.created_at).label("at"))
        .where(Message.conversation_id.in_(conv_ids))
        .group_by(Message.conversation_id)
        .subquery()
    )
    last_rows = await db.execute(
        select(Message).join(
            latest,
            (Message.conversation_id == latest.c.conversation_id) & (Message.created_at == latest.c.at),
        )
    )
    last_by_conv = {m.conversation_id: m for m in last_rows.scalars().all()}
    unread_rows = await db.execute(
        select(Message.conversation_id, func.count())
        .where(
            Message.conversation_id.in_(conv_ids),
            Message.sender_id != current_user.id,
            Message.is_read.is_(False),
        )
        .group_by(Message.conversation_id)
    )
    unread_by_conv: dict[uuid.UUID, int] = dict(unread_rows.tuples().all())

    out = []
    for c in conversations:
        last = last_by_conv.get(c.id)
        out.append(
            {
                "id": c.id,
                "participant_one_id": c.participant_one_id,
                "participant_two_id": c.participant_two_id,
                "created_at": c.created_at,
                "updated_at": c.updated_at,
                "other_participant": users.get(others[c.id]),
                "last_message": (
                    {"content": last.content, "sender_id": last.sender_id, "created_at": last.created_at}
                    if last
                    else None
                ),
                "unread_count": unread_by_conv.get(c.id, 0),
            }
        )
    return out


@router.get("/conversations/unread-count", response_model=CountOut)
async def unread_message_count(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    count = await db.scalar(
        select(func.count())
        .select_from(Message)
        .join(Conversation, Conversation.id == Message.conversation_id)
        .where(
            or_(
                Conversation.participant_one_id == current_user.id,
                Conversation.participant_two_id == current_user.id,
            ),
            Message.sender_id != current_user.id,
            Message.is_read.is_(False),
        )
    )
    return {"count": count or 0}


@router.post("/conversations", status_code=status.HTTP_201_CREATED, response_model=ConversationOut)
async def create_conversation(
    data: ConversationCreate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    if data.participant_id == current_user.id or not await db.get(User, data.participant_id):
        raise HTTPException(status_code=400, detail="A valid different participant is required")
    if await _blocked_between(db, current_user.id, data.participant_id):
        raise _BLOCKED
    first, second = sorted((current_user.id, data.participant_id), key=str)
    existing = await db.scalar(
        select(Conversation).where(
            Conversation.participant_one_id == first,
            Conversation.participant_two_id == second,
        )
    )
    if existing:
        await db.flush()
        await db.refresh(existing)  # server-set columns (updated_at) are expired after a write
        return existing
    conversation = Conversation(participant_one_id=first, participant_two_id=second)
    db.add(conversation)
    await db.flush()
    await db.flush()
    await db.refresh(conversation)  # server-set columns (updated_at) are expired after a write
    return conversation


async def get_conversation(
    conversation_id: uuid.UUID, user_id: uuid.UUID, db: AsyncSession
) -> Conversation:
    conversation = await db.get(Conversation, conversation_id)
    if not conversation or user_id not in (
        conversation.participant_one_id,
        conversation.participant_two_id,
    ):
        raise HTTPException(status_code=404, detail="Conversation not found")
    await db.flush()
    await db.refresh(conversation)  # server-set columns (updated_at) are expired after a write
    return conversation


@router.get("/conversations/{conversation_id}/messages", response_model=list[MessageOut])
async def message_history(
    conversation_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
    skip: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=200),
):
    await get_conversation(conversation_id, current_user.id, db)
    # Opening a conversation reads it: clear the other party's unread messages.
    await db.execute(
        update(Message)
        .where(
            Message.conversation_id == conversation_id,
            Message.sender_id != current_user.id,
            Message.is_read.is_(False),
        )
        .values(is_read=True)
    )
    # Fetch the most recent `limit` messages (bounded, instead of the whole
    # conversation history), then restore ascending order for display.
    result = await db.execute(
        select(Message)
        .where(Message.conversation_id == conversation_id)
        .order_by(Message.created_at.desc(), Message.id.desc())
        .offset(skip)
        .limit(limit)
    )
    messages = list(reversed(result.scalars().all()))
    files = await accessible_files(db, {
        uuid.UUID(i) for m in messages for i in m.attachment_ids or []
    }, current_user)
    return [_message_out(m, files) for m in messages]


async def _limit_cold_conversations(
    db: AsyncSession, me: uuid.UUID, other: uuid.UUID, conversation_id: uuid.UUID
) -> None:
    """Cap how many people who never replied a member can message per 24 hours."""
    replied = await db.scalar(
        select(Message.id).where(Message.conversation_id == conversation_id, Message.sender_id == other).limit(1)
    )
    if replied is not None:
        return
    since = datetime.now(UTC) - timedelta(days=1)
    already = await db.scalar(
        select(Message.id).where(
            Message.conversation_id == conversation_id, Message.sender_id == me, Message.created_at >= since
        ).limit(1)
    )
    if already is not None:
        return  # continuing a conversation already counted today
    reply = aliased(Message)
    cold = await db.scalar(
        select(func.count(func.distinct(Message.conversation_id))).where(
            Message.sender_id == me,
            Message.created_at >= since,
            ~select(reply.id)
            .where(reply.conversation_id == Message.conversation_id, reply.sender_id != me)
            .exists(),
        )
    )
    if (cold or 0) >= settings.COLD_CONVERSATIONS_PER_DAY:
        raise HTTPException(
            status_code=429,
            detail="You've messaged many people who haven't replied yet today. Try again tomorrow.",
        )


@router.post("/conversations/{conversation_id}/messages", status_code=status.HTTP_201_CREATED, response_model=MessageOut)
async def send_message(
    conversation_id: uuid.UUID,
    data: MessageCreate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    conversation = await get_conversation(conversation_id, current_user.id, db)
    other = (
        conversation.participant_two_id
        if current_user.id == conversation.participant_one_id
        else conversation.participant_one_id
    )
    if await _blocked_between(db, current_user.id, other):
        raise _BLOCKED
    await _limit_cold_conversations(db, current_user.id, other, conversation.id)
    attachment_ids = list(dict.fromkeys(data.attachment_ids))
    files = await accessible_files(db, set(attachment_ids), current_user)
    if len(files) != len(attachment_ids):
        raise HTTPException(404, "Attachment not found")
    # An employer's first message to a candidate they aren't connected with uses
    # a messaging credit (billing on only); returned if there is no reply in 14 days.
    from app.domains.billing.team import charge_first_message

    await charge_first_message(db, current_user.id, other, conversation.id)
    if data.share_attachments:
        await share_for_viewing(db, list(files.values()), current_user, user_ids=[other])
    message = Message(
        attachment_ids=[str(n) for n in attachment_ids],
        conversation_id=conversation.id,
        sender_id=current_user.id,
        content=data.content,
    )
    db.add(message)
    conversation.updated_at = func.now()
    recipient = (
        conversation.participant_two_id
        if current_user.id == conversation.participant_one_id
        else conversation.participant_one_id
    )
    # Who and what in one line, so it can be answered from the notification. One unread
    # notification per conversation: a new message refreshes it instead of adding another.
    preview = f"{current_user.full_name}: {' '.join(data.content.split())[:140]}"
    link = f"messenger/{conversation.id}"
    unread = await db.scalar(
        select(Notification).where(
            Notification.user_id == recipient,
            Notification.kind == "message",
            Notification.link == link,
            Notification.is_read.is_(False),
        ).limit(1)
    )
    if unread is not None:
        unread.body, unread.created_at = preview, datetime.now(UTC)
    else:
        await notify(db, recipient, "New message", preview, "message", link=link)
    await db.flush()
    await db.refresh(message)
    await emit_analytics_event(db, "message_sent", current_user.id)
    await manager.broadcast(
        conversation_id,
        {
            "id": str(message.id),
            "conversation_id": str(conversation_id),
            "sender_id": str(current_user.id),
            "content": message.content,
            "created_at": message.created_at.isoformat(),
        },
    )
    return _message_out(message, files)


def _message_out(message: Message, files: dict) -> dict[str, Any]:
    attachments = []
    for node_id in message.attachment_ids or []:
        node = files.get(uuid.UUID(node_id))
        if node:
            attachments.append({"id": node.id, "name": node.name, "size": node.size, "mime": node.mime})
    return {"id": message.id, "conversation_id": message.conversation_id,
            "sender_id": message.sender_id, "content": message.content,
            "is_read": message.is_read, "created_at": message.created_at,
            "attachments": attachments}


@router.get("/conversations/{conversation_id}/messages/{message_id}/attachments/{node_id}/download", response_model=DownloadLink)
async def download_message_attachment(
    conversation_id: uuid.UUID, message_id: uuid.UUID, node_id: uuid.UUID,
    current_user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db),
):
    conversation = await get_conversation(conversation_id, current_user.id, db)
    if await _blocked_between(db, conversation.participant_one_id, conversation.participant_two_id):
        raise _BLOCKED
    message = await db.get(Message, message_id)
    if not message or message.conversation_id != conversation_id or str(node_id) not in (message.attachment_ids or []):
        raise HTTPException(404, "Attachment not found")
    if not await accessible_file(db, node_id, current_user):
        raise HTTPException(404, "Attachment not found")
    from app.domains.files.router import download
    return await download(node_id, current_user, db)


class ConnectionManager:
    """
    Redis pub/sub backed connection manager.

    Each API worker keeps local WebSocket connections per conversation and
    subscribes to a Redis channel for that conversation.  Sending a message
    publishes to Redis so every worker receives it; the worker(s) holding the
    sockets then forward it locally.  A local fallback keeps messaging working
    (single-worker or Redis blip) instead of failing outright.
    """

    CHANNEL_PREFIX = "ws_messages"

    def __init__(self) -> None:
        self.active: dict[str, set[WebSocket]] = defaultdict(set)
        self._subscribers: dict[str, aioredis.client.PubSub] = {}
        self._subscriber_tasks: dict[str, asyncio.Task] = {}

    # ── Redis helpers ────────────────────────────────────────────────────────
    @staticmethod
    def _redis() -> aioredis.Redis:
        return aioredis.from_url(
            settings.redis_url,
            socket_connect_timeout=2,
            socket_timeout=2,
            socket_keepalive=True,
        )

    @staticmethod
    def _channel(conversation_id: uuid.UUID) -> str:
        return settings.redis_key(f"{ConnectionManager.CHANNEL_PREFIX}:{conversation_id}")

    # ── Connection bookkeeping ───────────────────────────────────────────────
    async def connect(self, conversation_id: uuid.UUID, websocket: WebSocket) -> None:
        await websocket.accept()
        key = str(conversation_id)
        self.active[key].add(websocket)
        try:
            await self._ensure_subscriber(key)
        except Exception:
            # Redis unavailable — local-only delivery still works via fallback.
            pass

    def disconnect(self, conversation_id: uuid.UUID, websocket: WebSocket) -> None:
        key = str(conversation_id)
        self.active[key].discard(websocket)
        if not self.active[key]:
            self.active.pop(key, None)

    # ── Subscriber lifecycle ─────────────────────────────────────────────────
    async def _ensure_subscriber(self, key: str) -> None:
        task = self._subscriber_tasks.get(key)
        if task and not task.done():
            return
        pubsub = self._redis().pubsub()
        await pubsub.subscribe(self._channel(uuid.UUID(key)))
        self._subscribers[key] = pubsub
        self._subscriber_tasks[key] = asyncio.create_task(self._subscriber_loop(key, pubsub))

    async def _subscriber_loop(self, key: str, pubsub: aioredis.client.PubSub) -> None:
        try:
            async for message in pubsub.listen():
                if message and message.get("type") == "message":
                    try:
                        payload = json.loads(message["data"])
                    except (TypeError, ValueError):
                        continue
                    await self._local_broadcast(key, payload)
        except asyncio.CancelledError:
            pass
        except Exception:
            # Swallow transient Redis errors; a re-connect is attempted on demand.
            pass
        finally:
            try:
                await pubsub.unsubscribe()
                await pubsub.aclose()
            except Exception:
                pass

    # ── Broadcast ────────────────────────────────────────────────────────────
    async def _local_broadcast(self, key: str, payload: dict[str, Any]) -> None:
        for websocket in list(self.active.get(key, ())):
            try:
                await websocket.send_json(payload)
            except Exception:
                try:
                    self.disconnect(uuid.UUID(key), websocket)
                except Exception:
                    pass

    async def broadcast(self, conversation_id: uuid.UUID, payload: dict[str, Any]) -> None:
        key = str(conversation_id)
        try:
            client = self._redis()
            try:
                await client.publish(
                    self._channel(conversation_id),
                    json.dumps(payload, default=str),
                )
            finally:
                await client.aclose()
        except Exception:
            # Local-only fallback (single worker or Redis outage).
            await self._local_broadcast(key, payload)


manager = ConnectionManager()


MAX_WS_MESSAGE_LENGTH = 10_000  # matches MessageCreate.content's REST-path limit
WS_SENDS_PER_WINDOW = 20  # messages one socket may send per window
WS_SEND_WINDOW_S = 10.0


@router.websocket("/messages/ws/{conversation_id}")
async def websocket_messages(
    websocket: WebSocket, conversation_id: uuid.UUID, token: str = Query(...)
):
    if not is_feature_enabled("realtime_websockets"):
        await websocket.close(code=1008)  # policy: realtime is off; clients poll
        return
    async with AsyncSessionFactory() as db:
        try:
            # Same Supabase token verification as HTTP requests.
            user = await authenticate_bearer_token(token, db)
            await get_conversation(conversation_id, user.id, db)
        except Exception:
            await websocket.close(code=4401)
            return
        revoked_at_connect = user.sessions_revoked_at
        sent_at: list[float] = []
        await manager.connect(conversation_id, websocket)
        try:
            while True:
                raw = await websocket.receive_text()
                if len(raw) > MAX_WS_MESSAGE_LENGTH * 2:
                    # A generous slack over the eventual content-length check
                    # below (JSON framing overhead) -- reject oversized frames
                    # outright rather than parsing them, so a client can't use
                    # this socket to push arbitrarily large payloads at the
                    # server/DB.
                    await websocket.close(code=1009)
                    return
                try:
                    data = json.loads(raw)
                except ValueError:
                    continue
                content = str(data.get("content", "") if isinstance(data, dict) else "").strip()
                if not content:
                    continue
                # A socket outlives the checks made when it opened: re-read the
                # sender and send through the same handler as the HTTP route, so a
                # block, a suspension or a revoked session applies to every message
                # (and billing, analytics and the broadcast stay in one place).
                await db.refresh(user)
                if not user.is_active or user.sessions_revoked_at != revoked_at_connect:
                    await websocket.close(code=4401)
                    return
                now = time.monotonic()
                sent_at[:] = [t for t in sent_at if t > now - WS_SEND_WINDOW_S]
                if len(sent_at) >= WS_SENDS_PER_WINDOW:
                    await websocket.send_json({"type": "error", "status": 429, "detail": "Slow down"})
                    continue
                sent_at.append(now)
                try:
                    await send_message(
                        conversation_id,
                        MessageCreate(content=content[:MAX_WS_MESSAGE_LENGTH]),
                        current_user=user,
                        db=db,
                    )
                except HTTPException as exc:
                    await db.rollback()
                    await websocket.send_json({"type": "error", "status": exc.status_code, "detail": exc.detail})
                    continue
                await db.commit()
        except WebSocketDisconnect:
            manager.disconnect(conversation_id, websocket)


# ── Cold start: suggestions from on-platform signals, personal invite links ──
# The member directory is free for everyone, shown as LinkedIn-style "People
# you may know": mutual connections, same organisation or company, shared
# skills, public groups and location. The advanced candidate search stays paid
# (candidate_search entitlement, /billing/candidates).
# No contact-book uploads and no imported graphs. Suggestions use only what
# members chose to make visible: public profiles, public groups and shared
# organisations. Blocked pairs, existing connections or requests (any status),
# inactive and staff accounts, hidden profiles and members who turned the member
# list off are never suggested. Open places go to the newest members, with or
# without a professional profile, so nobody starts with an empty list.

SUGGESTION_POOL = 500


@router.get("/connections/suggestions", response_model=list[SuggestionOut], summary="People you may know (free; on-platform signals only)")
async def connection_suggestions(
    limit: int = Query(10, ge=1, le=30),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[dict[str, Any]]:
    from app.domains.applications.models import JobApplication
    from app.domains.companies.models import CompanyProfile, OrganisationMember
    from app.domains.groups.models import Group, GroupMembership
    from app.domains.network.members import listed_member

    me = current_user.id
    excluded: set[uuid.UUID] = {me}
    for a, b in (await db.execute(
        select(Connection.sender_id, Connection.receiver_id).where(
            or_(Connection.sender_id == me, Connection.receiver_id == me)
        )
    )).all():
        excluded |= {a, b}
    for a, b in (await db.execute(
        select(UserBlock.blocker_id, UserBlock.blocked_id).where(
            or_(UserBlock.blocker_id == me, UserBlock.blocked_id == me)
        )
    )).all():
        excluded |= {a, b}

    score: dict[uuid.UUID, float] = defaultdict(float)
    reasons: dict[uuid.UUID, list[str]] = defaultdict(list)

    # Same organisation (owner or active member).
    my_orgs = set(
        (await db.execute(
            select(OrganisationMember.company_id).where(
                OrganisationMember.user_id == me, OrganisationMember.status == "active"
            )
        )).scalars()
    ) | set((await db.execute(select(CompanyProfile.id).where(CompanyProfile.user_id == me))).scalars())
    if my_orgs:
        colleagues = set(
            (await db.execute(
                select(OrganisationMember.user_id).where(
                    OrganisationMember.company_id.in_(my_orgs), OrganisationMember.status == "active"
                )
            )).scalars()
        ) | set(
            (await db.execute(select(CompanyProfile.user_id).where(CompanyProfile.id.in_(my_orgs)))).scalars()
        )
        for uid in colleagues - excluded:
            score[uid] += 5
            reasons[uid].append("Same organization")

    # Public groups both belong to (private groups are never used as a signal).
    my_groups = dict(
        (await db.execute(
            select(Group.id, Group.name)
            .join(GroupMembership, GroupMembership.group_id == Group.id)
            .where(GroupMembership.user_id == me, GroupMembership.status == "active", Group.is_private.is_(False))
        )).all()
    )
    if my_groups:
        for uid, gid in (await db.execute(
            select(GroupMembership.user_id, GroupMembership.group_id).where(
                GroupMembership.group_id.in_(my_groups), GroupMembership.status == "active"
            ).limit(SUGGESTION_POOL * 4)
        )).all():
            if uid in excluded:
                continue
            score[uid] += 2
            if len(reasons[uid]) < 3:
                reasons[uid].append(f"Also in {my_groups[gid]}")

    # Shared skills, from public profiles only.
    my_skills = {
        str(s).strip().lower()
        for s in (await db.scalar(select(EngineerProfile.skills).where(EngineerProfile.user_id == me)) or [])
        if str(s).strip()
    }
    if my_skills:
        for uid, skills in (await db.execute(
            select(EngineerProfile.user_id, EngineerProfile.skills)
            .where(EngineerProfile.is_public.is_(True))
            .order_by(EngineerProfile.updated_at.desc())
            .limit(SUGGESTION_POOL)
        )).all():
            if uid in excluded:
                continue
            shared = sorted(my_skills & {str(s).strip().lower() for s in (skills or [])})
            if len(shared) >= 2:
                score[uid] += min(len(shared), 5)
                reasons[uid].append("Shared skills: " + ", ".join(shared[:3]))

    # Mutual connections (accepted on both sides), LinkedIn-style.
    def _peers(of: Any) -> Any:
        return select(
            case((Connection.sender_id.in_(of), Connection.receiver_id), else_=Connection.sender_id)
        ).where(
            Connection.status == "ACCEPTED",
            or_(Connection.sender_id.in_(of), Connection.receiver_id.in_(of)),
        )

    my_peers: set[uuid.UUID] = set((await db.execute(_peers([me]))).scalars()) - {me}
    if my_peers:
        mutual: dict[uuid.UUID, int] = defaultdict(int)
        for a, b in (await db.execute(
            select(Connection.sender_id, Connection.receiver_id).where(
                Connection.status == "ACCEPTED",
                or_(Connection.sender_id.in_(my_peers), Connection.receiver_id.in_(my_peers)),
            ).limit(SUGGESTION_POOL * 4)
        )).all():
            other = b if a in my_peers else a
            if other not in excluded and other not in my_peers:
                mutual[other] += 1
        for uid, n in mutual.items():
            score[uid] += 4 * min(n, 5)
            reasons[uid].insert(0, f"{n} mutual connection{'s' if n != 1 else ''}")

    # Same company (current or previous employer on the profile) and location.
    mine = (await db.execute(
        select(EngineerProfile.previous_companies, EngineerProfile.location).where(EngineerProfile.user_id == me)
    )).first()
    my_companies = {str(c).strip().lower() for c in ((mine[0] if mine else None) or []) if str(c).strip()}
    my_location = ((mine[1] if mine else None) or "").strip().lower()
    if my_companies or my_location:
        for uid, companies, location in (await db.execute(
            select(EngineerProfile.user_id, EngineerProfile.previous_companies, EngineerProfile.location)
            .where(EngineerProfile.is_public.is_(True))
            .order_by(EngineerProfile.updated_at.desc())
            .limit(SUGGESTION_POOL)
        )).all():
            if uid in excluded:
                continue
            same = sorted(my_companies & {str(c).strip().lower() for c in (companies or [])})
            if same:
                score[uid] += 3
                reasons[uid].append(f"Also worked at {next(c for c in companies if str(c).strip().lower() == same[0])}")
            if my_location and (location or "").strip().lower() == my_location:
                score[uid] += 1
                reasons[uid].append(f"Based in {(location or '').strip()}")

    # Applying to the same roles only strengthens an existing signal and is
    # never shown as a reason: who applied where stays private.
    if score:
        my_jobs = select(JobApplication.job_id).where(JobApplication.user_id == me)
        for (uid,) in (await db.execute(
            select(JobApplication.user_id).where(
                JobApplication.job_id.in_(my_jobs), JobApplication.user_id.in_(list(score))
            )
        )).all():
            score[uid] += 0.5

    # A hidden profile keeps its member out of the signals; they can still fill an open
    # place by name and photo, like members who have no profile yet.
    public_profile = (EngineerProfile.user_id == User.id) & EngineerProfile.is_public.is_(True)
    listed = select(User.id).outerjoin(EngineerProfile, public_profile).where(listed_member())
    has_profile = EngineerProfile.id.is_not(None)
    visible = set((await db.execute(listed.where(User.id.in_(list(score)), has_profile))).scalars()) if score else set()
    ranked = sorted((u for u in score if u in visible), key=lambda u: (-score[u], str(u)))[:limit]
    if len(ranked) < limit:
        for uid in (await db.execute(
            listed.where(User.id.not_in(excluded | set(ranked)))
            .order_by(EngineerProfile.id.is_(None), User.created_at.desc(), User.id)
            .limit(limit - len(ranked))
        )).scalars():
            ranked.append(uid)
            reasons[uid] = ["New to Remote AI Platform"]
    people = await user_summaries(db, set(ranked))
    for uid in (await db.execute(
        select(EngineerProfile.user_id).where(EngineerProfile.user_id.in_(ranked), EngineerProfile.is_public.is_(False))
    )).scalars():
        people[uid] |= {"headline": None, "engineer_profile_id": None}
    # Suggestions show real names: accounts still on the "Member" placeholder
    # are left out rather than shown as anonymous cards.
    named = [u for u in ranked if u in people and has_real_name(people[u]["full_name"])][:limit]
    return [{**people[u], "reasons": reasons[u][:3]} for u in named]


INVITE_TTL_DAYS = 30
INVITE_MAX_PER_DAY = 5
INVITE_MAX_USES = 25


def _invite_hash(token: str) -> str:
    import hashlib

    return hashlib.sha256(token.encode()).hexdigest()


def _aware_dt(ts: Any) -> Any:
    from datetime import UTC

    return ts if ts is None or ts.tzinfo else ts.replace(tzinfo=UTC)


async def _active_invite(db: AsyncSession, token: str) -> MemberInvite | None:
    from datetime import UTC, datetime

    invite = await db.scalar(
        select(MemberInvite).join(User, User.id == MemberInvite.inviter_id)
        .where(MemberInvite.token_hash == _invite_hash(token), User.is_active.is_(True))
    )
    if (
        invite is None
        or invite.revoked_at is not None
        or _aware_dt(invite.expires_at) < datetime.now(UTC)
        or invite.uses >= INVITE_MAX_USES
    ):
        return None
    return invite


@router.post("/invites", status_code=status.HTTP_201_CREATED, response_model=InviteCreatedOut, summary="Create a personal invite link")
async def create_invite(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    """The token is returned once; only its hash is stored. No invitee address
    is collected: the member shares the link themselves."""
    import secrets
    from datetime import UTC, datetime, timedelta

    now = datetime.now(UTC)
    recent = await db.scalar(
        select(func.count(MemberInvite.id)).where(
            MemberInvite.inviter_id == current_user.id, MemberInvite.created_at >= now - timedelta(days=1)
        )
    )
    if (recent or 0) >= INVITE_MAX_PER_DAY:
        raise HTTPException(status_code=429, detail="You can create up to 5 invite links a day.")
    token = secrets.token_urlsafe(24)
    invite = MemberInvite(
        inviter_id=current_user.id,
        token_hash=_invite_hash(token),
        expires_at=now + timedelta(days=INVITE_TTL_DAYS),
        created_at=now,
    )
    db.add(invite)
    await db.flush()
    return {"id": invite.id, "token": token, "expires_at": invite.expires_at, "max_uses": INVITE_MAX_USES}


@router.get("/invites", response_model=list[InviteOut], summary="My invite links")
async def list_invites(
    current_user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)
) -> list[dict[str, Any]]:
    rows = (await db.execute(
        select(MemberInvite).where(MemberInvite.inviter_id == current_user.id).order_by(MemberInvite.created_at.desc()).limit(50)
    )).scalars().all()
    return [
        {"id": r.id, "uses": r.uses, "expires_at": r.expires_at, "revoked": r.revoked_at is not None, "created_at": r.created_at}
        for r in rows
    ]


@router.delete("/invites/{invite_id}", status_code=status.HTTP_204_NO_CONTENT, summary="Revoke an invite link")
async def revoke_invite(
    invite_id: uuid.UUID, current_user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)
) -> None:
    from datetime import UTC, datetime

    invite = await db.get(MemberInvite, invite_id)
    if invite is None or invite.inviter_id != current_user.id:
        raise HTTPException(status_code=404, detail="Invite not found")
    invite.revoked_at = invite.revoked_at or datetime.now(UTC)


@router.get("/invites/resolve/{token}", response_model=InviteResolveOut, summary="Who sent this invite link (public)")
async def resolve_invite(token: str, db: AsyncSession = Depends(get_db)) -> dict[str, Any]:
    invite = await _active_invite(db, token[:200])
    if invite is None:
        raise HTTPException(status_code=404, detail="This invite link is no longer valid.")
    person = (await user_summaries(db, {invite.inviter_id})).get(invite.inviter_id) or {}
    return {
        "inviter": {
            "full_name": person.get("full_name"),
            "display_name": person.get("display_name"),
            "headline": person.get("headline"),
        }
    }


@router.post("/invites/accept/{token}", status_code=status.HTTP_201_CREATED, response_model=InviteAcceptedOut, summary="Use an invite link")
async def accept_invite(
    token: str, current_user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)
) -> dict[str, Any]:
    """Sends the inviter a connection request (they still approve it)."""
    invite = await _active_invite(db, token[:200])
    if invite is None:
        raise HTTPException(status_code=404, detail="This invite link is no longer valid.")
    inviter = invite.inviter_id
    if inviter == current_user.id:
        raise HTTPException(status_code=400, detail="This is your own invite link.")
    if await _blocked_between(db, current_user.id, inviter):
        raise _BLOCKED
    existing = await db.scalar(
        select(Connection).where(
            or_(
                (Connection.sender_id == current_user.id) & (Connection.receiver_id == inviter),
                (Connection.sender_id == inviter) & (Connection.receiver_id == current_user.id),
            )
        )
    )
    if existing is not None:
        return {"status": existing.status, "created": False}
    db.add(Connection(sender_id=current_user.id, receiver_id=inviter, status="PENDING"))
    invite.uses += 1
    await notify(
        db, inviter, "Your invite was used", f"{current_user.full_name} joined from your invite and wants to connect.", "connection_request"
    )
    await db.flush()
    return {"status": "PENDING", "created": True}
