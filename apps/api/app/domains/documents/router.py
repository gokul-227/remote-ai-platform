"""
Documents domain FastAPI router — built-in Docs, Sheets and Slides.

Access, highest first: owner (everything) → EDIT share or a member of the
linked project / party to the linked contract (edit) → COMMENT share → VIEW
share. A share link (header `X-Document-Link`) adds the link's scope for a
signed-in member while it is unexpired and unrevoked; organisation links only
for members of the link's organisation. Everyone else gets 404. Saves need the
version they were made from.
"""

import copy
import hashlib
import json
import secrets
import uuid
from contextvars import ContextVar
from datetime import UTC, datetime, timedelta
from typing import Any, Literal

from fastapi import APIRouter, Depends, Header, HTTPException, Query, Response, status
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import Select, and_, case, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.domains.auth.dependencies import get_current_user
from app.domains.auth.models import User
from app.domains.companies.access import member_company_ids
from app.domains.contracts.lifecycle import party_of
from app.domains.contracts.models import Contract
from app.domains.documents.models import (
    Document,
    DocumentComment,
    DocumentShare,
    DocumentShareLink,
    DocumentVersion,
)
from app.domains.documents.schemas import DocumentSummary
from app.domains.projects.models import Project
from app.domains.projects.router import accessible_project_ids, can_access
from app.services.notifications import notify_user

# The share-link token the current request presented (X-Document-Link). Set by
# a router-level async dependency, so it is visible to every handler of the request.
_link_token: ContextVar[str | None] = ContextVar("document_link_token", default=None)


async def _capture_link(x_document_link: str | None = Header(default=None, max_length=128)):
    marker = _link_token.set(x_document_link or None)
    try:
        yield
    finally:
        _link_token.reset(marker)


router = APIRouter(prefix="/documents", tags=["Documents"], dependencies=[Depends(_capture_link)])

MAX_CONTENT_BYTES = 1_000_000
KEEP_VERSIONS = 100
RANK = {"VIEW": 1, "COMMENT": 2, "EDIT": 3, "OWNER": 4}
EMPTY: dict[str, dict[str, Any]] = {
    "DOC": {"type": "doc", "content": [{"type": "paragraph"}]},
    "SHEET": {"cells": {}, "cols": 26, "rows": 100},
    "SLIDES": {"slides": [{"title": "Title", "body": ""}]},
}


def _content(v: dict[str, Any]) -> dict[str, Any]:
    if len(json.dumps(v)) > MAX_CONTENT_BYTES:
        raise ValueError("content is larger than 1 MB")
    return v


class DocumentCreate(BaseModel):
    kind: Literal["DOC", "SHEET", "SLIDES"]
    title: str = Field(min_length=1, max_length=255)
    content: dict[str, Any] | None = None
    project_id: uuid.UUID | None = None
    contract_id: uuid.UUID | None = None

    _c = field_validator("content")(lambda cls, v: _content(v) if v is not None else v)


class DocumentSave(BaseModel):
    expected_version: int
    title: str | None = Field(default=None, min_length=1, max_length=255)
    content: dict[str, Any] | None = None

    _c = field_validator("content")(lambda cls, v: _content(v) if v is not None else v)


class ShareIn(BaseModel):
    user_id: uuid.UUID
    role: Literal["VIEW", "COMMENT", "EDIT"]


class CommentIn(BaseModel):
    body: str = Field(min_length=1, max_length=5000)
    anchor: str | None = Field(default=None, max_length=255)


class DocumentOut(DocumentSummary):
    content: dict[str, Any]


