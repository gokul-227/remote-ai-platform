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
    assert first.currency == "CZK"
    assert first.salary_period == "month"
    assert first.salary_min
    assert first.salary_max
    assert first.external_url == "https://up.gov.cz/volna-mista-v-cr#/volna-mista-detail/67217000"
    assert first.is_remote is False or first.is_remote is None
    assert "Source: MPSV / Úřad práce ČR" in first.description


@pytest.mark.asyncio
async def test_contact_people_never_stored(upcr):
    jobs = await CzechLabourOfficeAggregator().fetch_jobs(limit=100)
    text = jobs[0].description
    assert "Práce na plný úvazek ve skladu." in text
    assert "Nástup ihned." in text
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
    assert call.is_remote is True
    assert call.workplace_type == "remote"
    fitters = next(j for j in jobs.values() if j.company_name == "MPO montage s.r.o.")
    # Work at changing places across the country is not remote work.
    assert fitters.location == "Various locations, Czech Republic"
    assert not fitters.is_remote
    hybrid = next(j for j in jobs.values() if j.company_name == "Scenario s.r.o.")
    assert hybrid.workplace_type == "hybrid"
    assert not hybrid.is_remote
    assert hybrid.job_type == "part-time"
    assert hybrid.salary_period == "hour"
    assert hybrid.salary_min == 250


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
    assert a.next_cursor["etag"] == ETAG
    assert a.next_cursor["skip"] == 2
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
    assert b.next_cursor["etag"] == '"day-2"'
    assert b.next_cursor["skip"] == 2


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


# ── Taiwan Jobs (TAIWANJOBS) ─────────────────────────────────────────────────

TW_FIX = Path(__file__).parent / "fixtures" / "jobs" / "taiwanjobs_100.xml"


@pytest.fixture
def tw(monkeypatch):
    state = {"status": 200}
    seen: list[httpx.Request] = []

    def handler(request: httpx.Request) -> httpx.Response:
        seen.append(request)
        if request.url.path == "/robots.txt":
            return httpx.Response(404)
        if state["status"] != 200 and request.url.params.get("zipno") == "103":
            return httpx.Response(state["status"])
        return httpx.Response(200, content=TW_FIX.read_bytes(), headers={"content-type": "text/xml"})

    real = httpx.AsyncClient
    monkeypatch.setattr(
        od.httpx, "AsyncClient", lambda **kw: real(transport=httpx.MockTransport(handler), **kw)
    )
    monkeypatch.setattr(settings, "TAIWANJOBS_REQUEST_INTERVAL_SECONDS", 0)
    monkeypatch.setattr("app.domains.jobs.aggregators.base._sleep", _no_sleep)
    robots.clear_cache()
    return state, seen


async def _no_sleep(_s: float) -> None:
    return None


def test_taiwan_registered():
    assert "TAIWANJOBS" in {a.source_name for a in AGGREGATORS}
    assert len(od.TW_POSTCODES) == 368
    assert od.TW_POSTCODES[0] == "100"


@pytest.mark.asyncio
async def test_taiwan_maps_a_postcode_and_skips_closed_or_unlinked(tw):
    agg = od.TaiwanJobsAggregator()
    agg.cursor = {"queue": ["100"], "sweep_started": "2027-01-01T00:00:00+00:00"}
    jobs = await agg.fetch_jobs(limit=100)
    assert [j.external_id for j in jobs] == [
        "taiwanjobs_14890113",
        "taiwanjobs_900001",
        "taiwanjobs_900002",
    ]
    first = jobs[0]
    assert first.company_name == "有限責任高雄市退伍老兵勞務勞動合作社"
    assert first.location == "台北市中正區, Taiwan"
    assert first.country_code == "TW"
    assert first.currency == "TWD"
    assert first.salary_period == "month"
    assert first.salary_min == 34000
    assert first.job_type == "full-time"
    assert first.external_url.endswith("HIRE_ID=14890113")
    assert "王先生" not in first.description
    assert "0912" not in first.description
    assert "行政文書處理。" in first.description
    assert "Taiwan Jobs (open data)" in first.description
    remote, hybrid = jobs[1], jobs[2]
    assert remote.is_remote is True
    assert remote.workplace_type == "remote"
    assert remote.job_type == "part-time"
    assert remote.salary_period == "hour"
    assert remote.salary_max is None
    assert hybrid.workplace_type == "hybrid"
    assert not hybrid.is_remote
    # The last postcode of the queue was read: the sweep is complete.
    assert agg.next_cursor == {}
    assert agg.sweep_started is not None


@pytest.mark.asyncio
async def test_taiwan_sweep_is_checkpointed_and_paced(tw, monkeypatch):
    _, seen = tw
    monkeypatch.setattr(settings, "TAIWANJOBS_MAX_REQUESTS_PER_RUN", 2)
    agg = od.TaiwanJobsAggregator()
    await agg.fetch_jobs(limit=10000)
    assert [r.url.params["zipno"] for r in seen if r.url.path != "/robots.txt"] == ["100", "103"]
    assert agg.next_cursor["queue"][0] == "104"
    assert len(agg.next_cursor["queue"]) == 366
    assert agg.sweep_started is None


@pytest.mark.asyncio
async def test_taiwan_failed_postcode_keeps_jobs_and_resumes_there(tw):
    state, _ = tw
    state["status"] = 500
    agg = od.TaiwanJobsAggregator()
    jobs = await agg.fetch_jobs(limit=10000)
    assert len(jobs) == 3
    assert agg.partial_error == "HTTP 500"
    assert agg.next_cursor["queue"][0] == "103"
    assert agg.sweep_started is None
    first = od.TaiwanJobsAggregator()
    first.cursor = {"queue": ["103"], "sweep_started": "2027-01-01T00:00:00+00:00"}
    with pytest.raises(SourceFetchError):
        await first.fetch_jobs()


@pytest.mark.asyncio
async def test_taiwan_off_switch(tw, monkeypatch):
    monkeypatch.setattr(settings, "TAIWANJOBS_ENABLED", False)
    with pytest.raises(SourceDisabledError):
        await od.TaiwanJobsAggregator().fetch_jobs()


@pytest.mark.asyncio
async def test_taiwan_job_cap_stops_between_postcodes(tw, monkeypatch):
    _, seen = tw
    monkeypatch.setattr(settings, "TAIWANJOBS_MAX_JOBS_PER_RUN", 2)
    agg = od.TaiwanJobsAggregator()
    jobs = await agg.fetch_jobs(limit=10000)
    # The first postcode is read whole (3 vacancies), then the run stops.
    assert len(jobs) == 3
    assert [r.url.params["zipno"] for r in seen if r.url.path != "/robots.txt"] == ["100"]
    assert agg.next_cursor["queue"][0] == "103"
