"""Match relevance (live audit 2026-12-13): unknown is not a match.

An AWS data engineer saw a Swedish sales job at 93% and a graphic designer role at 65%, because
jobs that list no skills or level scored as near-perfect fits.
"""

import uuid
from types import SimpleNamespace

import pytest
from sqlalchemy import select

from app.domains.matching.service import NO_EVIDENCE_CAP, MatchingService


def _pro(**over):
    base = {
        "id": uuid.uuid4(), "skills": ["AWS", "Python", "Spark", "SQL", "Airflow"], "years_of_experience": 6,
        "primary_role": "Data Engineer", "headline": "AWS Data Engineer", "timezone": None,
        "hourly_rate": None, "remote_preference": None,
    }
    return SimpleNamespace(**{**base, **over})


def _job(title: str, description: str = "", **over):
    base = {
        "id": uuid.uuid4(), "title": title, "description": description, "skills": [], "experience_level": None,
        "remote_preference": None, "budget_max": None, "is_remote": True,
    }
    return SimpleNamespace(**{**base, **over})


def score(pro, job) -> float:
    return MatchingService.score(pro, job)["overall_score"]


def test_unrelated_jobs_without_data_are_not_recommended():
    pro = _pro()
    sales = _job("Säljare – Ingen erfarenhet krävs, fast lön", "Vi söker säljare till vårt team i Göteborg.")
    design = _job("Remote Graphic Designer (Amazon, Packaging & Brand Creative)", "Design packaging in Figma.")
    assert score(pro, sales) <= NO_EVIDENCE_CAP < 50
    assert score(pro, design) <= NO_EVIDENCE_CAP


def test_relevant_job_without_a_skill_list_is_found_from_its_text():
    pro = _pro()
    job = _job("Senior Data Engineer", "Build pipelines with Python, Spark and Airflow on AWS.")
    s = MatchingService.score(pro, job)
    assert s["overall_score"] >= 80
    assert set(s["matching_skills"]) >= {"AWS", "Python", "Spark", "Airflow"}


def test_related_job_ranks_above_generic_title_overlap():
    pro = _pro()
    related = _job("Site Reliability Engineer", "Run our AWS platform; Python tooling.")
    generic = _job("Senior Electrical Engineer", "Design switchgear and substations.")
    assert score(pro, related) > 50 > score(pro, generic)


def test_skill_mentions_are_whole_words():
    pro = _pro(skills=["Java"], primary_role="Backend Developer", headline=None)
    job = _job("Frontend role", "JavaScript and TypeScript.")
    assert MatchingService.score(pro, job)["matching_skills"] == []


def test_unknown_experience_is_neutral_and_explained():
    pro = _pro(years_of_experience=None)
    job = _job("Data Engineer", "AWS and Python.", experience_level="senior")
    s = MatchingService.score(pro, job)
    assert s["experience_score"] == 70.0
    assert "doesn't state your years of experience" in s["reasoning"]
    assert "0 yrs" not in s["reasoning"]


def test_listed_skills_still_drive_the_score():
    pro = _pro()
    job = _job("Data Engineer", skills=["AWS", "Python", "Kafka", "dbt"])
    s = MatchingService.score(pro, job)
    assert s["skill_score"] == 50.0
    assert s["missing_skills"] == ["Kafka", "dbt"]


def test_empty_profile_is_neutral_not_capped():
    pro = _pro(skills=[], primary_role=None, headline=None, years_of_experience=None)
    assert score(pro, _job("Anything")) > NO_EVIDENCE_CAP


@pytest.mark.asyncio
async def test_rescore_script_updates_stale_matches():
    from conftest import TestingSessionLocal

    from app.domains.auth.models import User, UserRole
    from app.domains.engineers.models import EngineerProfile
    from app.domains.jobs.models import JobPost
    from app.domains.matching.models import JobMatch
    from app.scripts import rescore_matches

    async with TestingSessionLocal() as db:
        user = User(id=uuid.uuid4(), auth_subject=str(uuid.uuid4()), email=f"r{uuid.uuid4().hex[:6]}@example.com",
                    full_name="Pro", role=UserRole.ENGINEER, is_active=True)
        db.add(user)
        await db.flush()
        pro = EngineerProfile(user_id=user.id, headline="AWS Data Engineer", primary_role="Data Engineer",
                              skills=["AWS", "Python"])
        job = JobPost(title="Säljare", slug=f"s-{uuid.uuid4().hex[:6]}", description="Sälj", company_name="X",
                      skills=[], source="greenhouse")
        db.add_all([pro, job])
        await db.flush()
        db.add(JobMatch(engineer_id=pro.id, job_id=job.id, overall_score=93, skill_score=75, experience_score=100,
                        role_score=60, reasoning="old", matching_skills=[], missing_skills=[]))
        await db.commit()
        match_id = (await db.scalars(select(JobMatch.id).where(JobMatch.job_id == job.id))).one()

    dry = await rescore_matches.run(dry_run=True)
    assert dry["changed"] >= 1
    async with TestingSessionLocal() as db:
        assert (await db.get(JobMatch, match_id)).overall_score == 93

    await rescore_matches.run(dry_run=False)
    async with TestingSessionLocal() as db:
        assert (await db.get(JobMatch, match_id)).overall_score <= NO_EVIDENCE_CAP


def test_rescore_main_prints_counts(monkeypatch, capsys):
    from app.scripts import rescore_matches

    async def fake(dry_run):
        return {"scored": 2, "changed": 1}

    monkeypatch.setattr(rescore_matches, "run", fake)
    assert rescore_matches.main(["--dry-run"]) == 0
    assert capsys.readouterr().out.strip() == "dry run: scored=2 changed=1"