def _hash(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def _aware(at: datetime) -> datetime:
    return at if at.tzinfo else at.replace(tzinfo=UTC)


async def _link_role(db: AsyncSession, doc: Document, user: User, token: str | None, *, hashed: bool = False) -> int:
    """Rank granted by a presented share link, 0 when it is missing, wrong, expired, revoked or out of audience."""
    if not token:
        return 0
    link = await db.scalar(
        select(DocumentShareLink).where(
            DocumentShareLink.token_hash == (token if hashed else _hash(token)), DocumentShareLink.document_id == doc.id
        )
    )
    if link is None or link.revoked_at is not None:
        return 0
    if link.expires_at is not None and _aware(link.expires_at) <= datetime.now(UTC):
        return 0
    if link.audience == "ORG" and (link.company_id is None or link.company_id not in await member_company_ids(db, user.id)):
        return 0
    return RANK[link.role]


async def _role(db: AsyncSession, doc: Document, user: User, link: str | None = None, *, hashed: bool = False) -> str | None:
    if doc.owner_id == user.id:
        return "OWNER"
    best = await _link_role(db, doc, user, link, hashed=hashed)
    share = await db.scalar(
        select(DocumentShare).where(DocumentShare.document_id == doc.id, DocumentShare.user_id == user.id)
    )
    if share:
        best = max(best, RANK[share.role])
    if best < RANK["EDIT"] and doc.project_id:
        project = await db.get(Project, doc.project_id)
        if project is not None and await can_access(project, user, db):
            best = RANK["EDIT"]
    if best < RANK["EDIT"] and doc.contract_id:
        contract = await db.get(Contract, doc.contract_id)
        if contract is not None and not contract.is_deleted and party_of(contract, user.id):
            best = RANK["EDIT"]
    return next((k for k, v in RANK.items() if v == best), None) if best else None


async def _doc(
    db: AsyncSession, doc_id: uuid.UUID, user: User, need: str = "VIEW", *, lock: bool = False,
) -> tuple[Document, str]:
    # Serialize revision creation in PostgreSQL. Re-read after acquiring the lock,
    # even when this session already cached the document, so expected_version is
    # checked against the winner's committed revision rather than stale state.
    doc = await db.scalar(
        select(Document).where(Document.id == doc_id).with_for_update().execution_options(populate_existing=True)
    ) if lock else await db.get(Document, doc_id)
    role = await _role(db, doc, user, _link_token.get()) if doc and not doc.is_deleted else None
    if doc is None or role is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Document not found")
    if RANK[role] < RANK[need]:
        raise HTTPException(status.HTTP_403_FORBIDDEN, f"You need {need.lower()} access")
    return doc, role


def _text_of(node: Any) -> str:
    """The plain text inside an editor node."""
    if not isinstance(node, dict):
        return ""
    if isinstance(node.get("text"), str):
        return str(node["text"])
    inner = node.get("content")
    return "".join(_text_of(c) for c in inner) if isinstance(inner, list) else ""


def preview_of(kind: str, content: dict[str, Any]) -> dict[str, Any]:
    """The start of a file, cut short: never the whole content. Old or odd content gives an empty preview."""
    if kind == "SHEET":
        sheets = content.get("sheets")
        first = sheets[0] if isinstance(sheets, list) and sheets and isinstance(sheets[0], dict) else content
        cells = first.get("cells")
        cells = cells if isinstance(cells, dict) else {}
        # Formulas are worked out in the browser, so their cells stay empty here.
        shown = {k: "" if str(v or "").startswith("=") else str(v or "")[:16] for k, v in cells.items()}
        return {"rows": [[shown.get(f"{c}{r}", "") for c in "ABCDE"] for r in range(1, 10)]}
    if kind == "SLIDES":
        slides = content.get("slides")
        slides = slides if isinstance(slides, list) else []
        first = slides[0] if slides and isinstance(slides[0], dict) else {}
        out: dict[str, Any] = {
            "title": str(first.get("title") or "")[:80], "body": str(first.get("body") or "")[:160], "count": len(slides),
        }
        # The look of the first slide, so the picture matches the file.
        look = {"theme": content.get("theme"), "layout": first.get("layout"), "bg": first.get("bg"), "body2": first.get("body2")}
        out.update({k: v[:160] for k, v in look.items() if isinstance(v, str) and v})
        return out
    lines: list[dict[str, Any]] = []
    todo = list(content.get("content") or []) if isinstance(content.get("content"), list) else []
    while todo and len(lines) < 14:
        node = todo.pop(0)
        if not isinstance(node, dict):
            continue
        if node.get("type") in ("bulletList", "orderedList", "listItem", "blockquote", "taskList", "taskItem"):
            todo = list(node.get("content") or []) + todo
            continue
        if node.get("type") == "table":
            todo = list(node.get("content") or []) + todo
            continue
        cells = node.get("content") if node.get("type") == "tableRow" else None
        if text := (" | ".join(_text_of(c) for c in cells) if isinstance(cells, list) else _text_of(node)).strip(" |"):
            lines.append({"text": text[:90], "heading": node.get("type") == "heading"})
    return {"lines": lines}


def _summary(doc: Document, role: str) -> DocumentSummary:
    return DocumentSummary(
        id=doc.id, kind=doc.kind, title=doc.title, owner_id=doc.owner_id, project_id=doc.project_id,
        contract_id=doc.contract_id, version=doc.version, updated_at=doc.updated_at, my_role=role,
    )


def _out(doc: Document, role: str) -> DocumentOut:
    return DocumentOut(**_summary(doc, role).model_dump(), content=doc.content)


async def _snapshot(db: AsyncSession, doc: Document, author: uuid.UUID) -> None:
    db.add(DocumentVersion(document_id=doc.id, version=doc.version, title=doc.title, content=doc.content, author_id=author))
    await db.flush()
    old = (await db.execute(
        select(DocumentVersion).where(DocumentVersion.document_id == doc.id)
        .order_by(DocumentVersion.version.desc()).offset(KEEP_VERSIONS)
    )).scalars().all()
    for v in old:
        await db.delete(v)


@router.post("", response_model=DocumentOut, status_code=status.HTTP_201_CREATED)
async def create_document(
    payload: DocumentCreate, current_user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)
) -> DocumentOut:
    if payload.project_id:
        project = await db.get(Project, payload.project_id)
        if project is None or not await can_access(project, current_user, db):
            raise HTTPException(status.HTTP_404_NOT_FOUND, "Project not found")
    if payload.contract_id:
        contract = await db.get(Contract, payload.contract_id)
        if contract is None or contract.is_deleted or not party_of(contract, current_user.id):
            raise HTTPException(status.HTTP_404_NOT_FOUND, "Contract not found")
    doc = Document(
        owner_id=current_user.id, kind=payload.kind, title=payload.title.strip(),
        content={k: v for k, v in (payload.content or EMPTY[payload.kind]).items() if k != "_office_review"}, project_id=payload.project_id, contract_id=payload.contract_id,
    )
    db.add(doc)
    await db.flush()
    await _snapshot(db, doc, current_user.id)
    await db.refresh(doc)
    return _out(doc, "OWNER")


