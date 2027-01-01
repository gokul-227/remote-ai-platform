"""PERF-01: the public job list is the same for every visitor, so repeated
identical requests are served from a short in-process cache; any change to a
job empties it."""

import uuid

import pytest
from httpx import AsyncClient


@pytest.fixture(autouse=True)
def _fresh_cache():
    from app.domains.jobs import list_cache

    list_cache.clear()
    yield
    list_cache.clear()


async def _add_job(title: str):
    from conftest import TestingSessionLocal

    from app.domains.jobs.models import JobPost

    async with TestingSessionLocal() as db:
        db.add(JobPost(title=title, slug=f"s-{uuid.uuid4().hex[:8]}", description="d", company_name="Acme",
                       is_remote=True, skills=[], source="REMOTEOK"))
        await db.commit()


@pytest.mark.asyncio
async def test_repeated_requests_are_served_from_cache_and_writes_invalidate(client: AsyncClient, monkeypatch):
    from app.domains.jobs import list_cache
    from app.domains.jobs.service import JobService

    calls = 0
    real = JobService.search_jobs

    async def counting(self, *a, **kw):
        nonlocal calls
        calls += 1
        return await real(self, *a, **kw)

    monkeypatch.setattr(JobService, "search_jobs", counting)
    first = await client.get("/api/v1/jobs", params={"limit": 5})
    second = await client.get("/api/v1/jobs", params={"limit": 5})
    assert first.json() == second.json()
    assert first.headers['X-Total-Count'] == second.headers['X-Total-Count']
    assert calls == 1

    await client.get("/api/v1/jobs", params={"limit": 6})  # different query, different entry
    assert calls == 2

    await _add_job("Freshly posted role")
    third = await client.get("/api/v1/jobs", params={"limit": 5})
    assert calls == 3
    assert int(third.headers["X-Total-Count"]) == int(first.headers["X-Total-Count"]) + 1
    assert len(list_cache._entries) <= list_cache.MAX_ENTRIES


def test_cache_is_bounded():
    from app.domains.jobs import list_cache

    for i in range(list_cache.MAX_ENTRIES + 50):
        list_cache.put(("k", i), ([], 0))
    assert len(list_cache._entries) == list_cache.MAX_ENTRIES


@pytest.mark.asyncio
async def test_bulk_job_updates_also_invalidate(client: AsyncClient):
    """Expiring unseen jobs is a bulk UPDATE, which skips flush events."""
    from conftest import TestingSessionLocal

    from app.domains.jobs import list_cache
    from app.domains.jobs.repository import JobRepository

    list_cache.put("some-page", ([], 0))
    async with TestingSessionLocal() as db:
        await JobRepository(db).expire_unseen_jobs("REMOTEOK")
        await db.commit()
    assert list_cache.get("some-page") is None


@pytest.mark.asyncio
async def test_a_moderated_job_disappears_from_every_public_api_view_at_once(client: AsyncClient):
    """CACHE-01: hiding a job must not wait for the list cache to expire.

    Production runs one uvicorn worker (render.yaml WEB_CONCURRENCY=1), so the
    process that hides the job is the one whose cache is emptied. With more
    workers, other processes would serve the job for up to TTL_SECONDS."""
    from auth_support import mint_token
    from conftest import TestingSessionLocal
    from sqlalchemy import select

    from app.domains.auth.models import User, UserRole
    from app.domains.jobs.models import JobPost

    title = f"Moderate me {uuid.uuid4().hex[:6]}"
    await _add_job(title)
    params = {"limit": 100, "query": title}
    listed = await client.get("/api/v1/jobs", params=params)
    assert [j["title"] for j in listed.json()] == [title]  # cache primed
    async with TestingSessionLocal() as db:
        job_id = (await db.scalar(select(JobPost).where(JobPost.title == title))).id

    sub = str(uuid.uuid4())
    admin = {"Authorization": f"Bearer {mint_token(sub, f'mod-{sub[:6]}@example.com')}"}
    assert (await client.get("/api/v1/auth/me", headers=admin)).status_code == 200
    async with TestingSessionLocal() as db:
        (await db.scalar(select(User).where(User.auth_subject == sub))).role = UserRole.ADMIN
        await db.commit()

    hide = await client.patch(f"/api/v1/admin/jobs/{job_id}/status", headers=admin, json={"is_active": False})
    assert hide.status_code == 200
    assert (await client.get("/api/v1/jobs", params=params)).json() == []
    assert (await client.get(f"/api/v1/jobs/{job_id}")).status_code == 404


def test_production_keeps_one_api_worker_so_moderation_is_immediate():
    from pathlib import Path

    parents = Path(__file__).resolve().parents
    render = (parents[3] if len(parents) > 3 else parents[-1]) / "infra" / "deploy" / "render.yaml"
    if not render.exists():
        pytest.skip("infra/ not in this build context")
    text = render.read_text()
    assert 'key: WEB_CONCURRENCY\n        value: "1"' in text, (
        "More than one worker makes hidden jobs reappear for up to list_cache.TTL_SECONDS; "
        "share the cache (Redis) or invalidate across workers first (CACHE-01)."
    )


class _FakeRedis:
    """The shared tier as every worker sees it (get/set/incr only)."""

    def __init__(self):
        self.store: dict[str, bytes] = {}

    async def get(self, key):
        return self.store.get(key)

    async def set(self, key, value, ex=None, nx=False):
        if nx and key in self.store:
            return None
        self.store[key] = value.encode() if isinstance(value, str) else value
        return True

    async def delete(self, key):
        self.store.pop(key, None)

    async def incr(self, key):
        self.store[key] = str(int(self.store.get(key, b"0")) + 1).encode()
        return int(self.store[key])


