"""Phase 06 ingestion: imported postings that their source stopped listing expire."""

import uuid
from datetime import UTC, datetime, timedelta

import pytest
from httpx import AsyncClient

from app.domains.jobs.schemas import JobPostCreate


def _create(ext: str, source: str = "REMOTEOK") -> JobPostCreate:
    return JobPostCreate(
        title="Backend Engineer", description="Build things", company_name="Acme", is_remote=True,
        skills=["python"], source=source, external_id=ext, external_url=f"https://example.com/{ext}",
    )


async def _age(job_id, days: int):
    from conftest import TestingSessionLocal

    from app.domains.jobs.models import JobPost

    async with TestingSessionLocal() as db:
        job = await db.get(JobPost, job_id)
        job.last_seen_at = datetime.now(UTC) - timedelta(days=days)
        await db.commit()


@pytest.mark.asyncio
async def test_unseen_imported_jobs_expire_and_reappearing_ones_come_back(client: AsyncClient):
    from conftest import TestingSessionLocal

    from app.domains.jobs.models import JobPost
    from app.domains.jobs.repository import JobRepository

    tag = uuid.uuid4().hex[:8]
    async with TestingSessionLocal() as db:
        repo = JobRepository(db)
        stale, _ = await repo.upsert_external_job(_create(f"remoteok_stale_{tag}"))
        fresh, _ = await repo.upsert_external_job(_create(f"remoteok_fresh_{tag}"))
        other, _ = await repo.upsert_external_job(_create(f"remotive_old_{tag}", source="REMOTIVE"))
        await db.commit()
        ids = stale.id, fresh.id, other.id
    await _age(ids[0], 40)
    await _age(ids[2], 40)

    async with TestingSessionLocal() as db:
        expired = await JobRepository(db).expire_unseen_jobs("REMOTEOK")
        await db.commit()
        assert expired == 1
        assert (await db.get(JobPost, ids[0])).expired_at is not None
        assert (await db.get(JobPost, ids[1])).expired_at is None
        assert (await db.get(JobPost, ids[2])).expired_at is None  # other sources untouched

    listed = {j["id"] for j in (await client.get("/api/v1/jobs", params={"limit": 100})).json()}
    assert str(ids[0]) not in listed
    assert str(ids[1]) in listed
    detail = await client.get(f"/api/v1/jobs/{ids[0]}")
    assert detail.status_code == 200
    assert detail.json()['expired_at'] is not None

    async with TestingSessionLocal() as db:  # listed again by its source
        await JobRepository(db).upsert_external_job(_create(f"remoteok_stale_{tag}"))
        await db.commit()
        assert (await db.get(JobPost, ids[0])).expired_at is None


@pytest.mark.asyncio
async def test_posted_jobs_never_auto_expire(client: AsyncClient):
    from conftest import TestingSessionLocal

    from app.domains.jobs.models import JobPost
    from app.domains.jobs.repository import JobRepository

    async with TestingSessionLocal() as db:
        job = JobPost(company_id=uuid.uuid4(), title="Direct role", slug=f"d-{uuid.uuid4().hex[:6]}",
                      description="x", company_name="Org", is_remote=True, skills=[], source="REMOTEOK",
                      last_seen_at=datetime.now(UTC) - timedelta(days=90))
        db.add(job)
        await db.commit()
        await JobRepository(db).expire_unseen_jobs("REMOTEOK")
        await db.commit()
        assert (await db.get(JobPost, job.id)).expired_at is None


@pytest.mark.asyncio
async def test_relisting_an_unchanged_job_keeps_its_lastmod():
    """updated_at is the sitemap's lastmod: only a content change may move it."""
    from conftest import TestingSessionLocal

    from app.domains.jobs.models import JobPost
    from app.domains.jobs.repository import JobRepository

    ext = f"remoteok_lastmod_{uuid.uuid4().hex[:8]}"
    old = datetime(2026, 1, 1, tzinfo=UTC)
    async with TestingSessionLocal() as db:
        job, _ = await JobRepository(db).upsert_external_job(_create(ext))
        job.updated_at = old
        await db.commit()
        job_id = job.id

    async with TestingSessionLocal() as db:
        await JobRepository(db).upsert_external_job(_create(ext))
        await db.commit()
    async with TestingSessionLocal() as db:
        job = await db.get(JobPost, job_id)
        assert job.updated_at.replace(tzinfo=UTC) == old
        assert job.last_seen_at.replace(tzinfo=UTC) > old

    changed = _create(ext)
    changed.title = "Senior Backend Engineer"
    async with TestingSessionLocal() as db:
        await JobRepository(db).upsert_external_job(changed)
        await db.commit()
    async with TestingSessionLocal() as db:
        job = await db.get(JobPost, job_id)
        assert job.updated_at.replace(tzinfo=UTC) > old


