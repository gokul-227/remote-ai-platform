"""SEO-01: the sitemap source covers every publicly listed job (not the first
100 remote ones) and carries no posting content."""

import uuid
from datetime import UTC, datetime

import pytest
from httpx import AsyncClient


async def _jobs(**overrides) -> list[uuid.UUID]:
    from conftest import TestingSessionLocal

    from app.domains.jobs.models import JobPost

    overrides.setdefault("last_seen_at", datetime.now(UTC))
    ids = []
    async with TestingSessionLocal() as db:
        for _ in range(overrides.pop("n", 1)):
            job = JobPost(title="T", slug=f"t-{uuid.uuid4().hex[:8]}", description="private-ish body about engineering collaboration tools and systems",
                          company_name="C", source="ARBEITNOW", **overrides)
            db.add(job)
            await db.flush()
            ids.append(job.id)
        await db.commit()
    return ids


@pytest.mark.asyncio
async def test_includes_more_than_100_and_non_remote_jobs(client: AsyncClient):
    public = await _jobs(n=120) + await _jobs(is_remote=False)
    seen: set[str] = set()
    skip = 0
    while True:
        page = (await client.get(f"/api/v1/jobs/sitemap-entries?skip={skip}&limit=50")).json()
        seen |= {e["id"] for e in page}
        if len(page) < 50:
            break
        skip += 50
    assert {str(i) for i in public} <= seen


@pytest.mark.asyncio
async def test_excludes_hidden_expired_and_deleted_and_has_no_content(client: AsyncClient):
    hidden = await _jobs(is_active=False)
    expired = await _jobs(expired_at=datetime.now(UTC))
    deleted = await _jobs(is_deleted=True)
    await _jobs()
    resp = await client.get("/api/v1/jobs/sitemap-entries?limit=5000")
    assert resp.status_code == 200
    ids = {e["id"] for e in resp.json()}
    for i in hidden + expired + deleted:
        assert str(i) not in ids
    assert "private-ish body" not in resp.text
    assert set(resp.json()[0]) == {"id", "posted_at", "updated_at"}


@pytest.mark.asyncio
async def test_limit_is_bounded(client: AsyncClient):
    assert (await client.get("/api/v1/jobs/sitemap-entries?limit=5001")).status_code == 422


@pytest.mark.asyncio
async def test_deleted_job_is_not_in_the_public_list(client: AsyncClient):
    deleted = await _jobs(is_deleted=True)
    body = (await client.get("/api/v1/jobs?limit=100")).json()
    assert str(deleted[0]) not in {j["id"] for j in body}

@pytest.mark.asyncio
async def test_sources_that_prohibit_search_syndication_are_not_in_sitemap(db):
    from app.domains.jobs.models import JobPost
    from app.domains.jobs.repository import JobRepository

    db.add_all([JobPost(title="Restricted", slug=f"restricted-{uuid.uuid4().hex}", description="Build and maintain remote collaboration tools for engineering teams.", company_name="C", source=source) for source in ("REMOTIVE", "HIMALAYAS", "WORKINGNOMADS", "ADZUNA")])
    db.add(JobPost(title="Public", slug=f"public-{uuid.uuid4().hex}", description="Build and maintain remote collaboration tools for engineering teams.", company_name="C", source="DIRECT"))
    await db.commit()
    repo = JobRepository(db)
    rows = await repo.sitemap_entries(0, 5000)
    assert len(rows) == await repo.sitemap_count() == 1


@pytest.mark.asyncio
async def test_sitemap_lists_only_jobs_posted_in_the_last_30_days(client: AsyncClient):
    from datetime import timedelta

    fresh = await _jobs(posted_at=datetime.now(UTC) - timedelta(days=10))
    stale = await _jobs(posted_at=datetime.now(UTC) - timedelta(days=120))
    seen: set[str] = set()
    skip = 0
    while True:
        page = (await client.get(f"/api/v1/jobs/sitemap-entries?skip={skip}&limit=500")).json()
        seen |= {e["id"] for e in page}
        if len(page) < 500:
            break
        skip += 500
    assert str(fresh[0]) in seen
    assert str(stale[0]) not in seen


