"""F067: every optional email has a one-click unsubscribe (List-Unsubscribe
headers plus a visible link), signed, usable signed out; GET confirms, POST acts."""

import uuid
from unittest.mock import AsyncMock
from urllib.parse import parse_qs, urlparse

import pytest
from httpx import AsyncClient
from sqlalchemy import select

from app.core.config import settings
from app.domains.notifications import unsubscribe
from app.domains.notifications.models import EmailOutbox, NotificationPreference
from app.services.email import outbox, service
from app.services.email.service import EmailResult


@pytest.fixture
def email_on(monkeypatch):
    monkeypatch.setattr(settings, "EMAIL_PROVIDER", "brevo")
    monkeypatch.setattr(settings, "BREVO_API_KEY", "xkeysib-test")
    monkeypatch.setattr(settings, "API_URL", "https://api.example.test")
    provider = AsyncMock()
    provider.send_email = AsyncMock(return_value=EmailResult(sent=True, provider_message_id="m"))
    monkeypatch.setattr(outbox, "get_email_provider", lambda: provider)
    return provider


async def _user(db):
    from app.domains.auth.models import User, UserRole

    user = User(email=f"u-{uuid.uuid4().hex[:8]}@example.com", full_name="U", role=UserRole.ENGINEER)
    db.add(user)
    await db.flush()
    return user


def _params(url: str) -> dict[str, str]:
    return {k: v[0] for k, v in parse_qs(urlparse(url).query).items()}


async def _prefs(_db, user_id):
    from conftest import TestingSessionLocal

    async with TestingSessionLocal() as fresh:
        pref = await fresh.get(NotificationPreference, user_id)
        return dict(pref.categories) if pref else None


@pytest.mark.asyncio
async def test_notification_email_has_link_and_one_click_headers(email_on):
    from conftest import TestingSessionLocal

    from app.services.notifications.service import notify_user

    async with TestingSessionLocal() as db:
        user = await _user(db)
        await notify_user(db, user.id, "Status changed", "Body", "application_status", email_event_key="e1")
        await db.commit()
        (row,) = (await db.execute(select(EmailOutbox))).scalars().all()
        assert "Unsubscribe from these emails" in row.html
        assert "/api/v1/notifications/unsubscribe?" in row.html
        await outbox.dispatch_due(db)
    headers = email_on.send_email.await_args.kwargs["headers"]
    assert headers["List-Unsubscribe-Post"] == "List-Unsubscribe=One-Click"
    url = headers["List-Unsubscribe"].split(">")[0].lstrip("<")
    assert url.startswith("https://api.example.test/api/v1/notifications/unsubscribe?")
    assert _params(url) == {"u": str(user.id), "s": "application", "t": unsubscribe.sign(user.id, "application")}


@pytest.mark.asyncio
async def test_required_email_has_no_unsubscribe(email_on):
    from conftest import TestingSessionLocal

    async with TestingSessionLocal() as db:
        user = await _user(db)
        await outbox.enqueue_email(db, user.id, "bill-1", "billing_payment_failed", "S", "<p>x</p>")
        await db.commit()
        await outbox.dispatch_due(db)
    assert "headers" not in email_on.send_email.await_args.kwargs


@pytest.mark.asyncio
async def test_get_confirms_post_unsubscribes_signed_out(client: AsyncClient, email_on, db):
    user = await _user(db)
    await db.commit()
    url = unsubscribe.unsubscribe_url(user.id, "job")
    params = _params(url)

    page = await client.get("/api/v1/notifications/unsubscribe", params=params)
    assert page.status_code == 200
    assert "<form method=\"post\">" in page.text
    assert "noindex" in page.headers["x-robots-tag"]
    assert await _prefs(db, user.id) is None  # GET changes nothing

    # What a mail client sends for one-click (RFC 8058): a POST to the link itself.
    done = await client.post(
        "/api/v1/notifications/unsubscribe", params=params, data={"List-Unsubscribe": "One-Click"}
    )
    assert done.status_code == 200
    assert "You are unsubscribed" in done.text
    cats = await _prefs(db, user.id)
    assert cats["job"]["email"] == "off"
    assert cats["job"]["in_app"] is True
    assert cats["application"]["email"] == "immediate"
    # Repeating it is harmless.
    again = await client.post("/api/v1/notifications/unsubscribe", params=params)
    assert again.status_code == 200


