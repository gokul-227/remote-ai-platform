"""Stored project keys and item numbers, story points and column limits (migration 103)."""

import importlib.util
import uuid
from pathlib import Path

import pytest
import sqlalchemy as sa
from httpx import AsyncClient
from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.domains.marketplace.models import AIReport, ProjectTask
from app.domains.projects.models import Project, ProjectActivity, SprintSnapshot
from app.domains.projects.numbering import key_from_title

API = "/api/v1/projects"


async def _member(client: AsyncClient, name: str, *, org: bool = True) -> dict[str, str]:
    reg = await client.post(
        "/api/v1/auth/register",
        json={"email": f"{name}@example.com", "password": "secure-pass", "full_name": name, "role": "COMPANY"},
    )
    headers = {"Authorization": f"Bearer {reg.json()['access_token']}"}
    if org:
        await client.post("/api/v1/companies/me", headers=headers, json={"name": f"{name} Labs"})
    return headers


async def _project(client: AsyncClient, headers: dict[str, str], title: str = "Booking app relaunch") -> dict:
    res = await client.post(API, headers=headers, json={"title": title, "description": "d"})
    assert res.status_code == 201
    return res.json()


async def _item(client: AsyncClient, headers: dict[str, str], project_id: str, **body) -> dict:
    res = await client.post(f"{API}/tasks", headers=headers, json={"project_id": project_id, "title": "Item", **body})
    assert res.status_code == 201, res.text
    return res.json()


@pytest.mark.parametrize(
    ("title", "key"),
    [
        ("Booking app relaunch", "BAR"),
        ("Website", "WEB"),
        ("One two three four five", "OTTF"),
        ("2026 Plan for Kenya", "PFK"),
        ("X", "PRJ"),
        ("Мобильное", "PRJ"),
        ("", "PRJ"),
    ],
)
def test_key_from_title(title, key):
    assert key_from_title(title) == key
    assert _migration().key_base(title) == key