def visible_documents(user: User) -> Select[Document, str]:
    """Resolve the highest direct or workspace role before applying the page limit."""
    contracts = select(Contract.id).where(
        Contract.is_deleted.is_(False), or_(Contract.client_id == user.id, Contract.worker_id == user.id)
    )
    edit = or_(Document.project_id.in_(accessible_project_ids(user)), Document.contract_id.in_(contracts))
    owner = Document.owner_id == user.id
    role = case((owner, "OWNER"), (edit, "EDIT"), else_=DocumentShare.role)
    return (select(Document, role)
            .outerjoin(DocumentShare, and_(DocumentShare.document_id == Document.id,
                                           DocumentShare.user_id == user.id))
            .where(or_(owner, edit, DocumentShare.role.is_not(None))))


@router.get("", response_model=list[DocumentSummary])
async def list_documents(
    response: Response,
    kind: str | None = None,
    project_id: uuid.UUID | None = None,
    contract_id: uuid.UUID | None = None,
    q: str | None = Query(None, max_length=100),
    trash: bool = False,
    preview: bool = Query(False, description="Include the first lines, cells or slide of each file"),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[DocumentSummary]:
    shared = select(DocumentShare.document_id).where(DocumentShare.user_id == current_user.id)
    query = visible_documents(current_user).where(Document.is_deleted.is_(trash))
    if trash:
        query = query.where(Document.owner_id == current_user.id, Document.trashed_at >= datetime.now(UTC) - timedelta(days=30))
    if project_id:
        query = query.where(Document.project_id == project_id)
    elif contract_id:
        query = query.where(Document.contract_id == contract_id)
    else:
        query = query.where(or_(Document.owner_id == current_user.id, Document.id.in_(shared)))
    if kind:
        query = query.where(Document.kind == kind)
    if q:
        query = query.where(Document.title.ilike(f"%{q.strip()}%"))
    out = []
    for doc, role in await db.execute(query.order_by(Document.updated_at.desc(), Document.id).limit(200)):
        row = _summary(doc, role)
        if preview:
            row.preview = preview_of(doc.kind, doc.content or {})
        out.append(row)
    response.headers["X-Total-Count"] = str(len(out))
    return out


class LinkIn(BaseModel):
    role: Literal["VIEW", "COMMENT", "EDIT"]
    audience: Literal["ANYONE", "ORG"] = "ANYONE"
    # Required for ORG links: an organisation the owner belongs to.
    company_id: uuid.UUID | None = None
    expires_at: datetime | None = None


class LinkOut(BaseModel):
    id: str
    role: str
    audience: str
    company_id: str | None = None
    expires_at: str | None = None
    revoked_at: str | None = None
    active: bool
    created_at: str | None = None


class LinkCreatedOut(LinkOut):
    token: str  # shown once; only its hash is stored


class LinkResolvedOut(BaseModel):
    document_id: str
    kind: str
    title: str
    my_role: str


class VersionOut(BaseModel):
    version: int
    title: str
    author: str | None = None
    created_at: datetime


class ShareOut(BaseModel):
    user_id: str
    full_name: str | None = None
    role: str


class ShareChangeOut(BaseModel):
    user_id: str
    role: str | None = None


class CommentOut(BaseModel):
    id: str
    author_id: str | None = None
    author: str | None = None
    anchor: str | None = None
    body: str
    resolved: bool
    created_at: datetime


class IdOut(BaseModel):
    id: str


class CommentResolvedOut(BaseModel):
    id: str
    resolved: bool


class PresenceMemberOut(BaseModel):
    user_id: str
    name: str | None = None
    cursor: dict[str, Any] | None = None
    is_me: bool


class PresenceOut(BaseModel):
    members: list[PresenceMemberOut]
    expires_after_seconds: int
    version: int


class LinkResolveIn(BaseModel):
    token: str = Field(min_length=16, max_length=128)


def _link_out(link: DocumentShareLink) -> dict[str, Any]:
    expired = link.expires_at is not None and _aware(link.expires_at) <= datetime.now(UTC)
    return {
        "id": str(link.id), "role": link.role, "audience": link.audience,
        "company_id": str(link.company_id) if link.company_id else None,
        "expires_at": link.expires_at.isoformat() if link.expires_at else None,
        "revoked_at": link.revoked_at.isoformat() if link.revoked_at else None,
        "active": link.revoked_at is None and not expired,
        "created_at": link.created_at.isoformat() if link.created_at else None,
    }


@router.post("/links/resolve", response_model=LinkResolvedOut)
async def resolve_link(
    payload: LinkResolveIn, current_user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    """Which document a link opens and with what access; 404 for invalid, expired, revoked or out-of-audience links."""
    link = await db.scalar(select(DocumentShareLink).where(DocumentShareLink.token_hash == _hash(payload.token)))
    doc = await db.get(Document, link.document_id) if link else None
    role = await _role(db, doc, current_user, payload.token) if doc and not doc.is_deleted and await _link_role(db, doc, current_user, payload.token) else None
    if doc is None or role is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "This link isn’t valid or has expired")
    return {"document_id": str(doc.id), "kind": doc.kind, "title": doc.title, "my_role": role}


@router.get("/{doc_id}", response_model=DocumentOut)
async def get_document(doc_id: uuid.UUID, current_user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)) -> DocumentOut:
    doc, role = await _doc(db, doc_id, current_user)
    return _out(doc, role)


