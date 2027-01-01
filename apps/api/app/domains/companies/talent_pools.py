"""Talent pools and tags (RAP-F-056): an organisation's private lists of people to come back to.

Every hiring role of the organisation sees and edits its pools; nobody else does, and the people in
them are never told. A person can be added when they applied to one of the organisation's jobs or their
profile is public (what search and profiles already show), never when either side has blocked the
other, and never yourself. Deleting a person's account removes their entries (ON DELETE CASCADE); their
data export lists the entries about them (pool and tags), not who added them.

    GET    /companies/me/talent-pools                         pools with member counts
    POST   /companies/me/talent-pools                         create
    PATCH  /companies/me/talent-pools/{pool_id}               rename
    DELETE /companies/me/talent-pools/{pool_id}               delete (and its entries)
    GET    /companies/me/talent-pools/{pool_id}/members       people in the pool
    PUT    /companies/me/talent-pools/{pool_id}/members/{user_id}   add, or replace the tags
    DELETE /companies/me/talent-pools/{pool_id}/members/{user_id}   remove
    GET    /companies/me/talent-pools/people/{user_id}        the pools one person is in
"""

import uuid
from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException, Response
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import exists, func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.domains.applications.models import JobApplication
from app.domains.auth.dependencies import require_role
from app.domains.auth.models import User, UserRole
from app.domains.billing.hiring import require_hiring
from app.domains.companies.access import resolve_company_for
from app.domains.companies.models import HIRING_ROLES, CompanyProfile, TalentPool, TalentPoolMember
from app.domains.engineers.models import EngineerProfile
from app.domains.jobs.models import JobPost
from app.domains.meetings.router import _blocked_pair

router = APIRouter(prefix="/companies/me/talent-pools", tags=["Company Profiles"])

MAX_POOLS = 50
MAX_MEMBERS = 2000
MAX_TAGS = 10


class PoolIn(BaseModel):
    name: str = Field(min_length=1, max_length=80)

    @field_validator("name")
    @classmethod
    def _clean(cls, v: str) -> str:
        v = " ".join(v.split())
        if not v:
            raise ValueError("name the pool")
        return v


class PoolOut(BaseModel):
    id: uuid.UUID
    name: str
    members: int
    created_at: datetime


class MemberIn(BaseModel):
    tags: list[str] = Field(default_factory=list, max_length=MAX_TAGS)

    @field_validator("tags")
    @classmethod
    def _tags(cls, v: list[str]) -> list[str]:
        out: list[str] = []
        for tag in v:
            tag = " ".join(str(tag).split())[:30]
            if tag and tag.lower() not in {t.lower() for t in out}:
                out.append(tag)
        return out


class MemberOut(BaseModel):
    user_id: uuid.UUID
    engineer_profile_id: uuid.UUID | None
    full_name: str | None
    headline: str | None
    primary_role: str | None
    skills: list[str]
    tags: list[str]
    added_at: datetime


class PersonPool(BaseModel):
    pool_id: uuid.UUID
    name: str
    tags: list[str]


async def _company(db: AsyncSession, user: User) -> CompanyProfile:
    company = await resolve_company_for(db, user, HIRING_ROLES)
    if company is None:
        raise HTTPException(404, "Create your organisation profile first")
    await require_hiring(db, user, company)
    return company


async def _pool(db: AsyncSession, company: CompanyProfile, pool_id: uuid.UUID) -> TalentPool:
    pool = await db.get(TalentPool, pool_id)
    if pool is None or pool.company_id != company.id:
        raise HTTPException(404, "Talent pool not found")
    return pool


async def _counts(
    db: AsyncSession, pool_ids: list[uuid.UUID], viewer: User
) -> dict[uuid.UUID, int]:
    rows = await db.execute(
        select(TalentPoolMember.pool_id, func.count())
        .where(TalentPoolMember.pool_id.in_(pool_ids), TalentPoolMember.user_id != viewer.id)
        .group_by(TalentPoolMember.pool_id)
    )
    return {pid: int(n) for pid, n in rows.all()}