@pytest.mark.asyncio
async def test_job_list_filters_by_location_text(client: AsyncClient):
    from conftest import TestingSessionLocal

    from app.domains.jobs.models import JobPost

    async with TestingSessionLocal() as db:
        rows = [
            JobPost(title="Platform role", slug=f"p-{uuid.uuid4().hex[:8]}", description="Build and maintain remote collaboration tools for engineering teams.",
                    company_name="C", source="ARBEITNOW", location=where, is_remote=True)
            for where in ("Berlin, Germany", "Austin, USA")
        ]
        db.add_all(rows)
        await db.commit()
        berlin = [rows[0].id]
    res = await client.get("/api/v1/jobs?location=germany&limit=100")
    ids = {j["id"] for j in res.json()}
    assert str(berlin[0]) in ids
    assert all("germany" in (j["location"] or "").lower() for j in res.json())
    assert res.headers["x-total-count"] == str(len(ids))


@pytest.mark.asyncio
async def test_uuid_buckets_cover_boundaries_and_stay_disjoint_after_inventory_changes(db):
    from datetime import timedelta

    from app.domains.jobs.models import JobPost
    from app.domains.jobs.repository import JobRepository
    now = datetime.now(UTC)
    values = [0, (1 << 120) - 1, 1 << 120, (255 << 120), (1 << 128) - 1]
    for value in values:
        db.add(JobPost(id=uuid.UUID(int=value), title="Public", slug=f"bucket-{value}",
                       description="Build and maintain remote collaboration tools for engineering teams.", company_name="C", source="DIRECT", posted_at=now))
    await db.commit()
    repo = JobRepository(db)
    before = {b: {r[0] for r in (await repo.sitemap_buckets())[b]} for b in [0, 1, 255]}
    assert set.union(*before.values()) == {uuid.UUID(int=v) for v in values}
    assert sum(map(len, before.values())) == len(values)
    # Backdated insertion and a changed posting date used to move offset boundaries.
    extra = uuid.UUID(int=(1 << 120) + 1)
    db.add(JobPost(id=extra, title="Later", slug="bucket-extra", description="Build and maintain remote collaboration tools for engineering teams.", company_name="C",
                   source="DIRECT", posted_at=now - timedelta(days=1)))
    row = await db.get(JobPost, uuid.UUID(int=0))
    row.posted_at = now - timedelta(days=2)
    await db.commit()
    assert {r[0] for r in (await repo.sitemap_buckets())[0]} == before[0]
    assert {r[0] for r in (await repo.sitemap_buckets())[1]} == before[1] | {extra}
    assert {r[0] for r in (await repo.sitemap_buckets())[255]} == before[255]


@pytest.mark.asyncio
async def test_bucket_endpoint_and_bounds(client: AsyncClient):
    ids = await _jobs()
    b = ids[0].int >> 120
    response = await client.get(f"/api/v1/jobs/sitemap-bucket?bucket={b}")
    assert response.status_code == 200
    assert str(ids[0]) in {r["id"] for r in response.json()}
    for invalid in [-1, 256]:
        assert (await client.get(f"/api/v1/jobs/sitemap-bucket?bucket={invalid}")).status_code == 422


@pytest.mark.asyncio
async def test_short_job_is_not_syndicated(db):
    from app.domains.jobs.models import JobPost
    from app.domains.jobs.repository import JobRepository

    db.add(JobPost(title="Public", slug="short-role", description="Apply now", company_name="C", source="DIRECT"))
    await db.flush()
    assert await JobRepository(db).sitemap_count() == 0


@pytest.mark.asyncio
async def test_sitemap_global_cap_after_dedup(db, monkeypatch):
    from datetime import timedelta

    from app.domains.jobs.repository import JobRepository, settings

    now = datetime.now(UTC)
    monkeypatch.setattr(settings, "SITEMAP_JOB_CAP", 2)
    await _jobs(last_seen_at=now - timedelta(days=8))
    await _jobs(last_seen_at=None)
    await _jobs(posted_at=now - timedelta(days=31))
    await _jobs(dedup_key="same", posted_at=now - timedelta(days=2))
    newest = await _jobs(dedup_key="same", posted_at=now - timedelta(days=1))
    other = await _jobs(posted_at=now - timedelta(days=3))
    await _jobs(posted_at=now - timedelta(days=4))
    repo = JobRepository(db)
    assert [r[0] for r in await repo.sitemap_entries(0, 10)] == newest + other
    assert await repo.sitemap_count() == 2


@pytest.mark.asyncio
async def test_job_freshness_is_public_without_source_timestamp(client: AsyncClient):
    from datetime import timedelta

    for days in (13, 15):
        job = (await _jobs(last_seen_at=datetime.now(UTC) - timedelta(days=days)))[0]
        body = (await client.get(f"/api/v1/jobs/{job}")).json()
        assert "last_seen_at" not in body
        assert body["source_recent"] == (days < 14)
