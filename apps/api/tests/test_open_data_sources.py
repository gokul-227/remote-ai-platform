"""National open-data job files: the Czech Labour Office (UPCR) daily file.
Recorded fixture only (tests/fixtures/jobs/upcr_volna_mista.json, contact fields
removed); no network."""

import gzip
from datetime import datetime
from pathlib import Path

import httpx
import pytest

import app.domains.jobs.aggregators.open_data as od
from app.core.config import settings
from app.domains.jobs.aggregators import robots
from app.domains.jobs.aggregators.base import SourceDisabledError, SourceFetchError, canonical_url
from app.domains.jobs.aggregators.open_data import (
    CzechLabourOfficeAggregator,
    JsonArrayReader,
    scrub_contacts,
)
from app.domains.jobs.service import AGGREGATORS, prepare_for_storage
from app.domains.tasks.service import SOURCE_DEFAULT_CRON

FIX = Path(__file__).parent / "fixtures" / "jobs" / "upcr_volna_mista.json"
ETAG = '"day-1"'


@pytest.fixture
def upcr(monkeypatch):
    """Serve the fixture gzip with an ETag; 304 when If-None-Match matches."""
    state = {"etag": ETAG, "body": gzip.compress(FIX.read_bytes()), "status": 200}
    seen: list[httpx.Request] = []

    def handler(request: httpx.Request) -> httpx.Response:
        seen.append(request)
        if request.url.path == "/robots.txt":
            return httpx.Response(200, text="User-Agent: *\nDisallow:")
        if state["status"] != 200:
            return httpx.Response(state["status"])
        if request.headers.get("if-none-match") == state["etag"]:
            return httpx.Response(304)
        return httpx.Response(
            200,
            # A real stream, as the server sends it (content= would be pre-read).
            stream=httpx.ByteStream(state["body"]),
            headers={"etag": state["etag"], "content-type": "application/x-gzip"},
        )

    real = httpx.AsyncClient
    monkeypatch.setattr(
        od.httpx, "AsyncClient", lambda **kw: real(transport=httpx.MockTransport(handler), **kw)
    )
    robots.clear_cache()
    return state, seen


def test_registered_with_schedule():
    assert "UPCR" in {a.source_name for a in AGGREGATORS}
    assert SOURCE_DEFAULT_CRON["UPCR"] == "20 */2 * * *"


@pytest.mark.asyncio
async def test_maps_vacancies_and_skips_anonymous(upcr):
    jobs = await CzechLabourOfficeAggregator().fetch_jobs(limit=100)
    # Five records; the anonymous one (no employer, no public page) is skipped.
    assert len(jobs) == 4
    first = jobs[0]
    assert first.source == "UPCR"
    assert first.company_name == "Sportovní a kolejní areál PVS s.r.o."
    assert first.location == "Praha, Czech Republic"
    assert first.country_code == "CZ"
    assert first.currency == "CZK" and first.salary_period == "month"
    assert first.salary_min and first.salary_max
    assert first.external_url == "https://up.gov.cz/volna-mista-v-cr#/volna-mista-detail/67217000"
    assert first.is_remote is False or first.is_remote is None
    assert "Source: MPSV / Úřad práce ČR" in first.description


@pytest.mark.asyncio
async def test_contact_people_never_stored(upcr):
    jobs = await CzechLabourOfficeAggregator().fetch_jobs(limit=100)
    text = jobs[0].description
    assert "Práce na plný úvazek ve skladu." in text and "Nástup ihned." in text
    for personal in ("Novák", "example.com", "@", "777"):
        assert personal not in text


def test_scrub_contacts():
    text = "Náplň práce: sklad.\nInfo: p. Dvořák, 603 111 222\nZaslat na hr@firma.cz\nNástup ihned."
    assert scrub_contacts(text) == "Náplň práce: sklad.\nNástup ihned."
    assert scrub_contacts("Plat 24 900 Kč") == "Plat 24 900 Kč"


@pytest.mark.asyncio
async def test_remote_only_when_the_posting_says_fully_remote(upcr):
    jobs = {j.title: j for j in await CzechLabourOfficeAggregator().fetch_jobs(limit=100)}
    call = jobs["Operátor / operátorka call centra (z domova)"]
    assert call.is_remote is True and call.workplace_type == "remote"
    fitters = next(j for j in jobs.values() if j.company_name == "MPO montage s.r.o.")
    # Work at changing places across the country is not remote work.
    assert fitters.location == "Various locations, Czech Republic"
    assert not fitters.is_remote
    hybrid = next(j for j in jobs.values() if j.company_name == "Scenario s.r.o.")
    assert hybrid.workplace_type == "hybrid" and not hybrid.is_remote
    assert hybrid.job_type == "part-time"
    assert hybrid.salary_period == "hour" and hybrid.salary_min == 250


