"""SEO landing pages, 410 availability and Indexing API prioritisation."""

import uuid
from datetime import UTC, datetime, timedelta

import pytest
from httpx import AsyncClient

from app.domains.jobs.repository import employer_slug, salary_summary


async def _job(**kw) -> uuid.UUID:
    from conftest import TestingSessionLocal

    from app.domains.jobs.models import JobPost

    fields = {
        "title": "Python dev",
        # Search syndication needs a real description (>= 40 characters).
        "description": "Build and maintain Python services for a remote product team.",
        "company_name": "Acme",
        "source": "ARBEITNOW",
        "last_seen_at": datetime.now(UTC),
        "is_remote": True,
    }
    fields.update(kw)
    async with TestingSessionLocal() as db:
        job = JobPost(slug=f"t-{uuid.uuid4().hex[:8]}", **fields)
        db.add(job)
        await db.commit()
        return job.id


def test_employer_slug_and_salary_summary():
    assert employer_slug("Acme, Inc.") == "acme-inc"
    assert salary_summary([]) is None
    rows = [(50_000, 100_000, "usd", "year"), (1_500, None, "USD", "year"), (10, 20, "EUR", "hour")]
    s = salary_summary(rows)
    assert s is not None
    assert s["currency"] == "USD"
    assert s["period"] == "year"
    assert s["count"] == 1
    assert s["low"] == 75_000
    assert s["high"] == 75_000


def test_employer_name_cleanup_aliases_and_registration_prefix():
    from app.domains.jobs.repository import _employer_display

    assert _employer_display("200510503Z Thermo Fisher Scientific Pte. Ltd.") == "Thermo Fisher Scientific Pte. Ltd."
    assert _employer_display("Veeva") == "Veeva Systems"
    assert _employer_display("Grafanalabs") == "Grafana Labs"


@pytest.mark.asyncio
async def test_landing_stats_and_employers(client: AsyncClient):
    for _ in range(5):
        await _job(salary_min=50_000, salary_max=80_000, currency="USD", salary_period="year")
    await _job(company_name="Beta Co")
    await _job(company_name="Acme", expired_at=datetime.now(UTC))
    r = await client.get("/api/v1/jobs/landing-stats?query=Python")
    assert r.status_code == 200
    body = r.json()
    assert body["total"] >= 2
    assert body["salary"]["currency"] == "USD"
    assert {c["name"] for c in body["top_companies"]} >= {"Acme", "Beta Co"}
    emps = (await client.get("/api/v1/jobs/employers")).json()
    assert any(e["slug"] == "beta-co" for e in emps)
    one = await client.get("/api/v1/jobs/employers/beta-co")
    assert one.status_code == 200
    assert one.json()["name"] == "Beta Co"
    assert (await client.get("/api/v1/jobs/employers/nobody-here")).status_code == 404
    listed = await client.get("/api/v1/jobs?employer=beta co")
    assert {j["company_name"] for j in listed.json()} == {"Beta Co"}


@pytest.mark.asyncio
async def test_devops_category_requires_title_match(client: AsyncClient):
    await _job(title="Partner Event Manager", company_name="CrowdStrike", description="Supports DevOps events")
    await _job(title="DevOps Engineer", company_name="Example", description="Builds infrastructure")
    response = await client.get("/api/v1/jobs", params={"query": "devops"})
    assert response.status_code == 200
    assert [job["title"] for job in response.json()] == ["DevOps Engineer"]


