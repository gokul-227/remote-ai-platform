"""GET /jobs/company lists only the organisation's own postings, never imported feed jobs."""

import pytest
from auth_support import token_for
from sqlalchemy import update
from test_job_visibility import _job, _org


@pytest.mark.asyncio
async def test_company_jobs_excludes_imported_and_other_jobs(client):
    user, company_id = await _org(client)
    own = await _job(company_id, source="DIRECT")
    await _job(company_id, source="REMOTEOK", external_id="feed-1")
    await _job(None, source="ARBEITNOW", external_id="feed-2")
    _, other_company = await _org(client)
    await _job(other_company, source="DIRECT")

    r = await client.get("/api/v1/jobs/company", headers={"Authorization": f"Bearer {token_for(user)}"})
    assert r.status_code == 200
    assert [j["id"] for j in r.json()] == [own]


@pytest.mark.asyncio
async def test_admin_without_company_sees_no_postings(client):
    from conftest import TestingSessionLocal

    from app.domains.auth.models import User, UserRole

    user, company_id = await _org(client)
    await _job(company_id, source="DIRECT")
    admin_email = "admin-own@example.com"
    await client.post(
        "/api/v1/auth/register",
        json={"email": admin_email, "password": "p", "full_name": "A", "role": "COMPANY"},
    )
    async with TestingSessionLocal() as db:
        await db.execute(update(User).where(User.email == admin_email).values(role=UserRole.ADMIN))
        await db.commit()
        from sqlalchemy import select

        admin = await db.scalar(select(User).where(User.email == admin_email))
    r = await client.get("/api/v1/jobs/company", headers={"Authorization": f"Bearer {token_for(admin)}"})
    assert r.status_code == 200
    assert r.json() == []
