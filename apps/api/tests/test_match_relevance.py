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


# Synthetic, manually labelled pairs for A-10. Each pair shares a seniority or
# industry cue so that generic title overlap alone cannot pass the test.
@pytest.mark.parametrize(
    ("role", "skills", "target", "description", "distractor"),
    [
        ("Data Engineer", ["AWS", "Python"], "Senior Data Engineer", "Build AWS pipelines in Python.", "Sales Engineer"),
        ("Graphic Designer", ["Illustrator", "Figma"], "Graphic Designer", "Create illustrations in Illustrator.", "UX Researcher"),
        ("Accountant", ["GAAP", "Reconciliation"], "Staff Accountant", "Perform reconciliation under GAAP.", "Account Executive"),
        ("Nurse", ["Triage", "Patient care"], "Registered Nurse", "Provide triage and patient care.", "Nursery Manager"),
        ("Translator", ["French", "English"], "French Translator", "Translate English into French.", "Sales Representative"),
        ("Electrician", ["Wiring", "Testing"], "Industrial Electrician", "Inspect wiring and perform testing.", "Electrical Engineer"),
        ("Marketing Manager", ["SEO", "Analytics"], "Marketing Manager", "Lead SEO using analytics.", "Warehouse Manager"),
        ("Project Manager", ["Scheduling", "Budgeting"], "Project Manager", "Own scheduling and budgeting.", "Store Manager"),
        ("Video Editor", ["Premiere Pro", "After Effects"], "Video Editor", "Cut footage in Premiere Pro.", "Copy Editor"),
        ("Customer Support", ["Zendesk", "Intercom"], "Customer Support Agent", "Answer tickets in Zendesk.", "Security Officer"),
        ("Lehrerin", ["Mathematik", "Didaktik"], "Lehrerin für Mathematik", "Unterricht und Didaktik.", "Vertrieb"),
        ("Développeur", ["Java", "Spring"], "Développeur Java", "Services Java avec Spring.", "Commercial"),
    ],
)
def test_cross_domain_rank_and_threshold(role, skills, target, description, distractor):
    from app.domains.matching.repository import MIN_RECOMMENDATION_SCORE

    pro = _pro(primary_role=role, headline=role, skills=skills)
    positive = score(pro, _job(target, description))
    negative = score(pro, _job(distractor))
    assert positive >= MIN_RECOMMENDATION_SCORE
    assert negative < MIN_RECOMMENDATION_SCORE


def test_one_incidental_skill_in_an_unrelated_posting_is_not_a_recommendation():
    # Live review 2026-12-20: "AWS" in a product owner posting scored 74-94% for an AWS data engineer.
    pro = _pro(skills=["AWS"], primary_role=None, headline="AWS Data Engineer")
    owner = _job("Product Owner (SME – Software Product Management Lead)",
                 "Lead product strategy. Experience with cloud platforms such as AWS is a plus.")
    assert score(pro, owner) <= NO_EVIDENCE_CAP
    # The same single skill still counts when the title fits or names it.
    assert score(pro, _job("Senior Data Engineer", "Pipelines on AWS.")) >= 80
    assert score(pro, _job("AWS Specialist", "Run AWS accounts.")) >= 50


def test_several_skills_in_the_text_still_count_without_a_title_match():
    pro = _pro()
    job = _job("Analytics Platform Specialist", "Python, Spark and SQL on AWS with Airflow.")
    assert score(pro, job) >= 50


@pytest.mark.asyncio
async def test_recommendations_rescore_matches_older_than_the_rules_or_the_profile():
    from datetime import UTC, datetime, timedelta

    from conftest import TestingSessionLocal

    from app.domains.auth.models import User, UserRole
    from app.domains.engineers.models import EngineerProfile
    from app.domains.jobs.models import JobPost
    from app.domains.matching.models import JobMatch

    async with TestingSessionLocal() as db:
        user = User(id=uuid.uuid4(), auth_subject=str(uuid.uuid4()), email=f"s{uuid.uuid4().hex[:6]}@example.com",
                    full_name="Pro", role=UserRole.ENGINEER, is_active=True)
        db.add(user)
        await db.flush()
        pro = EngineerProfile(user_id=user.id, headline="AWS Data Engineer", skills=["AWS"])
        job = JobPost(title="Product Owner", slug=f"po-{uuid.uuid4().hex[:6]}", company_name="X", skills=[],
                      description="Product strategy. AWS is a plus.", source="greenhouse")
        db.add_all([pro, job])
        await db.flush()
        db.add(JobMatch(engineer_id=pro.id, job_id=job.id, overall_score=94, skill_score=100, experience_score=100,
                        role_score=60, reasoning="old", matching_skills=["AWS"], missing_skills=[],
                        updated_at=datetime(2026, 12, 12, tzinfo=UTC)))
        await db.commit()
        user_id = user.id

    async with TestingSessionLocal() as db:
        recs = await MatchingService(db).get_recommendations_for_engineer(user_id)
        assert all(r.job.title != "Product Owner" for r in recs)
        stored = (await db.scalars(select(JobMatch).where(JobMatch.engineer_id == pro.id))).one()
        assert stored.overall_score <= NO_EVIDENCE_CAP
        # A fresh match is not re-scored again on the next read.
        before = stored.updated_at
        await MatchingService(db).get_recommendations_for_engineer(user_id)
        await db.refresh(stored)
        assert stored.updated_at == before or abs(stored.updated_at - before) < timedelta(seconds=1)


def test_stored_acronym_skills_the_text_does_not_support_are_ignored():
    pro = _pro(skills=["AWS"], primary_role=None, headline="AWS Data Engineer")
    afterwork = _job("Säljare – Ingen erfarenhet krävs", "Våra AWs inkluderar padel.", skills=["AWS"])
    welding = _job("Materials Engineer, Welding", "ASTM E8, AWS D17.X, AWS C7.X", skills=["AWS"])
    assert MatchingService.score(pro, afterwork)["matching_skills"] == []
    assert MatchingService.score(pro, welding)["matching_skills"] == []
    assert score(pro, afterwork) <= NO_EVIDENCE_CAP
    # A skill the poster listed without repeating it in the text still counts.
    listed = _job("Cloud Data Engineer", "Join our platform team.", skills=["AWS"])
    assert MatchingService.score(pro, listed)["matching_skills"] == ["AWS"]


def test_one_shared_title_word_without_a_shared_skill_is_not_a_fit():
    pro = _pro(skills=["Python", "SQL", "AWS", "Spark"], primary_role="Data Engineer", headline="Data Engineer")
    assert score(pro, _job("Data Entry Specialist", "Type records into spreadsheets.")) < 50
    assert score(pro, _job("Data Analyst", "Analyse data with SQL and Python.")) >= 50
