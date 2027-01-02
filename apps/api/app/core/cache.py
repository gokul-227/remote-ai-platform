"""Best-effort Redis JSON cache for low-risk read models."""

import asyncio
import json
import time
from collections.abc import Awaitable, Callable
from typing import Any

import structlog
from redis.asyncio import Redis

from app.core.config import settings

logger = structlog.get_logger(__name__)


class RedisCache:
    def __init__(self, namespace: str = "app"):
        self.namespace = namespace

    @property
    def enabled(self) -> bool:
        # Only deployed environments cache: tests and local runs share one Redis across cases.
        return settings.APP_ENV in ("production", "staging")

    def _client(self) -> Redis:
        return Redis.from_url(settings.redis_url, socket_connect_timeout=1, socket_timeout=1)

    def _key(self, key: str) -> str:
        return settings.redis_key(f"{self.namespace}:{key}")

    async def get_json(self, key: str) -> Any | None:
        if not self.enabled:
            return None
        client = self._client()
        try:
            value = await client.get(self._key(key))
            return json.loads(value) if value else None
        except Exception:
            return None
        finally:
            await client.aclose()

    async def set_json(self, key: str, value: Any, ttl_seconds: int = 30) -> None:
        if not self.enabled:
            return
        client = self._client()
        try:
            await client.set(self._key(key), json.dumps(value, default=str), ex=ttl_seconds)
        except Exception:
            return
        finally:
            await client.aclose()


class HeavyReads:
    """Cached results of slow public reads, computed a few at a time.

    After a restart or an expiry, hundreds of pages ask for their numbers at once.
    Without a limit every request takes a database connection and the whole API waits
    for them. Here at most `parallel` run per process, renewals one after another, a result past `fresh` seconds is
    still served while ONE background run renews it, and only a result older than
    `keep` seconds (or none) makes the caller wait."""

    def __init__(
        self, cache: RedisCache, *, parallel: int = 2, fresh: int = 1800, keep: int = 259200
    ):
        self.cache = cache
        self.parallel = parallel
        self.fresh = fresh
        self.keep = keep
        self._slots: asyncio.Semaphore | None = None
        self._renewal = asyncio.Lock()
        self._loop: asyncio.AbstractEventLoop | None = None
        self._renewing: dict[str, asyncio.Task[None]] = {}

    def slot(self) -> asyncio.Semaphore:
        """The shared places for slow reads."""
        # Tests use one event loop per case, and a semaphore belongs to one loop.
        loop = asyncio.get_running_loop()
        if self._slots is None or self._loop is not loop:
            self._slots, self._loop, self._renewing = asyncio.Semaphore(self.parallel), loop, {}
            self._renewal = asyncio.Lock()
        return self._slots

    async def get(
        self,
        key: str,
        compute: Callable[[], Awaitable[Any]],
        renew: Callable[[], Awaitable[Any]],
        fresh: int | None = None,
    ) -> Any:
        """`compute` may use the request's own session; `renew` runs after the response
        and must open its own. `fresh` overrides the default age before a renewal."""
        slots = self.slot()
        stored = await self._stored(key)
        if stored is not None:
            if time.time() - stored["at"] >= (self.fresh if fresh is None else fresh) and key not in self._renewing:
                self._renewing[key] = asyncio.create_task(self._renew(key, renew))
            return stored["v"]
        async with slots:
            # Someone else may have finished the same numbers while this call waited.
            stored = await self._stored(key)
            if stored is not None:
                return stored["v"]
            return await self._compute(key, compute)

    async def _stored(self, key: str) -> dict[str, Any] | None:
        value = await self.cache.get_json(key)
        return value if isinstance(value, dict) and "at" in value and "v" in value else None

    async def _compute(self, key: str, compute: Callable[[], Awaitable[Any]]) -> Any:
        value = await compute()
        await self.cache.set_json(key, {"at": time.time(), "v": value}, ttl_seconds=self.keep)
        return value

    async def _renew(self, key: str, renew: Callable[[], Awaitable[Any]]) -> None:
        try:
            # Nobody waits for a renewal, so they queue up and leave a place for visitors.
            async with self._renewal, self.slot():
                await self._compute(key, renew)
        except Exception:
            logger.warning("Could not renew cached numbers", key=key, exc_info=True)
        finally:
            self._renewing.pop(key, None)
