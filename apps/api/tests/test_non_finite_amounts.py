"""Money, rate and hour fields reject Infinity and NaN, which JSON parsing in
Python otherwise accepts and which cannot be represented in API responses."""

import uuid

import pytest
from auth_support import token_for
from httpx import AsyncClient
from sqlalchemy import select


async def _user(client: AsyncClient, role: str):
    from conftest import TestingSessionLocal

    from app.domains.auth.models import User

    email = f"nf-{uuid.uuid4().hex[:8]}@example.com"
    await client.post("/api/v1/auth/register", json={"email": email, "password": "p", "full_name": "N", "role": role})
    async with TestingSessionLocal() as db:
        return await db.scalar(select(User).where(User.email == email))


def _h(u) -> dict:
    return {"Authorization": f"Bearer {token_for(u)}", "Content-Type": "application/json"}


@pytest.mark.asyncio
@pytest.mark.parametrize("value", ["Infinity", "-Infinity", "NaN"])
async def test_contract_amounts_must_be_finite(client: AsyncClient, value: str):
    company, worker = await _user(client, "COMPANY"), await _user(client, "ENGINEER")
    base = f'"worker_id":"{worker.id}","title":"t","scope_description":"s"'
    rate = "{" + base + ',"rate_amount":' + value + "}"
    assert (await client.post("/api/v1/contracts", headers=_h(company), content=rate)).status_code == 422
    milestone = "{" + base + ',"rate_amount":10,"milestones":[{"title":"m","amount":' + value + "}]}"
    assert (await client.post("/api/v1/contracts", headers=_h(company), content=milestone)).status_code == 422
    listed = await client.get("/api/v1/contracts/me", headers=_h(worker))
    assert listed.json() == []


@pytest.mark.asyncio
async def test_profile_rate_must_be_finite(client: AsyncClient):
    me = await _user(client, "ENGINEER")
    r = await client.post("/api/v1/engineers/me", headers=_h(me), content='{"headline":"x","hourly_rate":Infinity}')
    assert r.status_code == 422
    await client.post("/api/v1/engineers/me", headers=_h(me), json={"headline": "x"})
    r = await client.put("/api/v1/engineers/me", headers=_h(me), content='{"hourly_rate":Infinity}')
    assert r.status_code == 422
    r = await client.put("/api/v1/engineers/me", headers=_h(me), content='{"hourly_rate":85}')
    assert r.status_code == 200
