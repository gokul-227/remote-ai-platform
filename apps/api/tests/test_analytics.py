"""
Tests for the first-party analytics funnel-tracking domain.

Covers: anonymous + authenticated event ingestion, that a client cannot
spoof another user's user_id, unknown event_name rejection, the rate
limiter tier for the ingestion endpoint, and admin-only access to the
funnel summary endpoint.
"""

import uuid

import pytest
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.rate_limiter import get_route_tier
from app.domains.analytics.models import AnalyticsEvent
from app.domains.auth.models import User, UserRole

BROWSER = "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15"


@pytest.fixture
def client(client):
    """These requests stand for a browser that ran the app (F065: crawlers are not counted)."""
    client.headers["user-agent"] = BROWSER
    return client


@pytest.mark.asyncio
async def test_ingest_event_anonymous(client: AsyncClient, db: AsyncSession):
    resp = await client.post(
        "/api/v1/analytics/events",
        json={"event_name": "cta_clicked", "properties": {"cta": "find_your_next_role"}},
    )
    assert resp.status_code == 201, resp.text
    body = resp.json()
    assert body["event_name"] == "cta_clicked"
    assert body["user_id"] is None
    assert body["properties"] == {"cta": "find_your_next_role"}

    result = await db.execute(select(AnalyticsEvent))
    events = result.scalars().all()
    assert len(events) == 1
    assert events[0].user_id is None


@pytest.mark.asyncio
async def test_ingest_event_authenticated_attributes_to_caller(
    client: AsyncClient, test_user: User, auth_headers: dict[str, str]
):
    resp = await client.post(
        "/api/v1/analytics/events",
        json={"event_name": "search_performed", "properties": {"has_query": True}},
        headers=auth_headers,
    )
    assert resp.status_code == 201, resp.text
    body = resp.json()
    assert body["user_id"] == str(test_user.id)


@pytest.mark.asyncio
async def test_client_cannot_spoof_user_id(
    client: AsyncClient, test_user: User, auth_headers: dict[str, str]
):
    """A client-supplied user_id in the request body must be ignored entirely
    — the backend always derives user_id from the bearer token."""
    other_user_id = str(uuid.uuid4())
    resp = await client.post(
        "/api/v1/analytics/events",
        json={
            "event_name": "search_performed",
            "properties": {},
            "user_id": other_user_id,
        },
        headers=auth_headers,
    )
    assert resp.status_code == 201, resp.text
    body = resp.json()
    assert body["user_id"] == str(test_user.id)
    assert body["user_id"] != other_user_id


@pytest.mark.asyncio
async def test_ingest_event_unauthenticated_cannot_set_user_id(client: AsyncClient):
    other_user_id = str(uuid.uuid4())
    resp = await client.post(
        "/api/v1/analytics/events",
        json={"event_name": "cta_clicked", "properties": {}, "user_id": other_user_id},
    )
    assert resp.status_code == 201, resp.text
    assert resp.json()["user_id"] is None


@pytest.mark.asyncio
async def test_unknown_event_name_rejected(client: AsyncClient):
    resp = await client.post(
        "/api/v1/analytics/events",
        json={"event_name": "totally_made_up_event", "properties": {}},
    )
    assert resp.status_code == 422


@pytest.mark.asyncio
async def test_properties_are_sanitized_and_capped(client: AsyncClient):
    long_value = "x" * 2000
    many_props = {f"key_{i}": "v" for i in range(50)}
    many_props["long"] = long_value
    many_props["nested"] = {"a": 1}
    resp = await client.post(
        "/api/v1/analytics/events",
        json={"event_name": "cta_clicked", "properties": many_props},
    )
    assert resp.status_code == 201, resp.text
    stored = resp.json()["properties"]
    # Only cta_clicked's allow-listed keys survive; free text and nested values never do.
    assert stored == {}


@pytest.mark.asyncio
@pytest.mark.parametrize("name", ["upgrade_prompt_shown", "upgrade_clicked", "checkout_started"])
async def test_conversion_events_accepted(client: AsyncClient, name: str):
    resp = await client.post(
        "/api/v1/analytics/events",
        json={"event_name": name, "properties": {"source": "APPLICATION_LIMIT"}},
    )
    assert resp.status_code == 201, resp.text
    assert resp.json()["properties"]["source"] == "APPLICATION_LIMIT"


def test_analytics_events_rate_limit_tier_is_stricter_than_default():
    default_tier = get_route_tier("/api/v1/network/conversations")
    analytics_tier = get_route_tier("/api/v1/analytics/events")
    assert analytics_tier is not None
    assert default_tier is not None
    assert analytics_tier[0] < default_tier[0]


