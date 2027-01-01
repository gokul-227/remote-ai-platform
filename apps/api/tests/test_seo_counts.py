"""Hub eligibility must not fan out expensive salary/skills aggregation."""
import uuid

import pytest
from httpx import AsyncClient

from app.domains.jobs.models import JobPost
from app.domains.jobs.repository import JobRepository


@pytest.mark.asyncio
async def test_landing_count_includes_all_live_styles_without_details(client: AsyncClient, monkeypatch):
    from conftest import TestingSessionLocal

    keyword = f"countonly{uuid.uuid4().hex}"
    async with TestingSessionLocal() as db:
        for extra in ({"is_remote": True}, {"is_active": False}, {"is_remote": False}):
            db.add(JobPost(
                title=keyword, slug=uuid.uuid4().hex, description="Fixture",
                company_name="Count fixture", source="ARBEITNOW", location="Berlin",
                **extra,
            ))
        await db.commit()

    async def details_forbidden(*args, **kwargs):
        raise AssertionError("hub eligibility must not compute full landing details")

    from app.core.config import settings

    monkeypatch.setattr(JobRepository, "landing_stats", details_forbidden)
    # SQLite counts exactly, even when the number equals the PostgreSQL threshold.
    monkeypatch.setattr(settings, "JOB_KEYWORD_COUNT_CAP", 1)
    listing = await client.get("/api/v1/jobs", params={"query": keyword, "is_remote": True})
    assert listing.status_code == 200
    assert listing.headers["x-total-count"] == "1"
    assert "x-total-count-capped" not in listing.headers
    result = await client.get("/api/v1/jobs/landing-count", params={"query": keyword, "location": "Berlin"})
    assert result.status_code == 200
    assert result.json() == {"total": 2, "capped": False}
    assert result.headers["cache-control"] == "public, max-age=1800"
    empty = await client.get("/api/v1/jobs/landing-count", params={"query": keyword, "location": "Missing"})
    assert empty.json() == {"total": 0, "capped": False}
    assert (await client.get("/api/v1/jobs/landing-count", params={"query": "x" * 101})).status_code == 422
