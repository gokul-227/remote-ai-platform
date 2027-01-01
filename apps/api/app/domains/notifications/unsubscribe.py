"""One-click unsubscribe for optional email (RFC 8058).

Every email a member can turn off (notification emails and digests) carries a
signed link, in the footer and in the List-Unsubscribe header. The link works
signed out: GET shows a confirm page (mail scanners open links, so a GET never
changes anything) and POST switches the emails off, which is also what a mail
client's one-click button sends. Required emails (billing, domain checks) carry
no link.

Scope is one notification category, or "all" for digests (a digest mixes
categories). Turning a category off sets its email mode to "off"; in-app
notifications are unchanged.
"""

import base64
import hashlib
import hmac
import html as html_lib
import uuid
from urllib.parse import urlencode

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.domains.notifications.models import NOTIFICATION_CATEGORIES, NotificationPreference
from app.domains.notifications.preferences import category_of, normalise

ALL = "all"
# Email kinds a member cannot opt out of: they are about money or a request the
# member made themselves.
REQUIRED_KINDS = frozenset({"billing_payment_failed", "domain_verification"})

_LABELS = {
    "application": "applications",
    "job": "job alerts and jobs",
    "project": "projects",
    "contract": "contracts",
    "message": "messages",
    "meeting": "meetings",
    "connection": "connections",
    "group": "groups",
    "support": "support",
    "organisation": "organisations",
    "system": "general updates",
}


def _key() -> bytes | None:
    # One of these is always set wherever email is sent (Brevo needs its key).
    raw = (
        settings.INVITE_SIGNING_KEY
        or settings.WORKOS_API_KEY
        or settings.BREVO_API_KEY
        or settings.RESEND_API_KEY
        or settings.GOOGLE_OAUTH_CLIENT_SECRET
    )
    if not raw:
        return None
    return hashlib.sha256(b"rap-unsubscribe:" + raw.encode()).digest()


def sign(user_id: uuid.UUID | str, scope: str) -> str | None:
    key = _key()
    if key is None:
        return None
    digest = hmac.new(key, f"unsub:v1:{user_id}:{scope}".encode(), hashlib.sha256).digest()
    return base64.urlsafe_b64encode(digest).rstrip(b"=").decode()


def verify(user_id: str, scope: str, token: str) -> uuid.UUID | None:
    """The user id when the link is genuine, else None."""
    if scope != ALL and scope not in NOTIFICATION_CATEGORIES:
        return None
    try:
        parsed = uuid.UUID(user_id)
    except ValueError:
        return None
    expected = sign(parsed, scope)
    if expected is None or not hmac.compare_digest(expected.encode(), token.encode()):
        return None
    return parsed


def scope_for_kind(kind: str) -> str | None:
    """The unsubscribe scope of an email kind; None for required email."""
    if kind in REQUIRED_KINDS:
        return None
    if kind == "digest":
        return ALL
    return category_of(kind)


def unsubscribe_url(user_id: uuid.UUID, scope: str) -> str | None:
    token = sign(user_id, scope)
    if token is None:
        return None
    query = urlencode({"u": str(user_id), "s": scope, "t": token})
    return f"{settings.API_URL.rstrip('/')}/api/v1/notifications/unsubscribe?{query}"


def headers_for(user_id: uuid.UUID, kind: str) -> dict[str, str] | None:
    """List-Unsubscribe headers for an outgoing email, or None for required email."""
    scope = scope_for_kind(kind)
    url = unsubscribe_url(user_id, scope) if scope else None
    if url is None:
        return None
    mailto = settings.SUPPORT_EMAIL
    value = f"<{url}>" + (f", <mailto:{mailto}?subject=unsubscribe>" if mailto else "")
    return {"List-Unsubscribe": value, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click"}


def describe(scope: str) -> str:
    if scope == ALL:
        return "all optional emails from Remote AI Platform"
    return f"emails about {_LABELS.get(scope, scope)}"


async def apply(db: AsyncSession, user_id: uuid.UUID, scope: str) -> None:
    """Turn email off for the scope. Idempotent; commits."""
    pref = await db.get(NotificationPreference, user_id)
    if pref is None:
        pref = NotificationPreference(user_id=user_id, categories={})
        db.add(pref)
    categories = normalise(pref.categories)
    for cat in NOTIFICATION_CATEGORIES if scope == ALL else (scope,):
        categories[cat] = {**categories[cat], "email": "off"}
    # A new dict, so the JSON column is seen as changed.
    pref.categories = categories
    await db.commit()


def page(title: str, body: str, status_code: int = 200):  # noqa: ANN201 - HTMLResponse
    from fastapi.responses import HTMLResponse

    return HTMLResponse(
        "<!doctype html><html lang=en><meta charset=utf-8>"
        "<meta name=viewport content='width=device-width,initial-scale=1'>"
        "<meta name=robots content=noindex>"
        f"<title>{html_lib.escape(title)}</title>"
        '<body style="font-family:Arial,sans-serif;max-width:520px;margin:40px auto;padding:0 16px;'
        'line-height:1.5;color:#1F2937">'
        f"<main><h1>{html_lib.escape(title)}</h1>{body}</main></body></html>",
        status_code=status_code,
        headers={"X-Robots-Tag": "noindex", "Cache-Control": "no-store"},
    )
