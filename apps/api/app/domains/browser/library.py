"""The in-app browser's library: bookmarks, private history and downloads.

All rows are the signed-in member's own; another member's ids answer 404.
URLs must be http(s) (`HttpUrlIn`). Downloads only link files the member
already owns in Files; nothing here fetches a remote page.
"""

import uuid
from datetime import UTC, datetime
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import AfterValidator, BaseModel, ConfigDict, Field
from sqlalchemy import delete, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.core.schemas import HttpUrlIn
from app.domains.auth.dependencies import get_current_user
from app.domains.auth.models import User
from app.domains.browser.models import BrowserBookmark, BrowserDownload, BrowserHistory
from app.domains.files.models import KIND_FILE, FileNode

router = APIRouter(prefix="/browser", tags=["Browser"])

MAX_BOOKMARKS = 500
MAX_HISTORY = 1000


def _required(v: str | None) -> str:
    if not v:
        raise ValueError("a URL is required")
    return v


RequiredUrl = Annotated[HttpUrlIn, AfterValidator(_required)]


class BookmarkIn(BaseModel):
    title: str = Field(min_length=1, max_length=300)
    url: RequiredUrl
    folder: str | None = Field(default=None, max_length=80)


class BookmarkPatch(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=300)
    url: HttpUrlIn = None
    folder: str | None = Field(default=None, max_length=80)


class BookmarkOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: uuid.UUID
    title: str
    url: str
    folder: str | None
    created_at: datetime


class HistoryIn(BaseModel):
    url: RequiredUrl
    title: str | None = Field(default=None, max_length=300)


class HistoryOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: uuid.UUID
    url: str
    title: str | None
    visited_at: datetime


class DownloadIn(BaseModel):
    file_id: uuid.UUID
    source_url: HttpUrlIn = None


class DownloadOut(BaseModel):
    id: uuid.UUID
    file_id: uuid.UUID
    name: str
    size: int
    mime: str | None
    source_url: str | None
    created_at: datetime


def _folder(v: str | None) -> str | None:
    return (v or "").strip() or None


# ---------- bookmarks ----------


@router.get("/bookmarks", response_model=list[BookmarkOut])
async def list_bookmarks(
    user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)
) -> list[BrowserBookmark]:
    rows = await db.scalars(
        select(BrowserBookmark)
        .where(BrowserBookmark.user_id == user.id)
        .order_by(BrowserBookmark.created_at, BrowserBookmark.id)
    )
    return list(rows.all())


@router.post("/bookmarks", response_model=BookmarkOut, status_code=status.HTTP_201_CREATED)
async def create_bookmark(
    body: BookmarkIn, user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)
) -> BrowserBookmark:
    count = await db.scalar(
        select(func.count()).select_from(BrowserBookmark).where(BrowserBookmark.user_id == user.id)
    )
    if (count or 0) >= MAX_BOOKMARKS:
        raise HTTPException(status.HTTP_409_CONFLICT, "Bookmark limit reached. Remove some first.")
    row = BrowserBookmark(
        user_id=user.id, title=body.title.strip(), url=body.url, folder=_folder(body.folder)
    )
    db.add(row)
    await db.flush()
    await db.refresh(row)
    return row


async def _own_bookmark(db: AsyncSession, user: User, bookmark_id: uuid.UUID) -> BrowserBookmark:
    row = await db.get(BrowserBookmark, bookmark_id)
    if not row or row.user_id != user.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Bookmark not found")
    return row


