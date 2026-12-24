"""A-15: project responses follow their declared models and carry every column of their table."""

import pytest
from httpx import AsyncClient
from sqlalchemy import inspect

from app.domains.marketplace.models import ProjectTask
from app.domains.projects import schemas
from app.domains.projects.models import Milestone, Project

pytestmark = pytest.mark.asyncio


def test_each_model_lists_every_column():
    for model, out in ((Project, schemas.ProjectOut), (Milestone, schemas.MilestoneOut), (ProjectTask, schemas.ProjectTaskOut)):
        assert {c.key for c in inspect(model).columns} == set(out.model_fields)


async def test_created_and_updated_rows_return_the_full_shape(client: AsyncClient):
    reg = await client.post("/api/v1/auth/register", json={
        "email": "contract@example.com", "password": "secure-pass", "full_name": "Owner", "role": "COMPANY",
    })
    headers = {"Authorization": f"Bearer {reg.json()['access_token']}"}
    await client.post("/api/v1/companies/me", headers=headers, json={"name": "Contract Labs"})
    project = (await client.post("/api/v1/projects", headers=headers, json={"title": "P", "description": "D"})).json()
    assert set(project) == set(schemas.ProjectOut.model_fields)
    task = (await client.post("/api/v1/projects/tasks", headers=headers, json={"project_id": project["id"], "title": "T"})).json()
    updated = await client.patch(f"/api/v1/projects/tasks/{task['id']}", headers=headers, json={"status": "COMPLETED"})
    assert updated.status_code == 200
    assert set(updated.json()) == set(schemas.ProjectTaskOut.model_fields)
    assert updated.json()["status"] == "COMPLETED"
    listed = await client.get("/api/v1/projects", headers=headers)
    assert [p["id"] for p in listed.json()] == [project["id"]]


async def test_owner_people_task_and_project_soft_deletion(client, db):
    from test_channels import _connect, _user

    owner_id, owner = await _user(client, "COMPANY")
    member_id, member = await _user(client)
    await _connect(db, owner_id, member_id)
    await client.post("/api/v1/companies/me", headers=owner, json={"name": "Workspace"})
    root = "/api/v1/projects"
    project = (await client.post(root, headers=owner, json={
        "title": "Plan", "description": "Workspace", "member_ids": [str(member_id)]
    })).json()
    url = f"{root}/{project['id']}"
    payload = {"project_id": project["id"], "title": "Design"}
    task = (await client.post(f"{root}/tasks", headers=owner, json=payload)).json()
    task_url = f"{root}/tasks/{task['id']}"
    detail = (await client.get(url, headers=member)).json()
    assert str(owner_id) in detail["member_ids"]
    assert detail["people"][str(owner_id)]["full_name"] == "Chan"
    assert not detail["can_delete"]
    for path in (task_url, url):
        assert (await client.delete(path, headers=member)).status_code == 403
    assert (await client.delete(task_url, headers=owner)).status_code == 204
    assert not (await client.get(url, headers=owner)).json()["tasks"]
    assert (await client.patch(task_url, headers=owner, json={"title": "Later"})).status_code == 404
    next_task = (await client.post(f"{root}/tasks", headers=owner, json=payload)).json()
    assert next_task["number"] > task["number"]
    assert (await client.delete(url, headers=owner)).status_code == 204
    for headers in (owner, member):
        assert not (await client.get(root, headers=headers)).json()
        assert (await client.get(url, headers=headers)).status_code == 404
