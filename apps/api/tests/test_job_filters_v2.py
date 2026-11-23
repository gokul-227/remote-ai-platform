"""Job search filters v2 (LinkedIn-style set): date aliases, city, title, yearly
pay, benefits, easy apply, under-10 applicants, in-your-network, derived-field
marking, and facet counts that use exactly the result scope (audit J1).
SQLite; the PostgreSQL plans are in test_postgres_job_filters.py."""

import uuid
from datetime import UTC, datetime, timedelta

import pytest
from httpx import AsyncClient

from app.domains.jobs import derive as d
from app.domains.jobs.schemas import JobPostCreate
from app.domains.jobs.service import prepare_for_storage

# ── derivation ──────────────────────────────────────────────────────────────


def test_benefits_classifier_is_conservative():
    text = (
        "We offer health insurance, dental insurance, a 401(k) match, stock options, "
        "25 days paid vacation, a learning budget and a 4-day week."
    )
    assert d.benefits(text) == [
        "health_insurance", "dental", "retirement", "equity", "paid_time_off",
        "learning_budget", "four_day_week",
    ]  # fmt: skip
    assert d.benefits("Great perks and an amazing culture!") == []


@pytest.mark.parametrize(
    ("amount", "period", "expected"),
    [(50, "hour", 104000), (5000, "month", 60000), (90000, "year", 90000), (1, "year", None),
     (100, "project", None), (None, "year", None)],
)  # fmt: skip
def test_yearly(amount, period, expected):
    assert d.yearly(amount, period) == expected


@pytest.mark.parametrize(
    ("location", "country", "expected"),
    [("Berlin, Germany", "DE", "Berlin"), ("Berlin", "DE", "Berlin"), ("Remote, Germany", "DE", None),
     ("Germany", "DE", None), ("Berlin; Paris", None, None), ("Springfield, IL", "US", "Springfield")],
)  # fmt: skip
def test_city_from_location(location, country, expected):
    assert d.city_from_location(location, country) == expected


def test_prepare_marks_derived_fields_and_annualises_pay():
    job = JobPostCreate(
        title="Senior Python Engineer",
        description="Health insurance and stock options. We will sponsor visas.",
        company_name="Acme",
        location="Berlin, Germany",
        salary_min=40,
        salary_max=60,
        salary_period="hour",
        currency="EUR",
        source="X",
        external_id="x_1",
        country_code="DE",  # stated by the source
    )
    out = prepare_for_storage([job])[0]
    assert (out.salary_min_yearly, out.salary_max_yearly) == (83200, 124800)
    assert out.city == "Berlin"
    assert out.benefits == ["health_insurance", "equity"]
    assert "country_code" not in out.derived_fields
    assert {"city", "benefits", "seniority", "visa_sponsorship"} <= set(out.derived_fields)


# ── API ─────────────────────────────────────────────────────────────────────


async def _seed() -> dict[str, uuid.UUID]:
    from conftest import TestingSessionLocal

    from app.domains.jobs.models import JobPost

    now = datetime.now(UTC)
    rows = {
        "py": dict(title="Senior Python Engineer", company_name="Acme", workplace_type="remote",  # noqa: C408
                   city="Berlin", country_code="DE", salary_min=90000, salary_max=120000,
                   salary_period="year", currency="EUR", salary_min_yearly=90000,
                   salary_max_yearly=120000, benefits=["health_insurance", "equity"],
                   source="DIRECT", applicant_count=3, posted_at=now - timedelta(hours=2)),
        "flag": dict(title="Support Agent", company_name="Delta", workplace_type=None,  # noqa: C408
                     is_remote=True, source="REMOTEOK", applicant_count=50,
                     posted_at=now - timedelta(days=3)),
        "onsite": dict(title="Python Data Analyst", company_name="Gamma", workplace_type="onsite",  # noqa: C408
                       is_remote=False, city="London", country_code="GB", salary_min=50,
                       salary_max=70, salary_period="hour", currency="USD",
                       salary_min_yearly=104000, salary_max_yearly=145600,
                       benefits=["dental"], source="ARBEITNOW", posted_at=now - timedelta(days=20)),
        "old": dict(title="Hybrid Designer", company_name="Beta", workplace_type="hybrid",  # noqa: C408
                    is_remote=False, source="DIRECT", applicant_count=12,
                    posted_at=now - timedelta(days=45)),
    }  # fmt: skip
    ids: dict[str, uuid.UUID] = {}
    async with TestingSessionLocal() as db:
        for key, r in rows.items():
            job = JobPost(slug=f"{key}-{uuid.uuid4().hex[:6]}", description="d", skills=[], **r)
            db.add(job)
            await db.flush()
            ids[key] = job.id
        await db.commit()
    return ids


EVERY = [("workplace", w) for w in ("remote", "hybrid", "onsite")]


async def _titles(client: AsyncClient, params) -> list[str]:
    res = await client.get("/api/v1/jobs", params=params)
    assert res.status_code == 200, res.text
    return sorted(j["title"] for j in res.json())