@pytest.mark.asyncio
async def test_full_read_completes_a_sweep_then_304(upcr):
    _, seen = upcr
    agg = CzechLabourOfficeAggregator()
    await agg.fetch_jobs(limit=100)
    assert agg.next_cursor == {"done_etag": ETAG}
    assert isinstance(agg.sweep_started, datetime)
    again = CzechLabourOfficeAggregator()
    again.cursor = agg.next_cursor
    assert await again.fetch_jobs(limit=100) == []
    assert seen[-1].headers["if-none-match"] == ETAG
    assert again.sweep_started is None  # nothing read: nothing may expire
    assert again.next_cursor == {"done_etag": ETAG}


@pytest.mark.asyncio
async def test_cap_checkpoints_and_resumes_in_the_same_file(upcr, monkeypatch):
    monkeypatch.setattr(settings, "UPCR_MAX_JOBS_PER_RUN", 2)
    a = CzechLabourOfficeAggregator()
    part1 = await a.fetch_jobs(limit=100)
    assert len(part1) == 2
    assert a.next_cursor["etag"] == ETAG and a.next_cursor["skip"] == 2
    assert a.sweep_started is None
    b = CzechLabourOfficeAggregator()
    b.cursor = a.next_cursor
    part2 = await b.fetch_jobs(limit=100)
    # Record 3 is anonymous (skipped), so the cap of 2 reaches the end of the file.
    assert [j.external_id for j in part2] == [
        "upcr_67216806",
        f"upcr_{(await _last_id())}",
    ]
    assert b.next_cursor == {"done_etag": ETAG}
    assert b.sweep_started is not None
    assert b.sweep_started.isoformat() == a.next_cursor["sweep_started"]


async def _last_id() -> int:
    import json

    return json.loads(FIX.read_text())["polozky"][-1]["portalId"]


@pytest.mark.asyncio
async def test_new_daily_file_restarts_from_the_top(upcr, monkeypatch):
    state, _ = upcr
    monkeypatch.setattr(settings, "UPCR_MAX_JOBS_PER_RUN", 2)
    a = CzechLabourOfficeAggregator()
    await a.fetch_jobs(limit=100)
    state["etag"] = '"day-2"'
    b = CzechLabourOfficeAggregator()
    b.cursor = a.next_cursor
    jobs = await b.fetch_jobs(limit=100)
    assert jobs[0].external_id == "upcr_67217000"
    assert b.next_cursor["etag"] == '"day-2"' and b.next_cursor["skip"] == 2


@pytest.mark.asyncio
async def test_off_switch_and_failures(upcr, monkeypatch):
    state, _ = upcr
    monkeypatch.setattr(settings, "UPCR_ENABLED", False)
    with pytest.raises(SourceDisabledError):
        await CzechLabourOfficeAggregator().fetch_jobs()
    monkeypatch.setattr(settings, "UPCR_ENABLED", True)
    state["status"] = 503
    with pytest.raises(SourceFetchError):
        await CzechLabourOfficeAggregator().fetch_jobs()
    state["status"] = 200
    state["body"] = gzip.compress(FIX.read_bytes()[:3000])
    with pytest.raises(SourceFetchError):
        await CzechLabourOfficeAggregator().fetch_jobs()


def test_json_array_reader_streams_small_chunks():
    body = '{"polozky": [{"a": 1}, {"a": "x]}"}\n, {"a": 3}]}'
    reader = JsonArrayReader("polozky")
    got = []
    for i in range(0, len(body), 3):
        got += reader.feed(body[i : i + 3])
    reader.close()
    assert got == [{"a": 1}, {"a": "x]}"}, {"a": 3}]
    with pytest.raises(SourceFetchError):
        JsonArrayReader("polozky").close()


@pytest.mark.asyncio
async def test_storage_keeps_the_portal_route(upcr):
    jobs = prepare_for_storage(await CzechLabourOfficeAggregator().fetch_jobs(limit=100))
    assert jobs[0].external_url.endswith("#/volna-mista-detail/67217000")
    assert canonical_url("https://x.org/a/?utm_source=z#section") == "https://x.org/a"


@pytest.mark.asyncio
async def test_import_saves_vacancies_with_portal_links(db, upcr):
    from sqlalchemy import select

    from app.domains.jobs.models import JobPost
    from app.domains.jobs.repository import JobRepository
    from app.domains.jobs.service import JobService

    service = JobService(JobRepository(db))
    stats = await service.sync_all_job_sources(source_name="UPCR", run_maintenance=False)
    assert stats["UPCR"] == 4
    rows = (await db.scalars(select(JobPost).where(JobPost.source == "UPCR"))).all()
    assert {r.external_url for r in rows} >= {
        "https://up.gov.cz/volna-mista-v-cr#/volna-mista-detail/67217000"
    }
    assert service.next_cursors["UPCR"] == {"done_etag": ETAG}
