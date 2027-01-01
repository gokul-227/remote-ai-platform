"""
Customer Slack app endpoints ("Add to Slack" for an organisation).

    GET    /slack-connect/organisations/{id}          connection status (owner/admin)
    POST   /slack-connect/organisations/{id}/install  one-time state -> Slack authorise URL
    GET    /slack-connect/callback                    Slack redirects the browser here
    POST   /slack-connect/complete                    the member who started finishes it
    PATCH  /slack-connect/organisations/{id}          what to post (run_completed, approvals, team_activity)
    DELETE /slack-connect/organisations/{id}          disconnect: revoke at Slack, forget secrets
    POST   /slack-connect/events                      Slack Events API (signed): uninstall, tokens revoked
    GET    /admin/slack-connections                   staff overview, never secrets

Only an organisation's owner or admins manage its connection; anyone else gets 404, so
the endpoints do not reveal which organisations exist. Each change is audited
(`slack_connect.*`, resource the organisation). Like the GitHub flow, the callback does
not connect anything: the state alone does not prove the browser belongs to the member
who started, so the signed-in member completes it and must own the state.
"""

import json
import uuid
from typing import Any, Literal
from urllib.parse import urlencode

from fastapi import APIRouter, Depends, HTTPException, Request, status
from fastapi.responses import RedirectResponse
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.audit import record_audit_event
from app.core.config import settings
from app.core.database import get_db
from app.domains.auth.dependencies import get_current_user, require_role
from app.domains.auth.models import User, UserRole
from app.domains.companies.access import role_in
from app.domains.companies.models import MANAGING_ROLES, CompanyProfile
from app.domains.slack_connect import service
from app.domains.slack_connect.models import KINDS, SlackConnection

router = APIRouter(prefix="/slack-connect", tags=["Slack (organisations)"])
admin_router = APIRouter(prefix="/admin/slack-connections", tags=["Admin Slack"])


class ConnectionOut(BaseModel):
    configured: bool
    connected: bool
    status: str | None = None
    team_name: str | None = None
    channel_name: str | None = None
    scopes: list[str] = []
    kinds: dict[str, bool] = {}
    connected_at: str | None = None
    last_delivery_at: str | None = None
    last_error: str | None = None


class AuthorizeOut(BaseModel):
    authorize_url: str


class CompleteIn(BaseModel):
    code: str = Field(min_length=1, max_length=256)
    state: str = Field(min_length=1, max_length=128)


class CompleteOut(BaseModel):
    result: Literal["connected", "expired", "failed"]
    company_id: str | None = None


class KindsIn(BaseModel):
    run_completed: bool | None = None
    approvals: bool | None = None
    team_activity: bool | None = None


class AdminConnectionOut(BaseModel):
    company_id: str
    company_name: str
    team_name: str
    channel_name: str
    status: str
    scopes: str
    kinds: dict[str, bool]
    connected_at: str | None = None
    revoked_at: str | None = None
    last_delivery_at: str | None = None
    last_error: str | None = None


def _iso(ts: Any) -> str | None:
    return ts.isoformat() if ts else None


def _require_configured() -> None:
    if not service.configured():
        raise HTTPException(
            status.HTTP_503_SERVICE_UNAVAILABLE,
            "Slack for organisations isn't set up on this server yet",
        )


def _redirect_uri(request: Request) -> str:
    if settings.SLACK_CONNECT_REDIRECT_URL:
        return settings.SLACK_CONNECT_REDIRECT_URL
    scheme = "http" if request.url.hostname in {"localhost", "127.0.0.1", "testserver"} else "https"
    return f"{scheme}://{request.url.netloc}/api/v1/slack-connect/callback"


def _app_url(result: str) -> str:
    return f"{settings.APP_URL.rstrip('/')}/#organisation?slack={result}"


async def _managed(db: AsyncSession, company_id: uuid.UUID, user: User) -> CompanyProfile:
    company = await db.get(CompanyProfile, company_id)
    role = (
        await role_in(db, company, user.id)
        if company is not None and not company.is_personal
        else None
    )
    if company is None or role is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Organisation not found")
    if role not in MANAGING_ROLES:
        raise HTTPException(
            status.HTTP_403_FORBIDDEN, "Only the organisation's owner or admins manage Slack"
        )
    return company


async def _connection(db: AsyncSession, company_id: uuid.UUID) -> SlackConnection | None:
    return await db.scalar(select(SlackConnection).where(SlackConnection.company_id == company_id))


def _out(conn: SlackConnection | None) -> dict[str, Any]:
    if conn is None:
        return {"configured": service.configured(), "connected": False}
    return {
        "configured": service.configured(),
        "connected": conn.status == "active",
        "status": conn.status,
        "team_name": conn.team_name,
        "channel_name": conn.channel_name,
        "scopes": [s for s in conn.scopes.split(",") if s],
        "kinds": {k: bool((conn.kinds or {}).get(k, False)) for k in KINDS},
        "connected_at": _iso(conn.created_at),
        "last_delivery_at": _iso(conn.last_delivery_at),
        "last_error": conn.last_error,
    }


