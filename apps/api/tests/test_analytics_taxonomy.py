"""Analytics taxonomy, privacy and server-side event tests (docs/analytics/EVENTS.md).

- every call site sends only allow-listed properties (static scan of app/)
- values that are not short tokens (free text, emails, URLs) are dropped
- state-change events cannot be sent by clients
- DNT / Sec-GPC: nothing recorded from the browser, nothing forwarded
- no POSTHOG_KEY: nothing forwarded; with a key: sent after commit, never after rollback,
  members as an opaque hash, visitors without a person
- first-touch attribution rides on signup_completed only; utm_term is never kept
- referral, activation, returning session, support, integration and subscription events
  fire on the real state change; account erasure detaches analytics rows
"""

import ast
import re
import uuid
from datetime import UTC, datetime, timedelta
from pathlib import Path

import pytest
from auth_support import mint_token
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.domains.analytics import posthog
from app.domains.analytics import service as analytics_service
from app.domains.analytics.context import parse_attribution
from app.domains.analytics.models import AnalyticsEvent
from app.domains.analytics.schemas import CLIENT_EVENTS, EVENT_NAMES, EVENT_PROPERTIES
from app.domains.analytics.service import _sanitize_properties
from app.domains.auth.models import User, UserRole

APP = Path(__file__).resolve().parents[1] / "app"
WEB_TAXONOMY = Path(__file__).resolve().parents[3] / "apps" / "web" / "src" / "lib" / "analytics_taxonomy.ts"
BROWSER = "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15"


@pytest.fixture
def client(client):
    """These requests stand for a browser that ran the app (F065: crawlers are not counted)."""
    client.headers["user-agent"] = BROWSER
    return client


async def _events(db: AsyncSession, user_id: uuid.UUID | None = None, name: str | None = None) -> list[AnalyticsEvent]:
    q = select(AnalyticsEvent)
    if user_id is not None:
        q = q.where(AnalyticsEvent.user_id == user_id)
    if name is not None:
        q = q.where(AnalyticsEvent.event_name == name)
    db.expire_all()
    return list((await db.scalars(q)).all())


@pytest.fixture
def forwarded(monkeypatch):
    """PostHog on, with the network replaced by a list."""
    sent: list[dict] = []
    monkeypatch.setattr(settings, "POSTHOG_KEY", "phc_test_key_not_real")
    monkeypatch.setattr(settings, "ANALYTICS_ID_SALT", "test-salt")
    monkeypatch.setattr(posthog, "dispatch", lambda batch: sent.extend(batch))
    return sent


@pytest.fixture(autouse=True)
def fresh_returning_cache():
    analytics_service._returning_seen.clear()
    analytics_service._returning_day.clear()


# ── allow-list ────────────────────────────────────────────────────────────────


def _call_sites() -> list[tuple[str, int, str, set[str]]]:
    """(file, line, event, property keys) for every literal analytics call in app/."""
    found = []
    for path in APP.rglob("*.py"):
        tree = ast.parse(path.read_text())
        for node in ast.walk(tree):
            if not isinstance(node, ast.Call):
                continue
            name = getattr(node.func, "id", None) or getattr(node.func, "attr", None)
            if name not in {"emit_analytics_event", "emit_first_value"}:
                continue
            args = node.args
            if name == "emit_first_value":
                event, props = "first_value_reached", {"action", "days_since_signup"}
                action = args[2] if len(args) > 2 else None
                assert isinstance(action, ast.Constant), f"{path}:{node.lineno} action must be a literal"
                found.append((str(path), node.lineno, event, props))
                continue
            if len(args) < 2 or not isinstance(args[1], ast.Constant):
                continue  # the helper's own generic forwarding
            keys: set[str] = set()
            if len(args) > 3 and isinstance(args[3], ast.Dict):
                for k in args[3].keys:
                    assert isinstance(k, ast.Constant), f"{path}:{node.lineno} property keys must be literals"
                    keys.add(k.value)
            found.append((str(path), node.lineno, args[1].value, keys))
    return found


def test_every_server_call_site_uses_known_events_and_allowed_properties():
    sites = _call_sites()
    assert len(sites) >= 12, "the scan should see the server-side events"
    for path, line, event, keys in sites:
        assert event in EVENT_NAMES, f"{path}:{line} unknown event {event}"
        extra = keys - EVENT_PROPERTIES[event]
        assert not extra, f"{path}:{line} {event} sends properties outside the allow-list: {extra}"


