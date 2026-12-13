"""Staff console: external feed moderation (/admin/feed/*).

Hide/unhide items, the domain blocklist, feed health and volume. Also used by
the `/rap feed ...` Slack commands through StaffApi. Every change is written
to the admin activity log.
"""

import uuid
from datetime import UTC, datetime, timedelta
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.domains.admin.repository import AdminRepository
from app.domains.auth.dependencies import require_role
from app.domains.auth.models import User, UserRole
from app.domains.social import news
from app.domains.social.models import NewsBlock, NewsFeed, NewsItem, NewsReport
from app.domains.social.schemas import (
    AdminExternalItemOut,
    DomainBlockedOut,
    DomainBlockOut,
    FeedStatsOut,
    FeedToggledOut,
    ItemHiddenOut,
    ItemReportOut,
    NewsFeedOut,
)
from app.domains.social.stream import external_out

router = APIRouter(prefix="/admin/feed", tags=["Admin Feed"])
staff = require_role(UserRole.ADMIN)


class HideIn(BaseModel):
    reason: str = Field(default="Hidden by staff", max_length=300)


class BlockIn(BaseModel):
    domain: str = Field(min_length=3, max_length=255)
    reason: str = Field(default="", max_length=300)


class FeedPatch(BaseModel):
    enabled: bool


async def _item(db: AsyncSession, item_id: uuid.UUID) -> NewsItem:
    item = await db.get(NewsItem, item_id)
    if item is None:
        raise HTTPException(status_code=404, detail="Item not found")
    return item


@router.get("/items", response_model=list[AdminExternalItemOut], summary="External items (filter: hidden, reported, search)")
async def list_items(
    hidden: bool | None = None,
    reported: bool = False,
    q: str = Query(default="", max_length=200),
    limit: int = Query(default=50, ge=1, le=200),
    _: User = Depends(staff),
    db: AsyncSession = Depends(get_db),
) -> list[dict[str, Any]]:
    stmt = select(NewsItem)
    if hidden is True:
        stmt = stmt.where(NewsItem.hidden_at.is_not(None))
    elif hidden is False:
        stmt = stmt.where(NewsItem.hidden_at.is_(None))
    if reported:
        stmt = stmt.where(NewsItem.report_count > 0)
    if q.strip():
        stmt = stmt.where(NewsItem.title.icontains(q.strip(), autoescape=True))
    order = NewsItem.report_count.desc() if reported else NewsItem.published_at.desc()
    rows = (await db.execute(stmt.order_by(order, NewsItem.id).limit(limit))).scalars().all()
    return [
        {
            **external_out(r),
            "hidden_at": r.hidden_at,
            "hidden_reason": r.hidden_reason,
            "report_count": r.report_count,
        }
        for r in rows
    ]


@router.get("/items/{item_id}/reports", response_model=list[ItemReportOut], summary="Member reports on one item")
async def item_reports(
    item_id: uuid.UUID, _: User = Depends(staff), db: AsyncSession = Depends(get_db)
) -> list[dict[str, Any]]:
    rows = (
        await db.execute(
            select(NewsReport).where(NewsReport.item_id == item_id).order_by(NewsReport.created_at.desc())
        )
    ).scalars().all()
    return [{"id": r.id, "reason": r.reason, "created_at": r.created_at} for r in rows]