@router.put("/{doc_id}", response_model=DocumentOut)
async def save_document(
    doc_id: uuid.UUID, payload: DocumentSave, current_user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)
) -> DocumentOut:
    doc, role = await _doc(db, doc_id, current_user, "EDIT", lock=True)
    if payload.expected_version != doc.version:
        raise HTTPException(status.HTTP_409_CONFLICT, "Someone else saved a newer version; reload to see it")
    if payload.title is not None:
        doc.title = payload.title.strip()
    if payload.content is not None:
        incoming = copy.deepcopy(payload.content)
        incoming.pop("_office_review", None)
        if "_office_review" in doc.content:
            incoming["_office_review"] = doc.content["_office_review"]
        try:
            _content(incoming)
        except ValueError as exc:
            raise HTTPException(422, "Document and review history exceed the size limit") from exc
        doc.content = incoming
    doc.version += 1
    doc.updated_at = datetime.now(UTC)
    await db.flush()
    await _snapshot(db, doc, current_user.id)
    await db.refresh(doc)
    return _out(doc, role)


@router.delete("/{doc_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_document(doc_id: uuid.UUID, current_user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)) -> None:
    doc, _ = await _doc(db, doc_id, current_user, "OWNER")
    doc.is_deleted = True
    doc.trashed_at = datetime.now(UTC)


@router.post("/{doc_id}/restore", status_code=204)
async def restore_document(
    doc_id: uuid.UUID, current_user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)
) -> None:
    doc = await db.scalar(select(Document).where(
        Document.id == doc_id, Document.owner_id == current_user.id, Document.is_deleted.is_(True),
        Document.trashed_at >= datetime.now(UTC) - timedelta(days=30),
    ).with_for_update())
    if doc is None:
        raise HTTPException(404, "Document not found")
    doc.is_deleted = False
    doc.trashed_at = None


