"""A-07: résumé parsing on the worker.

The upload answers "processing" and queues a run holding only the user id and the upload's token.
The run writes its result only while that token is still the profile's, so a parse of an older
upload never overwrites a newer one, and a run that never finishes is reported as failed.
"""

import io
import uuid
from datetime import UTC, datetime, timedelta

import pytest
from conftest import TestingSessionLocal
from docx import Document
from httpx import AsyncClient
from sqlalchemy import select
from test_files_app import FakeStorage

from app.core.config import settings
from app.domains.engineers.models import EngineerProfile
from app.domains.engineers.service import parse_resume_job
from app.domains.tasks.models import TaskRun
from app.domains.tasks.service import TASK_PARSE_RESUME

DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"


def _docx(text: str) -> bytes:
    document = Document()
    document.add_paragraph(text)
    buffer = io.BytesIO()
    document.save(buffer)
    return buffer.getvalue()


class ResumeStorage(FakeStorage):
    async def upload_file(self, bucket_name, object_name, data, content_type=""):  # noqa: ANN001
        return await super().upload_file(bucket_name, object_name, data, content_type)


@pytest.fixture
def storage(monkeypatch) -> FakeStorage:
    from app.domains.engineers import service

    fake = ResumeStorage()
    monkeypatch.setattr(service, "get_storage", lambda: fake)
    monkeypatch.setattr(settings, "RESUME_PARSE_IN_WORKER", True)
    monkeypatch.setattr(settings, "TASKS_DISPATCH_DISABLED", True)  # no broker in tests
    return fake


@pytest.fixture
def parser(monkeypatch):
    from app.agents.resume_parser import ResumeParserAgent

    calls: list[str] = []

    async def parse(self, text: str) -> dict:
        calls.append(text)
        return {"headline": f"From {text}", "bio": "Parsed bio", "skills": ["Go"]}

    monkeypatch.setattr(ResumeParserAgent, "parse_resume_text", parse)
    return calls


async def _member(client: AsyncClient) -> tuple[dict, uuid.UUID]:
    reg = await client.post(
        "/api/v1/auth/register",
        json={"email": f"cv_{uuid.uuid4().hex[:8]}@example.com", "password": "Password123!", "full_name": "Cv", "role": "ENGINEER"},
    )
    headers = {"Authorization": f"Bearer {reg.json()['access_token']}"}
    await client.post("/api/v1/engineers/me", json={"skills": ["Python"]}, headers=headers)
    return headers, uuid.UUID(reg.json()["user"]["id"])


async def _upload(client: AsyncClient, headers: dict, text: str) -> dict:
    res = await client.post(
        "/api/v1/engineers/me/resume", files={"file": ("cv.docx", _docx(text), DOCX)}, headers=headers
    )
    assert res.status_code == 200, res.text
    return res.json()


async def _token(user_id: uuid.UUID) -> str | None:
    async with TestingSessionLocal() as db:
        return await db.scalar(select(EngineerProfile.resume_parse_token).where(EngineerProfile.user_id == user_id))


@pytest.mark.asyncio
async def test_upload_queues_a_run_and_the_worker_fills_the_profile(client, storage, parser):
    headers, user_id = await _member(client)
    body = await _upload(client, headers, "First CV")
    assert body["ai_parse_status"] == "processing"
    assert "reading it now" in body["message"]
    assert parser == []  # nothing parsed inside the request

    async with TestingSessionLocal() as db:
        run = await db.scalar(select(TaskRun).where(TaskRun.task_name == TASK_PARSE_RESUME))
    assert run is not None
    assert set(run.args) == {"user_id", "token"}  # never the résumé text
    assert (await client.get("/api/v1/engineers/me", headers=headers)).json()["resume_parse_status"] == "processing"

    async with TestingSessionLocal() as db:
        assert await parse_resume_job(db, user_id, run.args["token"]) == "parsed"
    profile = (await client.get("/api/v1/engineers/me", headers=headers)).json()
    assert profile["resume_parse_status"] == "parsed"
    assert profile["headline"] == "From First CV"
    assert set(profile["skills"]) == {"Python", "Go"}
    assert await _token(user_id) is None


@pytest.mark.asyncio
async def test_a_run_for_a_replaced_upload_writes_nothing(client, storage, parser):
    headers, user_id = await _member(client)
    await _upload(client, headers, "Old CV")
    old = await _token(user_id)
    await _upload(client, headers, "New CV")
    new = await _token(user_id)
    assert old
    assert new
    assert old != new

    async with TestingSessionLocal() as db:
        assert await parse_resume_job(db, user_id, old) == "stale"
    assert parser == []  # the stale run stops before calling the model
    async with TestingSessionLocal() as db:
        assert await parse_resume_job(db, user_id, new) == "parsed"
    assert (await client.get("/api/v1/engineers/me", headers=headers)).json()["headline"] == "From New CV"


@pytest.mark.asyncio
async def test_an_upload_during_parsing_wins_over_the_slower_run(client, storage, monkeypatch):
    """Out of order: the model answers for the old file after a newer upload was stored."""
    from app.agents.resume_parser import ResumeParserAgent

    headers, user_id = await _member(client)
    await _upload(client, headers, "Old CV")
    old = await _token(user_id)

    async def slow_parse(self, text: str) -> dict:
        await _upload(client, headers, "New CV")  # arrives while the old one is being read
        return {"headline": "Old result", "skills": ["Cobol"]}

    monkeypatch.setattr(ResumeParserAgent, "parse_resume_text", slow_parse)
    async with TestingSessionLocal() as db:
        assert await parse_resume_job(db, user_id, old) == "stale"
    profile = (await client.get("/api/v1/engineers/me", headers=headers)).json()
    assert profile["resume_parse_status"] == "processing"
    assert profile["headline"] != "Old result"
    assert "Cobol" not in profile["skills"]


