"""Per-request analytics context: privacy signals and sign-up attribution.

`AnalyticsContextMiddleware` (pure ASGI, so the values reach endpoints and dependencies) reads:
- DNT: 1 / Sec-GPC: 1 -> opted_out(): client events are not recorded and nothing from the
  request is forwarded to PostHog. State changes still land in the product's own tables.
- X-RAP-Attribution (only on GET /api/v1/auth/me, where accounts are created): first-touch
  utm_* values and the landing page category the browser kept in sessionStorage. They are
  sanitised to short tokens and attached to signup_completed only.
"""

import re
from contextvars import ContextVar
from typing import Any
from urllib.parse import parse_qsl

from starlette.types import ASGIApp, Receive, Scope, Send

from app.domains.analytics.schemas import TOKEN_RE

ATTRIBUTION_KEYS = ("utm_source", "utm_medium", "utm_campaign", "utm_content", "landing_page")
_TOKEN = re.compile(TOKEN_RE)

_opted_out: ContextVar[bool] = ContextVar("analytics_opted_out", default=False)
_attribution: ContextVar[dict[str, str] | None] = ContextVar("analytics_attribution", default=None)


def opted_out() -> bool:
    return _opted_out.get()


def signup_attribution() -> dict[str, str]:
    return dict(_attribution.get() or {})


def parse_attribution(raw: str | None) -> dict[str, str]:
    """`utm_source=x&utm_medium=y` -> allow-listed, lower-cased short tokens (utm_term is never kept)."""
    if not raw or len(raw) > 600:
        return {}
    out: dict[str, str] = {}
    for key, value in parse_qsl(raw, keep_blank_values=False):
        if key in ATTRIBUTION_KEYS and key not in out:
            token = value.strip().lower()[:64]
            if _TOKEN.fullmatch(token):
                out[key] = token
    return out


def privacy_signal(headers: dict[bytes, bytes]) -> bool:
    return headers.get(b"dnt", b"").strip() == b"1" or headers.get(b"sec-gpc", b"").strip() == b"1"


class AnalyticsContextMiddleware:
    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] not in ("http", "websocket"):
            await self.app(scope, receive, send)
            return
        headers: dict[bytes, bytes] = {k.lower(): v for k, v in scope.get("headers", [])}
        opt_token = _opted_out.set(privacy_signal(headers))
        attribution: dict[str, Any] | None = None
        if scope.get("method") == "GET" and scope.get("path") == "/api/v1/auth/me":
            attribution = parse_attribution(headers.get(b"x-rap-attribution", b"").decode("latin-1")) or None
        attr_token = _attribution.set(attribution)
        try:
            await self.app(scope, receive, send)
        finally:
            _opted_out.reset(opt_token)
            _attribution.reset(attr_token)
