"""Planning behavior through authenticated API requests and committed DB state."""

import uuid

import pytest
from conftest import TestingSessionLocal
from httpx import AsyncClient
from sqlalchemy import select

from app.domains.marketplace.models import ProjectTask
from app.domains.projects.models import Project, ProjectMember, SprintSnapshot


async def actor(client, email, role="COMPANY"):
    response = await client.post(
        "/api/v1/auth/register",
        json={
            "email": email,
            "password": "secure-pass",
            "full_name": "Planning User",
            "role": role,
        },
    )
    assert response.status_code == 200
    return {"Authorization": f"Bearer {response.json()['access_token']}"}, response.json()["user"][
        "id"
    ]


async def setup(client):
    headers, owner_id = await actor(client, "planning-owner@example.com")
    assert (
        await client.post("/api/v1/companies/me", headers=headers, json={"name": "Planning Labs"})
    ).status_code == 201
    response = await client.post(
        "/api/v1/projects",
        headers=headers,
        json={"title": "Planning", "description": "Real planning"},
    )
    assert response.status_code == 201
    pid = response.json()["id"]
    task = await client.post(
        "/api/v1/projects/tasks",
        headers=headers,
        json={"project_id": pid, "title": "Ship API", "estimated_hours": 8},
    )
    assert task.status_code == 201
    return headers, pid, task.json()["id"]


@pytest.mark.asyncio
async def test_sub_items_persist_version_and_gate_completion(client: AsyncClient):
    h, pid, tid = await setup(client)
    url = f"/api/v1/projects/tasks/{tid}/sub-items"
    assert (await client.post(url, headers=h, json={"title": "   "})).status_code == 422
    item = (await client.post(url, headers=h, json={"title": "Write tests"})).json()
    assert (await client.get(url, headers=h)).json() == [item]
    assert (
        await client.patch(f"/api/v1/projects/tasks/{tid}", headers=h, json={"status": "COMPLETED"})
    ).status_code == 409
    body = {"title": "Integration tests", "completed": True, "expected_version": item["version"]}
    changed = await client.patch(f"{url}/{item['id']}", headers=h, json=body)
    assert changed.status_code == 200
    assert changed.json()["version"] == 2
    assert (await client.patch(f"{url}/{item['id']}", headers=h, json=body)).status_code == 409
    completed = await client.patch(
        f"/api/v1/projects/tasks/{tid}",
        headers=h,
        json={"status": "COMPLETED", "expected_version": 1},
    )
    assert completed.status_code == 200
    assert (await client.post(url, headers=h, json={"title": "More"})).status_code == 409
    assert (
        await client.patch(
            f"{url}/{item['id']}",
            headers=h,
            json={**body, "completed": False, "expected_version": 2},
        )
    ).status_code == 409
    assert (
        await client.patch(
            f"/api/v1/projects/tasks/{tid}",
            headers=h,
            json={"status": "TODO", "expected_version": 1},
        )
    ).status_code == 409
    reopened = await client.patch(
        f"/api/v1/projects/tasks/{tid}", headers=h, json={"status": "TODO", "expected_version": 2}
    )
    assert reopened.json()["completed_at"] is None
    assert (await client.delete(f"{url}/{item['id']}", headers=h)).status_code == 422
    response = await client.request(
        "DELETE", f"{url}/{item['id']}", headers=h, json={"expected_version": 2}
    )
    assert response.status_code == 200
    assert (await client.get(url, headers=h)).json() == []