@router.get("/{doc_id}/versions", response_model=list[VersionOut])
async def list_versions(doc_id: uuid.UUID, current_user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)) -> list[dict[str, Any]]:
    doc, _ = await _doc(db, doc_id, current_user)
    rows = await db.execute(
        select(DocumentVersion, User.full_name).outerjoin(User, User.id == DocumentVersion.author_id)
        .where(DocumentVersion.document_id == doc.id).order_by(DocumentVersion.version.desc()).limit(KEEP_VERSIONS)
    )
    return [{"version": v.version, "title": v.title, "author": name, "created_at": v.created_at} for v, name in rows.all()]


@router.post("/{doc_id}/versions/{version}/restore", response_model=DocumentOut)
async def restore_version(
    doc_id: uuid.UUID, version: int, expected_version: int | None = Query(None, ge=1),
    current_user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)
) -> DocumentOut:
    doc, role = await _doc(db, doc_id, current_user, "EDIT", lock=True)
    if expected_version is not None and expected_version != doc.version:
        raise HTTPException(409, "Someone saved a newer revision; reload before restoring")
    v = await db.scalar(select(DocumentVersion).where(DocumentVersion.document_id == doc.id, DocumentVersion.version == version))
    if v is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Version not found")
    doc.title, doc.content = v.title, v.content
    doc.version += 1
    doc.updated_at = datetime.now(UTC)
    await db.flush()
    await _snapshot(db, doc, current_user.id)
    await db.refresh(doc)
    return _out(doc, role)


@router.get("/{doc_id}/shares", response_model=list[ShareOut])
async def list_shares(doc_id: uuid.UUID, current_user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)) -> list[dict[str, Any]]:
    doc, _ = await _doc(db, doc_id, current_user)
    rows = await db.execute(
        select(DocumentShare, User.full_name).join(User, User.id == DocumentShare.user_id).where(DocumentShare.document_id == doc.id)
    )
    return [{"user_id": str(s.user_id), "full_name": n, "role": s.role} for s, n in rows.all()]


