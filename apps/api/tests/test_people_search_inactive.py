"""Suspended or deactivated members must not appear in anonymous people listings."""

import pytest
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.domains.auth.models import User


@pytest.mark.asyncio
async def test_inactive_member_hidden_from_people_list_and_search(client: AsyncClient, db: AsyncSession):
    reg = await client.post("/api/v1/auth/register", json={
        "email": "inactive_search@example.com",
        "password": "Password123!",
        "full_name": "Suspended Person",
        "role": "engineer",
    })
    headers = {"Authorization": f"Bearer {reg.json()['access_token']}"}
    created = await client.post(
        "/api/v1/engineers/me", json={"headline": "x", "skills": ["Go"], "is_public": True}, headers=headers
    )
    profile_id = created.json()["id"]

    user = (await db.execute(select(User).where(User.email == "inactive_search@example.com"))).scalar_one()
    user.is_active = False
    await db.commit()

    for path in ("/api/v1/engineers", "/api/v1/engineers/search"):
        res = await client.get(path)
        assert res.status_code == 200
        assert all(e["id"] != profile_id for e in res.json()), path
