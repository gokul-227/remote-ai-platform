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