@pytest.mark.asyncio
async def test_a_new_job_reaches_every_worker_and_the_shared_tier_at_once(client: AsyncClient, monkeypatch):
    """A worker that did not handle the post still has the old page in memory, and Redis has it
    too; the generation bump made before the poster's response makes both of them misses."""
    from app.domains.jobs import list_cache

    shared = _FakeRedis()
    monkeypatch.setattr(list_cache, "_shared", lambda: shared)
    monkeypatch.setattr(list_cache, "_pending_change", False)
    before = await client.get("/api/v1/jobs", params={"limit": 5})
    other_worker_memory = dict(list_cache._entries)
    assert other_worker_memory, "the page should be cached"

    await _add_job("Posted a moment ago")
    await client.get("/api/v1/health")  # any response publishes the change made in this process
    assert list_cache._pending_change is False
    list_cache._entries.update(other_worker_memory)  # the stale copy another worker still holds

    after = await client.get("/api/v1/jobs", params={"limit": 5})
    assert int(after.headers["X-Total-Count"]) == int(before.headers["X-Total-Count"]) + 1
    assert "Posted a moment ago" in after.text


@pytest.mark.asyncio
async def test_a_page_computed_while_a_job_changed_is_not_stored_as_current(monkeypatch):
    from app.domains.jobs import list_cache

    shared = _FakeRedis()
    monkeypatch.setattr(list_cache, "_shared", lambda: shared)
    assert await list_cache.aget("page") is None  # read at generation 0
    await shared.incr(list_cache._generation_key())  # a job changes meanwhile
    await list_cache.aput("page", ["stale"])
    assert await list_cache.aget("page") is None


@pytest.mark.asyncio
async def test_unreachable_redis_reads_the_database_and_retries_the_bump(monkeypatch):
    from app.domains.jobs import list_cache

    class Down:
        async def get(self, key):
            raise ConnectionError("offline")

        async def incr(self, key):
            raise ConnectionError("offline")

    monkeypatch.setattr(list_cache, "_shared", lambda: Down())
    list_cache.put((0, "page"), ["old"])
    monkeypatch.setattr(list_cache, "_pending_change", True)
    assert await list_cache.aget("page") is None
    assert list_cache._pending_change is True


@pytest.mark.asyncio
async def test_equal_requests_at_the_same_moment_compute_once(client: AsyncClient, monkeypatch):
    """F061: a burst of the same search runs its queries once; the rest share the result."""
    import asyncio

    from app.domains.jobs.service import JobService

    calls = 0
    real = JobService.search_jobs

    async def slow(self, *a, **kw):
        nonlocal calls
        calls += 1
        await asyncio.sleep(0.05)
        return await real(self, *a, **kw)

    monkeypatch.setattr(JobService, "search_jobs", slow)
    pages = await asyncio.gather(*[client.get("/api/v1/jobs", params={"limit": 3}) for _ in range(8)])
    assert {p.status_code for p in pages} == {200}
    assert len({p.text for p in pages}) == 1
    assert calls == 1


@pytest.mark.asyncio
async def test_a_failed_leader_lets_the_waiting_requests_compute():
    import asyncio

    from app.domains.jobs import list_cache

    started = asyncio.Event()

    async def failing():
        started.set()
        await asyncio.sleep(0.01)
        raise RuntimeError("database hiccup")

    async def working():
        return ["page"]

    leader = asyncio.create_task(list_cache.cached("k", failing))
    await started.wait()
    follower = asyncio.create_task(list_cache.cached("k", working))
    with pytest.raises(RuntimeError):
        await leader
    assert await follower == ["page"]
    assert not list_cache._inflight


@pytest.mark.asyncio
async def test_another_worker_computing_the_page_is_awaited_not_repeated(monkeypatch):
    """Across workers: the one holding the Redis lock computes, the others read its result."""
    import asyncio

    from app.domains.jobs import list_cache

    shared = _FakeRedis()
    monkeypatch.setattr(list_cache, "_shared", lambda: shared)
    monkeypatch.setattr(list_cache, "_POLL_SECONDS", 0.01)
    assert await list_cache.aget("k") is None  # fixes the generation for this context
    shared.store[list_cache._lock_key("k")] = b"other-worker"
    calls = 0

    async def compute():
        nonlocal calls
        calls += 1
        return ["mine"]

    async def other_worker_finishes():
        await asyncio.sleep(0.03)
        await shared.set(list_cache._shared_key((0, "k")), '["theirs"]')

    list_cache.clear()
    _, value = await asyncio.gather(other_worker_finishes(), list_cache.cached("k", compute))
    assert value == ["theirs"]
    assert calls == 0


@pytest.mark.asyncio
async def test_a_stuck_lock_holder_never_blocks_longer_than_the_wait(monkeypatch):
    from app.domains.jobs import list_cache

    shared = _FakeRedis()
    monkeypatch.setattr(list_cache, "_shared", lambda: shared)
    monkeypatch.setattr(list_cache, "LOCK_WAIT_SECONDS", 0.05)
    monkeypatch.setattr(list_cache, "_POLL_SECONDS", 0.01)
    assert await list_cache.aget("k") is None
    shared.store[list_cache._lock_key("k")] = b"gone-worker"

    async def compute():
        return ["fresh"]

    assert await list_cache.cached("k", compute) == ["fresh"]
    assert await list_cache.aget("k") == ["fresh"]
