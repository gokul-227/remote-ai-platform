"""MATCH-01: candidate search scores the whole public pool (not the
first N by update time), stale scores are refreshed, and listings drop jobs
and profiles that stopped being eligible after they were scored."""

import uuid
from datetime import UTC, datetime, timedelta

import pytest


async def _profile(db, skills, updated_ago_days=0, **kw):
    kw.setdefault("is_public", True)
    from app.domains.auth.models import User, UserRole
    from app.domains.engineers.models import EngineerProfile

    user = User(email=f"m-{uuid.uuid4().hex[:8]}@example.com", full_name="P", role=UserRole.ENGINEER)
    db.add(user)
    await db.flush()
    prof = EngineerProfile(user_id=user.id, skills=skills, years_of_experience=5,
                           updated_at=datetime.now(UTC) - timedelta(days=updated_ago_days), **kw)
    db.add(prof)
    await db.flush()
    return prof


async def _job(db, skills, **kw):
    from app.domains.jobs.models import JobPost

    job = JobPost(title="Backend", slug=f"j-{uuid.uuid4().hex[:8]}", description="d", company_name="C",
                  skills=skills, **kw)
    db.add(job)
    await db.flush()
    return job


@pytest.mark.asyncio
async def test_best_candidate_beyond_the_first_page_is_found(monkeypatch):
    from conftest import TestingSessionLocal

    from app.domains.matching import service as matching

    monkeypatch.setattr(matching, "CANDIDATE_PAGE_SIZE", 2)
    async with TestingSessionLocal() as db:
        job = await _job(db, ["Python", "FastAPI", "PostgreSQL"])
        for i in range(5):  # recently updated, weak matches fill the first pages
            await _profile(db, ["Excel"], updated_ago_days=i)
        best = await _profile(db, ["Python", "FastAPI", "PostgreSQL"], updated_ago_days=400)
        await db.commit()
        top = await matching.MatchingService(db).get_top_candidates_for_job(job.id, limit=3)
        assert top
        assert top[0].engineer_id == best.id


@pytest.mark.asyncio
async def test_free_matching_ignores_the_open_to_opportunities_opt_in():
    """Only the paid candidate search requires the opt-in: free job matching keeps
    suggesting public profiles, scored the same, whether or not they opted in."""
    from conftest import TestingSessionLocal

    from app.domains.matching.service import MatchingService

    async with TestingSessionLocal() as db:
        job = await _job(db, ["Python"])
        opted_in = await _profile(db, ["Python"], is_open_to_work=True)
        not_opted = await _profile(db, ["Python"], is_open_to_work=False)
        await db.commit()
        svc = MatchingService(db)
        found = await svc.get_top_candidates_for_job(job.id)
        assert {m.engineer_id for m in found} == {opted_in.id, not_opted.id}
        scores = {m.engineer_id: m.overall_score for m in found}
        assert scores[opted_in.id] == scores[not_opted.id]
        listed = await svc.match_repo.list_top_candidates_for_job(job.id)
        assert {m.engineer_id for m in listed} == {opted_in.id, not_opted.id}


@pytest.mark.asyncio
async def test_candidates_drop_profiles_that_become_private():
    from conftest import TestingSessionLocal

    from app.domains.matching.service import MatchingService

    async with TestingSessionLocal() as db:
        job = await _job(db, ["Python"])
        prof = await _profile(db, ["Python"])
        await db.commit()
        svc = MatchingService(db)
        assert [m.engineer_id for m in await svc.get_top_candidates_for_job(job.id)] == [prof.id]
        prof.is_public = False
        await db.commit()
        assert await svc.match_repo.list_top_candidates_for_job(job.id) == []


@pytest.mark.asyncio
async def test_stale_stored_score_is_refreshed(monkeypatch):
    from conftest import TestingSessionLocal

    from app.domains.matching.service import MatchingService

    async with TestingSessionLocal() as db:
        job = await _job(db, ["Python", "Go"])
        prof = await _profile(db, ["Python", "Go"])
        await db.commit()
        svc = MatchingService(db)
        await svc.get_top_candidates_for_job(job.id)
        before = (await svc.match_repo.get_match(prof.id, job.id)).overall_score
        prof.skills = ["Excel"]
        await db.commit()
        await svc.get_top_candidates_for_job(job.id)
        await db.refresh(await svc.match_repo.get_match(prof.id, job.id))
        assert (await svc.match_repo.get_match(prof.id, job.id)).overall_score < before