async def _audit(
    db: AsyncSession,
    user: User,
    action: str,
    company_id: uuid.UUID,
    payload: dict[str, Any],
    request: Request | None,
) -> None:
    await record_audit_event(
        db, action, "slack_connection", str(company_id), user.id, user.role.value, payload, request
    )


@router.get("/organisations/{company_id}", response_model=ConnectionOut)
async def connection_status(
    company_id: uuid.UUID,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    await _managed(db, company_id, user)
    return _out(await _connection(db, company_id))


@router.post("/organisations/{company_id}/install", response_model=AuthorizeOut)
async def install(
    company_id: uuid.UUID,
    request: Request,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict[str, str]:
    _require_configured()
    await _managed(db, company_id, user)
    url = await service.start(db, company_id, user.id, _redirect_uri(request))
    return {"authorize_url": url}


@router.get("/callback", include_in_schema=False)
async def callback(
    code: str | None = None, state: str | None = None, error: str | None = None
) -> RedirectResponse:
    if error or not code or not state:
        return RedirectResponse(_app_url("cancelled"))
    if len(code) > 256 or len(state) > 128:
        return RedirectResponse(_app_url("failed"))
    # In the fragment: never sent to a server or in a Referer header.
    return RedirectResponse(_app_url("confirm") + "&" + urlencode({"code": code, "state": state}))


@router.post("/complete", response_model=CompleteOut)
async def complete(
    body: CompleteIn,
    request: Request,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    _require_configured()
    company_id = await service.take_state(db, body.state, user.id)
    if company_id is None:
        await db.commit()
        return {"result": "expired"}
    company = await db.get(CompanyProfile, company_id)
    if company is None or await role_in(db, company, user.id) not in MANAGING_ROLES:
        await db.commit()  # demoted or removed since starting: connect nothing
        return {"result": "expired"}
    data = await service.exchange(body.code, _redirect_uri(request))
    if data is None:
        await db.commit()
        return {"result": "failed"}
    conn = await service.save(db, company_id, user.id, data)
    await _audit(
        db,
        user,
        "slack_connect.connected",
        company_id,
        {"team_id": conn.team_id, "channel_id": conn.channel_id, "scopes": conn.scopes},
        request,
    )
    await db.commit()
    return {"result": "connected", "company_id": str(company_id)}


@router.patch("/organisations/{company_id}", response_model=ConnectionOut)
async def set_kinds(
    company_id: uuid.UUID,
    body: KindsIn,
    request: Request,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    await _managed(db, company_id, user)
    conn = await _connection(db, company_id)
    if conn is None or conn.status != "active":
        raise HTTPException(status.HTTP_409_CONFLICT, "Connect Slack first")
    changes = {k: v for k, v in body.model_dump().items() if v is not None}
    if not changes:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Nothing to change")
    conn.kinds = {**{k: bool((conn.kinds or {}).get(k, False)) for k in KINDS}, **changes}
    await db.flush()
    await _audit(db, user, "slack_connect.updated", company_id, {"kinds": conn.kinds}, request)
    return _out(conn)


@router.delete("/organisations/{company_id}", response_model=ConnectionOut)
async def disconnect(
    company_id: uuid.UUID,
    request: Request,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    await _managed(db, company_id, user)
    conn = await _connection(db, company_id)
    if conn is None or conn.status != "active":
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Slack is not connected")
    revoked = await service.disconnect(db, conn)
    await _audit(
        db, user, "slack_connect.disconnected", company_id, {"revoked_at_slack": revoked}, request
    )
    return _out(conn)


@router.post("/events", include_in_schema=False)
async def events(request: Request, db: AsyncSession = Depends(get_db)) -> dict[str, Any]:
    body = await request.body()
    if len(body) > 64_000 or not service.verify(
        body,
        request.headers.get("X-Slack-Request-Timestamp"),
        request.headers.get("X-Slack-Signature"),
    ):
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Invalid signature")
    try:
        payload = json.loads(body)
    except ValueError as exc:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Invalid JSON") from exc
    if not isinstance(payload, dict):
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Invalid payload")
    if payload.get("type") == "url_verification":
        return {"challenge": str(payload.get("challenge", ""))[:200]}
    result = await service.handle_event(db, payload)
    await db.commit()
    return {"ok": True, "result": result}


@admin_router.get("", response_model=list[AdminConnectionOut])
async def admin_list(
    _: User = Depends(require_role(UserRole.ADMIN)), db: AsyncSession = Depends(get_db)
) -> list[dict[str, Any]]:
    rows = (
        await db.execute(
            select(SlackConnection, CompanyProfile.name)
            .join(CompanyProfile, CompanyProfile.id == SlackConnection.company_id)
            .order_by(SlackConnection.created_at.desc())
            .limit(500)
        )
    ).all()
    return [
        {
            "company_id": str(c.company_id),
            "company_name": name or "",
            "team_name": c.team_name,
            "channel_name": c.channel_name,
            "status": c.status,
            "scopes": c.scopes,
            "kinds": {k: bool((c.kinds or {}).get(k, False)) for k in KINDS},
            "connected_at": _iso(c.created_at),
            "revoked_at": _iso(c.revoked_at),
            "last_delivery_at": _iso(c.last_delivery_at),
            "last_error": c.last_error,
        }
        for c, name in rows
    ]