@router.post("/{doc_id}/shares", response_model=ShareChangeOut)
async def share_document(
    doc_id: uuid.UUID, payload: ShareIn, current_user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)
) -> dict[str, Any]:
    doc, _ = await _doc(db, doc_id, current_user, "OWNER")
    target = await db.get(User, payload.user_id)
    if target is None or not target.is_active or payload.user_id == current_user.id:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Choose another active member")
    from app.domains.network.router import _blocked_between

    if await _blocked_between(db, current_user.id, payload.user_id):
        raise HTTPException(status.HTTP_403_FORBIDDEN, "You can't share with this person")
    share = await db.scalar(select(DocumentShare).where(DocumentShare.document_id == doc.id, DocumentShare.user_id == payload.user_id))
    if share is None:
        db.add(DocumentShare(document_id=doc.id, user_id=payload.user_id, role=payload.role))
        await notify_user(db, payload.user_id, "Document shared with you", f"{current_user.full_name or 'Someone'} shared “{doc.title}”.", "document", link=f"docs/{doc.id}")
    else:
        share.role = payload.role
    await db.flush()
    return {"user_id": str(payload.user_id), "role": payload.role}


@router.delete("/{doc_id}/shares/{user_id}", response_model=ShareChangeOut)
async def unshare_document(
    doc_id: uuid.UUID, user_id: uuid.UUID, current_user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)
) -> dict[str, Any]:
    doc, _ = await _doc(db, doc_id, current_user, "OWNER")
    share = await db.scalar(select(DocumentShare).where(DocumentShare.document_id == doc.id, DocumentShare.user_id == user_id))
    if share is not None:
        await db.delete(share)
    return {"user_id": str(user_id), "role": None}


@router.get("/{doc_id}/links", response_model=list[LinkOut])
async def list_links(doc_id: uuid.UUID, current_user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)) -> list[dict[str, Any]]:
    doc, _ = await _doc(db, doc_id, current_user, "OWNER")
    rows = await db.execute(
        select(DocumentShareLink).where(DocumentShareLink.document_id == doc.id).order_by(DocumentShareLink.created_at.desc())
    )
    return [_link_out(link) for link in rows.scalars()]


@router.post("/{doc_id}/links", status_code=status.HTTP_201_CREATED, response_model=LinkCreatedOut)
async def create_link(
    doc_id: uuid.UUID, payload: LinkIn, current_user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)
) -> dict[str, Any]:
    """Owner only. The token is returned once; only its hash is stored."""
    doc, _ = await _doc(db, doc_id, current_user, "OWNER")
    if doc.owner_id != current_user.id:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Only the owner can create links")
    if payload.audience == "ORG":
        if payload.company_id is None or payload.company_id not in await member_company_ids(db, current_user.id):
            raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Choose an organisation you belong to")
    elif payload.company_id is not None:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Only organisation links take an organisation")
    if payload.expires_at is not None and _aware(payload.expires_at) <= datetime.now(UTC):
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Expiry must be in the future")
    token = secrets.token_urlsafe(32)
    link = DocumentShareLink(
        document_id=doc.id, created_by_id=current_user.id, token_hash=_hash(token), role=payload.role,
        audience=payload.audience, company_id=payload.company_id,
        expires_at=_aware(payload.expires_at) if payload.expires_at else None, created_at=datetime.now(UTC),
    )
    db.add(link)
    await db.flush()
    return {**_link_out(link), "token": token}


@router.delete("/{doc_id}/links/{link_id}", response_model=LinkOut)
async def revoke_link(
    doc_id: uuid.UUID, link_id: uuid.UUID, current_user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)
) -> dict[str, Any]:
    doc, _ = await _doc(db, doc_id, current_user, "OWNER")
    link = await db.scalar(select(DocumentShareLink).where(DocumentShareLink.id == link_id, DocumentShareLink.document_id == doc.id))
    if link is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Link not found")
    if link.revoked_at is None:
        link.revoked_at = datetime.now(UTC)
        await db.flush()
    return _link_out(link)