@pytest.mark.asyncio
async def test_digest_link_turns_off_every_category(client: AsyncClient, email_on, db):
    user = await _user(db)
    await db.commit()
    params = _params(unsubscribe.unsubscribe_url(user.id, unsubscribe.ALL))
    assert (await client.post("/api/v1/notifications/unsubscribe", params=params)).status_code == 200
    cats = await _prefs(db, user.id)
    assert {c["email"] for c in cats.values()} == {"off"}


@pytest.mark.asyncio
async def test_digest_email_carries_the_all_link(email_on):
    from datetime import UTC, datetime, timedelta

    from conftest import TestingSessionLocal

    from app.domains.notifications.preferences import build_digests, queue_digest

    async with TestingSessionLocal() as db:
        user = await _user(db)
        await queue_digest(db, user.id, "job_alert", "T", "B", None)
        await db.commit()
        await build_digests(db, now=datetime.now(UTC) + timedelta(hours=2))
        (row,) = (await db.execute(select(EmailOutbox))).scalars().all()
        assert "s=all" in row.html
        await outbox.dispatch_due(db)
    assert "s=all" in email_on.send_email.await_args.kwargs["headers"]["List-Unsubscribe"]


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "change",
    [
        {"t": "forged"},
        {"s": "application"},  # token for "job" reused for another scope
        {"u": str(uuid.uuid4())},  # token reused for another member
        {"s": "nonsense"},
        {"u": "not-a-uuid"},
    ],
)
async def test_tampered_links_are_refused(client: AsyncClient, email_on, db, change):
    user = await _user(db)
    await db.commit()
    params = {**_params(unsubscribe.unsubscribe_url(user.id, "job")), **change}
    assert (await client.get("/api/v1/notifications/unsubscribe", params=params)).status_code == 404
    assert (await client.post("/api/v1/notifications/unsubscribe", params=params)).status_code == 404
    assert await _prefs(db, user.id) is None


def test_no_signing_secret_means_no_link(monkeypatch):
    for name in ("INVITE_SIGNING_KEY", "WORKOS_API_KEY", "BREVO_API_KEY", "RESEND_API_KEY", "GOOGLE_OAUTH_CLIENT_SECRET"):
        monkeypatch.setattr(settings, name, "" if name != "BREVO_API_KEY" and name != "RESEND_API_KEY" else None)
    uid = uuid.uuid4()
    assert unsubscribe.unsubscribe_url(uid, "job") is None
    assert unsubscribe.headers_for(uid, "job_alert") is None
    assert unsubscribe.verify(str(uid), "job", "anything") is None


class _Resp:
    status_code = 200

    def json(self) -> dict:
        return {"messageId": "m", "id": "m"}


def _capture(seen: dict):
    class C:
        def __init__(self, *a, **k) -> None: ...

        async def __aenter__(self):
            return self

        async def __aexit__(self, *a):
            return False

        async def post(self, url, headers=None, json=None):
            seen.update(json=json)
            return _Resp()

    return C


@pytest.mark.asyncio
async def test_providers_pass_email_headers(monkeypatch):
    monkeypatch.setattr(settings, "BREVO_API_KEY", "xkeysib-test")
    monkeypatch.setattr(settings, "RESEND_API_KEY", "re_test")
    extra = {"List-Unsubscribe": "<https://x.test/u>", "List-Unsubscribe-Post": "List-Unsubscribe=One-Click"}
    seen: dict = {}
    monkeypatch.setattr(service.httpx, "AsyncClient", _capture(seen))
    await service.BrevoEmailProvider().send_email("a@example.org", "S", "<p>x</p>", idempotency_key="k", headers=extra)
    assert seen["json"]["headers"] == {**extra, "X-Idempotency-Key": "k"}
    await service.ResendEmailProvider().send_email("a@example.org", "S", "<p>x</p>", headers=extra)
    assert seen["json"]["headers"] == extra