@router.get("", response_model=list[PoolOut])
async def list_pools(
    user: User = Depends(require_role(UserRole.COMPANY, UserRole.ADMIN)),
    db: AsyncSession = Depends(get_db),
) -> list[PoolOut]:
    company = await resolve_company_for(db, user, HIRING_ROLES)
    if company is None:
        return []
    await require_hiring(db, user, company)
    pools = list(
        (
            await db.execute(
                select(TalentPool)
                .where(TalentPool.company_id == company.id)
                .order_by(TalentPool.name)
            )
        ).scalars()
    )
    counts = await _counts(db, [p.id for p in pools], user)
    return [
        PoolOut(id=p.id, name=p.name, members=counts.get(p.id, 0), created_at=p.created_at)
        for p in pools
    ]


async def _name_free(
    db: AsyncSession, company: CompanyProfile, name: str, except_id: uuid.UUID | None = None
) -> None:
    query = select(TalentPool.id).where(
        TalentPool.company_id == company.id, func.lower(TalentPool.name) == name.lower()
    )
    if except_id is not None:
        query = query.where(TalentPool.id != except_id)
    if await db.scalar(query):
        raise HTTPException(409, "A pool with that name already exists")


@router.post("", response_model=PoolOut, status_code=201)
async def create_pool(
    body: PoolIn,
    user: User = Depends(require_role(UserRole.COMPANY, UserRole.ADMIN)),
    db: AsyncSession = Depends(get_db),
) -> PoolOut:
    company = await _company(db, user)
    count = await db.scalar(
        select(func.count()).select_from(TalentPool).where(TalentPool.company_id == company.id)
    )
    if (count or 0) >= MAX_POOLS:
        raise HTTPException(409, f"An organisation can have up to {MAX_POOLS} pools")
    await _name_free(db, company, body.name)
    pool = TalentPool(company_id=company.id, name=body.name, created_by=user.id)
    db.add(pool)
    try:
        await db.commit()
    except IntegrityError as exc:
        await db.rollback()
        raise HTTPException(409, "A pool with that name already exists") from exc
    await db.refresh(pool)
    return PoolOut(id=pool.id, name=pool.name, members=0, created_at=pool.created_at)


@router.patch("/{pool_id}", response_model=PoolOut)
async def rename_pool(
    pool_id: uuid.UUID,
    body: PoolIn,
    user: User = Depends(require_role(UserRole.COMPANY, UserRole.ADMIN)),
    db: AsyncSession = Depends(get_db),
) -> PoolOut:
    company = await _company(db, user)
    pool = await _pool(db, company, pool_id)
    await _name_free(db, company, body.name, pool.id)
    pool.name = body.name
    await db.commit()
    counts = await _counts(db, [pool.id], user)
    return PoolOut(
        id=pool.id, name=pool.name, members=counts.get(pool.id, 0), created_at=pool.created_at
    )


@router.delete("/{pool_id}", status_code=204)
async def delete_pool(
    pool_id: uuid.UUID,
    user: User = Depends(require_role(UserRole.COMPANY, UserRole.ADMIN)),
    db: AsyncSession = Depends(get_db),
) -> Response:
    company = await _company(db, user)
    pool = await _pool(db, company, pool_id)
    for member in (
        await db.execute(select(TalentPoolMember).where(TalentPoolMember.pool_id == pool.id))
    ).scalars():
        await db.delete(member)  # explicit: SQLite test runs do not enforce ON DELETE CASCADE
    await db.delete(pool)
    await db.commit()
    return Response(status_code=204)


@router.get("/{pool_id}/members", response_model=list[MemberOut])
async def list_members(
    pool_id: uuid.UUID,
    user: User = Depends(require_role(UserRole.COMPANY, UserRole.ADMIN)),
    db: AsyncSession = Depends(get_db),
) -> list[MemberOut]:
    company = await _company(db, user)
    pool = await _pool(db, company, pool_id)
    rows = await db.execute(
        select(TalentPoolMember, User, EngineerProfile)
        .join(User, User.id == TalentPoolMember.user_id)
        .outerjoin(EngineerProfile, EngineerProfile.user_id == User.id)
        .where(TalentPoolMember.pool_id == pool.id, TalentPoolMember.user_id != user.id)
        .order_by(TalentPoolMember.created_at.desc())
        .limit(MAX_MEMBERS)
    )
    return [
        MemberOut(
            user_id=person.id,
            engineer_profile_id=profile.id if profile else None,
            full_name=person.full_name,
            headline=profile.headline if profile else None,
            primary_role=profile.primary_role if profile else None,
            skills=list(profile.skills or [])[:12] if profile else [],
            tags=list(member.tags or []),
            added_at=member.created_at,
        )
        for member, person, profile in rows.all()
    ]


