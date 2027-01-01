"""Importer resilience: invalid records are skipped and counted, 429/Retry-After
and transient protocol errors are retried, and a page that still fails keeps the
jobs already fetched plus a checkpoint at that page. No network."""

from datetime import UTC, datetime, timedelta
from typing import Any

import httpx
import pytest

import app.domains.jobs.aggregators.base as base
import app.domains.jobs.aggregators.government as gov
import app.domains.jobs.aggregators.public_boards as pb
import app.domains.jobs.aggregators.usajobs as usa
from app.core.config import settings
from app.domains.jobs.aggregators.base import SourceFetchError, request_with_retry


def _mock(monkeypatch, module, handler):
    real = httpx.AsyncClient
    monkeypatch.setattr(
        module.httpx,
        "AsyncClient",
        lambda **kw: real(transport=httpx.MockTransport(handler), **kw),
    )


# ── shared retry helper ──────────────────────────────────────────────────────


@pytest.mark.asyncio
async def test_retry_honours_retry_after_then_succeeds():
    waits: list[float] = []
    calls = {"n": 0}

    def handler(request):
        calls["n"] += 1
        if calls["n"] == 1:
            return httpx.Response(429, headers={"Retry-After": "7"})
        return httpx.Response(200, json={})

    async def sleep(s: float) -> None:
        waits.append(s)

    async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as c:
        r = await request_with_retry(c, "GET", "https://x.test/", sleep=sleep)
    assert r.status_code == 200
    assert waits == [7.0]


@pytest.mark.asyncio
async def test_retry_caps_a_huge_retry_after_and_gives_up():
    waits: list[float] = []

    async def sleep(s: float) -> None:
        waits.append(s)

    async with httpx.AsyncClient(
        transport=httpx.MockTransport(lambda r: httpx.Response(429, headers={"Retry-After": "99999"}))
    ) as c:
        r = await request_with_retry(c, "GET", "https://x.test/", sleep=sleep)
    assert r.status_code == 429
    assert waits == [base.RETRY_MAX_WAIT_SECONDS] * (base.RETRY_ATTEMPTS - 1)


@pytest.mark.asyncio
async def test_retry_backs_off_on_remote_protocol_error():
    calls = {"n": 0}

    def handler(request):
        calls["n"] += 1
        if calls["n"] < 3:
            raise httpx.RemoteProtocolError("peer closed connection", request=request)
        return httpx.Response(200, json={})

    async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as c:
        r = await request_with_retry(c, "GET", "https://x.test/")
    assert r.status_code == 200
    assert calls["n"] == 3


def test_retry_after_http_date():
    assert base.retry_after_seconds("Wed, 21 Oct 2015 07:28:00 GMT") == 0.0
    assert base.retry_after_seconds("12") == 12.0
    assert base.retry_after_seconds("nonsense") is None


# ── JOBTECH ──────────────────────────────────────────────────────────────────


def _jt_hit(i: int, **over: Any) -> dict:
    return {
        "id": str(i),
        "headline": f"Utvecklare {i}",
        "employer": {"name": "Acme AB"},
        "webpage_url": f"https://arbetsformedlingen.se/{i}",
        "description": {"text": "Bra jobb"},
        "workplace_address": {"municipality": "Stockholm"},
        "publication_date": "2026-11-20T08:00:00",
        **over,
    }


@pytest.mark.asyncio
@pytest.mark.parametrize("hour", [0, 12, 23])
async def test_jobtech_skips_invalid_records_and_counts_fields(monkeypatch, hour):
    now = datetime(2026, 11, 24, hour, 13, tzinfo=UTC)

    class FixedDatetime(datetime):
        @classmethod
        def now(cls, tz=None):
            return now.astimezone(tz)

    monkeypatch.setattr(gov, "datetime", FixedDatetime)
    hits = [_jt_hit(1), _jt_hit(2, headline="X"), _jt_hit(3, publication_date=["bad"]), "junk", _jt_hit(4)]
    requests: list[httpx.Request] = []

    def handler(request):
        requests.append(request)
        assert request.url.params["offset"] == "0"
        assert request.url.params["published-before"] == now.strftime(gov.JobTechAggregator.FMT)
        assert request.url.params["published-after"] == (now - timedelta(days=1)).strftime(
            gov.JobTechAggregator.FMT
        )
        return httpx.Response(200, json={"hits": hits, "total": {"value": len(hits)}})

    _mock(monkeypatch, gov, handler)
    monkeypatch.setattr(settings, "JOB_RETENTION_DAYS", 1)
    agg = gov.JobTechAggregator()
    jobs = await agg.fetch_jobs(limit=100)
    assert len(requests) == 1
    ids = {j.external_id for j in jobs}
    assert {"jobtech_1", "jobtech_4"} <= ids
    assert "jobtech_2" not in ids
    assert agg.invalid_records >= 2
    assert agg.invalid_fields.get("title") == 1
    assert agg.partial_error is None
    assert agg.next_cursor == {}  # sweep complete


