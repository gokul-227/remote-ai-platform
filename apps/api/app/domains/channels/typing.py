"""Who is typing in a channel right now.

Short-lived and best effort: a member's browser reports typing at most every few
seconds and the mark expires after TYPING_TTL seconds. Deployed environments
keep marks in Redis so every API worker sees them; tests and local runs keep
them in this process. Nothing is written to the database.
"""

import json
import time
import uuid
from typing import Any

from redis.asyncio import Redis

from app.core.config import settings

TYPING_TTL = 6.0
_local: dict[uuid.UUID, dict[str, tuple[str | None, float]]] = {}


def _shared() -> bool:
    return settings.APP_ENV in ("production", "staging")


def _key(channel_id: uuid.UUID) -> str:
    return settings.redis_key(f"channels:typing:{channel_id}")


def _client() -> Redis:
    return Redis.from_url(settings.redis_url, socket_connect_timeout=1, socket_timeout=1)


async def mark_typing(channel_id: uuid.UUID, user_id: uuid.UUID, name: str | None) -> None:
    now = time.time()
    if not _shared():
        _local.setdefault(channel_id, {})[str(user_id)] = (name, now)
        return
    client = _client()
    try:
        key = _key(channel_id)
        await client.hset(key, str(user_id), json.dumps({"name": name, "at": now}))  # type: ignore[misc]
        await client.expire(key, int(TYPING_TTL) + 4)
    except Exception:
        return  # typing hints are optional; never fail the request
    finally:
        await client.aclose()


async def clear_typing(channel_id: uuid.UUID, user_id: uuid.UUID) -> None:
    if not _shared():
        _local.get(channel_id, {}).pop(str(user_id), None)
        return
    client = _client()
    try:
        await client.hdel(_key(channel_id), str(user_id))  # type: ignore[misc]
    except Exception:
        return
    finally:
        await client.aclose()


async def who_is_typing(channel_id: uuid.UUID, exclude: uuid.UUID) -> list[dict[str, Any]]:
    cutoff = time.time() - TYPING_TTL
    marks: dict[str, tuple[str | None, float]] = {}
    if not _shared():
        marks = dict(_local.get(channel_id, {}))
    else:
        client = _client()
        try:
            raw = await client.hgetall(_key(channel_id))  # type: ignore[misc]
            for uid, value in raw.items():
                data = json.loads(value)
                marks[uid.decode() if isinstance(uid, bytes) else uid] = (data.get("name"), float(data.get("at", 0)))
        except Exception:
            return []
        finally:
            await client.aclose()
    people = sorted(
        ((at, uid, name) for uid, (name, at) in marks.items() if at >= cutoff and uid != str(exclude)),
        key=lambda p: p[0],
    )
    return [{"user_id": uid, "name": name} for _, uid, name in people]
