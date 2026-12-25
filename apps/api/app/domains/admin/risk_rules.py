"""Rule-based risk flags (RAP-F-029).

An hourly worker task (`moderation.risk_flags`) looks for patterns that often mean spam or scams and adds
a flag with a plain reason to the staff review queue. Flags never act on their own: no ban, no hiding;
staff decide with the existing tools. One open flag per item and rule, and a dismissed flag is not raised
again for 30 days. Message *content* is never read: the message rules count only.

Rules (thresholds in settings, RISK_*):
- burst_connections   one member sent many connection requests in 24 hours
- burst_messages      one member wrote in many conversations in 24 hours
- many_reports        several different members reported the same item within 7 days
- new_account_links   a new account posted or sent many links in 24 hours
- blocked_terms       a new public post uses a phrase common in scams
"""

import re
import uuid
from collections.abc import Iterable
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta

from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.domains.admin.models import ModerationReport, RiskFlag
from app.domains.auth.models import User
from app.domains.network.models import Connection, Message
from app.domains.social.models import Post

DAY = timedelta(days=1)
QUIET_AFTER_DISMISSAL = timedelta(days=30)
_LINK = re.compile(r"https?://|www\.", re.IGNORECASE)


@dataclass(frozen=True)
class Signal:
    target_type: str  # USER | JOB | POST
    target_id: str
    rule: str
    reason: str
    score: int | None = None


def blocked_terms() -> list[str]:
    return [t.strip().lower() for t in settings.RISK_BLOCKED_TERMS.split(",") if t.strip()]


async def _burst_connections(db: AsyncSession, now: datetime) -> list[Signal]:
    limit = settings.RISK_CONNECTIONS_PER_DAY
    rows = await db.execute(
        select(Connection.sender_id, func.count())
        .where(Connection.created_at >= now - DAY)
        .group_by(Connection.sender_id)
        .having(func.count() >= limit)
    )
    return [
        Signal(
            "USER", str(uid), "burst_connections", f"Sent {n} connection requests in 24 hours.", n
        )
        for uid, n in rows.all()
    ]


async def _burst_messages(db: AsyncSession, now: datetime) -> list[Signal]:
    limit = settings.RISK_DM_CONVERSATIONS_PER_DAY
    rows = await db.execute(
        select(Message.sender_id, func.count(func.distinct(Message.conversation_id)))
        .where(Message.created_at >= now - DAY)
        .group_by(Message.sender_id)
        .having(func.count(func.distinct(Message.conversation_id)) >= limit)
    )
    return [
        Signal("USER", str(uid), "burst_messages", f"Wrote in {n} conversations in 24 hours.", n)
        for uid, n in rows.all()
    ]


async def _many_reports(db: AsyncSession, now: datetime) -> list[Signal]:
    limit = settings.RISK_REPORTERS
    rows = await db.execute(
        select(
            ModerationReport.target_type,
            ModerationReport.target_id,
            func.count(func.distinct(ModerationReport.reporter_id)),
        )
        .where(ModerationReport.created_at >= now - 7 * DAY)
        .group_by(ModerationReport.target_type, ModerationReport.target_id)
        .having(func.count(func.distinct(ModerationReport.reporter_id)) >= limit)
    )
    return [
        Signal(kind, target, "many_reports", f"Reported by {n} different members in 7 days.", n)
        for kind, target, n in rows.all()
    ]


async def _new_account_links(db: AsyncSession, now: datetime) -> list[Signal]:
    limit = settings.RISK_NEW_ACCOUNT_LINKS
    new_users = select(User.id).where(
        User.created_at >= now - timedelta(days=settings.RISK_NEW_ACCOUNT_DAYS)
    )
    counts: dict[uuid.UUID, int] = {}
    posts = await db.execute(
        select(Post.author_id, Post.content, Post.link_url).where(
            Post.created_at >= now - DAY, Post.author_id.in_(new_users)
        )
    )
    for author, content, link in posts.all():
        if link or _LINK.search(content or ""):
            counts[author] = counts.get(author, 0) + 1
    # Messages: only whether a message holds a link is evaluated, in the database; no text is kept.
    messages = await db.execute(
        select(Message.sender_id, func.count())
        .where(
            Message.created_at >= now - DAY,
            Message.sender_id.in_(new_users),
            or_(Message.content.ilike("%http://%"), Message.content.ilike("%https://%")),
        )
        .group_by(Message.sender_id)
    )
    for sender, n in messages.all():
        counts[sender] = counts.get(sender, 0) + n
    return [
        Signal(
            "USER",
            str(uid),
            "new_account_links",
            f"New account (under {settings.RISK_NEW_ACCOUNT_DAYS} days) shared {n} links in 24 hours.",
            n,
        )
        for uid, n in counts.items()
        if n >= limit
    ]


async def _blocked_terms(db: AsyncSession, now: datetime) -> list[Signal]:
    terms = blocked_terms()
    if not terms:
        return []
    out: list[Signal] = []
    rows = await db.execute(select(Post.id, Post.content).where(Post.created_at >= now - DAY))
    for pid, content in rows.all():
        text = (content or "").lower()
        hits = [t for t in terms if t in text]
        if hits:
            out.append(
                Signal(
                    "POST",
                    str(pid),
                    "blocked_terms",
                    f"Uses a phrase common in scams: “{hits[0]}”.",
                )
            )
    return out


RULES = (_burst_connections, _burst_messages, _many_reports, _new_account_links, _blocked_terms)


async def raise_flags(db: AsyncSession, signals: Iterable[Signal], now: datetime) -> int:
    """Add a flag per new signal: not while one is open for the same item and rule, and not within
    30 days of staff dismissing one. Returns the number added."""
    added = 0
    for s in signals:
        existing = await db.scalar(
            select(RiskFlag.id)
            .where(
                RiskFlag.target_type == s.target_type,
                RiskFlag.target_id == s.target_id,
                RiskFlag.rule == s.rule,
                or_(
                    RiskFlag.status == "OPEN",
                    (RiskFlag.status == "DISMISSED")
                    & (RiskFlag.resolved_at >= now - QUIET_AFTER_DISMISSAL),
                ),
            )
            .limit(1)
        )
        if existing is None:
            db.add(
                RiskFlag(
                    target_type=s.target_type,
                    target_id=s.target_id,
                    rule=s.rule,
                    reason=s.reason,
                    score=s.score,
                )
            )
            added += 1
    await db.flush()
    return added


async def compute_risk_flags(db: AsyncSession, now: datetime | None = None) -> dict[str, int]:
    now = now or datetime.now(UTC)
    counts: dict[str, int] = {}
    for rule in RULES:
        signals = await rule(db, now)
        counts[rule.__name__.lstrip("_")] = await raise_flags(db, signals, now)
    await db.commit()
    return counts