@router.patch("/bookmarks/{bookmark_id}", response_model=BookmarkOut)
async def update_bookmark(
    bookmark_id: uuid.UUID,
    body: BookmarkPatch,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> BrowserBookmark:
    row = await _own_bookmark(db, user, bookmark_id)
    fields = body.model_fields_set
    if body.title is not None:
        row.title = body.title.strip()
    if body.url is not None:
        row.url = body.url
    if "folder" in fields:
        row.folder = _folder(body.folder)
    await db.flush()
    await db.refresh(row)
    return row


@router.delete("/bookmarks/{bookmark_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_bookmark(
    bookmark_id: uuid.UUID,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> None:
    await db.delete(await _own_bookmark(db, user, bookmark_id))


# ---------- history (private to the member) ----------


@router.get("/history", response_model=list[HistoryOut])
async def list_history(
    q: str | None = Query(default=None, max_length=200),
    limit: int = Query(default=100, ge=1, le=500),
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[BrowserHistory]:
    stmt = select(BrowserHistory).where(BrowserHistory.user_id == user.id)
    if q and q.strip():
        like = f"%{q.strip().lower()}%"
        stmt = stmt.where(
            func.lower(BrowserHistory.url).like(like)
            | func.lower(func.coalesce(BrowserHistory.title, "")).like(like)
        )
    rows = await db.scalars(
        stmt.order_by(BrowserHistory.visited_at.desc(), BrowserHistory.id).limit(limit)
    )
    return list(rows.all())


@router.post("/history", response_model=HistoryOut, status_code=status.HTTP_201_CREATED)
async def record_visit(
    body: HistoryIn, user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)
) -> BrowserHistory:
    row = BrowserHistory(
        user_id=user.id,
        url=body.url,
        title=(body.title or "").strip() or None,
        visited_at=datetime.now(UTC),
    )
    db.add(row)
    await db.flush()
    await db.refresh(row)
    # Keep only the newest MAX_HISTORY visits per member.
    stale = (
        select(BrowserHistory.id)
        .where(BrowserHistory.user_id == user.id, BrowserHistory.id != row.id)
        .order_by(BrowserHistory.visited_at.desc(), BrowserHistory.id)
        .offset(MAX_HISTORY - 1)
    )
    old = list((await db.scalars(stale)).all())
    if old:
        await db.execute(delete(BrowserHistory).where(BrowserHistory.id.in_(old)))
    return row


@router.delete("/history/{entry_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_history_entry(
    entry_id: uuid.UUID,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> None:
    row = await db.get(BrowserHistory, entry_id)
    if not row or row.user_id != user.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "History entry not found")
    await db.delete(row)


@router.delete("/history", status_code=status.HTTP_204_NO_CONTENT)
async def clear_history(
    user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)
) -> None:
    await db.execute(delete(BrowserHistory).where(BrowserHistory.user_id == user.id))


# ---------- downloads (files saved into the member's Files) ----------


@router.get("/downloads", response_model=list[DownloadOut])
async def list_downloads(
    user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)
) -> list[DownloadOut]:
    rows = await db.execute(
        select(BrowserDownload, FileNode)
        .join(FileNode, FileNode.id == BrowserDownload.file_id)
        .where(BrowserDownload.user_id == user.id, FileNode.trashed_at.is_(None))
        .order_by(BrowserDownload.created_at.desc(), BrowserDownload.id)
    )
    return [_download_out(d, f) for d, f in rows.all()]


def _download_out(d: BrowserDownload, f: FileNode) -> DownloadOut:
    return DownloadOut(
        id=d.id,
        file_id=f.id,
        name=f.name,
        size=f.size,
        mime=f.mime,
        source_url=d.source_url,
        created_at=d.created_at,
    )


@router.post("/downloads", response_model=DownloadOut, status_code=status.HTTP_201_CREATED)
async def record_download(
    body: DownloadIn, user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)
) -> DownloadOut:
    node = await db.get(FileNode, body.file_id)
    if (
        not node
        or node.owner_id != user.id
        or node.kind != KIND_FILE
        or node.trashed_at is not None
    ):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "File not found in your Files")
    existing = await db.scalar(
        select(BrowserDownload).where(
            BrowserDownload.user_id == user.id, BrowserDownload.file_id == node.id
        )
    )
    if existing:
        if body.source_url:
            existing.source_url = body.source_url
        row = existing
    else:
        row = BrowserDownload(user_id=user.id, file_id=node.id, source_url=body.source_url)
        db.add(row)
    await db.flush()
    await db.refresh(row)
    return _download_out(row, node)


@router.delete("/downloads/{download_id}", status_code=status.HTTP_204_NO_CONTENT)
async def remove_download(
    download_id: uuid.UUID,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> None:
    """Removes the record only; the file stays in Files."""
    row = await db.get(BrowserDownload, download_id)
    if not row or row.user_id != user.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Download not found")
    await db.delete(row)
