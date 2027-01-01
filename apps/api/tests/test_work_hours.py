"""Visa and working-hours landing pages: filters, counts and the honesty rule."""

import json
from pathlib import Path
from unittest.mock import AsyncMock

import pytest
from httpx import AsyncClient
from test_seo_landing import _job

from app.domains.jobs.work_hours import HOURS, PAIRS, VISA_PATH, guessed_bands, inside, pair_path


@pytest.mark.parametrize(("hours", "country", "slug"), PAIRS)
def test_a_guessed_band_never_puts_a_country_on_those_hours(hours, country, slug):
    # Only hours the posting names can match: the fallback band of the country and of its
    # region both lie outside the window.
    assert not any(inside(band, hours) for band in guessed_bands(country))


def test_web_copy_lists_the_same_pairs():
    source = (Path(__file__).parents[2] / "web/src/lib/workHours.ts").read_text()
    block = source[source.index("HOURS_JSON = ") + len("HOURS_JSON = ") : source.index(" as const;")]
    web = json.loads(block)
    assert {k: tuple(v["window"]) for k, v in web["hours"].items()} == HOURS
    assert [(p["hours"], p["country"], p["slug"]) for p in web["pairs"]] == list(PAIRS)


async def _pair_jobs() -> None:
    # Matches: worldwide on CET, India on CET, APAC-wide on UTC+1..2.
    await _job(title="Hours A", region="worldwide", tz_min=1, tz_max=1)
    await _job(title="Hours B", country_code="IN", region="apac", tz_min=1, tz_max=1)
    await _job(title="Hours C", region="apac", tz_min=1, tz_max=2)
    # No match: India's own hours, Germany-only, Singapore-only, Americas-to-Europe span,
    # unknown hours, and an on-site job.
    await _job(title="Hours D", country_code="IN", region="apac", tz_min=5, tz_max=6)
    await _job(title="Hours E", country_code="DE", region="europe", tz_min=1, tz_max=1)
    await _job(title="Hours F", country_code="SG", region="apac", tz_min=1, tz_max=1)
    await _job(title="Hours G", region="worldwide", tz_min=-5, tz_max=1)
    await _job(title="Hours H", region="worldwide")
    await _job(title="Hours I", region="worldwide", tz_min=1, tz_max=1, is_remote=False, workplace_type="onsite")


async def test_european_hours_open_to_india(client: AsyncClient):
    await _pair_jobs()
    params = {"hours": "europe", "open_to": "in"}
    count = (await client.get("/api/v1/jobs/landing-count", params={**params, "remote": "true"})).json()
    assert count["total"] == 3
    stats = (await client.get("/api/v1/jobs/landing-stats", params={**params, "remote": "true"})).json()
    assert (stats["total"], stats["remote_total"]) == (3, 3)
    listed = await client.get("/api/v1/jobs", params={**params, "is_remote": "true", "limit": 50})
    assert sorted(j["title"] for j in listed.json()) == ["Hours A", "Hours B", "Hours C"]
    # Without remote=true the on-site job counts too: the page always asks for remote.
    everyone = (await client.get("/api/v1/jobs/landing-count", params=params)).json()
    assert everyone["total"] == 4


async def test_unknown_hours_are_refused(client: AsyncClient):
    result = await client.get("/api/v1/jobs/landing-count", params={"hours": "mars"})
    assert result.status_code == 422


async def test_visa_sponsorship_page_counts_only_remote_ads_that_mention_it(client: AsyncClient):
    await _job(title="Visa yes", visa_sponsorship=True)
    await _job(title="Visa no", visa_sponsorship=False)
    await _job(title="Visa unknown")
    await _job(title="Visa onsite", visa_sponsorship=True, is_remote=False, workplace_type="onsite")
    params = {"visa_sponsorship": "true", "remote": "true"}
    assert (await client.get("/api/v1/jobs/landing-count", params=params)).json()["total"] == 1
    stats = (await client.get("/api/v1/jobs/landing-stats", params=params)).json()
    assert stats["remote_total"] == 1


async def test_snapshot_counts_visa_and_hours_pages(client: AsyncClient, monkeypatch):
    from conftest import TestingSessionLocal

    from app.core.cache import RedisCache
    from app.domains.jobs.seo_snapshot import refresh

    await _pair_jobs()
    await _job(title="Visa yes", visa_sponsorship=True)
    write = AsyncMock()
    monkeypatch.setattr(RedisCache, "set_json", write)
    async with TestingSessionLocal() as db:
        await refresh(db)
    counts = write.call_args.args[1]["counts"]
    assert counts[VISA_PATH] == 1
    assert counts[pair_path("europe", "india")] == 3
    # Worldwide on CET also counts for Pakistan; APAC-wide counts for the Philippines.
    assert counts[pair_path("europe", "pakistan")] == 2
    assert counts[pair_path("europe", "philippines")] == 2
    assert counts[pair_path("north-america", "india")] == 0
