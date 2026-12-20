"""
Tests for Job domain and Aggregators.
"""

import uuid

import pytest
from httpx import AsyncClient

from app.domains.jobs.aggregators.remoteok import RemoteOKAggregator
from app.domains.jobs.models import JobPost


@pytest.mark.asyncio
async def test_list_jobs_empty(client: AsyncClient):
    response = await client.get("/api/v1/jobs")
    assert response.status_code == 200
    assert isinstance(response.json(), list)


@pytest.mark.asyncio
async def test_remoteok_aggregator_clean_text():
    agg = RemoteOKAggregator()
    clean = agg.clean_text("<p>Python <strong>Developer</strong> position</p>")
    assert clean == "Python Developer position"


@pytest.mark.asyncio
async def test_aggregator_extract_skills():
    agg = RemoteOKAggregator()
    skills = agg.extract_skills("We need a Senior Python and React engineer with FastAPI experience")
    assert "Python" in skills
    assert "React" in skills
    assert "FastAPI" in skills


def test_extract_skills_reads_acronyms_only_in_capitals():
    # Live review 2026-12-20: Swedish "AWs" (after-work events) and welding standards
    # ("AWS D17.1") were stored as the AWS skill.
    agg = RemoteOKAggregator()
    assert "AWS" not in agg.extract_skills("Våra AWs inkluderar allt ifrån padel till middagar.")
    assert "AWS" not in agg.extract_skills("Know ASTM E8 and AWS D17.1 welding codes.")
    assert "REST" not in agg.extract_skills("You will handle the rest of the process.")
    assert "Go" not in agg.extract_skills("Ready to go the extra mile.")
    assert {"AWS", "REST", "Go"} <= set(agg.extract_skills("Build REST services in Go on AWS."))


@pytest.mark.asyncio
async def test_job_search_applies_skills_salary_and_portable_keyword_filter(client: AsyncClient):
    from conftest import TestingSessionLocal

    async with TestingSessionLocal() as db:
        db.add_all(
            [
                JobPost(
                    id=uuid.uuid4(),
                    title="Senior Python Engineer",
                    slug="senior-python-engineer",
                    description="Build APIs with FastAPI",
                    company_name="Acme",
                    is_remote=True,
                    salary_min=120000,
                    salary_max=150000,
                    salary_period="year",
                    skills=["Python", "FastAPI"],
                ),
                JobPost(
                    id=uuid.uuid4(),
                    title="Frontend Engineer",
                    slug="frontend-engineer",
                    description="Build interfaces with React",
                    company_name="Beta",
                    is_remote=True,
                    salary_min=90000,
                    salary_max=110000,
                    salary_period="year",
                    skills=["React", "TypeScript"],
                ),
            ]
        )
        await db.commit()

    response = await client.get(
        "/api/v1/jobs",
        params=[("skills", "Python"), ("max_salary", "160000"), ("salary_currency", "USD"),
                ("salary_period", "year"), ("query", "FastAPI")],
    )

    assert response.status_code == 200
    jobs = response.json()
    assert len(jobs) == 1
    assert jobs[0]["title"] == "Senior Python Engineer"