def test_web_taxonomy_matches_the_server_allow_list():
    """apps/web keeps a typed copy for the browser; the two must not drift."""
    text = WEB_TAXONOMY.read_text()
    block = text[text.index("CLIENT_EVENT_PROPERTIES") :]
    web: dict[str, set[str]] = {}
    for name, props in re.findall(r"^\s+(\w+): \[([^\]]*)\]", block, re.M):
        web[name] = set(re.findall(r'"(\w+)"', props))
    assert set(web) == set(CLIENT_EVENTS)
    for name, props in web.items():
        assert props == set(EVENT_PROPERTIES[name]), name


def test_sanitizer_keeps_only_allowed_short_tokens():
    clean = _sanitize_properties(
        "search_performed",
        {
            "surface": "jobs",
            "has_query": True,
            "filter_count": 2,
            "query": "senior rust engineer berlin",  # free-text search terms: never
            "email": "someone@example.com",
            "result_bucket": "a sentence with spaces",
            "nested": {"a": 1},
        },
    )
    assert clean == {"surface": "jobs", "has_query": True, "filter_count": 2}
    assert _sanitize_properties("cta_clicked", {"source": "https://evil.example/?x=1"}) == {}
    assert _sanitize_properties("message_sent", {"conversation_id": str(uuid.uuid4())}) == {}


@pytest.mark.asyncio
async def test_clients_cannot_send_state_change_events(client: AsyncClient):
    for name in sorted(EVENT_NAMES - CLIENT_EVENTS):
        resp = await client.post("/api/v1/analytics/events", json={"event_name": name, "properties": {}})
        assert resp.status_code == 422, name


@pytest.mark.asyncio
async def test_landing_view_is_anonymous_and_allow_listed(client: AsyncClient, db: AsyncSession):
    resp = await client.post(
        "/api/v1/analytics/events",
        json={"event_name": "landing_viewed", "properties": {"page": "home", "referrer_type": "search", "url": "/x"}},
    )
    assert resp.status_code == 201
    (row,) = await _events(db, name="landing_viewed")
    assert row.user_id is None
    assert row.properties == {"page": "home", "referrer_type": "search"}


# ── privacy signals ───────────────────────────────────────────────────────────


