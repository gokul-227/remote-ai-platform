"""
Notifications Router — REST endpoints + WebSocket real-time delivery.
"""

import asyncio
import re
import time
import uuid

from fastapi import (
    APIRouter,
    Depends,
    HTTPException,
    Query,
    Request,
    Response,
    WebSocket,
    WebSocketDisconnect,
    status,
)
from fastapi.responses import HTMLResponse
from pydantic import BaseModel, Field
from sqlalchemy import func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import AsyncSessionFactory, get_db
from app.core.feature_flags import is_feature_enabled
from app.core.ws_manager import ws_manager
from app.domains.auth.dependencies import authenticate_bearer_token, get_current_user
from app.domains.auth.models import User
from app.domains.notifications.models import (
    FOLLOW_UP_CHOICES,
    FOLLOW_UP_DEFAULT_DAYS,
    NOTIFICATION_CATEGORIES,
    Notification,
    NotificationPreference,
)
from app.domains.notifications.preferences import normalise
from app.domains.notifications.schemas import (
    NotificationOut,
    PreferencesOut,
    PushConfigOut,
    UnreadCountOut,
)

router = APIRouter(prefix="/notifications", tags=["Notifications"])


# ─── REST Endpoints ─────────────────────────────────────────────────────────


@router.get("", response_model=list[NotificationOut], summary="List notifications for current user")
async def list_notifications(
    response: Response,
    skip: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=200),
    unread_only: bool = Query(False),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[dict]:
    stmt = select(Notification).where(Notification.user_id == current_user.id)
    if unread_only:
        stmt = stmt.where(Notification.is_read.is_(False))
    response.headers["X-Total-Count"] = str(
        await db.scalar(select(func.count()).select_from(stmt.with_only_columns(Notification.id).subquery()))
    )
    stmt = stmt.order_by(Notification.created_at.desc(), Notification.id.desc()).offset(skip).limit(limit)
    result = await db.execute(stmt)
    notifications = result.scalars().all()
    return [
        {
            "id": str(n.id),
            "title": n.title,
            "body": n.body,
            "kind": n.kind,
            "link": n.link,
            "is_read": n.is_read,
            "created_at": n.created_at.isoformat(),
        }
        for n in notifications
    ]


class CategoryPrefIn(BaseModel):
    push: bool = True
    in_app: bool = True
    email: str = Field(default="immediate", pattern="^(immediate|digest|off)$")


class PreferencesIn(BaseModel):
    categories: dict[str, CategoryPrefIn] = {}
    digest_minutes: int = Field(default=15, ge=5, le=1440)
    # Left out: unchanged. One of FOLLOW_UP_CHOICES (0 = no follow-up reminders).
    follow_up_days: int | None = None


@router.get("/preferences", response_model=PreferencesOut, summary="Notification preferences")
async def get_preferences(
    current_user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)
) -> dict:
    pref = await db.get(NotificationPreference, current_user.id)
    return {
        "categories": normalise(pref.categories if pref else None),
        "digest_minutes": pref.digest_minutes if pref else 15,
        "configured": pref is not None,
        "follow_up_days": _follow_up(pref),
    }