@pytest.mark.asyncio
async def test_availability_states(client: AsyncClient):
    now = datetime.now(UTC)
    live = await _job()
    recent = await _job(expired_at=now - timedelta(days=2))
    old = await _job(expired_at=now - timedelta(days=60))
    removed = await _job(is_deleted=True)
    ancient = await _job(posted_at=now - timedelta(days=200))

    async def state(i):
        return (await client.get(f"/api/v1/jobs/{i}/availability")).json()["state"]

    assert await state(live) == "live"
    assert await state(recent) == "expired"
    choices = await client.get(f"/api/v1/jobs/{recent}/alternatives")
    assert [row["id"] for row in choices.json()] == [str(live)]
    assert await state(old) == "gone"
    assert await state(removed) == "gone"
    assert await state(ancient) == "gone"
    assert (await client.get(f"/api/v1/jobs/{uuid.uuid4()}/availability")).status_code == 404


@pytest.mark.asyncio
async def test_indexable_newest_first_skips_noindex_sources():
    from conftest import TestingSessionLocal

    from app.domains.jobs.repository import JobRepository

    now = datetime.now(UTC)
    older = await _job(posted_at=now - timedelta(days=3))
    newer = await _job(posted_at=now - timedelta(hours=1))
    blocked = await _job(source="REMOTIVE")
    stale = await _job(posted_at=now - timedelta(days=120))
    thin = await _job(posted_at=now - timedelta(hours=2), description="Short.")
    unnamed = await _job(posted_at=now - timedelta(hours=2), company_name="  ")
    async with TestingSessionLocal() as db:
        repo = JobRepository(db)
        assert await repo.indexable_newest_first([older, blocked, newer, stale, thin, unnamed]) == [newer, older]
        assert await repo.syndicated([blocked, older]) == [older]


@pytest.mark.asyncio
async def test_location_aliases_match_list_count_and_landing_stats(client: AsyncClient):
    usa = await _job(location="Remote, USA")
    spelled = await _job(location="Remote, United States")
    await _job(location="Canada")
    await _job(location="USA", expired_at=datetime.now(UTC))
    await _job(location="United States", is_deleted=True)
    params = {"location": " USA |united states|u.s."}
    listed = await client.get("/api/v1/jobs", params=params)
    assert listed.status_code == 200
    assert {j["id"] for j in listed.json()} == {str(usa), str(spelled)}
    assert int(listed.headers["x-total-count"]) == 2
    stats = await client.get("/api/v1/jobs/landing-stats", params=params)
    assert stats.status_code == 200
    assert stats.json()["total"] == 2
    single = await client.get("/api/v1/jobs", params={"location": "Canada"})
    assert len(single.json()) == 1
    assert single.json()[0]["location"] == "Canada"


@pytest.mark.asyncio
async def test_location_alias_validation_and_wildcards(client: AsyncClient):
    await _job(location="USA")
    await _job(location="Canada")
    for endpoint in ("/api/v1/jobs", "/api/v1/jobs/landing-stats"):
        assert (await client.get(endpoint, params={"location": "x" * 121})).status_code == 422
    listed = await client.get("/api/v1/jobs", params={"location": "%USA_|"})
    assert listed.status_code == 200
    assert [j["location"] for j in listed.json()] == ["USA"]


def test_snapshot_percentiles_and_threshold():
    from app.domains.jobs.seo_snapshot import salary_groups
    from app.worker.celery_app import celery_app

    rows = [(10_000 + n, 10_002 + n, "usd", "year", "senior", "A") for n in range(1, 21)]
    assert not salary_groups(rows[:-1])
    groups = salary_groups(
        rows
        + [(10, None, "USD", "hour", "mid", "B")] * 20
        + [(25_000, None, "EUR", "year", "mid", "C")] * 19
    )
    assert len(groups) == 2
    hourly, yearly = groups
    assert hourly["period"] == "hour"
    assert hourly["median"] == 10
    assert [yearly[k] for k in ("p25", "median", "p75")] == [10_006.75, 10_011.5, 10_016.25]
    assert yearly["levels"][0]["median"] == 10_011.5
    assert yearly["employers"] == [{"name": "A", "count": 20, "median": 10_011.5}]
    entry = celery_app.conf.beat_schedule["landing-snapshot"]
    assert entry["task"] == "jobs.refresh_landing_snapshot"
    assert (entry["schedule"].hour, entry["schedule"].minute) == ({0, 6, 12, 18}, {10})


