"""Sentry internal-integration webhook -> Slack #alerts-errors (free path)."""

import hashlib
import hmac
import json

import pytest
from httpx import AsyncClient

from app.core.config import settings
from app.services import slack

URL = "/api/v1/ops/sentry-webhook"


def _sig(body: bytes, secret: str = "whsec") -> str:
    return hmac.new(secret.encode(), body, hashlib.sha256).hexdigest()


@pytest.fixture
def sent(monkeypatch):
    calls: list[tuple] = []
    monkeypatch.setattr(settings, "SENTRY_WEBHOOK_SECRET", "whsec")
    monkeypatch.setattr(slack, "notify", lambda ch, text, **kw: calls.append((ch, text, kw)))
    return calls


@pytest.mark.asyncio
async def test_signed_alert_posts_a_short_summary(client: AsyncClient, sent):
    body = json.dumps(
        {
            "action": "triggered",
            "data": {
                "triggered_rule": "New issue",
                "event": {
                    "title": "ZeroDivisionError",
                    "web_url": "https://x.sentry.io/issues/1/",
                    "issue_id": "1",
                    "project": "api",
                    "user": {"email": "secret@example.com"},
                },
            },
        }
    ).encode()
    res = await client.post(
        URL,
        content=body,
        headers={"sentry-hook-signature": _sig(body), "sentry-hook-resource": "event_alert"},
    )
    assert res.status_code == 204
    assert len(sent) == 1
    channel, text, kw = sent[0]
    assert channel == "errors"
    assert "ZeroDivisionError" in text
    assert kw["fields"]["Link"] == "https://x.sentry.io/issues/1/"
    assert "secret@example.com" not in json.dumps(sent)  # no user data to Slack


@pytest.mark.asyncio
async def test_bad_or_missing_signature_is_rejected(client: AsyncClient, sent):
    body = b'{"data": {}}'
    for headers in ({}, {"sentry-hook-signature": _sig(body, "other")}):
        res = await client.post(
            URL, content=body, headers={**headers, "sentry-hook-resource": "event_alert"}
        )
        assert res.status_code == 401
    assert sent == []


@pytest.mark.asyncio
async def test_unconfigured_or_unrelated_events_post_nothing(
    client: AsyncClient, sent, monkeypatch
):
    body = b'{"action": "resolved", "data": {"issue": {"title": "x"}}}'
    res = await client.post(
        URL,
        content=body,
        headers={"sentry-hook-signature": _sig(body), "sentry-hook-resource": "issue"},
    )
    assert res.status_code == 204
    assert sent == []
    monkeypatch.setattr(settings, "SENTRY_WEBHOOK_SECRET", "")
    res = await client.post(
        URL,
        content=body,
        headers={"sentry-hook-signature": _sig(body), "sentry-hook-resource": "issue"},
    )
    assert res.status_code == 401