@router.put("/preferences", response_model=PreferencesOut, summary="Update notification preferences")
async def put_preferences(
    body: PreferencesIn,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict:
    unknown = set(body.categories) - set(NOTIFICATION_CATEGORIES)
    if unknown:
        raise HTTPException(
            status_code=422, detail=f"Unknown categories: {', '.join(sorted(unknown))}"
        )
    pref = await db.get(NotificationPreference, current_user.id)
    if pref is None:
        pref = NotificationPreference(user_id=current_user.id, categories={})
        db.add(pref)
    pref.categories = normalise({k: v.model_dump() for k, v in body.categories.items()})
    pref.digest_minutes = body.digest_minutes
    if body.follow_up_days is not None:
        if body.follow_up_days not in FOLLOW_UP_CHOICES:
            raise HTTPException(
                status_code=422,
                detail=f"follow_up_days must be one of {', '.join(map(str, FOLLOW_UP_CHOICES))}",
            )
        pref.follow_up_days = body.follow_up_days
    await db.flush()
    return {
        "categories": pref.categories,
        "digest_minutes": pref.digest_minutes,
        "configured": True,
        "follow_up_days": _follow_up(pref),
    }


def _follow_up(pref: NotificationPreference | None) -> int:
    days = pref.follow_up_days if pref else None
    return FOLLOW_UP_DEFAULT_DAYS if days is None else days


class PushKeysIn(BaseModel):
    p256dh: str = Field(min_length=80, max_length=128, pattern="^[A-Za-z0-9_-]+=*$")
    auth: str = Field(min_length=16, max_length=64, pattern="^[A-Za-z0-9_-]+=*$")


class PushSubscribeIn(BaseModel):
    """A browser PushSubscription (`subscription.toJSON()`): endpoint + keys.
    `token` is accepted as an alias of `endpoint` for unsubscribe calls."""

    endpoint: str | None = Field(default=None, min_length=20, max_length=512, pattern="^https://")
    token: str | None = Field(default=None, min_length=20, max_length=512)
    keys: PushKeysIn | None = None
    platform: str = Field(default="web", pattern="^(web|android|ios)$")

    @property
    def target(self) -> str:
        value = self.endpoint or self.token
        if not value:
            raise HTTPException(status_code=422, detail="endpoint is required")
        return value


@router.get("/push/config", response_model=PushConfigOut, summary="Browser push configuration (public values only)")
async def push_config(current_user: User = Depends(get_current_user)) -> dict:
    from app.core.config import settings
    from app.domains.notifications.push import push_enabled

    return {
        "enabled": push_enabled(),
        "vapid_key": settings.WEB_PUSH_VAPID_PUBLIC_KEY if push_enabled() else None,
    }


@router.post(
    "/push/subscriptions",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Register this device for push",
)
async def push_subscribe(
    body: PushSubscribeIn,
    request: Request,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> None:
    from datetime import UTC, datetime

    from app.domains.notifications.models import PushSubscription
    from app.domains.notifications.push import trusted_push_endpoint

    if body.endpoint is None or body.keys is None:
        raise HTTPException(status_code=422, detail="endpoint and keys are required")
    if not trusted_push_endpoint(body.endpoint):
        raise HTTPException(status_code=422, detail="Unsupported push provider")
    existing = await db.scalar(
        select(PushSubscription).where(PushSubscription.token == body.endpoint)
    )
    agent = (request.headers.get("user-agent") or "")[:255]
    if existing is None:
        db.add(
            PushSubscription(
                user_id=current_user.id,
                token=body.endpoint,
                p256dh=body.keys.p256dh,
                auth_secret=body.keys.auth,
                platform=body.platform,
                user_agent=agent,
            )
        )
    else:
        # A subscription moves to whoever signed in on that browser last.
        existing.user_id = current_user.id
        existing.p256dh = body.keys.p256dh
        existing.auth_secret = body.keys.auth
        existing.revoked_at = None
        existing.last_seen_at = datetime.now(UTC)
        existing.user_agent = agent
    await db.flush()


@router.delete(
    "/push/subscriptions", status_code=status.HTTP_204_NO_CONTENT, summary="Unregister this device"
)
async def push_unsubscribe(
    body: PushSubscribeIn,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> None:
    from datetime import UTC, datetime

    from app.domains.notifications.models import PushSubscription

    existing = await db.scalar(
        select(PushSubscription).where(
            PushSubscription.token == body.target, PushSubscription.user_id == current_user.id
        )
    )
    if existing is not None:
        existing.revoked_at = datetime.now(UTC)
        await db.flush()


# ─── One-click unsubscribe (signed link, works signed out) ─────────────────


def _unsubscribe_check(u: str, s: str, t: str) -> uuid.UUID:
    from app.domains.notifications import unsubscribe

    user_id = unsubscribe.verify(u, s, t)
    if user_id is None:
        raise HTTPException(status_code=404, detail="This link is not valid.")
    return user_id


def _settings_link() -> str:
    import html as html_lib

    from app.core.config import settings

    site = (settings.FRONTEND_URL or settings.APP_URL or "").rstrip("/")
    if not site:
        return "Settings &gt; Notifications"
    return f'<a href="{html_lib.escape(site)}/#settings">Settings &gt; Notifications</a>'


@router.get(
    "/unsubscribe",
    summary="Unsubscribe from optional email (confirm page)",
    response_class=HTMLResponse,
)
async def unsubscribe_page(
    u: str = Query(max_length=36),
    s: str = Query(max_length=20),
    t: str = Query(max_length=64),
) -> HTMLResponse:
    """A confirm button: mail scanners open links, so GET changes nothing."""
    import html as html_lib

    from app.domains.notifications import unsubscribe

    try:
        _unsubscribe_check(u, s, t)
    except HTTPException:
        return unsubscribe.page(
            "This link is not valid",
            f"<p>You can choose which emails you get in {_settings_link()}.</p>",
            status_code=404,
        )
    what = html_lib.escape(unsubscribe.describe(s))
    return unsubscribe.page(
        "Unsubscribe",
        f"<p>Stop {what}? You will still see notifications in the app, and emails you "
        "need about your account still arrive.</p>"
        # No action: the form posts back to this URL, query string included.
        '<form method="post"><button type="submit" style="font-size:16px;padding:10px 18px">'
        "Unsubscribe</button></form>",
    )


@router.post(
    "/unsubscribe",
    summary="Unsubscribe from optional email (one-click, RFC 8058)",
    response_class=HTMLResponse,
)
async def unsubscribe_now(
    u: str = Query(max_length=36),
    s: str = Query(max_length=20),
    t: str = Query(max_length=64),
    db: AsyncSession = Depends(get_db),
) -> HTMLResponse:
    """Mail clients send `List-Unsubscribe=One-Click` here; the confirm page's button too."""
    import html as html_lib

    from app.domains.notifications import unsubscribe

    user_id = _unsubscribe_check(u, s, t)
    await unsubscribe.apply(db, user_id, s)
    what = html_lib.escape(unsubscribe.describe(s))
    return unsubscribe.page(
        "You are unsubscribed",
        f"<p>You won't get {what} any more. You can turn them back on in {_settings_link()}.</p>",
    )


@router.get("/unread-count", response_model=UnreadCountOut, summary="Count unread notifications")
async def unread_count(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict:
    count = await db.scalar(
        select(func.count(Notification.id)).where(
            Notification.user_id == current_user.id,
            Notification.is_read.is_(False),
        )
    )
    return {"count": count or 0}


@router.patch("/{notification_id}/read", status_code=status.HTTP_204_NO_CONTENT)
async def mark_read(
    notification_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> None:
    await db.execute(
        update(Notification)
        .where(
            Notification.id == notification_id,
            Notification.user_id == current_user.id,
        )
        .values(is_read=True)
    )
    return None


@router.patch("/read-all", status_code=status.HTTP_204_NO_CONTENT)
async def mark_all_read(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> None:
    await db.execute(
        update(Notification)
        .where(
            Notification.user_id == current_user.id,
            Notification.is_read.is_(False),
        )
        .values(is_read=True)
    )
    return None


# ─── WebSocket Real-Time Delivery ─────────────────────────────────────────


# How often an open notification stream re-checks that its session is still valid.
WS_SESSION_RECHECK_S = 60.0


@router.websocket("/ws/{user_id}")
async def notification_websocket(
    websocket: WebSocket, user_id: uuid.UUID, token: str = Query(...)
) -> None:
    """
    WebSocket endpoint for real-time notification delivery.

    On connection, the server immediately sends all unread notification count.
    Subsequent notifications are pushed as they are created via notify_user().

    Protocol (server → client):
      {"type": "ping"}                         — keepalive
      {"type": "unread_count", "count": N}     — sent on connect
      {"type": "notification", ...fields}      — new notification pushed

    The frontend passes ?token= as a query param. The token's owner must match
    `user_id` — a caller cannot subscribe to another user's notification stream.
    """
    if not is_feature_enabled("realtime_websockets"):
        await websocket.close(code=1008)  # policy: realtime is off; clients poll
        return
    async with AsyncSessionFactory() as db:
        try:
            # Same Supabase token verification as HTTP requests.
            user = await authenticate_bearer_token(token, db)
            if user.id != user_id:
                await websocket.close(code=4401)
                return
            revoked_at_connect = user.sessions_revoked_at
        except Exception:
            await websocket.close(code=4401)
            return

    await ws_manager.connect(websocket, user_id)
    try:
        # Send a welcome ping on connection
        await websocket.send_json({"type": "ping", "status": "connected"})
        last_check = time.monotonic()
        while True:
            # Wait for any client message (keepalive / read receipts), but wake up
            # regularly: a suspended account or "sign out everywhere" ends the stream.
            try:
                await asyncio.wait_for(websocket.receive_text(), timeout=WS_SESSION_RECHECK_S)
            except TimeoutError:
                pass
            if time.monotonic() - last_check < WS_SESSION_RECHECK_S:
                continue
            last_check = time.monotonic()
            async with AsyncSessionFactory() as db:
                current = await db.get(User, user_id)
                if current is None or not current.is_active or current.sessions_revoked_at != revoked_at_connect:
                    await websocket.close(code=4401)
                    return
    except WebSocketDisconnect:
        pass
    finally:
        await ws_manager.disconnect(websocket, user_id)


# ─── Utility: push notification and persist in DB ───────────────────────


def app_link(link: str | None) -> str | None:
    """An in-app address ("#docs/<id>" or "docs/<id>") stored without "#"; anything else is dropped."""
    if not link:
        return None
    path = link[1:] if link.startswith("#") else link
    # Only addresses inside the app: a route name, optionally followed by ids and a query.
    if not re.fullmatch(r"[a-z][a-z-]*(/[A-Za-z0-9._~%-]+)*(\?[A-Za-z0-9._~%=&-]*)?", path) or len(path) > 300:
        return None
    return path


async def notify_user(
    db: AsyncSession,
    user_id: uuid.UUID,
    title: str,
    body: str,
    kind: str = "system",
    link: str | None = None,
) -> Notification:
    """
    Persist a notification and push it in real-time to all active WebSocket connections.
    Falls back gracefully when user has no active connections.
    `link` is the app address of the exact thing it is about (see app_link).
    """
    notification = Notification(
        user_id=user_id,
        title=title,
        body=body,
        kind=kind,
        link=app_link(link),
    )
    db.add(notification)
    await db.flush()

    # Push in real-time to any active connections
    payload = {
        "type": "notification",
        "id": str(notification.id),
        "title": title,
        "body": body,
        "kind": kind,
        "link": notification.link,
        "is_read": False,
        "created_at": notification.created_at.isoformat() if notification.created_at else None,
    }
    await ws_manager.send_to_user(user_id, payload)

    return notification
