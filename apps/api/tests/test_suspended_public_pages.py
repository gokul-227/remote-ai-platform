"""A suspended member's profile and company page are not served by direct id."""

import uuid

from auth_support import token_for

from app.domains.auth.models import User, UserRole
from app.domains.companies.models import CompanyProfile
from app.domains.engineers.models import EngineerProfile


async def _member(db, name: str) -> User:
    user = User(
        id=uuid.uuid4(),
        auth_subject=str(uuid.uuid4()),
        email=f"{name}-{uuid.uuid4().hex[:6]}@example.com",
        full_name=name,
        role=UserRole.ENGINEER,
        is_active=True,
    )
    db.add(user)
    await db.flush()
    return user


async def test_suspended_profile_and_company_are_hidden(client, db):
    owner = await _member(db, "Owner")
    viewer = await _member(db, "Viewer")
    profile = EngineerProfile(user_id=owner.id, headline="Builder", is_public=True)
    company = CompanyProfile(user_id=owner.id, name="Acme Remote", is_personal=False)
    db.add_all([profile, company])
    await db.commit()
    headers = {"Authorization": f"Bearer {token_for(viewer)}"}

    assert (await client.get(f"/api/v1/engineers/{profile.id}")).status_code == 200
    assert (await client.get(f"/api/v1/companies/{company.id}")).status_code == 200

    owner.is_active = False
    await db.commit()

    for headers_ in ({}, headers):
        assert (await client.get(f"/api/v1/engineers/{profile.id}", headers=headers_)).status_code == 404
        assert (await client.get(f"/api/v1/companies/{company.id}", headers=headers_)).status_code == 404
