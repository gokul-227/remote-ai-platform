"""RAP-F-021: a recruiter in several organisations chooses which one to act for."""

import uuid

import pytest
from auth_support import token_for
from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from app.domains.auth.models import User, UserRole
from app.domains.companies.models import CompanyProfile, OrganisationMember
from app.domains.jobs.models import JobPost


async def _user(db: AsyncSession) -> User:
    user = User(id=uuid.uuid4(), auth_subject=str(uuid.uuid4()), email=f"r-{uuid.uuid4().hex[:6]}@example.com",
                full_name="Rae Recruiter", role=UserRole.COMPANY, is_active=True)
    db.add(user)
    await db.flush()
    return user


async def _org(db: AsyncSession, name: str, job_title: str) -> CompanyProfile:
    owner = await _user(db)
    org = CompanyProfile(user_id=owner.id, name=name)
    db.add(org)
    await db.flush()
    db.add(JobPost(company_id=org.id, title=job_title, slug=f"j-{uuid.uuid4().hex[:6]}", description="x",
                   company_name=name, source="DIRECT", skills=[]))
    return org


@pytest.mark.asyncio
async def test_recruiter_of_two_organisations_switches_and_outsider_is_refused(client: AsyncClient, db: AsyncSession):
    a, b, c = await _org(db, "Alpha", "Alpha role"), await _org(db, "Beta", "Beta role"), await _org(db, "Gamma", "Gamma role")
    rae = await _user(db)
    db.add(OrganisationMember(company_id=a.id, user_id=rae.id, role="recruiter", status="active"))
    db.add(OrganisationMember(company_id=b.id, user_id=rae.id, role="recruiter", status="active"))
    # A viewer-only membership does not allow hiring for that organisation.
    db.add(OrganisationMember(company_id=c.id, user_id=rae.id, role="member", status="active"))
    await db.commit()
    h = {"Authorization": f"Bearer {token_for(rae)}"}

    def titles(res):
        assert res.status_code == 200, res.text
        return [j["title"] for j in res.json()]

    # No choice: the first membership, as before.
    assert titles(await client.get("/api/v1/jobs/company", headers=h)) == ["Alpha role"]
    assert titles(await client.get("/api/v1/jobs/company", headers={**h, "X-Organisation-Id": str(b.id)})) == ["Beta role"]
    assert titles(await client.get(f"/api/v1/jobs/company?organisation_id={a.id}", headers=h)) == ["Alpha role"]
    # Posting goes to the chosen organisation.
    posted = await client.post(
        "/api/v1/jobs", headers={**h, "X-Organisation-Id": str(b.id)}, json={"title": "New Beta role", "description": "Build things."}
    )
    assert posted.status_code == 201, posted.text
    assert posted.json()["company_id"] == str(b.id)

    # Not a hiring member of Gamma, and no member of a random organisation: refused, never another org.
    for org_id in (c.id, uuid.uuid4()):
        res = await client.get("/api/v1/jobs/company", headers={**h, "X-Organisation-Id": str(org_id)})
        assert res.status_code == 403
    # Gamma is still readable as the member's organisation page.
    me = await client.get("/api/v1/companies/me", headers={**h, "X-Organisation-Id": str(c.id)})
    assert me.json()["name"] == "Gamma"
    # A malformed value is ignored.
    assert titles(await client.get("/api/v1/jobs/company", headers={**h, "X-Organisation-Id": "nope"})) == ["Alpha role"]
