"""Sentry alerts into Slack #alerts-errors without Sentry's paid Slack integration.

A Sentry internal integration (free) posts signed webhooks here. The body's HMAC-SHA256
with the integration's client secret must match `Sentry-Hook-Signature`; anything else is
rejected before parsing. Only a short summary and a link to the Sentry issue are posted:
no event payloads, stack traces or user data go to Slack.
"""

import hashlib
import hmac
import json
from typing import Any

from fastapi import APIRouter, HTTPException, Request, Response, status

from app.core.config import settings
from app.services import slack

router = APIRouter(prefix="/ops", tags=["Operations"])

MAX_BODY = 256 * 1024


def _verified(body: bytes, signature: str) -> bool:
    secret = settings.SENTRY_WEBHOOK_SECRET
    if not secret or not signature:
        return False
    expected = hmac.new(secret.encode(), body, hashlib.sha256).hexdigest()
    return hmac.compare_digest(expected, signature)


def _summary(
    resource: str, payload: dict[str, Any]
) -> tuple[str, str | None, dict[str, Any]] | None:
    data = payload.get("data") or {}
    action = str(payload.get("action") or "")
    if resource == "event_alert":
        event = data.get("event") or {}
        title = str(event.get("title") or "Error")[:200]
        url = event.get("web_url") or event.get("issue_url")
        rule = str(data.get("triggered_rule") or "alert rule")[:100]
        project = str(event.get("project") or "")
        issue_key = str(event.get("issue_id") or title)
        return (
            f":rotating_light: {title}",
            f"sentry:{issue_key}",
            {"Rule": rule, "Project": project, "Link": url},
        )
    if resource == "issue" and action in {"created", "unresolved"}:
        issue = data.get("issue") or {}
        title = str(issue.get("title") or "Issue")[:200]
        verb = "New issue" if action == "created" else "Issue came back"
        project = str((issue.get("project") or {}).get("slug") or "")
        return (
            f":warning: {verb}: {title}",
            f"sentry:{issue.get('id')}:{action}",
            {"Project": project, "Link": issue.get("permalink") or issue.get("web_url")},
        )
    if resource == "metric_alert":
        alert = data.get("metric_alert") or {}
        title = str(alert.get("title") or data.get("description_title") or "Metric alert")[:200]
        return (
            f":chart_with_upwards_trend: {title} ({action})",
            f"sentry:metric:{alert.get('id')}:{action}",
            {"Link": data.get("web_url")},
        )
    return None


@router.post("/sentry-webhook", status_code=status.HTTP_204_NO_CONTENT, include_in_schema=False)
async def sentry_webhook(request: Request) -> Response:
    body = await request.body()
    if len(body) > MAX_BODY or not _verified(
        body, request.headers.get("sentry-hook-signature", "")
    ):
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Invalid signature")
    try:
        payload = json.loads(body)
    except ValueError as exc:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Invalid JSON") from exc
    summary = _summary(request.headers.get("sentry-hook-resource", ""), payload)
    if summary is not None:
        text, dedup, fields = summary
        slack.notify(
            "errors",
            text,
            event="errors.sentry",
            dedup_key=dedup,
            fields={k: v for k, v in fields.items() if v},
        )
    return Response(status_code=status.HTTP_204_NO_CONTENT)