@pytest.mark.asyncio
async def test_new_filters(client: AsyncClient):
    await _seed()
    py, flag, onsite, old = (
        "Senior Python Engineer", "Support Agent", "Python Data Analyst", "Hybrid Designer"
    )  # fmt: skip
    assert await _titles(client, EVERY + [("posted_within", "week")]) == sorted([py, flag])
    assert await _titles(client, EVERY + [("posted_within", "month")]) == sorted([py, flag, onsite])
    assert await _titles(client, EVERY + [("posted_within", "any")]) == sorted([py, flag, onsite, old])
    assert await _titles(client, EVERY + [("city", "berlin"), ("city", "London")]) == sorted([py, onsite])
    assert await _titles(client, EVERY + [("title", "python")]) == sorted([py, onsite])
    assert await _titles(
        client, EVERY + [("min_salary_yearly", "100000"), ("salary_currency", "USD")]
    ) == [onsite]
    assert await _titles(
        client, EVERY + [("min_salary_yearly", "100000"), ("salary_currency", "EUR")]
    ) == [py]
    assert await _titles(client, EVERY + [("benefits", "equity")]) == [py]
    assert await _titles(client, EVERY + [("easy_apply", "true")]) == sorted([py, old])
    assert await _titles(client, EVERY + [("few_applicants", "true")]) == sorted([py, onsite])
    # Responses carry the new fields.
    res = await client.get("/api/v1/jobs", params=EVERY + [("city", "Berlin")])
    job = res.json()[0]
    assert job["salary_max_yearly"] == 120000
    assert job["benefits"] == ["health_insurance", "equity"]
    assert job["applicant_count"] == 3


@pytest.mark.asyncio
async def test_new_filter_validation(client: AsyncClient):
    for params in ({"benefits": "free-lunch"}, {"near_lat": "52"}, {"radius_km": "10"},
                   {"posted_within": "fortnight"}):  # fmt: skip
        assert (await client.get("/api/v1/jobs", params=params)).status_code == 422, params
    # in_network needs a signed-in member.
    assert (await client.get("/api/v1/jobs", params={"in_network": "true"})).status_code == 401


@pytest.mark.asyncio
async def test_facet_counts_match_result_counts(client: AsyncClient):
    """Audit J1: every facet value's count equals the total of the same search
    with that value selected (only the facet's own dimension is left out)."""
    await _seed()
    for base in ([], [("posted_within", "month")], [("city", "Berlin")]):
        res = await client.get("/api/v1/jobs/facets", params=base)
        assert res.status_code == 200, res.text
        body = res.json()
        listed = await client.get("/api/v1/jobs", params=base)
        assert body["total"] == int(listed.headers["x-total-count"])
        for value in body["facets"]["workplace"]:
            picked = await client.get(
                "/api/v1/jobs", params=[p for p in base if p[0] != "workplace"] + [("workplace", value["value"])]
            )
            assert int(picked.headers["x-total-count"]) == value["count"], (base, value)
    # The default (remote-only) search counts the row flagged only is_remote as remote.
    body = (await client.get("/api/v1/jobs/facets")).json()
    remote = next(f["count"] for f in body["facets"]["workplace"] if f["value"] == "remote")
    assert remote == body["total"] == 2


@pytest.mark.asyncio
async def test_new_facets(client: AsyncClient):
    await _seed()
    body = (
        await client.get("/api/v1/jobs/facets", params=EVERY + [("salary_currency", "USD")])
    ).json()
    facets = body["facets"]
    assert {"value": "Berlin", "count": 1} in facets["city"]
    assert facets["easy_apply"] == [{"value": True, "count": 2}]
    assert facets["few_applicants"] == [{"value": True, "count": 2}]
    yearly = {f["value"]: f["count"] for f in facets["salary_yearly"]}
    assert yearly["USD 100k+"] == 1
    assert yearly["USD 150k+"] == 0
    assert {"value": "dental", "count": 1} in facets["benefits"]
    assert "in_network" not in facets  # only for a signed-in in_network search


@pytest.mark.asyncio
async def test_in_network_filter(client: AsyncClient):
    from conftest import TestingSessionLocal
    from sqlalchemy import select, update

    from app.domains.auth.models import User
    from app.domains.companies.models import CompanyProfile
    from app.domains.jobs.models import JobPost
    from app.domains.network.models import Connection

    ids = await _seed()

    async def signup(email: str) -> dict[str, str]:
        res = await client.post(
            "/api/v1/auth/register",
            json={"email": email, "password": "x", "full_name": "P", "role": "ENGINEER"},
        )
        assert res.status_code == 200, res.text
        return {"Authorization": f"Bearer {res.json()['access_token']}"}

    me = await signup(f"me-{uuid.uuid4().hex[:6]}@example.com")
    friend_email = f"friend-{uuid.uuid4().hex[:6]}@example.com"
    await signup(friend_email)
    async with TestingSessionLocal() as db:
        users = {u.email: u for u in (await db.scalars(select(User))).all()}
        friend = users[friend_email]
        mine = next(u for e, u in users.items() if e.startswith("me-"))
        company = CompanyProfile(user_id=friend.id, name="Gamma")
        db.add(company)
        await db.flush()
        await db.execute(update(JobPost).where(JobPost.id == ids["onsite"]).values(company_id=company.id))
        db.add(Connection(sender_id=mine.id, receiver_id=friend.id, status="ACCEPTED"))
        await db.commit()
    res = await client.get("/api/v1/jobs", params=EVERY + [("in_network", "true")], headers=me)
    assert res.status_code == 200, res.text
    assert [j["title"] for j in res.json()] == ["Python Data Analyst"]
    facets = (
        await client.get("/api/v1/jobs/facets", params=EVERY + [("in_network", "true")], headers=me)
    ).json()["facets"]
    assert facets["in_network"] == [{"value": True, "count": 1}]