@pytest.mark.asyncio
async def test_jobtech_page_error_keeps_jobs_and_window(monkeypatch):
    calls = {"n": 0}

    def handler(request):
        calls["n"] += 1
        if calls["n"] == 1:
            return httpx.Response(200, json={"hits": [_jt_hit(i) for i in range(100)], "total": {"value": 300}})
        return httpx.Response(500)

    _mock(monkeypatch, gov, handler)
    agg = gov.JobTechAggregator()
    jobs = await agg.fetch_jobs(limit=10_000)
    assert len(jobs) == 100
    assert agg.partial_error == "HTTP 500"
    windows = agg.next_cursor["windows"]
    assert len(windows) == len(agg._windows(__import__("datetime").datetime.now(__import__("datetime").UTC)))
    assert agg.sweep_started is None  # an unfinished sweep never expires jobs


# ── HIMALAYAS ────────────────────────────────────────────────────────────────


def _hm(i: int) -> dict:
    return {"guid": f"g{i}", "title": f"Engineer {i}", "companyName": "Co", "applicationLink": f"https://h.test/{i}"}


@pytest.mark.asyncio
async def test_himalayas_honours_429_retry_after(monkeypatch):
    calls = {"n": 0}

    def handler(request):
        calls["n"] += 1
        if calls["n"] == 2:
            return httpx.Response(429, headers={"Retry-After": "3"})
        if "cursor" not in request.url.params:
            return httpx.Response(200, json={"jobs": [_hm(1)], "nextCursor": "c2"})
        return httpx.Response(200, json={"jobs": [_hm(2)]})

    _mock(monkeypatch, pb, handler)
    agg = pb.HimalayasAggregator()
    jobs = await agg.fetch_jobs(limit=50)
    assert [j.external_id for j in jobs] == ["himalayas_g1", "himalayas_g2"]
    assert agg.partial_error is None
    assert calls["n"] == 3


@pytest.mark.asyncio
async def test_himalayas_persistent_429_keeps_fetched_jobs(monkeypatch):
    def handler(request):
        if "cursor" not in request.url.params:
            return httpx.Response(200, json={"jobs": [_hm(1), _hm(2)], "nextCursor": "c2"})
        return httpx.Response(429)

    _mock(monkeypatch, pb, handler)
    agg = pb.HimalayasAggregator()
    jobs = await agg.fetch_jobs(limit=50)
    assert len(jobs) == 2
    assert agg.partial_error == "HTTP 429 (rate limited); resumes at job 3 on the next run"
    assert agg.next_cursor["sweep"] == "c2"


@pytest.mark.asyncio
async def test_himalayas_first_page_failure_is_a_fetch_error(monkeypatch):
    _mock(monkeypatch, pb, lambda r: httpx.Response(503))
    with pytest.raises(SourceFetchError, match="503"):
        await pb.HimalayasAggregator().fetch_jobs(limit=50)


# ── BUNDESAGENTUR ────────────────────────────────────────────────────────────


def _ba(i: int, **over: Any) -> dict:
    return {
        "refnr": f"10000-{i}-S",
        "titel": f"Fachkraft {i}",
        "arbeitgeber": "Firma GmbH",
        "arbeitsort": {"ort": "Berlin"},
        "aktuelleVeroeffentlichungsdatum": "2026-11-20",
        **over,
    }


@pytest.mark.asyncio
async def test_bundesagentur_skips_invalid_records(monkeypatch):
    monkeypatch.setattr(settings, "BUNDESAGENTUR_API_KEY", "jobboerse-jobsuche")
    items = [_ba(1), _ba(2, titel="Q"), _ba(3, stellenlokationen="oops"), _ba(4)]
    _mock(monkeypatch, gov, lambda r: httpx.Response(200, json={"stellenangebote": items, "maxErgebnisse": 4}))
    agg = gov.BundesagenturAggregator()
    jobs = await agg.fetch_jobs(limit=100)
    assert {j.external_id for j in jobs} == {"bundesagentur_10000-1-S", "bundesagentur_10000-4-S"}
    assert agg.invalid_records == 2
    assert agg.sweep_started is not None
    assert agg.next_cursor == {}


