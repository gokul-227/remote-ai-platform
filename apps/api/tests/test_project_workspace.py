"""A-15: the project workspace bundle is typed and limited to project participants."""

import uuid

import pytest
from httpx import AsyncClient


async def _user(client: AsyncClient, role: str = "ENGINEER"):
    res = await client.post(
        "/api/v1/auth/register",
        json={"email": f"ws_{uuid.uuid4().hex[:8]}@test.com", "password": "Password123!", "full_name": "Wsp", "role": role},
    )
    return {"Authorization": f"Bearer {res.json()['access_token']}"}


@pytest.mark.asyncio
async def test_workspace_lists_project_resources_for_participants_only(client: AsyncClient):
    owner = await _user(client, "COMPANY")
    await client.post("/api/v1/companies/me", headers=owner, json={"name": "Workspace Co"})
    pid = (await client.post("/api/v1/projects", headers=owner, json={"title": "P", "description": "D"})).json()["id"]
    channel = await client.post("/api/v1/channels", json={"kind": "PROJECT", "name": "general", "project_id": pid}, headers=owner)
    assert channel.status_code == 201
    doc = await client.post("/api/v1/documents", json={"kind": "DOC", "title": "Spec", "project_id": pid}, headers=owner)
    assert doc.status_code == 201, doc.text

    res = await client.get(f"/api/v1/projects/{pid}/workspace", headers=owner)
    assert res.status_code == 200, res.text
    body = res.json()
    assert set(body) == {"project_id", "contracts", "documents", "channels", "meetings", "limits"}
    assert body["project_id"] == pid
    assert [c["name"] for c in body["channels"]] == ["general"]
    assert [d["title"] for d in body["documents"]] == ["Spec"]
    assert "content" not in body["documents"][0]  # summaries only
    assert body["limits"] == {"contracts": 100, "documents": 200, "channels": 100, "meetings": 100}

    outsider = await _user(client)
    assert (await client.get(f"/api/v1/projects/{pid}/workspace", headers=outsider)).status_code in (403, 404)
