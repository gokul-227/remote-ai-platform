"""Job data quality (go-live finding O): text repair and no invented fields."""

import pytest

from app.domains.jobs.aggregators.base import BaseAggregator as B


@pytest.mark.parametrize(
    ("raw", "clean"),
    [
        ("MecÃ¡nico Automotriz", "Mecánico Automotriz"),
        ("Softwareentwickler (m/w/d) â€“ München", "Softwareentwickler (m/w/d) – München"),
        ("It&#39;s <b>great</b>", "It's great"),
        ("Café déjà vu", "Café déjà vu"),
        # Rows already damaged by the old NFKC pass ("ó" -> "Ã3").
        ("MecÃ¡nico DiagnÃ3stico", "Mecánico Diagnóstico"),
        ("Area 51 × 10³ units", "Area 51 × 10³ units"),
    ],
)
def test_clean_text_repairs_mojibake_without_corrupting_valid_text(raw, clean):
    assert B.clean_text(raw) == clean


@pytest.mark.parametrize(
    ("raw", "expected"),
    [("full_time", "full-time"), ("Full Time", "full-time"), ("part-time", "part-time"),
     ("Contract", "contract"), ("freelance", "freelance"), (None, "unspecified"), ("berufserfahren", "unspecified")],
)
def test_job_types_are_normalized_not_guessed(raw, expected):
    assert B.normalize_job_type(raw) == expected


def test_new_jobs_default_to_unknown_type_and_level():
    from app.domains.jobs.schemas import JobPostCreate

    job = JobPostCreate(title="Translator", description="Translate documents", company_name="Co")
    assert job.job_type == "unspecified"
    assert job.experience_level is None
    assert job.salary_period is None


@pytest.mark.asyncio
async def test_direct_job_keeps_its_salary_period(client):
    reg = await client.post("/api/v1/auth/register", json={"email": "period-co@example.com", "full_name": "Co", "role": "COMPANY"})
    headers = {"Authorization": f"Bearer {reg.json()['access_token']}"}
    await client.post("/api/v1/companies/me", headers=headers, json={"name": "Period Co"})
    resp = await client.post("/api/v1/jobs", headers=headers, json={
        "title": "Copywriter", "description": "Write copy", "salary_min": 40, "salary_max": 40,
        "salary_period": "hour", "currency": "EUR"})
    assert resp.status_code == 201, resp.text
    assert resp.json()["salary_period"] == "hour"


@pytest.mark.asyncio
async def test_job_form_posts_on_site_and_yearly_pay_as_given(client):
    """The job form (flows.md broken #1, #3): workplace, place, period and currency are kept."""
    reg = await client.post("/api/v1/auth/register", json={"email": "onsite-co@example.com", "full_name": "Sam", "role": "COMPANY"})
    headers = {"Authorization": f"Bearer {reg.json()['access_token']}"}
    await client.post("/api/v1/companies/me", headers=headers, json={"name": "Sam"})
    resp = await client.post("/api/v1/jobs", headers=headers, json={
        "title": "Shop assistant", "description": "Help customers in store", "is_remote": False,
        "workplace_type": "onsite", "location": "Lisbon, Portugal", "salary_min": 32000,
        "salary_max": 32000, "salary_period": "year", "currency": "EUR"})
    assert resp.status_code == 201, resp.text
    job = resp.json()
    assert (job["workplace_type"], job["is_remote"], job["location"]) == ("onsite", False, "Lisbon, Portugal")
    assert (job["salary_period"], job["currency"]) == ("year", "EUR")
    listed = (await client.get("/api/v1/jobs", params={"query": "Shop assistant"})).json()
    assert [j["id"] for j in listed] == [job["id"]]


@pytest.mark.asyncio
async def test_refresh_replaces_the_whole_salary_quote(client):
    from conftest import TestingSessionLocal

    from app.domains.jobs.repository import JobRepository
    from app.domains.jobs.schemas import JobPostCreate

    async with TestingSessionLocal() as db:
        repo = JobRepository(db)
        job = JobPostCreate(
            title="Writer", description="Copy", company_name="Co", external_id="pay1",
            salary_min=30, salary_max=50, currency="USD", salary_period="hour",
        )
        await repo.upsert_external_job(job)
        job.currency = "EUR"
        current, created = await repo.upsert_external_job(job)
        assert not created
        assert current.currency == "EUR"
        job.salary_max = None
        job.salary_min = 4000
        job.salary_period = "month"
        current, _ = await repo.upsert_external_job(job)
        assert (current.salary_min, current.salary_max, current.salary_period) == (4000, None, "month")
        job.salary_min = job.salary_period = None
        current, _ = await repo.upsert_external_job(job)
        assert current.salary_min is None
        assert current.salary_period is None


@pytest.mark.parametrize("currency", [None, "", "USD/year"])
def test_missing_currency_never_labeled_as_dollars(currency):
    from app.domains.jobs.aggregators.public_boards import HimalayasAggregator

    job = HimalayasAggregator()._job(
        ext_id="1", title="Writer", company="Co", description="Writer", location="Remote",
        url="https://example.org/job", salary=(100, 200, currency), period="hour",
    )
    assert job is not None
    assert (job.salary_min, job.salary_max, job.salary_period) == (None, None, None)


def test_job_response_accepts_one_character_titles():
    from app.domains.jobs.schemas import JobPostResponse

    assert JobPostResponse.model_fields["title"].metadata == [] or all(
        getattr(m, "min_length", None) in (None, 0, 1) for m in JobPostResponse.model_fields["title"].metadata
    )