def test_employer_search_lets_the_employer_index_drive_the_plan():
    """Employer + remote: the workplace filter must not offer its own index
    (the planner picked it and counted an employer's jobs in ~1 s at 830K rows)."""
    from types import SimpleNamespace

    from sqlalchemy import func, select
    from sqlalchemy.dialects import postgresql

    from app.domains.jobs.models import JobPost
    from app.domains.jobs.repository import JobRepository
    from app.domains.jobs.schemas import JobSearchQuery

    dialect = postgresql.dialect()
    fake_db = SimpleNamespace(get_bind=lambda: SimpleNamespace(dialect=dialect))
    repo = JobRepository(fake_db)  # type: ignore[arg-type]

    def sql(**query: object) -> str:
        f = JobSearchQuery(**query).filters()  # type: ignore[arg-type]
        stmt = repo._filtered(select(func.count()).select_from(JobPost), **f)
        return str(stmt.compile(dialect=dialect))

    with_employer = sql(employer="Canonical", is_remote=True)
    assert "lower(job_posts.company_name) = " in with_employer
    assert "END) || '') = " in with_employer
    # Without an employer the workplace index stays usable.
    assert "|| ''" not in sql(is_remote=True)


def test_location_index_is_left_alone_when_a_keyword_drives_the_search() -> None:
    """Keyword + place must walk the full-text index (4 s -> 0.1 s on 830K live jobs)."""
    from types import SimpleNamespace

    from sqlalchemy import func, select
    from sqlalchemy.dialects import postgresql

    from app.domains.jobs.models import JobPost
    from app.domains.jobs.repository import JobRepository

    dialect = postgresql.dialect()
    repo = JobRepository(  # type: ignore[arg-type]
        SimpleNamespace(get_bind=lambda: SimpleNamespace(dialect=dialect))
    )

    def sql(**filters: object) -> str:
        stmt = repo._filtered(select(func.count()).select_from(JobPost), **filters)
        return str(stmt.compile(dialect=dialect))

    for location in ("germany|deutschland", "some town"):
        assert "lower(job_posts.location) || ''" in sql(query="python", location=location)
        assert "lower(job_posts.location) || ''" not in sql(location=location)


@pytest.mark.asyncio
async def test_jobs_of_a_stopped_source_expire_with_the_nightly_maintenance(client: AsyncClient):
    from conftest import TestingSessionLocal

    from app.domains.jobs.models import JobPost
    from app.domains.jobs.repository import JobRepository
    from app.domains.jobs.service import JobService

    tag = uuid.uuid4().hex[:8]
    async with TestingSessionLocal() as db:
        repo = JobRepository(db)
        gone, _ = await repo.upsert_external_job(_create(f"stopped_{tag}", "WORKINGNOMADS"))
        old, _ = await repo.upsert_external_job(_create(f"running_old_{tag}", "JOBICY"))
        new, _ = await repo.upsert_external_job(_create(f"running_new_{tag}", "JOBICY"))
        await db.commit()
        ids = [gone.id, old.id, new.id]
    await _age(ids[0], 45)
    await _age(ids[1], 45)
    async with TestingSessionLocal() as db:
        repo = JobRepository(db)
        assert "WORKINGNOMADS" in await repo.stopped_sources(30)
        await JobService(repo).maintain_catalogue()  # also runs after every import: changes nothing here
        assert (await db.get(JobPost, ids[0])).expired_at is None
        assert await JobService(repo).retire_stopped_sources() >= 1
    async with TestingSessionLocal() as db:
        jobs = [await db.get(JobPost, i) for i in ids]
    # The running source expires its own unseen jobs after its next import.
    assert [bool(j.expired_at) for j in jobs] == [True, False, False]
