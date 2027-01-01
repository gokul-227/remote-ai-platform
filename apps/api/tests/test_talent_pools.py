"""RAP-F-056: talent pools are the organisation's, private, and only hold people it could already see."""

import uuid

import pytest
from auth_support import token_for
from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from app.domains.applications.models import JobApplication
from app.domains.auth.export import build_export
from app.domains.auth.models import User, UserRole
from app.domains.companies.models import CompanyProfile, OrganisationMember
from app.domains.engineers.models import EngineerProfile
from app.domains.jobs.models import JobPost
from app.domains.network.models import UserBlock

URL = "/api/v1/companies/me/talent-pools"


async def _user(db: AsyncSession, role=UserRole.ENGINEER, name="Pat Example") -> User:
    user = User(id=uuid.uuid4(), auth_subject=str(uuid.uuid4()), email=f"u-{uuid.uuid4().hex[:6]}@example.com",
                full_name=name, role=role, is_active=True)
    db.add(user)
    await db.flush()
    return user


def h(user: User) -> dict[str, str]:
    return {"Authorization": f"Bearer {token_for(user)}"}


async def _setup(db: AsyncSession):
    owner = await _user(db, UserRole.COMPANY, "Olu Owner")
    org = CompanyProfile(user_id=owner.id, name="Acme")
    db.add(org)
    await db.flush()
    mate = await _user(db, UserRole.COMPANY, "Rae Recruiter")
    db.add(OrganisationMember(company_id=org.id, user_id=mate.id, role="recruiter", status="active"))
    job = JobPost(company_id=org.id, title="Writer", slug=f"w-{uuid.uuid4().hex[:6]}", description="x",
                  company_name="Acme", source="DIRECT", skills=[])
    db.add(job)
    public = await _user(db, name="Pia Public")
    db.add(EngineerProfile(user_id=public.id, headline="Writer", skills=["Copy"], is_public=True))
    private = await _user(db, name="Pri Private")
    db.add(EngineerProfile(user_id=private.id, skills=["Copy"], is_public=False))
    applicant = await _user(db, name="Ann Applicant")
    db.add(EngineerProfile(user_id=applicant.id, skills=["Copy"], is_public=False))
    await db.flush()
    db.add(JobApplication(user_id=applicant.id, job_id=job.id, status="SUBMITTED"))
    await db.commit()
    return owner, mate, org, public, private, applicant


@pytest.mark.asyncio
async def test_pools_are_shared_by_the_team_and_hold_only_visible_people(client: AsyncClient, db: AsyncSession):
    owner, mate, org, public, private, applicant = await _setup(db)
    res = await client.post(URL, headers=h(owner), json={"name": "  Strong   writers "})
    assert res.status_code == 201, res.text
    pool = res.json()
    assert pool["name"] == "Strong writers"
    assert (await client.post(URL, headers=h(mate), json={"name": "strong writers"})).status_code == 409
    members = f"{URL}/{pool['id']}/members"

    put = await client.put(f"{members}/{public.id}", headers=h(mate), json={"tags": ["Senior copy", " senior copy ", "B2B"]})
    assert put.status_code == 200, put.text
    assert put.json() == [{"pool_id": pool["id"], "name": "Strong writers", "tags": ["Senior copy", "B2B"]}]
    assert (await client.put(f"{members}/{applicant.id}", headers=h(owner), json={})).status_code == 200
    # Someone the organisation cannot see, yourself, staff and unknown ids are refused.
    assert (await client.put(f"{members}/{private.id}", headers=h(owner), json={})).status_code == 404
    assert (await client.put(f"{members}/{owner.id}", headers=h(owner), json={})).status_code == 422
    assert (await client.put(f"{members}/{uuid.uuid4()}", headers=h(owner), json={})).status_code == 404
    assert (await client.put(f"{members}/{public.id}", headers=h(owner), json={"tags": ["x"] * 11})).status_code == 422

    listed = (await client.get(members, headers=h(owner))).json()
    assert {m["full_name"]: m["tags"] for m in listed} == {"Pia Public": ["Senior copy", "B2B"], "Ann Applicant": []}
    assert (await client.get(URL, headers=h(mate))).json()[0]["members"] == 2
    person = (await client.get(f"{URL}/people/{public.id}", headers=h(mate))).json()
    assert [p["name"] for p in person] == ["Strong writers"]

    # Retagging replaces; removing; renaming; deleting the pool.
    await client.put(f"{members}/{public.id}", headers=h(owner), json={"tags": ["Later"]})
    assert (await client.get(f"{URL}/people/{public.id}", headers=h(owner))).json()[0]["tags"] == ["Later"]
    assert (await client.delete(f"{members}/{applicant.id}", headers=h(mate))).status_code == 204
    assert (await client.delete(f"{members}/{applicant.id}", headers=h(mate))).status_code == 404
    assert (await client.patch(f"{URL}/{pool['id']}", headers=h(mate), json={"name": "Writers"})).json()["name"] == "Writers"
    assert (await client.delete(f"{URL}/{pool['id']}", headers=h(owner))).status_code == 204
    assert (await client.get(URL, headers=h(owner))).json() == []