@router.get("/{doc_id}/comments", response_model=list[CommentOut])
async def list_comments(doc_id: uuid.UUID, current_user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)) -> list[dict[str, Any]]:
    doc, _ = await _doc(db, doc_id, current_user)
    rows = await db.execute(
        select(DocumentComment, User.full_name).outerjoin(User, User.id == DocumentComment.author_id)
        .where(DocumentComment.document_id == doc.id).order_by(DocumentComment.created_at, DocumentComment.id)
    )
    return [
        {"id": str(c.id), "author_id": str(c.author_id) if c.author_id else None, "author": n, "anchor": c.anchor,
         "body": c.body, "resolved": c.resolved, "created_at": c.created_at}
        for c, n in rows.all()
    ]


@router.post("/{doc_id}/comments", status_code=status.HTTP_201_CREATED, response_model=IdOut)
async def add_comment(
    doc_id: uuid.UUID, payload: CommentIn, current_user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)
) -> dict[str, Any]:
    doc, _ = await _doc(db, doc_id, current_user, "COMMENT")
    c = DocumentComment(document_id=doc.id, author_id=current_user.id, anchor=payload.anchor, body=payload.body, created_at=datetime.now(UTC))
    db.add(c)
    await db.flush()
    if doc.owner_id != current_user.id:
        await notify_user(db, doc.owner_id, "New comment", f"{current_user.full_name or 'Someone'} commented on “{doc.title}”.", "document", link=f"docs/{doc.id}")
    return {"id": str(c.id)}


@router.post("/{doc_id}/comments/{comment_id}/resolve", response_model=CommentResolvedOut)
async def resolve_comment(
    doc_id: uuid.UUID, comment_id: uuid.UUID, current_user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)
) -> dict[str, Any]:
    doc, _ = await _doc(db, doc_id, current_user, "COMMENT")
    c = await db.get(DocumentComment, comment_id)
    if c is None or c.document_id != doc.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Comment not found")
    c.resolved = True
    return {"id": str(c.id), "resolved": True}


class ReviewIn(BaseModel):
    expected_version: int = Field(ge=1)
    content: dict[str, Any]
    note: str = Field(default="", max_length=2000)

    _c = field_validator("content")(_content)


class ReviewDecision(BaseModel):
    expected_version: int = Field(ge=1)
    decision: Literal["accept", "reject"]


def _body(content: dict[str, Any]) -> dict[str, Any]:
    return {k: v for k, v in content.items() if k != "_office_review"}


async def _review_revision(db: AsyncSession, doc: Document, user: User) -> None:
    try:
        _content(doc.content)
    except ValueError as exc:
        raise HTTPException(422, "Review history would exceed the document size limit") from exc
    doc.version += 1
    doc.updated_at = datetime.now(UTC)
    await db.flush()
    await _snapshot(db, doc, user.id)


@router.post("/{doc_id}/review", response_model=DocumentOut)
async def propose_review(
    doc_id: uuid.UUID, payload: ReviewIn,
    current_user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db),
) -> DocumentOut:
    doc, role = await _doc(db, doc_id, current_user, "EDIT", lock=True)
    if doc.kind != "DOC":
        raise HTTPException(422, "Review is available for text documents")
    if payload.expected_version != doc.version:
        raise HTTPException(409, "Reload the latest version before proposing changes")
    before, after = _body(doc.content), _body(payload.content)
    if before == after:
        raise HTTPException(422, "The proposal contains no changes")
    content = copy.deepcopy(doc.content)
    reviews = content.setdefault("_office_review", [])
    if len(reviews) >= 50:
        raise HTTPException(422, "Review history limit reached; create a new document to continue")
    reviews.append({"id": str(uuid.uuid4()), "author_id": str(current_user.id),
                    "author": current_user.full_name, "note": payload.note,
                    "before": before, "after": after, "status": "pending",
                    "created_at": datetime.now(UTC).isoformat()})
    doc.content = content
    await _review_revision(db, doc, current_user)
    return _out(doc, role)


