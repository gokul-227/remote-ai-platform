"""F085: the Himalayas import is paced, backs off on 429, resumes from a saved cursor,
reads new postings first and stops before its time budget. No network."""

from types import SimpleNamespace

import httpx
import pytest

import app.domains.jobs.aggregators.base as base
import app.domains.jobs.aggregators.public_boards as pb

REAL_CLIENT = httpx.AsyncClient


def _job(i: int, day: int = 1) -> dict:
    return {"guid": f"g{i}", "title": f"Engineer {i}", "companyName": "Co",
            "applicationLink": f"https://h.test/{i}", "pubDate": f"2026-12-{day:02d}T00:00:00Z"}


def _feed(monkeypatch, pages: dict, calls: list, status: dict | None = None):
    """pages: cursor (None for the first page) -> (jobs, next cursor)."""
    real = REAL_CLIENT

    def handler(request):
        cursor = request.url.params.get("cursor")
        calls.append(cursor)
        if status and cursor in status:
            code, headers = status[cursor]
            return httpx.Response(code, headers=headers)
        jobs, nxt = pages[cursor]
        return httpx.Response(200, json={"jobs": jobs, **({"nextCursor": nxt} if nxt else {})})

    monkeypatch.setattr(pb.httpx, "AsyncClient", lambda **kw: real(transport=httpx.MockTransport(handler), **kw))


CLOCK = {"now": 1000.0}


@pytest.fixture
def waits(monkeypatch):
    """Sleeps are recorded and move a fake clock instead of waiting."""
    slept: list[float] = []
    CLOCK["now"] = 1000.0

    async def record(seconds: float) -> None:
        slept.append(round(seconds, 2))
        CLOCK["now"] += seconds

    monkeypatch.setattr(base, "_sleep", record)
    monkeypatch.setattr(pb, "time", SimpleNamespace(monotonic=lambda: CLOCK["now"]))
    return slept


@pytest.mark.asyncio
async def test_requests_are_paced_and_slow_down_after_a_429(monkeypatch, waits):
    calls: list = []
    pages = {None: ([_job(1)], "c2"), "c2": ([_job(2)], "c3"), "c3": ([_job(3)], None)}
    state = {"n": 0}
    real = REAL_CLIENT

    def handler(request):
        cursor = request.url.params.get("cursor")
        calls.append(cursor)
        state["n"] += 1
        if state["n"] == 2:
            return httpx.Response(429, headers={"Retry-After": "5"})
        jobs, nxt = pages[cursor]
        return httpx.Response(200, json={"jobs": jobs, **({"nextCursor": nxt} if nxt else {})})

    monkeypatch.setattr(pb.httpx, "AsyncClient", lambda **kw: real(transport=httpx.MockTransport(handler), **kw))
    agg = pb.HimalayasAggregator()
    jobs = await agg.fetch_jobs(limit=50)
    assert [j.external_id for j in jobs] == ["himalayas_g1", "himalayas_g2", "himalayas_g3"]
    gap = pb.HimalayasAggregator.MIN_GAP_SECONDS
    # Paced before every request after the first; Retry-After honoured; then twice as slow.
    assert waits == [gap, 5.0, gap * 2]
    assert 60 / gap <= 30, "at most 30 requests a minute"
    assert agg.partial_error is None
    assert agg.next_cursor == {"sweep": None, "swept": 0, "newest": "2026-12-01T00:00:00Z"}


@pytest.mark.asyncio
async def test_a_rate_limited_run_saves_where_it_stopped_and_the_next_run_resumes(monkeypatch, waits):
    calls: list = []
    pages = {None: ([_job(1, 3), _job(2, 2)], "c2"), "c2": ([_job(3, 1)], "c3"), "c3": ([_job(4, 1)], None)}
    _feed(monkeypatch, pages, calls, status={"c3": (429, {"Retry-After": "3600"})})
    first = pb.HimalayasAggregator()
    jobs = await first.fetch_jobs(limit=100)
    assert len(jobs) == 3
    assert first.partial_error == "HTTP 429 (rate limited); resumes at job 4 on the next run"
    assert first.next_cursor == {"sweep": "c3", "swept": 3, "newest": "2026-12-03T00:00:00Z"}
    assert calls == [None, "c2", "c3"]  # A long Retry-After is not waited out.

    # Next run: a new posting arrived at the head; read it first, then resume at c3.
    calls.clear()
    pages[None] = ([_job(9, 4), _job(1, 3)], "c2")
    _feed(monkeypatch, pages, calls)
    second = pb.HimalayasAggregator()
    second.cursor = first.next_cursor
    jobs = await second.fetch_jobs(limit=100)
    assert [j.external_id for j in jobs] == ["himalayas_g9", "himalayas_g4"]
    assert calls == [None, "c3"]
    assert second.partial_error is None
    assert second.next_cursor == {"sweep": None, "swept": 0, "newest": "2026-12-04T00:00:00Z"}


@pytest.mark.asyncio
async def test_rate_limited_on_the_first_page_keeps_the_checkpoint_instead_of_failing(monkeypatch, waits):
    calls: list = []
    _feed(monkeypatch, {}, calls, status={None: (429, {"Retry-After": "600"}), "c7": (429, {})})
    agg = pb.HimalayasAggregator()
    agg.cursor = {"sweep": "c7", "swept": 120, "newest": "2026-12-01T00:00:00Z"}
    assert await agg.fetch_jobs(limit=100) == []
    assert agg.next_cursor["sweep"] == "c7"
    assert agg.next_cursor["swept"] == 120
    assert agg.partial_error.startswith("HTTP 429")
    assert calls == [None]  # No hammering: the run ends at the first refusal it cannot wait out.


@pytest.mark.asyncio
async def test_the_run_stops_cleanly_before_its_time_budget(monkeypatch, waits):
    calls: list = []
    pages = {None: ([_job(1)], "c2"), "c2": ([_job(2)], "c3"), "c3": ([_job(3)], None)}
    _feed(monkeypatch, pages, calls)
    agg = pb.HimalayasAggregator()
    agg.reset_run(deadline=CLOCK["now"] + pb.HimalayasAggregator.MIN_GAP_SECONDS * 1.5)
    jobs = await agg.fetch_jobs(limit=100)
    assert calls == [None, "c2"]
    assert len(jobs) == 2
    assert agg.next_cursor["sweep"] == "c3"
    assert agg.partial_error == "stopped before the time limit; resumes at job 3 on the next run"


@pytest.mark.asyncio
async def test_a_partial_run_is_logged_as_success_with_where_it_resumes(db, monkeypatch, waits):
    from sqlalchemy import select

    from app.domains.admin.models import ApiSyncLog
    from app.domains.admin.repository import AdminRepository
    from app.domains.jobs.repository import JobRepository
    from app.domains.jobs.service import JobService

    calls: list = []
    _feed(monkeypatch, {None: ([_job(1)], "c2")}, calls, status={"c2": (429, {"Retry-After": "900"})})
    service = JobService(JobRepository(db))
    service.aggregators = [pb.HimalayasAggregator()]
    stats = await service.sync_all_job_sources(
        source_name="HIMALAYAS", run_maintenance=False, admin_repo=AdminRepository(db), raise_on_failure=True
    )
    assert stats == {"HIMALAYAS": 1}
    assert service.next_cursors["HIMALAYAS"]["sweep"] == "c2"
    log = (await db.execute(select(ApiSyncLog))).scalars().one()
    assert log.status == "SUCCESS"
    assert log.error_message.startswith("partial run: HTTP 429 (rate limited); resumes at job 2")