@pytest.mark.asyncio
async def test_missing_file_and_unreadable_text_are_recorded(client, storage, parser):
    headers, user_id = await _member(client)
    await _upload(client, headers, "")
    async with TestingSessionLocal() as db:
        assert await parse_resume_job(db, user_id, await _token(user_id)) == "no_text"

    await _upload(client, headers, "Gone CV")
    storage.objects.clear()  # the object vanished before the worker ran
    async with TestingSessionLocal() as db:
        assert await parse_resume_job(db, user_id, await _token(user_id)) == "failed"
    assert (await client.get("/api/v1/engineers/me", headers=headers)).json()["resume_parse_status"] == "failed"


@pytest.mark.asyncio
async def test_a_run_that_never_finished_is_reported_as_failed(client, storage, parser):
    headers, user_id = await _member(client)
    await _upload(client, headers, "Lost CV")
    async with TestingSessionLocal() as db:
        profile = await db.scalar(select(EngineerProfile).where(EngineerProfile.user_id == user_id))
        profile.resume_parse_started_at = datetime.now(UTC) - timedelta(minutes=settings.RESUME_PARSE_STALE_MINUTES + 1)
        await db.commit()
    assert (await client.get("/api/v1/engineers/me", headers=headers)).json()["resume_parse_status"] == "failed"
    token = await _token(user_id)
    async with TestingSessionLocal() as db:
        assert await parse_resume_job(db, user_id, token) == "failed"
    assert parser == []
    assert await _token(user_id) is None


@pytest.mark.asyncio
async def test_expiry_during_parse_discards_result(client, storage, monkeypatch):
    from app.agents.resume_parser import ResumeParserAgent

    headers, user_id = await _member(client)
    await _upload(client, headers, "Late CV")
    token = await _token(user_id)

    async def late_parse(self, text: str) -> dict:
        monkeypatch.setattr(settings, "RESUME_PARSE_STALE_MINUTES", 0)
        return {"headline": "Too late", "skills": ["Go"]}

    monkeypatch.setattr(ResumeParserAgent, "parse_resume_text", late_parse)
    async with TestingSessionLocal() as db:
        assert await parse_resume_job(db, user_id, token) == "failed"
    async with TestingSessionLocal() as db:
        profile = await db.scalar(select(EngineerProfile).where(EngineerProfile.user_id == user_id))
        assert profile.resume_parse_status == "failed"
        assert profile.resume_parse_token is None
        assert profile.parsed_resume_data is None
        assert profile.headline != "Too late"
        assert profile.skills == ["Python"]


@pytest.mark.asyncio
async def test_worker_task_records_only_the_outcome(client, storage, parser, monkeypatch):
    from app.worker import runtime, tasks

    monkeypatch.setattr(runtime, "session_factory", lambda: TestingSessionLocal)
    headers, user_id = await _member(client)
    await _upload(client, headers, "Task CV")
    async with TestingSessionLocal() as db:
        run = await db.scalar(select(TaskRun).where(TaskRun.task_name == TASK_PARSE_RESUME))
    result = await tasks.parse_resume_async(run.id, run.args["user_id"], run.args["token"])
    assert result == {"status": "parsed"}
    async with TestingSessionLocal() as db:
        done = await db.get(TaskRun, run.id)
    assert done.status == "SUCCEEDED"
    assert done.result == {"status": "parsed"}


@pytest.mark.asyncio
async def test_other_members_never_see_the_parse_status(client, storage, parser):
    headers, user_id = await _member(client)
    await _upload(client, headers, "Private CV")
    profile_id = (await client.get("/api/v1/engineers/me", headers=headers)).json()["id"]
    await client.put("/api/v1/engineers/me", json={"is_public": True}, headers=headers)
    other, _ = await _member(client)
    seen = (await client.get(f"/api/v1/engineers/{profile_id}", headers=other)).json()
    assert "resume_parse_status" not in seen


@pytest.mark.asyncio
async def test_import_history_respects_manual_values_and_removals(client, storage, monkeypatch):
    from app.agents.resume_parser import ResumeParserAgent

    async def parse(self, text):
        return {"location": "Berlin", "primary_role": "Writer", "languages": ["German"],
                "experience": [{"company": "Press", "title": "Writer", "start_date": "2021"}, None],
                "education": [{"institution": "College", "degree": "BA"}, {"degree": []}]}

    monkeypatch.setattr(ResumeParserAgent, "parse_resume_text", parse)
    h, uid = await _member(client)
    for n in range(2):
        await _upload(client, h, "Resume")
        token = await _token(uid)
        async with TestingSessionLocal() as db:
            assert await parse_resume_job(db, uid, token) == "parsed"
        profile = (await client.get("/api/v1/engineers/me", headers=h)).json()
        assert profile["location"] == ("Bonn" if n else "Berlin")
        assert profile["primary_role"] == ("Editor" if n else "Writer")
        assert len(profile["experience"]) == len(profile["education"]) == 1
        assert profile["experience"][0]["title"] == ("Editor" if n else "Writer")
        assert profile["education"][0]["degree"] == ("MA" if n else "BA")
        assert profile["languages"] == ["German"]
        update = {"location": "Bonn", "primary_role": "Editor",
                  "experience": [{**profile["experience"][0], "title": "Editor"}],
                  "education": [{**profile["education"][0], "degree": "MA"}]}
        assert (await client.put("/api/v1/engineers/me", headers=h, json=update)).status_code == 200
    cleared = await client.put("/api/v1/engineers/me", headers=h, json={"experience": [], "education": []})
    assert cleared.json()["experience"] == cleared.json()["education"] == []