@pytest.mark.asyncio
async def test_bundesagentur_retries_remote_protocol_error(monkeypatch):
    monkeypatch.setattr(settings, "BUNDESAGENTUR_API_KEY", "jobboerse-jobsuche")
    calls = {"n": 0}

    def handler(request):
        calls["n"] += 1
        if calls["n"] == 1:
            raise httpx.RemoteProtocolError("Server disconnected", request=request)
        return httpx.Response(200, json={"stellenangebote": [_ba(1)], "maxErgebnisse": 1})

    _mock(monkeypatch, gov, handler)
    agg = gov.BundesagenturAggregator()
    jobs = await agg.fetch_jobs(limit=100)
    assert len(jobs) == 1
    assert agg.partial_error is None


@pytest.mark.asyncio
async def test_bundesagentur_protocol_error_keeps_jobs_and_checkpoint(monkeypatch):
    monkeypatch.setattr(settings, "BUNDESAGENTUR_API_KEY", "jobboerse-jobsuche")

    def handler(request):
        if request.url.params["page"] == "1":
            return httpx.Response(200, json={"stellenangebote": [_ba(i) for i in range(100)], "maxErgebnisse": 250})
        raise httpx.RemoteProtocolError("Server disconnected", request=request)

    _mock(monkeypatch, gov, handler)
    agg = gov.BundesagenturAggregator()
    jobs = await agg.fetch_jobs(limit=10_000)
    assert len(jobs) == 100
    assert agg.partial_error == "RemoteProtocolError"
    assert agg.next_cursor["page"] == 2
    assert agg.next_cursor["queue"] == [{}]
    assert agg.sweep_started is None


@pytest.mark.asyncio
async def test_bundesagentur_resumes_from_checkpoint(monkeypatch):
    monkeypatch.setattr(settings, "BUNDESAGENTUR_API_KEY", "jobboerse-jobsuche")
    seen: list[str] = []

    def handler(request):
        seen.append(request.url.params["page"])
        return httpx.Response(200, json={"stellenangebote": [_ba(7)], "maxErgebnisse": 101})

    _mock(monkeypatch, gov, handler)
    agg = gov.BundesagenturAggregator()
    agg.cursor = {"queue": [{}], "page": 2, "sweep_started": "2026-11-20T00:00:00+00:00"}
    await agg.fetch_jobs(limit=100)
    assert seen == ["2"]
    assert agg.next_cursor == {}


# ── NAV ──────────────────────────────────────────────────────────────────────


@pytest.mark.asyncio
async def test_nav_page_error_keeps_pages_and_resume_point(monkeypatch):
    monkeypatch.setattr(settings, "NAV_FEED_TOKEN", "a.b.c")

    def entry(i: int) -> dict:
        return {"id": str(i), "_feed_entry": {"uuid": f"u{i}", "status": "ACTIVE", "title": f"Stilling {i}"}}

    def handler(request):
        if request.url.path.endswith("/feed"):
            return httpx.Response(200, json={"id": "p1", "next_id": "p2", "items": [entry(1)]})
        raise httpx.RemoteProtocolError("closed", request=request)

    _mock(monkeypatch, gov, handler)
    agg = gov.NAVAggregator()
    jobs = await agg.fetch_jobs(limit=1000)
    assert [j.external_id for j in jobs] == ["nav_u1"]
    assert agg.partial_error == "RemoteProtocolError"
    assert agg.next_cursor["page"] == "p2"
    assert agg.next_cursor["walk_done_at"] is None


# ── USAJOBS ──────────────────────────────────────────────────────────────────


def _usa(i: int) -> dict:
    return {
        "MatchedObjectDescriptor": {
            "PositionID": f"P{i}",
            "PositionTitle": f"IT Specialist {i}",
            "PositionURI": f"https://www.usajobs.gov/job/{i}",
            "OrganizationName": "Department of Testing",
            "PositionLocationDisplay": "Washington, District of Columbia",
            "PositionRemuneration": [{"MinimumRange": "90000", "MaximumRange": "120000", "RateIntervalCode": "PA"}],
            "PositionSchedule": [{"Name": "Full-Time"}],
            "PublicationStartDate": "2026-11-20T00:00:00",
            "UserArea": {"Details": {"JobSummary": "Summary", "RemoteIndicator": False}},
        }
    }