@router.post("/items/{item_id}/hide", response_model=ItemHiddenOut, summary="Hide an external item from every feed")
async def hide_item(
    item_id: uuid.UUID,
    body: HideIn,
    current_user: User = Depends(staff),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    item = await _item(db, item_id)
    item.hidden_at = datetime.now(UTC)
    item.hidden_reason = body.reason
    await AdminRepository(db).log_activity(
        current_user.id, "FEED_ITEM_HIDDEN", "NEWS_ITEM", str(item_id), {"reason": body.reason}
    )
    await db.commit()
    return {"id": item_id, "hidden": True}


@router.post("/items/{item_id}/unhide", response_model=ItemHiddenOut, summary="Show a hidden external item again")
async def unhide_item(
    item_id: uuid.UUID, current_user: User = Depends(staff), db: AsyncSession = Depends(get_db)
) -> dict[str, Any]:
    item = await _item(db, item_id)
    item.hidden_at = None
    item.hidden_reason = None
    await AdminRepository(db).log_activity(current_user.id, "FEED_ITEM_UNHIDDEN", "NEWS_ITEM", str(item_id), {})
    await db.commit()
    return {"id": item_id, "hidden": False}


@router.get("/blocks", response_model=list[DomainBlockOut], summary="Blocked domains")
async def list_blocks(_: User = Depends(staff), db: AsyncSession = Depends(get_db)) -> list[dict[str, Any]]:
    rows = (await db.execute(select(NewsBlock).order_by(NewsBlock.domain))).scalars().all()
    return [{"id": b.id, "domain": b.domain, "reason": b.reason, "created_at": b.created_at} for b in rows]


@router.post("/blocks", status_code=status.HTTP_201_CREATED, response_model=DomainBlockedOut, summary="Block a domain (purges its items)")
async def add_block(
    body: BlockIn, current_user: User = Depends(staff), db: AsyncSession = Depends(get_db)
) -> dict[str, Any]:
    domain = body.domain.strip().lower().removeprefix("https://").removeprefix("http://").split("/")[0].strip(".")
    if "." not in domain:
        raise HTTPException(status_code=422, detail="Give a domain such as example.com")
    try:
        async with db.begin_nested():
            block = NewsBlock(domain=domain, reason=body.reason)
            db.add(block)
    except IntegrityError:
        raise HTTPException(status_code=409, detail="Domain already blocked") from None
    await AdminRepository(db).log_activity(
        current_user.id, "FEED_DOMAIN_BLOCKED", "NEWS_BLOCK", domain, {"reason": body.reason}
    )
    await db.commit()
    purged = await news.purge_domain(db, domain)
    return {"id": block.id, "domain": domain, "purged": purged}


@router.delete("/blocks/{block_id}", status_code=status.HTTP_204_NO_CONTENT, summary="Unblock a domain")
async def remove_block(
    block_id: uuid.UUID, current_user: User = Depends(staff), db: AsyncSession = Depends(get_db)
) -> None:
    block = await db.get(NewsBlock, block_id)
    if block is None:
        raise HTTPException(status_code=404, detail="Block not found")
    await AdminRepository(db).log_activity(current_user.id, "FEED_DOMAIN_UNBLOCKED", "NEWS_BLOCK", block.domain, {})
    await db.delete(block)
    await db.commit()


@router.get("/feeds", response_model=list[NewsFeedOut], summary="Polled RSS/Atom feeds and their health")
async def list_feeds(
    failing: bool = False,
    limit: int = Query(default=100, ge=1, le=1000),
    _: User = Depends(staff),
    db: AsyncSession = Depends(get_db),
) -> list[dict[str, Any]]:
    stmt = select(NewsFeed)
    if failing:
        stmt = stmt.where(NewsFeed.consecutive_failures > 0)
    rows = (await db.execute(stmt.order_by(NewsFeed.label).limit(limit))).scalars().all()
    return [
        {
            "id": f.id,
            "label": f.label,
            "url": f.url,
            "category": f.category,
            "origin": f.origin,
            "enabled": f.enabled,
            "last_fetched_at": f.last_fetched_at,
            "last_new_items": f.last_new_items,
            "consecutive_failures": f.consecutive_failures,
            "last_error": f.last_error,
        }
        for f in rows
    ]


@router.patch("/feeds/{feed_id}", response_model=FeedToggledOut, summary="Enable or disable a feed")
async def patch_feed(
    feed_id: uuid.UUID, body: FeedPatch, current_user: User = Depends(staff), db: AsyncSession = Depends(get_db)
) -> dict[str, Any]:
    feed = await db.get(NewsFeed, feed_id)
    if feed is None:
        raise HTTPException(status_code=404, detail="Feed not found")
    feed.enabled = body.enabled
    if body.enabled:
        feed.consecutive_failures = 0
        feed.next_fetch_at = None
    await AdminRepository(db).log_activity(
        current_user.id, "FEED_SOURCE_TOGGLED", "NEWS_FEED", str(feed_id), {"enabled": body.enabled}
    )
    await db.commit()
    return {"id": feed_id, "enabled": feed.enabled}


@router.get("/stats", response_model=FeedStatsOut, summary="External post volume (stored, last 24 h, per source)")
async def stats(_: User = Depends(staff), db: AsyncSession = Depends(get_db)) -> dict[str, Any]:
    day = datetime.now(UTC) - timedelta(days=1)
    total = await db.scalar(select(func.count(NewsItem.id))) or 0
    last_day = await db.scalar(select(func.count(NewsItem.id)).where(NewsItem.fetched_at >= day)) or 0
    hidden = await db.scalar(select(func.count(NewsItem.id)).where(NewsItem.hidden_at.is_not(None))) or 0
    grouped = await db.execute(select(NewsItem.source, func.count(NewsItem.id)).group_by(NewsItem.source))
    per_source = dict(grouped.all())
    feeds = await db.scalar(select(func.count(NewsFeed.id)).where(NewsFeed.enabled.is_(True))) or 0
    return {
        "total": total,
        "last_24h": last_day,
        "hidden": hidden,
        "per_source": per_source,
        "feeds_enabled": feeds,
        "retention_days": news.RETENTION_DAYS,
    }