@pytest.mark.asyncio
async def test_planning_permissions_and_cross_project_scoping(client: AsyncClient):
    h, pid, tid = await setup(client)
    outsider, uid = await actor(client, "outsider@example.com", "ENGINEER")
    sub = (
        await client.post(
            f"/api/v1/projects/tasks/{tid}/sub-items", headers=h, json={"title": "Private task"}
        )
    ).json()
    for url in (f"/api/v1/projects/tasks/{tid}/sub-items", f"/api/v1/projects/{pid}/releases"):
        assert (await client.get(url, headers=outsider)).status_code == 403
    assert (
        await client.patch(
            f"/api/v1/projects/tasks/{tid}/sub-items/{sub['id']}",
            headers=outsider,
            json={"title": "Hack", "completed": True, "expected_version": 1},
        )
    ).status_code == 403
    async with TestingSessionLocal() as db:
        db.add(ProjectMember(project_id=uuid.UUID(pid), user_id=uuid.UUID(uid)))
        await db.commit()
    assert (
        await client.get(f"/api/v1/projects/tasks/{tid}/sub-items", headers=outsider)
    ).status_code == 200
    assert (await client.get(f"/api/v1/projects/{pid}/releases", headers=outsider)).json()[
        "can_manage"
    ] is False
    assert (
        await client.post(f"/api/v1/projects/{pid}/releases", headers=outsider, json={"name": "v1"})
    ).status_code == 403
    other = (
        await client.post(
            "/api/v1/projects", headers=h, json={"title": "Other", "description": "Separate"}
        )
    ).json()["id"]
    assert (
        await client.post(
            f"/api/v1/projects/{other}/releases", headers=h, json={"name": "v1", "task_ids": [tid]}
        )
    ).status_code == 422
    other_task = (
        await client.post(
            "/api/v1/projects/tasks", headers=h, json={"project_id": other, "title": "Other task"}
        )
    ).json()["id"]
    assert (
        await client.patch(
            f"/api/v1/projects/tasks/{other_task}/sub-items/{sub['id']}",
            headers=h,
            json={"title": "Move", "completed": True, "expected_version": 1},
        )
    ).status_code == 404
    async with TestingSessionLocal() as db:
        project = await db.get(Project, uuid.UUID(pid))
        project.is_deleted = True
        await db.commit()
    assert (
        await client.get(f"/api/v1/projects/tasks/{tid}/sub-items", headers=h)
    ).status_code == 404


@pytest.mark.asyncio
async def test_release_scope_versions_publication_and_persistence(client: AsyncClient):
    h, pid, tid = await setup(client)
    base = f"/api/v1/projects/{pid}/releases"
    release = await client.post(
        base, headers=h, json={"name": " v1 ", "notes": "Release notes", "task_ids": [tid, tid]}
    )
    assert release.status_code == 201
    r = release.json()
    assert r["name"] == "v1"
    assert r["total_tasks"] == 1
    assert r["completed_tasks"] == 0
    assert (await client.post(base, headers=h, json={"name": "v1"})).status_code == 409
    body = {
        "name": "v1",
        "notes": "Ship it",
        "task_ids": [tid],
        "expected_version": 1,
        "status": "RELEASED",
    }
    url = f"{base}/{r['id']}"
    assert (await client.patch(url, headers=h, json=body)).status_code == 409
    assert (await client.patch(url, headers=h, json={**body, "task_ids": []})).status_code == 409
    assert (
        await client.patch(f"/api/v1/projects/tasks/{tid}", headers=h, json={"status": "COMPLETED"})
    ).status_code == 200
    published = await client.patch(url, headers=h, json=body)
    assert published.status_code == 200
    assert published.json()["released_at"]
    assert published.json()["version"] == 2
    stored = (await client.get(base, headers=h)).json()["releases"][0]
    assert stored["status"] == "RELEASED"
    assert stored["completed_tasks"] == 1
    assert (await client.patch(url, headers=h, json=body)).status_code == 409
    assert (
        await client.patch(
            url, headers=h, json={**body, "expected_version": 2, "status": "PLANNED"}
        )
    ).status_code == 409
    assert (
        await client.patch(f"/api/v1/projects/tasks/{tid}", headers=h, json={"status": "TODO"})
    ).status_code == 409


