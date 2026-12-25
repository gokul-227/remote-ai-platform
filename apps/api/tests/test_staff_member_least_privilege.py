"""Only global staff (super_admin, ops_admin, or no role rows) bypass member checks; it is audited (OD-2)."""

import uuid

import pytest
from auth_support import token_for
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.domains.admin.models import AuditEvent
from app.domains.admin.staff import StaffRole
from app.domains.auth.models import User, UserRole
from app.domains.companies.models import CompanyProfile
from app.domains.engineers.models import EngineerProfile
from app.domains.projects.models import Project


async def _user(db: AsyncSession, role: UserRole, *staff_roles: str) -> User:
    user = User(
        id=uuid.uuid4(),
        auth_subject=str(uuid.uuid4()),
        email=f"u-{uuid.uuid4().hex[:8]}@example.com",
        full_name="Person",
        role=role,
        is_active=True,
    )
    db.add(user)
    await db.flush()
    for r in staff_roles:
        db.add(StaffRole(user_id=user.id, role=r))
    await db.flush()
    return user


def _h(user: User) -> dict[str, str]:
    return {"Authorization": f"Bearer {token_for(user)}"}


async def _member_project(db: AsyncSession) -> Project:
    owner = await _user(db, UserRole.ENGINEER)
    company = CompanyProfile(user_id=owner.id, name="Member Org")
    db.add(company)
    await db.flush()
    project = Project(company_id=company.id, title="Private", description="d", status="ACTIVE")
    db.add(project)
    await db.flush()
    return project


@pytest.mark.asyncio
@pytest.mark.parametrize("roles", [("auditor",), ("support",), ("moderator",), ("eng_operator",)])
async def test_restricted_staff_get_no_member_bypass(client: AsyncClient, db: AsyncSession, roles):
    project = await _member_project(db)
    staff = await _user(db, UserRole.ADMIN, *roles)
    headers, project_id = _h(staff), project.id
    await db.commit()

    assert (await client.get(f"/api/v1/projects/{project_id}", headers=headers)).status_code == 403
    res = await client.patch(
        f"/api/v1/projects/{project_id}/status", json={"status": "CANCELLED"}, headers=headers
    )
    assert res.status_code == 403
    listed = (await client.get("/api/v1/projects", headers=headers)).json()
    items = listed["items"] if isinstance(listed, dict) else listed
    assert str(project_id) not in {p["id"] for p in items}


@pytest.mark.asyncio
async def test_restricted_staff_see_only_the_public_profile(client: AsyncClient, db: AsyncSession):
    member = await _user(db, UserRole.ENGINEER)
    profile = EngineerProfile(user_id=member.id, resume_url="resumes/private.pdf", is_public=True)
    db.add(profile)
    auditor = await _user(db, UserRole.ADMIN, "auditor")
    await db.flush()
    headers, profile_id = _h(auditor), profile.id
    await db.commit()
    res = await client.get(f"/api/v1/engineers/{profile_id}", headers=headers)
    assert res.status_code == 200
    assert "resume_url" not in res.json()


@pytest.mark.asyncio
@pytest.mark.parametrize("roles", [(), ("super_admin",), ("ops_admin",)])
async def test_global_staff_keep_access_and_it_is_audited(client: AsyncClient, db: AsyncSession, roles):
    project = await _member_project(db)
    staff = await _user(db, UserRole.ADMIN, *roles)
    headers, staff_id, project_id = _h(staff), staff.id, project.id
    await db.commit()

    assert (await client.get(f"/api/v1/projects/{project_id}", headers=headers)).status_code == 200
    db.expire_all()
    events = (
        await db.execute(
            select(AuditEvent).where(
                AuditEvent.actor_id == staff_id, AuditEvent.action == "staff.member_content_access"
            )
        )
    ).scalars().all()
    assert {(e.resource_type, e.resource_id) for e in events} == {("project", str(project_id))}