@pytest.mark.asyncio
async def test_cached_snapshot_and_employer_pages(client: AsyncClient, monkeypatch):
    from unittest.mock import AsyncMock

    from conftest import TestingSessionLocal

    from app.core.cache import RedisCache
    from app.domains.jobs.models import JobEmployerStat
    from app.domains.jobs.seo_snapshot import refresh

    await _job(title="Backend Python", location="Germany", is_remote=True)
    await _job(title="Backend Python", location="Germany", is_remote=True, is_active=False)
    pay = {"title": "Frontend", "salary_min": 3000, "salary_period": "month", "is_remote": True}
    for _ in range(20):
        await _job(**pay)
    await _job(**pay, posted_at=datetime.now(UTC) - timedelta(days=91))
    await _job(**pay, expired_at=datetime.now(UTC))
    await _job(**pay, workplace_type="onsite")
    await _job(title="Backend Python", location="Indiana", is_remote=True)
    await _job(title="Backend Python", location="UK", is_remote=True)
    write = AsyncMock()
    read = AsyncMock(return_value=None)
    monkeypatch.setattr(RedisCache, "set_json", write)
    monkeypatch.setattr(RedisCache, "get_json", read)
    url = "/api/v1/jobs/landing-snapshot"
    assert (await client.get(url)).status_code == 503
    write.assert_not_called()
    async with TestingSessionLocal() as db:
        await refresh(db)
        db.add_all(
            [
                JobEmployerStat(slug=k, name=k, job_count=n)
                for k, n in [("z", 3), ("a", 4), ("b", 2)]
            ]
        )
        await db.commit()
    key, read.return_value = write.call_args.args
    snapshot = (await client.get(url)).json()
    assert snapshot["salaries"]["frontend"][0]["count"] == 20
    assert len(snapshot["jobs"]["frontend"]) == 3
    assert snapshot["counts"]["/remote-jobs/backend/in/india"] == 0
    assert snapshot["counts"]["/remote-jobs/backend/in/uk"] == 1
    assert snapshot["jobs"]["frontend"][0]["title"] == "Frontend"
    counts = snapshot["counts"]
    read.assert_called_with(key)
    assert counts["/remote-jobs/backend/in/germany"] == 1
    # Germany, Indiana and UK are all active remote Backend Python postings.
    assert counts["/remote-jobs/backend/python"] == 3
    page = (await client.get("/api/v1/jobs/employer-sitemap?skip=1&limit=1")).json()
    assert page["total"] == 2
    assert page["entries"][0]["slug"] == "z"


def test_explorer_groups():
    from app.domains.jobs.seo_snapshot import explorer_groups

    row = (20, 40, "eur", "hour", "", "", "", "", "germany deutschland")
    data = explorer_groups(
        "qa",
        [row] * 5 + [(*row[:8], "india")] * 4 + [(20, 40, "usd", *row[3:])],
        {"germany": ["germany", "deutschland"], "india": ["india"]},
    )
    assert data["qa/germany"] == [{"currency": "EUR", "period": "hour", "count": 5, "median": 30}]
    assert data["qa"][0]["count"] == 9
    assert "qa/india" not in data


@pytest.mark.asyncio
async def test_public_pay_requires_five_valid_quotes_per_band(client: AsyncClient):
    base = {"title": "Reviewer", "salary_period": "hour", "currency": "EUR", "seniority": "senior"}
    for low, high in [(25, 30)] * 4 + [(80, 10), (-5, 25)]:
        await _job(**base, salary_min=low, salary_max=high)
    path = "/api/v1/jobs/landing-stats?query=Reviewer"
    thin = (await client.get(path)).json()
    assert thin["salary"] is None
    assert thin["salary_by_seniority"] == []
    await _job(**base, salary_min=50)
    await _job(**{**base, "seniority": "mid"}, salary_min=60)
    ready = (await client.get(path)).json()
    assert ready["salary"]["count"] == 6
    assert [b["count"] for b in ready["salary_by_seniority"]] == [5]