@pytest.mark.asyncio
async def test_pools_are_private_to_the_organisation(client: AsyncClient, db: AsyncSession):
    owner, mate, org, public, private, applicant = await _setup(db)
    pool = (await client.post(URL, headers=h(owner), json={"name": "Later"})).json()
    await client.put(f"{URL}/{pool['id']}/members/{public.id}", headers=h(owner), json={"tags": ["Keen"]})
    other = await _user(db, UserRole.COMPANY, "Sam Other")
    db.add(CompanyProfile(user_id=other.id, name="Other"))
    await db.commit()
    assert (await client.get(URL, headers=h(other))).json() == []
    for method, path in (("get", f"/{pool['id']}/members"), ("patch", f"/{pool['id']}"), ("delete", f"/{pool['id']}"),
                         ("put", f"/{pool['id']}/members/{public.id}")):
        kwargs = {"json": {"name": "x"}} if method in ("patch", "put") else {}
        assert (await getattr(client, method)(URL + path, headers=h(other), **kwargs)).status_code == 404, path
    assert (await client.get(f"{URL}/people/{public.id}", headers=h(other))).json() == []
    # The person in the pool is not told, and has no organisation to see pools with.
    empty = await client.get(URL, headers=h(public))
    assert empty.status_code == 200
    assert empty.json() == []
    # A member listed in their own organisation's pool does not see that entry.
    db.add(EngineerProfile(user_id=mate.id, skills=[], is_public=True))
    await db.commit()
    await client.put(f"{URL}/{pool['id']}/members/{mate.id}", headers=h(owner), json={"tags": ["Internal"]})
    assert [m["full_name"] for m in (await client.get(f"{URL}/{pool['id']}/members", headers=h(mate))).json()] == ["Pia Public"]
    assert (await client.get(f"{URL}/people/{mate.id}", headers=h(mate))).json() == []


@pytest.mark.asyncio
async def test_blocks_and_the_export(client: AsyncClient, db: AsyncSession):
    owner, mate, org, public, private, applicant = await _setup(db)
    pool = (await client.post(URL, headers=h(owner), json={"name": "Later"})).json()
    db.add(UserBlock(blocker_id=public.id, blocked_id=owner.id))
    await db.commit()
    assert (await client.put(f"{URL}/{pool['id']}/members/{public.id}", headers=h(owner), json={})).status_code == 422
    assert (await client.put(f"{URL}/{pool['id']}/members/{applicant.id}", headers=h(mate), json={"tags": ["Keen"]})).status_code == 200
    # The person's export lists the entry and its tags, not who added them.
    export = await build_export(db, await db.get(User, applicant.id))
    rows = export["talent_pool_members"]
    assert [r["tags"] for r in rows] == [["Keen"]]
    assert "added_by" not in rows[0]