@pytest.mark.asyncio
async def test_summary_requires_admin_role(client: AsyncClient, auth_headers: dict[str, str]):
    resp = await client.get("/api/v1/analytics/events/summary", headers=auth_headers)
    assert resp.status_code == 403


@pytest.mark.asyncio
async def test_summary_rejects_unauthenticated(client: AsyncClient):
    resp = await client.get("/api/v1/analytics/events/summary")
    assert resp.status_code == 401


@pytest.mark.asyncio
async def test_summary_returns_counts_grouped_by_event_and_day(
    client: AsyncClient, test_user: User, db: AsyncSession
):
    test_user.role = UserRole.ADMIN
    await db.commit()
    from auth_support import token_for as create_access_token

    admin_headers = {"Authorization": f"Bearer {create_access_token(test_user)}"}

    for _ in range(3):
        r = await client.post(
            "/api/v1/analytics/events", json={"event_name": "cta_clicked", "properties": {}}
        )
        assert r.status_code == 201
    r = await client.post(
        "/api/v1/analytics/events", json={"event_name": "search_performed", "properties": {}}
    )
    assert r.status_code == 201

    resp = await client.get("/api/v1/analytics/events/summary", headers=admin_headers)
    assert resp.status_code == 200, resp.text
    rows = resp.json()["rows"]
    by_event = {row["event_name"]: row["count"] for row in rows}
    assert by_event.get("cta_clicked") == 3
    assert by_event.get("search_performed") == 1


@pytest.mark.asyncio
async def test_activation_funnel_events_are_recorded_server_side(client: AsyncClient, db: AsyncSession):
    """Phase 10: sign-up, first profile and an opened match are recorded where they happen."""
    from auth_support import mint_token
    from test_billing_phase1 import make_job, make_user

    # A first sign-in with an identity the app has never seen creates the account.
    headers = {"Authorization": f"Bearer {mint_token(str(uuid.uuid4()), 'funnel@example.com')}"}
    headers["X-Rap-Landing"] = '{"landing":"/remote-jobs","utm_source":"news"}'
    me = (await client.get("/api/v1/auth/me", headers=headers)).json()
    headers.pop("X-Rap-Landing")
    assert (await client.get("/api/v1/auth/me", headers=headers)).status_code == 200
    body = {"headline": "Writer", "skills": ["Python"]}
    assert (await client.post("/api/v1/engineers/me", json=body, headers=headers)).status_code == 201
    assert (await client.post("/api/v1/engineers/me", json=body, headers=headers)).status_code == 201
    job_id = await make_job(await make_user(UserRole.COMPANY))
    assert (await client.get(f"/api/v1/matching/jobs/{job_id}", headers=headers)).status_code == 200

    rows = (await db.scalars(select(AnalyticsEvent).where(AnalyticsEvent.user_id == uuid.UUID(me["id"])))).all()
    names = [r.event_name for r in rows]
    assert names.count("signup_completed") == 1
    assert rows[names.index("signup_completed")].properties["utm_source"] == "news"
    assert rows[names.index("signup_completed")].properties["landing"] == "/remote-jobs"
    assert (await client.post("/api/v1/analytics/events", json={"event_name": "signup_completed"})).status_code == 422
    assert names.count("onboarding_completed") == 1  # only the first profile, not later saves
    assert names.count("match_viewed") == 1


def test_first_touch_validation():
    from app.domains.analytics.attribution import first_touch

    assert first_touch('{"landing":"/jobs/private","utm_source":"news","utm_medium":"a@b.co"}') == {
        "utm_source": "news"
    }
    assert not first_touch('{"referrer":"remoteaiplatform.com","utm_campaign":"123456789"}')
    assert not first_touch("[]")


@pytest.mark.asyncio
async def test_external_apply_once(client: AsyncClient, auth_headers: dict[str, str], db: AsyncSession):
    from app.domains.jobs.models import JobPost

    job = JobPost(title="Writer", company_name="Test", description="Role", slug="external-writer",
                  source="ARBEITNOW", external_url="https://example.org/jobs")
    db.add(job)
    await db.commit()
    url = "/api/v1/applications/external"
    for answer in ["opened", "opened", "later", "yes", "yes"]:
        response = await client.post(f"{url}/{job.id}", params={"answer": answer}, headers=auth_headers)
        assert response.status_code == 200
    rows = (await client.get(url, headers=auth_headers)).json()
    assert [r["status"] for r in rows] == ["EXTERNAL_APPLIED"]
    names = (await db.scalars(select(AnalyticsEvent.event_name))).all()
    assert names.count("outbound_apply") == names.count("external_confirmed") == 1
