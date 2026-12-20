"""Personal boards (owner decision 2026-12-20): a member without an organization can create a
project board. It lives in a private personal workspace that is never published, and setting up
an organization page later turns that workspace into the organization, boards included."""

import pytest
from httpx import AsyncClient
from sqlalchemy import select


@pytest.mark.asyncio
async def test_member_without_an_organization_gets_a_private_board(client: AsyncClient, auth_headers, test_user):
    from conftest import TestingSessionLocal

    from app.domains.companies.models import CompanyProfile

    r = await client.post("/api/v1/projects", json={"title": "Side project", "description": "Mine"}, headers=auth_headers)
    assert r.status_code == 201, r.text
    project_id = r.json()["id"]

    async with TestingSessionLocal() as db:
        ws = (await db.scalars(select(CompanyProfile).where(CompanyProfile.user_id == test_user.id))).one()
        assert ws.is_personal is True
        assert ws.name == "Test's workspace"
        ws_id = str(ws.id)

    # Nothing public: directory, public page, follow, search, and it is not "my organization".
    directory = await client.get("/api/v1/companies/public")
    assert ws_id not in {c["id"] for c in directory.json()}
    assert (await client.get(f"/api/v1/companies/{ws_id}")).status_code == 404
    assert (await client.get(f"/api/v1/companies/{ws_id}/follow")).status_code == 404
    found = await client.get("/api/v1/search", params={"q": "workspace"}, headers=auth_headers)
    if found.status_code == 200:
        assert ws_id not in str(found.json())
    assert (await client.get("/api/v1/companies/me", params={"allow_missing": True}, headers=auth_headers)).status_code == 204

    # The member owns and sees the board.
    assert (await client.get(f"/api/v1/projects/{project_id}", headers=auth_headers)).status_code == 200
    assert project_id in {p["id"] for p in (await client.get("/api/v1/projects", headers=auth_headers)).json()}

    # A second board reuses the same workspace.
    r2 = await client.post("/api/v1/projects", json={"title": "Another", "description": "x"}, headers=auth_headers)
    assert r2.status_code == 201
    async with TestingSessionLocal() as db:
        assert len((await db.scalars(select(CompanyProfile).where(CompanyProfile.user_id == test_user.id))).all()) == 1


@pytest.mark.asyncio
async def test_setting_up_an_organization_publishes_the_workspace_with_its_boards(client: AsyncClient, auth_headers):
    r = await client.post("/api/v1/projects", json={"title": "Board", "description": "x"}, headers=auth_headers)
    assert r.status_code == 201
    project_id = r.json()["id"]

    org = await client.post("/api/v1/companies/me", json={"name": "Acme Remote"}, headers=auth_headers)
    assert org.status_code == 201, org.text
    org_id = org.json()["id"]
    me = await client.get("/api/v1/companies/me", headers=auth_headers)
    assert me.status_code == 200
    assert me.json()["name"] == "Acme Remote"
    assert (await client.get(f"/api/v1/companies/{org_id}")).status_code == 200
    assert (await client.get(f"/api/v1/projects/{project_id}", headers=auth_headers)).status_code == 200
    from conftest import TestingSessionLocal

    from app.domains.projects.models import Project

    async with TestingSessionLocal() as db:
        project = await db.get(Project, __import__("uuid").UUID(project_id))
        assert str(project.company_id) == org_id