@pytest.mark.asyncio
@pytest.mark.parametrize("header", [{"DNT": "1"}, {"Sec-GPC": "1"}])
async def test_dnt_and_gpc_record_and_forward_nothing(client: AsyncClient, db: AsyncSession, forwarded, header):
    resp = await client.post(
        "/api/v1/analytics/events", json={"event_name": "landing_viewed", "properties": {"page": "home"}}, headers=header
    )
    assert resp.status_code == 204
    assert await _events(db) == []
    # A sign-up from a browser with the signal is still an account, but is not sent to PostHog.
    token = mint_token(str(uuid.uuid4()), "gpc@example.com")
    assert (await client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {token}", **header})).status_code == 200
    assert [e.event_name for e in await _events(db, name="signup_completed")] == ["signup_completed"]
    assert forwarded == []


# ── PostHog forwarding ────────────────────────────────────────────────────────


@pytest.mark.asyncio
async def test_without_a_key_nothing_is_forwarded(client: AsyncClient, monkeypatch):
    monkeypatch.setattr(settings, "POSTHOG_KEY", "")
    calls: list = []
    monkeypatch.setattr(posthog, "_send", lambda batch: calls.append(batch))
    resp = await client.post("/api/v1/analytics/events", json={"event_name": "landing_viewed", "properties": {}})
    assert resp.status_code == 201
    assert calls == []
    assert not posthog.enabled()


@pytest.mark.asyncio
async def test_forwarded_after_commit_with_opaque_member_id(client: AsyncClient, db: AsyncSession, forwarded):
    token = mint_token(str(uuid.uuid4()), "ph@example.com")
    me = (await client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {token}"})).json()
    events = {e["event"]: e for e in forwarded}
    signup = events["signup_completed"]
    assert signup["distinct_id"].startswith("m_")
    assert me["id"] not in signup["distinct_id"]
    assert "ph@example.com" not in str(forwarded)
    assert signup["properties"]["$process_person_profile"] is True
    assert signup["properties"]["$geoip_disable"] is True
    assert signup["api_key"] == "phc_test_key_not_real"

    forwarded.clear()
    resp = await client.post("/api/v1/analytics/events", json={"event_name": "landing_viewed", "properties": {"page": "jobs"}})
    assert resp.status_code == 201
    (visit,) = forwarded
    assert visit["distinct_id"].startswith("anon_")
    assert visit["properties"]["$process_person_profile"] is False
    assert visit["properties"]["page"] == "jobs"


@pytest.mark.asyncio
async def test_rolled_back_events_are_never_forwarded(db: AsyncSession, forwarded):
    user_id = uuid.uuid4()
    await db.execute(select(User.id).limit(1))  # inside a request's transaction, as in the app
    await analytics_service.emit_analytics_event(db, "message_sent", user_id)
    await db.rollback()
    assert forwarded == []
    await db.execute(select(User.id).limit(1))
    await analytics_service.emit_analytics_event(db, "message_sent", user_id)
    await db.commit()
    assert [e["event"] for e in forwarded] == ["message_sent"]


def test_member_id_needs_the_salt(monkeypatch):
    monkeypatch.setattr(settings, "ANALYTICS_ID_SALT", "")
    assert posthog.distinct_id_for(uuid.uuid4()) is None
    monkeypatch.setattr(settings, "ANALYTICS_ID_SALT", "s")
    uid = uuid.uuid4()
    assert posthog.distinct_id_for(uid) == posthog.distinct_id_for(uid)
    assert str(uid) not in (posthog.distinct_id_for(uid) or "")


# ── attribution ───────────────────────────────────────────────────────────────


def test_attribution_parser_keeps_allow_listed_tokens():
    assert parse_attribution("utm_source=Newsletter&utm_medium=email&utm_term=secret+search&x=1") == {
        "utm_source": "newsletter",
        "utm_medium": "email",
    }
    assert parse_attribution("utm_source=" + "a b c") == {}
    assert parse_attribution("utm_campaign=" + "x" * 1000) == {}
    assert parse_attribution(None) == {}


@pytest.mark.asyncio
async def test_first_touch_attribution_lands_on_signup_completed_only(client: AsyncClient, db: AsyncSession):
    token = mint_token(str(uuid.uuid4()), "utm@example.com")
    headers = {
        "Authorization": f"Bearer {token}",
        "X-RAP-Attribution": "utm_source=launch&utm_medium=social&utm_campaign=dec26&utm_term=rust+jobs&landing_page=job",
    }
    me = (await client.get("/api/v1/auth/me", headers=headers)).json()
    uid = uuid.UUID(me["id"])
    (signup,) = await _events(db, uid, "signup_completed")
    assert signup.properties["utm_source"] == "launch"
    assert signup.properties["utm_medium"] == "social"
    assert signup.properties["utm_campaign"] == "dec26"
    assert signup.properties["landing_page"] == "job"
    assert signup.properties["referred"] is False
    assert "utm_term" not in signup.properties
    for event in await _events(db, uid):
        if event.event_name != "signup_completed":
            assert not any(k.startswith("utm_") for k in event.properties)
    # A later sign-in of the same account with another header changes nothing.
    headers["X-RAP-Attribution"] = "utm_source=other"
    assert (await client.get("/api/v1/auth/me", headers=headers)).status_code == 200
    assert [e.properties["utm_source"] for e in await _events(db, uid, "signup_completed")] == ["launch"]


@pytest.mark.asyncio
async def test_referral_attributed_on_invited_signup(client: AsyncClient, auth_headers, db: AsyncSession):
    code = (await client.get("/api/v1/auth/me/referrals", headers=auth_headers)).json()["code"]
    token = mint_token(str(uuid.uuid4()), "invited@example.org")
    me = (await client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {token}", "X-RAP-Referral": code})).json()
    uid = uuid.UUID(me["id"])
    assert [e.properties for e in await _events(db, uid, "referral_attributed")] == [{"channel": "invite_link"}]
    (signup,) = await _events(db, uid, "signup_completed")
    assert signup.properties["referred"] is True


# ── server-side state changes ─────────────────────────────────────────────────


@pytest.mark.asyncio
async def test_first_value_reached_once(client: AsyncClient, db: AsyncSession):
    from test_billing_phase1 import hdr, make_job, make_user

    member = await make_user(UserRole.ENGINEER)
    job_a = await make_job(await make_user(UserRole.COMPANY))
    job_b = await make_job(await make_user(UserRole.COMPANY))
    assert (await client.post(f"/api/v1/saved-jobs/{job_a}", headers=hdr(member))).status_code == 201
    assert (await client.post(f"/api/v1/saved-jobs/{job_b}", headers=hdr(member))).status_code == 201
    rows = await _events(db, member.id, "first_value_reached")
    assert len(rows) == 1
    assert rows[0].properties["action"] == "job_saved"
    assert rows[0].properties["days_since_signup"] == 0


@pytest.mark.asyncio
async def test_returning_session_once_per_day_after_signup_day(client: AsyncClient, db: AsyncSession):
    from test_billing_phase1 import hdr, make_user

    fresh = await make_user()
    assert (await client.get("/api/v1/auth/me", headers=hdr(fresh))).status_code == 200
    assert await _events(db, fresh.id, "returning_session") == []  # sign-up day is not a return

    back = await make_user()
    row = await db.get(User, back.id)
    assert row is not None
    row.created_at = datetime.now(UTC) - timedelta(days=3)
    await db.commit()
    for _ in range(3):
        assert (await client.get("/api/v1/auth/me", headers=hdr(back))).status_code == 200
    analytics_service._returning_seen.clear()  # another worker process
    assert (await client.get("/api/v1/auth/me", headers=hdr(back))).status_code == 200
    rows = await _events(db, back.id, "returning_session")
    assert [r.properties for r in rows] == [{"days_since_signup": 3}]


@pytest.mark.asyncio
async def test_support_request_and_integration_events(client: AsyncClient, db: AsyncSession):
    from test_billing_phase1 import hdr, make_user

    member = await make_user()
    resp = await client.post(
        "/api/v1/support/tickets",
        json={"subject": "Cannot upload", "category": "BUG", "body": "private details that must not leave"},
        headers=hdr(member),
    )
    assert resp.status_code == 201, resp.text
    (ticket,) = await _events(db, member.id, "support_requested")
    assert ticket.properties == {"category": "BUG", "severity": "NORMAL"}
    resp = await client.post("/api/v1/calendar/feed", headers=hdr(member))
    assert resp.status_code == 200, resp.text
    (used,) = await _events(db, member.id, "integration_used")
    assert used.properties == {"integration": "calendar_feed", "action": "connected"}


@pytest.mark.asyncio
async def test_subscription_events_only_while_billing_is_on(db: AsyncSession, monkeypatch):
    from app.domains.billing.service import emit_subscription_events

    uid = uuid.uuid4()
    monkeypatch.setattr(settings, "BILLING_ENABLED", False)
    await emit_subscription_events(db, uid, "pro", None, "active")
    await db.commit()
    assert await _events(db, uid) == []

    monkeypatch.setattr(settings, "BILLING_ENABLED", True)
    await emit_subscription_events(db, uid, "pro", None, "trialing")
    await emit_subscription_events(db, uid, "pro", "trialing", "active")
    await emit_subscription_events(db, uid, "pro", "active", "active")
    await emit_subscription_events(db, uid, "pro", "active", "canceled")
    await db.commit()
    names = sorted(e.event_name for e in await _events(db, uid))
    assert names == ["subscription_cancelled", "subscription_converted", "subscription_started"]


@pytest.mark.asyncio
async def test_account_erasure_detaches_analytics_rows(client: AsyncClient, db: AsyncSession):
    token = mint_token(str(uuid.uuid4()), "erase@example.com")
    headers = {"Authorization": f"Bearer {token}"}
    uid = uuid.UUID((await client.get("/api/v1/auth/me", headers=headers)).json()["id"])
    assert await _events(db, uid)
    resp = await client.request("DELETE", "/api/v1/auth/me", json={"confirm": "DELETE"}, headers=headers)
    assert resp.status_code == 204, resp.text
    assert await _events(db, uid) == []
    assert await _events(db, name="signup_completed")  # the anonymous count remains