@pytest.mark.asyncio
async def test_burndown_records_scope_estimates_reopens_and_closed_remainder(client: AsyncClient):
    h, pid, tid = await setup(client)
    sprint = (
        await client.post(f"/api/v1/projects/{pid}/sprints", headers=h, json={"name": "Sprint 1"})
    ).json()["id"]
    base = f"/api/v1/projects/sprints/{sprint}"
    assert (await client.get(f"{base}/burndown", headers=h)).json()["points"] == []
    assert (
        await client.patch(f"/api/v1/projects/tasks/{tid}", headers=h, json={"sprint_id": sprint})
    ).status_code == 200
    assert (await client.post(f"{base}/start", headers=h)).status_code == 200
    first = (await client.get(f"{base}/burndown", headers=h)).json()["points"]
    assert first[-1]["remaining_tasks"] == 1
    assert first[-1]["remaining_hours"] == 8
    assert (
        await client.patch(f"/api/v1/projects/tasks/{tid}", headers=h, json={"status": "COMPLETED"})
    ).status_code == 200
    points = (await client.get(f"{base}/burndown", headers=h)).json()["points"]
    assert points[-1]["remaining_tasks"] == 0
    assert points[-1]["total_tasks"] == 1
    # Non-router ORM writes are observed too, as used by reviews and assistant tools.
    async with TestingSessionLocal() as db:
        task = await db.get(ProjectTask, uuid.UUID(tid))
        task.status, task.estimated_hours = "TODO", None
        await db.commit()
    points = (await client.get(f"{base}/burndown", headers=h)).json()["points"]
    assert points[-1]["remaining_tasks"] == 1
    assert points[-1]["unestimated_tasks"] == 1
    response = await client.post(f"{base}/complete", headers=h)
    assert response.status_code == 200
    assert response.json()["returned_to_backlog"] == 1
    points = (await client.get(f"{base}/burndown", headers=h)).json()["points"]
    assert points[-1]["remaining_tasks"] == 1  # Returning to backlog is not completion.
    async with TestingSessionLocal() as db:
        assert len((await db.scalars(select(SprintSnapshot))).all()) == len(points)
    outsider, _ = await actor(client, "chart-outsider@example.com")
    assert (await client.get(f"{base}/burndown", headers=outsider)).status_code == 403
    assert (await client.post(f"{base}/start", headers=h)).status_code == 409
    assert (
        await client.patch(f"/api/v1/projects/tasks/{tid}", headers=h, json={"sprint_id": sprint})
    ).status_code == 409


@pytest.mark.asyncio
async def test_items_are_created_in_a_column_and_sprint_and_moved_between_epics(client: AsyncClient):
    h, pid, tid = await setup(client)
    sprint = (await client.post(f"/api/v1/projects/{pid}/sprints", headers=h, json={"name": "Sprint 1"})).json()
    body = {"project_id": pid, "title": "Pay", "status": "IN_PROGRESS", "sprint_id": sprint["id"]}
    made = await client.post("/api/v1/projects/tasks", headers=h, json=body)
    assert made.status_code == 201
    assert (made.json()["status"], made.json()["sprint_id"]) == ("IN_PROGRESS", sprint["id"])
    # Finished work goes through the completion checks, never straight in.
    assert (
        await client.post("/api/v1/projects/tasks", headers=h, json={**body, "status": "COMPLETED"})
    ).status_code == 422
    assert (
        await client.post("/api/v1/projects/tasks", headers=h, json={**body, "sprint_id": str(uuid.uuid4())})
    ).status_code == 422
    other = await client.post("/api/v1/projects", headers=h, json={"title": "Other", "description": "Other"})
    moved = await client.post(
        "/api/v1/projects/tasks", headers=h, json={**body, "project_id": other.json()["id"]}
    )
    assert moved.status_code == 422
    url = f"/api/v1/projects/tasks/{tid}"
    assert (await client.patch(url, headers=h, json={"milestone": "Checkout"})).json()["milestone"] == "Checkout"
    assert (await client.patch(url, headers=h, json={"milestone": None})).json()["milestone"] is None


@pytest.mark.asyncio
async def test_watch_state_is_personal_and_private_to_the_project(client: AsyncClient):
    h, _, tid = await setup(client)
    url = f"/api/v1/projects/tasks/{tid}/watch"
    assert (await client.get(url, headers=h)).json()["watching"] is True  # the creator
    await client.delete(url, headers=h)
    assert (await client.get(url, headers=h)).json()["watching"] is False
    stranger, _ = await actor(client, "watch-stranger@example.com", "ENGINEER")
    assert (await client.get(url, headers=stranger)).status_code in (403, 404)
    assert (await client.get(url)).status_code == 401