def test_pay_median_and_comparable_units():
    from app.domains.jobs.seo_snapshot import explorer_groups

    rows = [(n, None, "EUR", "day" if n % 2 else "daily") for n in range(101, 107)]
    summary = salary_summary(rows)
    assert summary
    assert summary["median"] == 103.5
    samples = [(*r, "", "", "", "", "") for r in rows]
    samples += [(900, None, "EUR", "week", "", "", "", "", "")] * 4
    assert explorer_groups("qa", samples, {})["qa"] == [
        {"currency": "EUR", "period": "day", "count": 6, "median": 103.5}
    ]


@pytest.mark.parametrize("kind", ["count", "stats"])
def test_landing_cache_keys_preserve_filter_boundaries(kind):
    from app.domains.jobs.router import _landing_key

    assert _landing_key(kind, None, None, "usa|uk", "inc") != _landing_key(
        kind, None, None, "usa", "uk|inc"
    )
    assert _landing_key(kind, None, None, None, None) != _landing_key(kind, "None", None, None, None)


@pytest.mark.asyncio
async def test_catalogue_place_boundaries_match_list_counts_and_pay(client: AsyncClient):
    from app.domains.jobs.landing_places import PLACES
    from app.domains.jobs.seo_snapshot import explorer_groups

    locations = ["UK", "Kyiv, Ukraine", "India", "Indiana", "United States", "U.S.", "Jerusalem"]
    for location in locations:
        await _job(location=location, is_remote=True)
    rows = [(30, 50, "USD", "hour", "", "", "", "", loc.lower()) for loc in locations] * 5
    pay = explorer_groups("qa", rows, PLACES)
    for country, expected in (("india", 1), ("uk", 1), ("usa", 2)):
        params = {"location": "|".join(PLACES[country])}
        assert len((await client.get("/api/v1/jobs", params=params)).json()) == expected
        for endpoint in ("landing-count", "landing-stats"):
            result = await client.get(f"/api/v1/jobs/{endpoint}", params=params)
            assert result.json()["total"] == expected
        assert pay[f"qa/{country}"][0]["count"] == expected * 5
    partial = await client.get("/api/v1/jobs", params={"location": "ind"})
    assert len(partial.json()) == 2


@pytest.mark.asyncio
async def test_training_groups_only_count_live_roles(client: AsyncClient):
    for title in ("Annotation specialist", "Transcription editor", "Language Lead", "Localisation tester"):
        await _job(title=title, language="de", country_code="DE", is_remote=False)
    await _job(title="Transcription", expired_at=datetime.now(UTC))
    await _job(title="Designer")
    groups = (await client.get("/api/v1/jobs/training-groups")).json()
    assert groups == [{"language": "de", "country": "DE", "count": 4}]
    assert len((await client.get("/api/v1/jobs?training=true")).json()) == 4


@pytest.mark.asyncio
async def test_public_totals_include_unknown_work_style(client: AsyncClient):
    await _job(is_remote=None, title="Translator")
    await _job(is_remote=False, title="Translator")
    for endpoint in ("landing-count", "landing-stats"):
        result = await client.get(f"/api/v1/jobs/{endpoint}?query=Translator")
        assert result.json()["total"] == 2


async def test_landing_stats_say_how_many_jobs_are_remote(client):
    await _job(title="Zither teacher", is_remote=True)
    await _job(title="Zither teacher", is_remote=False)
    stats = (await client.get("/api/v1/jobs/landing-stats", params={"query": "zither"})).json()
    assert (stats["total"], stats["remote_total"], stats["remote_total_capped"]) == (2, 1, False)