@router.post("/{doc_id}/review/{review_id}", response_model=DocumentOut)
async def decide_review(
    doc_id: uuid.UUID, review_id: str, payload: ReviewDecision,
    current_user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db),
) -> DocumentOut:
    doc, role = await _doc(db, doc_id, current_user, "EDIT", lock=True)
    if payload.expected_version != doc.version:
        raise HTTPException(409, "Reload the latest version before reviewing")
    content = copy.deepcopy(doc.content)
    reviews = content.get("_office_review", [])
    review = next((r for r in reviews if r["id"] == review_id), None)
    if review is None:
        raise HTTPException(404, "Proposal not found")
    if review["status"] != "pending":
        raise HTTPException(409, "Proposal already reviewed")
    if payload.decision == "accept":
        if _body(content) != review["before"]:
            raise HTTPException(409, "Document changed since this proposal; submit a new proposal")
        content = copy.deepcopy(review["after"])
        content["_office_review"] = reviews
    review["status"] = "accepted" if payload.decision == "accept" else "rejected"
    review["reviewer_id"] = str(current_user.id)
    review["reviewed_at"] = datetime.now(UTC).isoformat()
    doc.content = content
    await _review_revision(db, doc, current_user)
    return _out(doc, role)


class CursorIn(BaseModel):
    """Where the caller's caret is: a text selection (Docs) or an active cell (Sheets)."""

    anchor: int | None = Field(default=None, ge=0, le=10_000_000)
    head: int | None = Field(default=None, ge=0, le=10_000_000)
    cell: str | None = Field(default=None, max_length=16, pattern=r"^[A-Za-z]{1,3}[0-9]{1,6}$")
    sheet: str | None = Field(default=None, max_length=100)


class PresenceIn(BaseModel):
    cursor: CursorIn | None = None


PRESENCE_SECONDS = 45


@router.post("/{doc_id}/presence", response_model=PresenceOut)
async def heartbeat_presence(
    doc_id: uuid.UUID,
    payload: PresenceIn | None = None,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    """Heartbeat plus live cursor: clients poll this every few seconds with their caret.

    Members are re-checked on every read: a member whose own access (share,
    project, contract or the link they joined with) was removed drops out.
    """
    from redis.asyncio import Redis
    from redis.exceptions import RedisError

    from app.core.config import settings

    doc, _ = await _doc(db, doc_id, current_user)
    key = settings.redis_key(f"document-presence:{doc.id}")
    cursors = settings.redis_key(f"document-cursors:{doc.id}")
    now = datetime.now(UTC).timestamp()
    request_token = _link_token.get()
    entry = json.dumps({
        "cursor": payload.cursor.model_dump(exclude_none=True) if payload and payload.cursor else None,
        "link_hash": _hash(request_token) if request_token else None,
    })
    try:
        async with Redis.from_url(settings.redis_url, socket_connect_timeout=1, socket_timeout=1) as cache:
            async with cache.pipeline(transaction=True) as pipe:
                pipe.zadd(key, {str(current_user.id): now})
                pipe.hset(cursors, str(current_user.id), entry)
                pipe.zremrangebyscore(key, "-inf", now - PRESENCE_SECONDS)
                pipe.expire(key, 60)
                pipe.expire(cursors, 60)
                pipe.zrange(key, 0, -1)
                pipe.hgetall(cursors)
                result = await pipe.execute()
    except (RedisError, OSError) as exc:
        raise HTTPException(503, "Document presence is temporarily unavailable") from exc

    def text(v: Any) -> str:
        return v.decode() if isinstance(v, bytes) else str(v)

    stored = {text(k): text(v) for k, v in (result[-1] or {}).items()}
    members = []
    for raw in result[-2]:
        uid = text(raw)
        try:
            info = json.loads(stored.get(uid, "{}"))
        except ValueError:
            info = {}
        member = await db.get(User, uuid.UUID(uid))
        if member and member.is_active and await _role(db, doc, member, info.get("link_hash"), hashed=True):
            members.append({
                "user_id": str(member.id), "name": member.full_name,
                "cursor": info.get("cursor"), "is_me": member.id == current_user.id,
            })
    return {"members": members, "expires_after_seconds": PRESENCE_SECONDS, "version": doc.version}
