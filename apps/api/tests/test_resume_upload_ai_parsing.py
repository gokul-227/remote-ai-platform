"""
Tests for POST /engineers/me/resume -- both the file-storage path (previously
untested) and the AI-parsing-inline behavior added to close a real production
gap: resume parsing was only ever wired to a Celery task that nothing in the
app ever dispatches, so no uploaded resume was actually AI-parsed. Parsing now
happens inline in the upload request instead.
"""

import io

import pytest
from docx import Document
from httpx import AsyncClient

from app.domains.engineers.resume_extraction import extract_resume_text


@pytest.fixture(autouse=True)
def _inline_parsing(monkeypatch):
    """These tests cover the parse itself, run inside the request (RESUME_PARSE_IN_WORKER=False);
    the worker path is in test_resume_parse_worker.py."""
    from app.core.config import settings

    monkeypatch.setattr(settings, "RESUME_PARSE_IN_WORKER", False)


@pytest.fixture(autouse=True)
def _in_memory_storage(monkeypatch):
    """Keep uploads off the network: whatever listens on localhost:9000 must not decide
    these results. The e2e suite covers the real object store."""
    from app.core.storage import StorageService

    async def upload(self, bucket_name, object_name, data, content_type="application/pdf"):
        return f"http://storage.test/{bucket_name}/{object_name}"

    monkeypatch.setattr(StorageService, "upload_file", upload)


def _build_docx_bytes(text: str) -> bytes:
    document = Document()
    document.add_paragraph(text)
    buffer = io.BytesIO()
    document.save(buffer)
    return buffer.getvalue()


async def _register_and_create_profile(client: AsyncClient, email: str) -> dict:
    reg = await client.post("/api/v1/auth/register", json={
        "email": email,
        "password": "Password123!",
        "full_name": "Resume Upload Engineer",
        "role": "engineer",
    })
    headers = {"Authorization": f"Bearer {reg.json()['access_token']}"}
    await client.post(
        "/api/v1/engineers/me",
        json={"headline": "Junior Engineer", "skills": ["Python"]},
        headers=headers,
    )
    return headers


def test_extract_resume_text_reads_a_real_docx():
    data = _build_docx_bytes("Jordan Rivera — Senior Backend Engineer, 8 years Python/Go.")
    assert "Senior Backend Engineer" in extract_resume_text(data, ".docx")


def test_extract_resume_text_returns_empty_string_on_garbage_input():
    # Mirrors what a malformed/corrupted upload looks like -- must degrade
    # gracefully, never raise, since this sits ahead of AI parsing.
    assert extract_resume_text(b"not a real docx or pdf", ".docx") == ""
    assert extract_resume_text(b"not a real docx or pdf", ".pdf") == ""


@pytest.mark.asyncio
async def test_resume_upload_succeeds_and_stores_url(client: AsyncClient, monkeypatch):
    from app.agents.resume_parser import ResumeParserAgent

    async def fake_parse(self, resume_text: str) -> dict:
        return {"headline": "Senior Backend Engineer", "bio": "8 years Python/Go", "skills": ["Go"]}

    monkeypatch.setattr(ResumeParserAgent, "parse_resume_text", fake_parse)

    headers = await _register_and_create_profile(client, "resume_upload_ok@example.com")
    docx_bytes = _build_docx_bytes("Jordan Rivera — Senior Backend Engineer, 8 years Python/Go.")

    res = await client.post(
        "/api/v1/engineers/me/resume",
        files={"file": ("resume.docx", docx_bytes, "application/vnd.openxmlformats-officedocument.wordprocessingml.document")},
        headers=headers,
    )
    assert res.status_code == 200
    assert res.json()["resume_url"]
    assert res.json()["ai_parse_status"] == "parsed"

    profile_res = await client.get("/api/v1/engineers/me", headers=headers)
    profile = profile_res.json()
    # The inline AI parse fills empty fields and merges skills, but never
    # overwrites what the engineer wrote themselves ("Junior Engineer").
    assert profile["headline"] == "Junior Engineer"
    assert profile["bio"] == "8 years Python/Go"
    assert 'Go' in profile['skills']
    assert 'Python' in profile['skills']
    assert profile["parsed_resume_data"]["headline"] == "Senior Backend Engineer"


@pytest.mark.asyncio
async def test_resume_upload_still_succeeds_when_ai_parsing_fails(client: AsyncClient, monkeypatch):
    """A resume must be safely stored even if AI parsing errors out (e.g. the
    AI provider is down) -- the file is already durably saved by that point,
    and parsing is a best-effort enhancement, not a precondition for upload.
    """
    from app.agents.resume_parser import ResumeParserAgent

    async def failing_parse(self, resume_text: str) -> dict:
        raise RuntimeError("AI provider unavailable")

    monkeypatch.setattr(ResumeParserAgent, "parse_resume_text", failing_parse)

    headers = await _register_and_create_profile(client, "resume_upload_ai_down@example.com")
    docx_bytes = _build_docx_bytes("Some resume content.")

    res = await client.post(
        "/api/v1/engineers/me/resume",
        files={"file": ("resume.docx", docx_bytes, "application/vnd.openxmlformats-officedocument.wordprocessingml.document")},
        headers=headers,
    )
    assert res.status_code == 200
    assert res.json()["resume_url"]
    assert res.json()["ai_parse_status"] == "failed"
    assert "queued" not in res.json()["message"].lower()


