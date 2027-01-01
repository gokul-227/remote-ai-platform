"""F061: signed-out unified search is shared for a short time; signed-in search never is."""

import uuid

import pytest
from conftest import TestingSessionLocal
from httpx import AsyncClient

from app.domains.jobs.models import JobPost


async def _job(title: str) -> None:
    async with TestingSessionLocal() as db:
        db.add(JobPost(title=title, slug=f"s-{uuid.uuid4().hex[:8]}", description="d",
                       company_name="Acme", is_remote=True, skills=[], source="REMOTEOK"))
        await db.commit()


@pytest.mark.asyncio
async def test_signed_out_search_is_computed_once_and_a_job_change_refreshes_it(client: AsyncClient, monkeypatch):
    from app.domains.jobs.repository import JobRepository

    calls = 0
    real = JobRepository.search

    async def counting(self, *a, **kw):
        nonlocal calls
        calls += 1
        return await real(self, *a, **kw)

    monkeypatch.setattr(JobRepository, "search", counting)
    await _job("Quartzite engineer")
    first = await client.get("/api/v1/search", params={"q": "Quartzite"})
    second = await client.get("/api/v1/search", params={"q": "Quartzite"})
    assert first.json() == second.json()
    assert first.json()["total_jobs"] == 1
    assert calls == 1
    assert second.headers["Cache-Control"] == "private, no-store"

    await _job("Quartzite designer")
    third = await client.get("/api/v1/search", params={"q": "Quartzite"})
    assert third.json()["total_jobs"] == 2


@pytest.mark.asyncio
async def test_signed_in_search_is_never_served_from_the_shared_cache(client: AsyncClient, auth_headers, monkeypatch):
    from app.domains.jobs import list_cache

    await client.get("/api/v1/search", params={"q": "Zephyr"})  # fills the signed-out entry
    hits = []
    real = list_cache.cached

    async def spy(key, *a, **kw):
        hits.append(key)
        return await real(key, *a, **kw)

    monkeypatch.setattr(list_cache, "cached", spy)
    res = await client.get("/api/v1/search", params={"q": "Zephyr"}, headers=auth_headers)
    assert res.status_code == 200
    assert res.json()["signed_in"] is True
    assert hits == []