async def _may_add(
    db: AsyncSession, company: CompanyProfile, adder: User, person_id: uuid.UUID
) -> None:
    if person_id == adder.id:
        raise HTTPException(422, "You can’t add yourself to a talent pool")
    person = await db.get(User, person_id)
    if person is None or not person.is_active or person.role == UserRole.ADMIN:
        raise HTTPException(404, "Person not found")
    applied = await db.scalar(
        select(
            exists().where(
                JobApplication.user_id == person_id,
                JobApplication.job_id == JobPost.id,
                JobPost.company_id == company.id,
            )
        )
    )
    public = await db.scalar(
        select(
            exists().where(
                EngineerProfile.user_id == person_id, EngineerProfile.is_public.is_(True)
            )
        )
    )
    if not applied and not public:
        raise HTTPException(404, "Person not found")
    if await db.scalar(select(_blocked_pair(adder.id, person_id))):
        raise HTTPException(422, "You can’t add this person")


@router.put("/{pool_id}/members/{person_id}", response_model=list[PersonPool])
async def put_member(
    pool_id: uuid.UUID,
    person_id: uuid.UUID,
    body: MemberIn,
    user: User = Depends(require_role(UserRole.COMPANY, UserRole.ADMIN)),
    db: AsyncSession = Depends(get_db),
) -> list[PersonPool]:
    company = await _company(db, user)
    pool = await _pool(db, company, pool_id)
    member = await db.scalar(
        select(TalentPoolMember).where(
            TalentPoolMember.pool_id == pool.id, TalentPoolMember.user_id == person_id
        )
    )
    if member is None:
        await _may_add(db, company, user, person_id)
        size = await db.scalar(
            select(func.count())
            .select_from(TalentPoolMember)
            .where(TalentPoolMember.pool_id == pool.id)
        )
        if (size or 0) >= MAX_MEMBERS:
            raise HTTPException(409, f"A pool can hold up to {MAX_MEMBERS} people")
        member = TalentPoolMember(pool_id=pool.id, user_id=person_id, added_by=user.id, tags=[])
        db.add(member)
    member.tags = body.tags
    try:
        await db.commit()
    except IntegrityError:  # added by a teammate at the same moment: keep theirs, then retag
        await db.rollback()
    return await _person_pools(db, company, person_id)


@router.delete("/{pool_id}/members/{person_id}", status_code=204)
async def remove_member(
    pool_id: uuid.UUID,
    person_id: uuid.UUID,
    user: User = Depends(require_role(UserRole.COMPANY, UserRole.ADMIN)),
    db: AsyncSession = Depends(get_db),
) -> Response:
    company = await _company(db, user)
    pool = await _pool(db, company, pool_id)
    member = await db.scalar(
        select(TalentPoolMember).where(
            TalentPoolMember.pool_id == pool.id, TalentPoolMember.user_id == person_id
        )
    )
    if member is None:
        raise HTTPException(404, "Not in this pool")
    await db.delete(member)
    await db.commit()
    return Response(status_code=204)


async def _person_pools(
    db: AsyncSession, company: CompanyProfile, person_id: uuid.UUID
) -> list[PersonPool]:
    rows = await db.execute(
        select(TalentPool, TalentPoolMember.tags)
        .join(TalentPoolMember, TalentPoolMember.pool_id == TalentPool.id)
        .where(TalentPool.company_id == company.id, TalentPoolMember.user_id == person_id)
        .order_by(TalentPool.name)
    )
    return [PersonPool(pool_id=p.id, name=p.name, tags=list(tags or [])) for p, tags in rows.all()]


@router.get("/people/{person_id}", response_model=list[PersonPool])
async def pools_of_person(
    person_id: uuid.UUID,
    user: User = Depends(require_role(UserRole.COMPANY, UserRole.ADMIN)),
    db: AsyncSession = Depends(get_db),
) -> list[PersonPool]:
    company = await _company(db, user)
    if person_id == user.id:
        return []
    return await _person_pools(db, company, person_id)
