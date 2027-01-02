"""Slow public reads are limited, shared and served stale while they renew."""

import asyncio
import time
from typing import Any

import pytest

from app.core.cache import HeavyReads, RedisCache


class MemoryCache(RedisCache):
    def __init__(self) -> None:
        super().__init__("test")
        self.data: dict[str, Any] = {}

    async def get_json(self, key: str) -> Any | None:
        return self.data.get(key)

    async def set_json(self, key: str, value: Any, ttl_seconds: int = 30) -> None:
        self.data[key] = value


@pytest.mark.asyncio
async def test_only_a_few_run_at_once_and_waiting_callers_share_the_result():
    heavy = HeavyReads(MemoryCache(), parallel=2)
    running = peak = calls = 0

    async def compute() -> int:
        nonlocal running, peak, calls
        calls += 1
        running += 1
        peak = max(peak, running)
        await asyncio.sleep(0.01)
        running -= 1
        return 7

    values = await asyncio.gather(*(heavy.get(f"k{i % 6}", compute, compute) for i in range(60)))
    assert set(values) == {7}
    assert peak == 2
    # Two callers of one key may start together; the other 48 or more reuse the result.
    assert calls <= 12


@pytest.mark.asyncio
async def test_an_old_result_is_served_at_once_and_renewed_once():
    cache = MemoryCache()
    cache.data["k"] = {"at": time.time() - 10_000, "v": "old"}
    heavy = HeavyReads(cache, fresh=60)
    renewals = 0

    async def renew() -> str:
        nonlocal renewals
        renewals += 1
        await asyncio.sleep(0.01)
        return "new"

    async def never() -> str:
        raise AssertionError("the caller must not wait")

    assert await asyncio.gather(*(heavy.get("k", never, renew) for _ in range(5))) == ["old"] * 5
    await asyncio.sleep(0.05)
    assert await heavy.get("k", never, renew) == "new"
    assert renewals == 1


@pytest.mark.asyncio
async def test_a_failed_renewal_keeps_the_old_result_and_is_tried_again():
    cache = MemoryCache()
    cache.data["k"] = {"at": 0, "v": "old"}
    heavy = HeavyReads(cache, fresh=60)
    tries = 0

    async def fail() -> str:
        nonlocal tries
        tries += 1
        raise RuntimeError("database busy")

    for expected in (1, 2):
        assert await heavy.get("k", fail, fail) == "old"
        await asyncio.sleep(0.01)
        assert tries == expected


@pytest.mark.asyncio
async def test_renewals_run_one_after_another_and_a_page_may_stay_fresh_longer():
    cache = MemoryCache()
    for n in range(4):
        cache.data[f"k{n}"] = {"at": time.time() - 10_000, "v": "old"}
    heavy = HeavyReads(cache, parallel=2, fresh=60)
    running = peak = renewals = 0

    async def renew() -> str:
        nonlocal running, peak, renewals
        renewals += 1
        running += 1
        peak = max(peak, running)
        await asyncio.sleep(0.01)
        running -= 1
        return "new"

    assert await heavy.get("k0", renew, renew, fresh=6 * 3600) == "old"
    await asyncio.sleep(0.02)
    assert renewals == 0
    for n in range(4):
        assert await heavy.get(f"k{n}", renew, renew) == "old"
    await asyncio.sleep(0.15)
    assert (renewals, peak) == (4, 1)