def _migration():
    path = Path(__file__).parents[1] / "alembic/versions/103_project_keys_and_points.py"
    spec = importlib.util.spec_from_file_location("migration_103", path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def test_migration_fills_only_the_gaps_oldest_first():
    migration = _migration()
    engine = sa.create_engine("sqlite://")
    with engine.begin() as db:
        db.execute(sa.text("CREATE TABLE projects (id TEXT, company_id TEXT, title TEXT, key TEXT, created_at TEXT)"))
        db.execute(sa.text("CREATE TABLE project_tasks (id TEXT, project_id TEXT, number INTEGER, created_at TEXT)"))
        db.execute(
            sa.text(
                "INSERT INTO projects VALUES ('b','c1','Web shop',NULL,'2026-01-01'),"
                "('a','c1','Web shop',NULL,'2026-01-01'),('c','c1','Web site','WS',  '2026-02-01'),"
                "('d','c2','Web shop',NULL,'2026-03-01')"
            )
        )
        db.execute(
            sa.text(
                "INSERT INTO project_tasks VALUES ('z','a',NULL,'2026-01-01'),('y','a',NULL,'2026-01-01'),"
                "('x','a',NULL,'2025-01-01'),('w','b',7,'2026-01-01'),('v','b',NULL,'2026-01-02')"
            )
        )
        for _ in range(2):  # running it again changes nothing
            migration.fill_keys(db)
            migration.fill_numbers(db)
            keys = db.execute(sa.text("SELECT id, key FROM projects ORDER BY id")).all()
            numbers = db.execute(sa.text("SELECT id, number FROM project_tasks ORDER BY id")).all()
            assert [tuple(r) for r in keys] == [("a", "WS2"), ("b", "WS3"), ("c", "WS"), ("d", "WS")]
            assert dict(tuple(r) for r in numbers) == {"x": 1, "y": 2, "z": 3, "w": 7, "v": 8}


@pytest.mark.asyncio
async def test_new_projects_and_items_are_numbered(client: AsyncClient):
    mine, theirs = await _member(client, "keys-a"), await _member(client, "keys-b")
    first, second = await _project(client, mine), await _project(client, mine)
    assert (first["key"], second["key"]) == ("BAR", "BAR2")
    # Another organisation has its own keys.
    assert (await _project(client, theirs))["key"] == "BAR"
    assert [(await _item(client, mine, first["id"]))["number"] for _ in range(3)] == [1, 2, 3]
    assert (await _item(client, mine, second["id"]))["number"] == 1


@pytest.mark.asyncio
async def test_rows_from_the_previous_release_are_numbered_late(client: AsyncClient, db: AsyncSession):
    headers = await _member(client, "late")
    project = await _project(client, headers)
    ids = [(await _item(client, headers, project["id"]))["id"] for _ in range(3)]
    sprint = (await client.post(f"{API}/{project['id']}/sprints", headers=headers, json={"name": "S"})).json()
    await client.patch(f"{API}/tasks/{ids[1]}", headers=headers, json={"sprint_id": sprint["id"]})
    await client.post(f"{API}/sprints/{sprint['id']}/start", headers=headers)
    snapshots = len((await db.scalars(select(SprintSnapshot))).all())
    # What the old code leaves behind: no key, and no number on the newer items.
    await db.execute(update(Project).values(key=None))
    await db.execute(update(ProjectTask).where(ProjectTask.number > 1).values(number=None))
    await db.commit()

    created = await _item(client, headers, project["id"])
    assert created["number"] == 4
    await db.execute(update(ProjectTask).where(ProjectTask.number == 4).values(number=None))
    await db.commit()
    detail = (await client.get(f"{API}/{project['id']}", headers=headers)).json()
    assert detail["project"]["key"] == "BAR"
    assert [t["number"] for t in detail["tasks"]] == [1, 2, 3, 4]
    # Filling in a number is not an edit: only the item moved into the sprint has a new version.
    versions = {t["id"]: t["version"] for t in detail["tasks"]}
    assert versions.pop(ids[1]) == 2
    assert set(versions.values()) == {1}
    assert len((await db.scalars(select(SprintSnapshot))).all()) == snapshots


@pytest.mark.asyncio
async def test_an_approved_plan_numbers_its_items(client: AsyncClient, db: AsyncSession):
    headers = await _member(client, "plan")
    project = await _project(client, headers)
    row = await db.get(Project, uuid.UUID(project["id"]))
    db.add(
        AIReport(
            project_id=row.id, report_type="PROJECT_PLAN", payload={"tasks": [{"title": "A"}, {"title": "B"}]}
        )
    )
    await db.commit()
    assert (await client.post(f"{API}/{project['id']}/approve-plan", headers=headers)).status_code == 200
    tasks = (await client.get(f"{API}/{project['id']}/tasks", headers=headers)).json()
    assert sorted((t["title"], t["number"]) for t in tasks) == [("A", 1), ("B", 2)]


@pytest.mark.asyncio
async def test_story_points(client: AsyncClient):
    headers = await _member(client, "points")
    project = await _project(client, headers)
    item = await _item(client, headers, project["id"], story_points=5)
    assert item["story_points"] == 5
    url = f"{API}/tasks/{item['id']}"
    for good in (0, 100, None):
        res = await client.patch(url, headers=headers, json={"story_points": good})
        assert res.status_code == 200
        assert res.json()["story_points"] == good
    for bad in (-1, 101, 2.5, "many"):
        assert (await client.patch(url, headers=headers, json={"story_points": bad})).status_code == 422
        body = {"project_id": project["id"], "title": "x", "story_points": bad}
        assert (await client.post(f"{API}/tasks", headers=headers, json=body)).status_code == 422
    outsider = await _member(client, "points-outsider")
    assert (await client.patch(url, headers=outsider, json={"story_points": 1})).status_code == 403


@pytest.mark.asyncio
async def test_settings_change_the_key(client: AsyncClient, db: AsyncSession):
    headers = await _member(client, "settings")
    project, other = await _project(client, headers), await _project(client, headers, "Website")
    item = await _item(client, headers, project["id"])
    url = f"{API}/{project['id']}/settings"
    res = await client.patch(url, headers=headers, json={"key": " book1 "})
    assert res.status_code == 200
    assert res.json()["key"] == "BOOK1"
    for bad in ("A", "1AB", "AB-C", "ABCDEFGHIJK", "", None):
        assert (await client.patch(url, headers=headers, json={"key": bad})).status_code == 422, bad
    taken = await client.patch(url, headers=headers, json={"key": other["key"]})
    assert taken.status_code == 409
    assert "WEB" in taken.json()["detail"]
    # Saving the same key again is fine and records nothing new.
    assert (await client.patch(url, headers=headers, json={"key": "BOOK1"})).status_code == 200
    log = (await db.scalars(select(ProjectActivity).where(ProjectActivity.action == "PROJECT_SETTINGS_UPDATED"))).all()
    assert [a.payload for a in log] == [{"key": "BOOK1"}]
    # The key and the number survive a new title.
    await db.execute(update(Project).where(Project.key == "BOOK1").values(title="Something else"))
    await db.commit()
    detail = (await client.get(f"{API}/{project['id']}", headers=headers)).json()
    assert detail["project"]["key"] == "BOOK1"
    assert detail["tasks"][0]["number"] == item["number"]


@pytest.mark.asyncio
async def test_settings_change_column_limits(client: AsyncClient):
    headers = await _member(client, "limits")
    project = await _project(client, headers)
    url = f"{API}/{project['id']}/settings"
    assert project["wip_limits"] is None
    res = await client.patch(url, headers=headers, json={"wip_limits": {"IN_PROGRESS": 1, "REVIEW": 100}})
    assert res.json()["wip_limits"] == {"IN_PROGRESS": 1, "REVIEW": 100}
    # Columns that are not sent keep their limit; null clears one.
    res = await client.patch(url, headers=headers, json={"wip_limits": {"TODO": 9, "REVIEW": None}})
    assert res.json()["wip_limits"] == {"IN_PROGRESS": 1, "TODO": 9}
    for bad in ({"IN_PROGRESS": 0}, {"IN_PROGRESS": 101}, {"BLOCKED": 2}, {"IN_PROGRESS": 1.5}):
        assert (await client.patch(url, headers=headers, json={"wip_limits": bad})).status_code == 422, bad
    # A limit warns; it never blocks a move.
    for _ in range(2):
        item = await _item(client, headers, project["id"])
        moved = await client.patch(f"{API}/tasks/{item['id']}", headers=headers, json={"status": "IN_PROGRESS"})
        assert moved.status_code == 200
    res = await client.patch(url, headers=headers, json={"wip_limits": None})
    assert res.status_code == 200
    assert res.json()["wip_limits"] is None


@pytest.mark.asyncio
async def test_settings_need_project_access(client: AsyncClient):
    owner, outsider = await _member(client, "own"), await _member(client, "out")
    project = await _project(client, owner)
    url = f"{API}/{project['id']}/settings"
    assert (await client.patch(url, headers=outsider, json={"key": "MINE"})).status_code == 403
    assert (await client.patch(url, json={"key": "MINE"})).status_code == 401
