"""Per-user and platform-wide AI token allowances.

The signed-in user is attached to the request context during
authentication, so every AI call made while handling that request is
checked against and recorded to that user without threading the user
through every agent. Calls with no signed-in user are still held to the
platform-wide daily cap.

Each call first *reserves* an estimate (a RESERVED usage row, committed in
its own transaction under a lock, so concurrent calls see each other), then
*settles* it with the real token count, again in its own transaction: a
request that fails or rolls back after the call cannot erase what it spent.

Member allowance (owner decision, monetize v2): AI is a paid feature. A member
gets AI_FREE_CALLS_PER_WEEK calls per rolling 7 days (Premium: x5 via the
`ai_allowance_multiplier` grant); beyond that a call is admitted only when AI
credit pack tokens cover the reservation, and its real token count is taken
from the packs when it settles. Otherwise `AIAllowanceExhausted` (HTTP 402 with
an upgrade link). Calls that fail on every provider are not counted.

Platform cap (AI-02): a call is admitted only if today's tokens *plus its
reservation* fit AI_GLOBAL_DAILY_TOKENS. A reservation that is never settled
(process crash) keeps counting its estimate.
"""

import uuid
from contextvars import ContextVar
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import Any

from sqlalchemy import func, select, text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core import database
from app.core.config import settings
from app.services.ai.models import AIUsageLog

# Serialises the check-and-reserve step (milliseconds, not the AI call itself).
_RESERVE_LOCK_KEY = 7_241_093_552


@dataclass(frozen=True)
class AIActor:
    user_id: uuid.UUID
    db: AsyncSession
    unlimited: bool = False


_actor: ContextVar[AIActor | None] = ContextVar("ai_actor", default=None)


def set_ai_actor(user_id: uuid.UUID, db: AsyncSession, *, unlimited: bool = False) -> None:
    _actor.set(AIActor(user_id=user_id, db=db, unlimited=unlimited))


def current_ai_actor() -> AIActor | None:
    return _actor.get()


class AIQuotaExceeded(Exception):  # noqa: N818
    """The platform's daily cap (or the member's AI allowance) is used up."""


class AIAllowanceExhausted(AIQuotaExceeded):  # noqa: N818
    """The member's weekly AI calls and AI credit packs are used up (payment required)."""


def _month_start() -> datetime:
    now = datetime.now(UTC)
    return now.replace(day=1, hour=0, minute=0, second=0, microsecond=0)


def _day_start() -> datetime:
    return datetime.now(UTC).replace(hour=0, minute=0, second=0, microsecond=0)


async def tokens_used(db: AsyncSession, *, since: datetime, user_id: uuid.UUID | None = None) -> int:
    stmt = select(func.coalesce(func.sum(AIUsageLog.total_tokens), 0)).where(
        AIUsageLog.created_at >= since
    )
    if user_id is not None:
        stmt = stmt.where(AIUsageLog.user_id == user_id)
    return int(await db.scalar(stmt) or 0)


def _week_start() -> datetime:
    """Start of the rolling 7-day window for the weekly AI call allowance."""
    return datetime.now(UTC) - timedelta(days=7)


UPGRADE_PATH = "/pricing?feature=ai"


async def weekly_call_allowance(actor: AIActor) -> int | None:
    """AI calls per rolling 7 days. None means unlimited (administrators).
    Premium multiplies the free allowance (ai_allowance_multiplier)."""
    if actor.unlimited:
        return None
    base = settings.AI_FREE_CALLS_PER_WEEK
    if not settings.BILLING_ENABLED:
        return base
    from app.domains.billing import grants

    multiplier = max(await grants.max_value(actor.db, actor.user_id, "ai_allowance_multiplier"), 1)
    return base * multiplier


async def calls_used_this_week(db: AsyncSession, user_id: uuid.UUID) -> int:
    """Calls drawn from the weekly allowance. Failed calls (every provider
    down) are not counted against the member."""
    return int(
        await db.scalar(
            select(func.count(AIUsageLog.id)).where(
                AIUsageLog.user_id == user_id,
                AIUsageLog.billing_source == "weekly",
                AIUsageLog.status != "FAILED",
                AIUsageLog.created_at >= _week_start(),
            )
        )
        or 0
    )


