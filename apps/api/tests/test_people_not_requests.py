"""F065: staff dashboards count people (members, or browsers that ran our script and are not known
crawlers), next to how many times something happened; crawlers never reach the numbers."""

import pytest
from conftest import TestingSessionLocal
from httpx import AsyncClient
from sqlalchemy import func, select

from app.core.config import settings
from app.core.crawlers import is_known_crawler
from app.domains.analytics.models import AnalyticsEvent
from app.domains.auth.models import User, UserRole

SAFARI = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1"
CHROME = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36"
GOOGLEBOT = "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; Googlebot/2.1; +http://www.google.com/bot.html) Chrome/131.0 Safari/537.36"


@pytest.mark.parametrize(
    ("agent", "crawler"),
    [
        (SAFARI, False), (CHROME, False), (GOOGLEBOT, True), ("bingbot/2.0", True),
        ("facebookexternalhit/1.1", True), ("Slackbot-LinkExpanding 1.0", True),
        ("Mozilla/5.0 HeadlessChrome/120.0", True), ("python-httpx/0.28", True), ("curl/8.4", True),
        ("Chrome-Lighthouse", True), ("", True), (None, True),
    ],
)
def test_known_crawlers(agent, crawler):
    assert is_known_crawler(agent) is crawler


@pytest.mark.asyncio
async def test_funnel_counts_people_and_ignores_crawlers(client: AsyncClient, auth_headers, monkeypatch):
    monkeypatch.setattr(settings, "VIEW_HASH_SECRET", "salt")
    post = lambda agent, headers=None: client.post(  # noqa: E731
        "/api/v1/analytics/events", json={"event_name": "cta_clicked"},
        headers={"user-agent": agent, **(headers or {})},
    )
    for _ in range(3):
        assert (await post(SAFARI)).status_code == 201  # one browser, three clicks
    assert (await post(CHROME)).status_code == 201  # a second browser
    for _ in range(5):
        assert (await post(GOOGLEBOT)).status_code == 201  # acknowledged, never recorded
    assert (await post("python-httpx/0.28", auth_headers)).status_code == 201  # a member is a person
    async with TestingSessionLocal() as db:
        assert await db.scalar(select(func.count()).select_from(AnalyticsEvent)) == 5

        admin = User(email="staff-f065@example.com", full_name="Staff", role=UserRole.ADMIN, is_active=True,
                     auth_subject="staff-f065")
        db.add(admin)
        await db.commit()
        await db.refresh(admin)
    from auth_support import token_for

    summary = (await client.get("/api/v1/analytics/events/summary",
                                headers={"Authorization": f"Bearer {token_for(admin)}"})).json()
    [row] = [r for r in summary["rows"] if r["event_name"] == "cta_clicked"]
    assert row["count"] == 5  # events
    assert row["people"] == 3  # two browsers and one member
    assert summary["people_30_days"]["cta_clicked"] == 3


@pytest.mark.asyncio
async def test_crawler_views_are_not_counted(client: AsyncClient, monkeypatch):
    from app.domains.analytics.models import ContentView

    monkeypatch.setattr(settings, "VIEW_HASH_SECRET", "salt")
    owner = await client.post("/api/v1/auth/register", json={"email": "f065-owner@example.com", "password": "x",
                                                             "full_name": "Owner", "role": "ENGINEER"})
    headers = {"Authorization": f"Bearer {owner.json()['access_token']}"}
    profile = (await client.post("/api/v1/engineers/me", headers=headers,
                                 json={"headline": "x", "is_public": True})).json()["id"]
    for agent in (GOOGLEBOT, "facebookexternalhit/1.1", ""):
        res = await client.post("/api/v1/analytics/views", json={"kind": "profile", "target_id": profile},
                                headers={"user-agent": agent})
        assert res.status_code == 204
    async with TestingSessionLocal() as db:
        assert await db.scalar(select(func.count()).select_from(ContentView)) == 0
    await client.post("/api/v1/analytics/views", json={"kind": "profile", "target_id": profile},
                      headers={"user-agent": SAFARI})
    async with TestingSessionLocal() as db:
        assert await db.scalar(select(func.count()).select_from(ContentView)) == 1
