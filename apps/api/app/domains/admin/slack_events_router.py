"""
Slack owner-notification policies (staff console).

    GET  /admin/slack-events          every event: channel, severity, default and
                                      effective on/off and threshold (ops_admin)
    PUT  /admin/slack-events/{event}  switch an event on/off or set its threshold;
                                      null clears back to the default (ops_admin/super_admin, reason)

Each change is written to the audit log with its reason, and the change itself is
announced in #security (route `slack_event.update`). Events posted outside the API
(deploys, VM watches) are listed read-only: the environment switches govern them.
"""

from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Request, status
from pydantic import BaseModel, Field
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.audit import record_audit_event
from app.core.config import settings
from app.core.database import get_db
from app.domains.admin.slack_policy_models import SlackEventPolicy
from app.domains.admin.staff import roles_of
from app.domains.auth.dependencies import require_role
from app.domains.auth.models import User, UserRole
from app.services import slack, slack_events

router = APIRouter(prefix="/admin/slack-events", tags=["Admin Slack"])
staff = require_role(UserRole.ADMIN)


class EventPolicyOut(BaseModel):
    event: str
    label: str
    channel: str
    channel_configured: bool
    severity: str
    external: bool = False
    billing_gated: bool = False
    enabled_override: bool | None = None
    effective_enabled: bool
    threshold_default: int | None = None
    threshold_override: int | None = None
    threshold_effective: int | None = None
    threshold_unit: str = ""
    reason: str | None = None
    updated_at: str | None = None


class EventPoliciesOut(BaseModel):
    ops_enabled: bool
    dry_run: bool
    billing_enabled: bool
    events: list[EventPolicyOut]


class EventPolicyIn(BaseModel):
    enabled: bool | None = None  # None = default (on)
    threshold: int | None = Field(default=None, ge=1, le=1_000_000)  # None = env default
    reason: str = Field(min_length=3, max_length=500)


def _out(name: str, row: SlackEventPolicy | None) -> dict[str, Any]:
    spec = slack_events.EVENTS[name]
    return {
        "event": name,
        "label": spec.label,
        "channel": spec.channel,
        "channel_configured": bool(slack.channel_id(spec.channel)),
        "severity": spec.severity,
        "billing_gated": spec.billing,
        "enabled_override": row.enabled if row else None,
        "effective_enabled": slack_events.is_enabled(name),
        "threshold_default": slack_events.default_threshold(name),
        "threshold_override": row.threshold if row else None,
        "threshold_effective": slack_events.threshold(name),
        "threshold_unit": spec.threshold_unit,
        "reason": row.reason if row else None,
        "updated_at": row.updated_at.isoformat() if row and row.updated_at else None,
    }


@router.get("", response_model=EventPoliciesOut)
async def list_policies(
    _: User = Depends(staff), db: AsyncSession = Depends(get_db)
) -> dict[str, Any]:
    from sqlalchemy import select

    rows = {r.event: r for r in (await db.execute(select(SlackEventPolicy))).scalars().all()}
    slack_events.set_policies({k: (r.enabled, r.threshold) for k, r in rows.items()})
    events = [_out(name, rows.get(name)) for name in slack_events.EVENTS]
    for name, spec in slack_events.EXTERNAL_EVENTS.items():
        events.append(
            {
                "event": name,
                "label": spec.label,
                "channel": spec.channel,
                "channel_configured": bool(slack.channel_id(spec.channel)),
                "severity": spec.severity,
                "external": True,
                "effective_enabled": settings.SLACK_OPS_ENABLED and not settings.SLACK_DRY_RUN,
            }
        )
    return {
        "ops_enabled": settings.SLACK_OPS_ENABLED,
        "dry_run": settings.SLACK_DRY_RUN,
        "billing_enabled": settings.BILLING_ENABLED,
        "events": events,
    }


@router.put("/{event}", response_model=EventPolicyOut)
async def set_policy(
    event: str,
    body: EventPolicyIn,
    request: Request,
    admin: User = Depends(staff),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    roles = await roles_of(db, admin.id)
    if not roles & {"super_admin", "ops_admin"}:
        raise HTTPException(
            status.HTTP_403_FORBIDDEN,
            "Only operations or super administrators change Slack notifications",
        )
    spec = slack_events.EVENTS.get(event)
    if spec is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Unknown or environment-managed event")
    if body.threshold is not None and spec.threshold_setting is None:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "This event has no threshold")
    row = await db.get(SlackEventPolicy, event)
    before = {"enabled": slack_events.is_enabled(event), "threshold": slack_events.threshold(event)}
    if body.enabled is None and body.threshold is None:
        if row is not None:
            await db.delete(row)
            row = None
    elif row is None:
        row = SlackEventPolicy(
            event=event,
            enabled=body.enabled,
            threshold=body.threshold,
            reason=body.reason,
            updated_by=admin.id,
        )
        db.add(row)
    else:
        row.enabled = body.enabled
        row.threshold = body.threshold
        row.reason = body.reason
        row.updated_by = admin.id
    await db.flush()
    await slack_events.refresh(db)
    after = {"enabled": slack_events.is_enabled(event), "threshold": slack_events.threshold(event)}
    await record_audit_event(
        db,
        action="slack_event.update",
        resource_type="slack_event",
        resource_id=event,
        actor_id=admin.id,
        actor_role=admin.role.value,
        payload={"reason": body.reason, "before": before, "after": after},
        request=request,
    )
    await db.flush()
    if row is not None:
        await db.refresh(row)
    return _out(event, row)