async def _pack_tokens_available(db: AsyncSession, user_id: uuid.UUID) -> int:
    """Unused AI credit pack tokens minus what pack calls in flight hold."""
    if not settings.BILLING_ENABLED:
        return 0
    from app.domains.billing import grants

    held = int(
        await db.scalar(
            select(func.coalesce(func.sum(AIUsageLog.total_tokens), 0)).where(
                AIUsageLog.user_id == user_id,
                AIUsageLog.billing_source == "pack",
                AIUsageLog.status == "RESERVED",
            )
        )
        or 0
    )
    return await grants.balance(db, user_id, "ai_tokens") - held


def _limit_message(allowance: int) -> str:
    calls = "your free AI call" if allowance == 1 else f"your {allowance} AI calls"
    return (
        f"You've used {calls} for this week. Upgrade to Premium for "
        f"{settings.AI_FREE_CALLS_PER_WEEK * 5} AI calls a week, or buy AI credits."
    )


async def reserve_ai_tokens(
    prompt_key: str | None = None,
    prompt_version: str | None = None,
    *,
    bill_user: bool = True,
) -> uuid.UUID:
    """Check the platform cap (always) and the caller's weekly AI calls (or AI
    credit packs), then commit a RESERVED usage row for an estimate. Returns the
    reservation to settle. `bill_user=False` is for platform work done during a
    member's request (e.g. job enrichment): it never uses their allowance."""
    actor = current_ai_actor()
    user_id = actor.user_id if actor else None
    async with database.AsyncSessionFactory() as db:
        if db.bind is not None and db.bind.dialect.name == "postgresql":
            await db.execute(text(f"SELECT pg_advisory_xact_lock({_RESERVE_LOCK_KEY})"))
        estimate = settings.AI_RESERVATION_TOKENS
        if await tokens_used(db, since=_day_start()) + estimate > settings.AI_GLOBAL_DAILY_TOKENS:
            raise AIQuotaExceeded(
                "AI features have reached today's platform limit. Please try again tomorrow."
            )
        source: str | None = None
        if actor is not None and not bill_user:
            source = "platform"
        elif actor is not None:
            allowance = await weekly_call_allowance(actor)
            if allowance is None or await calls_used_this_week(db, actor.user_id) < allowance:
                source = "weekly"
            elif await _pack_tokens_available(db, actor.user_id) >= estimate:
                source = "pack"
            else:
                raise AIAllowanceExhausted(_limit_message(allowance))
        row = AIUsageLog(
            user_id=user_id,
            prompt_key=prompt_key,
            prompt_version=prompt_version,
            status="RESERVED",
            total_tokens=estimate,
            billing_source=source,
        )
        db.add(row)
        await db.commit()
        return row.id


async def settle_ai_tokens(reservation_id: uuid.UUID, **fields: object) -> None:
    """Replace a reservation's estimate with what the call actually used. A
    successful call paid by an AI credit pack takes its tokens from the pack."""
    async with database.AsyncSessionFactory() as db:
        row = await db.get(AIUsageLog, reservation_id)
        if row is None:
            return
        for key, value in fields.items():
            setattr(row, key, value)
        await db.commit()
        if (
            settings.BILLING_ENABLED
            and row.billing_source == "pack"
            and row.status != "FAILED"
            and row.user_id is not None
            and row.total_tokens > 0
        ):
            from app.domains.billing.placements import draw_ai_pack_tokens

            if await draw_ai_pack_tokens(db, row.user_id, row.total_tokens):
                await db.commit()


async def usage_summary(actor: AIActor) -> dict[str, Any]:
    used = await calls_used_this_week(actor.db, actor.user_id)
    allowance = await weekly_call_allowance(actor)
    return {
        "calls_used_this_week": used,
        "weekly_call_allowance": allowance,
        "calls_remaining_this_week": None if allowance is None else max(allowance - used, 0),
        "pack_tokens_remaining": max(await _pack_tokens_available(actor.db, actor.user_id), 0),
        "used_this_month": await tokens_used(actor.db, since=_month_start(), user_id=actor.user_id),
        "upgrade_url": UPGRADE_PATH,
    }