@pytest.mark.asyncio
async def test_recommendations_drop_hidden_expired_and_deleted_jobs():
    from conftest import TestingSessionLocal

    from app.domains.matching.service import MatchingService

    async with TestingSessionLocal() as db:
        prof = await _profile(db, ["Python"])
        jobs = [await _job(db, ["Python"]) for _ in range(6)]
        await db.commit()
        svc = MatchingService(db)
        for job in jobs:
            await svc.calculate_match(prof, job)
        await db.commit()
        jobs[0].is_active = False
        jobs[1].expired_at = datetime.now(UTC)
        jobs[2].is_deleted = True
        await db.commit()
        listed = {m.job_id for m in await svc.match_repo.list_recommendations_for_engineer(prof.id)}
        assert listed == {jobs[3].id, jobs[4].id, jobs[5].id}


@pytest.mark.asyncio
async def test_feed_fallback_respects_match_feedback_and_page_offsets(db):
    from app.domains.auth.models import User
    from app.domains.matching.service import MatchingService
    from app.domains.social.stream import Stream

    profile = await _profile(db, ["Python"], primary_role="Backend")
    user = await db.get(User, profile.user_id)
    service = MatchingService(db)
    good = [await _job(db, ["Python"]) for _ in range(3)]
    for job in good:
        await service.calculate_match(profile, job)
    dismissed = await _job(db, ["Python"])
    (await service.calculate_match(profile, dismissed)).status = "dismissed"
    low = await _job(db, ["Figma"])
    low.title = "Designer"
    assert (await service.calculate_match(profile, low)).overall_score < 50
    expired = await _job(db, ["Python"], expired_at=datetime.now(UTC))
    await service.calculate_match(profile, expired)
    other = await _profile(db, ["Python"])
    (await service.calculate_match(other, dismissed)).status = "recommended"
    fresh = [await _job(db, []) for _ in range(3)]
    await db.flush()
    stream = Stream(db, user)
    ids = [row["id"] for offset in range(0, 8, 2) for row in await stream._jobs(offset, 2)]
    assert set(ids[:3]) == {job.id for job in good}
    assert set(ids[3:]) == {job.id for job in fresh}
    assert len(ids) == 6
    guest = {row["id"] for row in await Stream(db, None)._jobs(0, 20)}
    assert dismissed.id in guest
    assert expired.id not in guest


@pytest.mark.asyncio
async def test_sparse_rail_does_not_rescore_or_reset_dismissals(db, monkeypatch):
    from unittest.mock import AsyncMock

    from app.domains.matching.service import MatchingService

    profile = await _profile(db, ["Python"], primary_role="Backend", languages=["English", "German"])
    svc = MatchingService(db)
    job = await _job(db, ["Python"], language="sv")
    foreign = svc.score(profile, job)
    job.language = "de"
    local = svc.score(profile, job)
    assert foreign["overall_score"] < local["overall_score"]
    job.language = None
    assert svc.score(profile, job)["overall_score"] == local["overall_score"]
    assert "language" in foreign["reasoning"]
    match = await svc.calculate_match(profile, job)
    match.status = "dismissed"
    await db.flush()
    again = await svc.calculate_match(profile, job)
    assert again.status == "dismissed"
    calculate = AsyncMock()
    monkeypatch.setattr(svc, "calculate_match", calculate)
    assert not await svc.get_recommendations_for_engineer(profile.user_id, limit=3)
    calculate.assert_not_called()


@pytest.mark.asyncio
async def test_diverse_discovery_interleaves_without_losing_pages(db):
    from app.domains.jobs.repository import JobRepository

    for n, employer in enumerate(["Acme", "ACME ", "Acme", "Next", "Third"]):
        job = await _job(db, ["Python"], posted_at=datetime.now(UTC) - timedelta(days=n))
        job.company_name = employer
    await db.flush()
    repo = JobRepository(db)
    first = await repo.search(diverse=True, limit=3)
    second = await repo.search(diverse=True, skip=3, limit=3)
    assert [job.company_name for job in first] == ["Acme", "Next", "Third"]
    assert len({job.id for job in [*first, *second]}) == 5
