"""The organisation a member chose to act for in this request (RAP-F-021).

The web app sends `X-Organisation-Id` (or `?organisation_id=`) once a member who belongs to several
organisations picks one; `resolve_company_for` then uses it, after checking membership and role.
Absent or not a UUID: nothing changes (the owned organisation, else the first membership).
"""

import uuid
from contextvars import ContextVar
from urllib.parse import parse_qs

from starlette.types import ASGIApp, Receive, Scope, Send

HEADER = b"x-organisation-id"

active_organisation: ContextVar[uuid.UUID | None] = ContextVar("active_organisation", default=None)


def _parse(raw: str | None) -> uuid.UUID | None:
    try:
        return uuid.UUID((raw or "").strip()) if raw else None
    except ValueError:
        return None


class ActiveOrganisationMiddleware:
    """Pure ASGI, so the context variable reaches the endpoint and its dependencies."""

    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] not in ("http", "websocket"):
            await self.app(scope, receive, send)
            return
        raw = next((v.decode("latin-1") for k, v in scope.get("headers", []) if k == HEADER), None)
        if raw is None:
            query = parse_qs(scope.get("query_string", b"").decode("latin-1"))
            raw = (query.get("organisation_id") or [None])[0]
        token = active_organisation.set(_parse(raw))
        try:
            await self.app(scope, receive, send)
        finally:
            active_organisation.reset(token)