@pytest.mark.asyncio
async def test_usajobs_pages_through_every_announcement(monkeypatch):
    monkeypatch.setattr(settings, "USAJOBS_AUTH_KEY", "k")
    pages: list[str] = []

    def handler(request):
        page = request.url.params["Page"]
        pages.append(page)
        assert request.headers["Authorization-Key"] == "k"
        n = usa.PAGE_SIZE if page == "1" else 3
        items = [_usa(int(page) * 1000 + i) for i in range(n)]
        return httpx.Response(200, json={"SearchResult": {"SearchResultItems": items, "UserArea": {"NumberOfPages": "2"}}})

    _mock(monkeypatch, usa, handler)
    agg = usa.USAJobsAggregator()
    jobs = await agg.fetch_jobs(limit=100_000)
    assert pages == ["1", "2"]
    assert len(jobs) == usa.PAGE_SIZE + 3
    job = jobs[0]
    assert job.salary_min == 90000
    assert job.salary_period == "year"
    assert job.job_type == "full-time"
    assert job.country_code == "US"
    assert job.is_remote is False


@pytest.mark.asyncio
async def test_usajobs_keeps_first_page_when_second_fails(monkeypatch):
    monkeypatch.setattr(settings, "USAJOBS_AUTH_KEY", "k")

    def handler(request):
        if request.url.params["Page"] == "1":
            items = [_usa(i) for i in range(usa.PAGE_SIZE)]
            return httpx.Response(200, json={"SearchResult": {"SearchResultItems": items, "UserArea": {"NumberOfPages": 3}}})
        return httpx.Response(503)

    _mock(monkeypatch, usa, handler)
    agg = usa.USAJobsAggregator()
    jobs = await agg.fetch_jobs(limit=100_000)
    assert len(jobs) == usa.PAGE_SIZE
    assert agg.partial_error == "HTTP 503"


# ── service: a partial run is saved, checkpointed and not reported as failed ──


@pytest.mark.asyncio
async def test_partial_run_is_saved_with_checkpoint_and_success_status():
    from conftest import TestingSessionLocal
    from sqlalchemy import select

    from app.domains.admin.models import ApiSyncLog
    from app.domains.admin.repository import AdminRepository
    from app.domains.jobs.models import JobPost
    from app.domains.jobs.repository import JobRepository
    from app.domains.jobs.service import JobService

    async with TestingSessionLocal() as db:
        service = JobService(JobRepository(db))
        agg = next(a for a in service.aggregators if a.source_name == "JOBTECH")

        async def fetch(limit: int = 100):
            job = agg._from(_jt_hit(42))
            agg.note_invalid(ValueError("x"))
            agg.partial_error = "RemoteProtocolError"
            agg.next_cursor = {"windows": [["a", "b"]], "sweep_started": "2026-11-20T00:00:00+00:00"}
            return [job]

        agg.fetch_jobs = fetch
        await service.sync_all_job_sources(
            limit_per_source=5, admin_repo=AdminRepository(db), source_name="JOBTECH", raise_on_failure=True
        )
        assert service.next_cursors["JOBTECH"]["windows"] == [["a", "b"]]
    async with TestingSessionLocal() as db:
        assert (await db.scalars(select(JobPost).where(JobPost.external_id == "jobtech_42"))).first()
        log = (await db.scalars(select(ApiSyncLog).where(ApiSyncLog.source == "JOBTECH"))).first()
        assert log.status == "SUCCESS"
        assert "partial run: RemoteProtocolError" in log.error_message
        assert "1 invalid record(s) skipped (ValueError=1)" in log.error_message


@pytest.mark.parametrize(("period", "expected"), [(None, None), ("Monthly", "month"), ("year", "year"), ("?", None)])
def test_himalayas_only_stores_stated_salary_units(period, expected):
    job = pb.HimalayasAggregator()._job(ext_id="1", title="Writer", company="Co", description="Writer",
                                        location="Remote", url="https://example.com/job",
                                        salary=(23000, 25000, "PLN"), period=period)
    assert job.salary_period == expected