@pytest.mark.asyncio
async def test_resume_parsing_is_bounded_by_a_total_budget(client: AsyncClient, monkeypatch):
    import asyncio

    from app.agents.resume_parser import ResumeParserAgent
    from app.core.config import settings

    async def hanging_parse(self, resume_text: str) -> dict:
        await asyncio.sleep(30)
        return {}

    monkeypatch.setattr(ResumeParserAgent, "parse_resume_text", hanging_parse)
    monkeypatch.setattr(settings, "RESUME_PARSE_BUDGET_SECONDS", 0.2)

    headers = await _register_and_create_profile(client, "resume_upload_slow_ai@example.com")
    res = await client.post(
        "/api/v1/engineers/me/resume",
        files={"file": ("resume.docx", _build_docx_bytes("Slow AI resume."), "application/vnd.openxmlformats-officedocument.wordprocessingml.document")},
        headers=headers,
    )
    assert res.status_code == 200
    assert res.json()["ai_parse_status"] == "failed"


@pytest.mark.asyncio
@pytest.mark.parametrize("commit_fails", [False, True])
async def test_replacing_a_resume_removes_the_old_file_only_after_commit(client: AsyncClient, monkeypatch, commit_fails):
    from test_files_app import FakeStorage

    from app.agents.resume_parser import ResumeParserAgent
    from app.domains.engineers import service as engineer_service

    async def fake_parse(self, resume_text: str) -> dict:
        return {}

    class Storage(FakeStorage):  # the resume upload passes keyword arguments
        async def upload_file(self, bucket_name: str, object_name: str, data: bytes, content_type: str = "") -> str:
            return await super().upload_file(bucket_name, object_name, data, content_type)

    fake = Storage()
    monkeypatch.setattr(engineer_service, "get_storage", lambda: fake)
    monkeypatch.setattr(ResumeParserAgent, "parse_resume_text", fake_parse)
    headers = await _register_and_create_profile(client, "resume_replace@example.com")
    mime = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"

    async def upload(text: str) -> None:
        res = await client.post(
            "/api/v1/engineers/me/resume",
            files={"file": ("resume.docx", _build_docx_bytes(text), mime)},
            headers=headers,
        )
        assert res.status_code == 200

    await upload("First resume")
    first = set(fake.objects)
    assert len(first) == 1
    if commit_fails:
        from sqlalchemy.ext.asyncio import AsyncSession

        async def fail_commit(self):
            raise RuntimeError("commit failed")

        monkeypatch.setattr(AsyncSession, "commit", fail_commit)
        with pytest.raises(RuntimeError, match="commit failed"):
            await upload("Second resume")
        assert first.issubset(fake.objects)
        return
    await upload("Second resume")
    assert len(fake.objects) == 1
    assert set(fake.objects).isdisjoint(first)


@pytest.mark.asyncio
@pytest.mark.parametrize("outcome", ["failed", "no_text"])
async def test_resume_replacement_clears_previous_draft_only(client, monkeypatch, outcome):
    from test_files_app import FakeStorage

    from app.agents.resume_parser import ResumeParserAgent
    from app.domains.engineers import service

    class Storage(FakeStorage):
        async def upload_file(self, bucket_name, object_name, data, content_type=""):
            return await super().upload_file(bucket_name, object_name, data, content_type)

    async def parse(self, text):
        if text == "Original":
            return {"headline": "Old draft", "skills": ["Go"]}
        raise RuntimeError("unavailable")

    storage = Storage()
    monkeypatch.setattr(service, "get_storage", lambda: storage)
    monkeypatch.setattr(ResumeParserAgent, "parse_resume_text", parse)
    headers = await _register_and_create_profile(client, "replacement@example.com")

    async def upload(text):
        mime = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
        result = await client.post(
            "/api/v1/engineers/me/resume",
            files={"file": ("profile.docx", _build_docx_bytes(text), mime)},
            headers=headers,
        )
        assert result.status_code == 200
        return result.json()["ai_parse_status"]

    assert await upload("Original") == "parsed"
    assert await upload("" if outcome == "no_text" else "Replacement") == outcome
    profile = (await client.get("/api/v1/engineers/me", headers=headers)).json()
    assert profile["parsed_resume_data"] is None
    assert profile["headline"] == "Junior Engineer"
    assert "Python" in profile["skills"]
    assert len(storage.objects) == 1
