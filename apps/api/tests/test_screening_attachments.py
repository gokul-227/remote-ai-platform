"""Screening questions on jobs; answers and attachments on applications."""
import uuid

import pytest
from httpx import AsyncClient

from test_applications import _company_job_and_engineer


async def _set_questions(job_id: str, questions: list[dict]) -> None:
    from conftest import TestingSessionLocal

    from app.domains.jobs.models import JobPost

    async with TestingSessionLocal() as db:
        job = await db.get(JobPost, uuid.UUID(job_id))
        job.screening_questions = questions
        await db.commit()


async def _file_for(email: str, *, mime: str = "application/pdf", size: int = 1000) -> str:
    from conftest import TestingSessionLocal
    from sqlalchemy import select

    from app.domains.auth.models import User
    from app.domains.files.models import FileNode

    async with TestingSessionLocal() as db:
        user = await db.scalar(select(User).where(User.email == email))
        node = FileNode(owner_id=user.id, kind="file", name="cv.pdf", mime=mime, size=size, object_key=f"k/{uuid.uuid4()}")
        db.add(node)
        await db.commit()
        return str(node.id)


QUESTIONS = [
    {"id": "q1", "question": "Years with Go?", "required": True},
    {"id": "q2", "question": "Portfolio link", "required": False},
]


@pytest.mark.asyncio
async def test_required_screening_answer_is_enforced(client: AsyncClient):
    _, eng, _, job_id = await _company_job_and_engineer(client, "scr1")
    await _set_questions(job_id, QUESTIONS)
    missing = await client.post(f"/api/v1/applications/jobs/{job_id}", headers=eng, json={"answers": []})
    assert missing.status_code == 422
    assert "Years with Go?" in missing.text
    unknown = await client.post(
        f"/api/v1/applications/jobs/{job_id}", headers=eng, json={"answers": [{"question_id": "zz", "answer": "x"}]}
    )
    assert unknown.status_code == 422
    ok = await client.post(
        f"/api/v1/applications/jobs/{job_id}", headers=eng, json={"answers": [{"question_id": "q1", "answer": "5"}]}
    )
    assert ok.status_code == 201
    assert ok.json()["answers"] == [{"question_id": "q1", "answer": "5"}]


@pytest.mark.asyncio
async def test_attachments_must_be_own_allowed_files(client: AsyncClient):
    co, eng, _, job_id = await _company_job_and_engineer(client, "scr2")
    other = await _file_for("co-scr2@example.com")
    bad = await client.post(f"/api/v1/applications/jobs/{job_id}", headers=eng, json={"attachment_ids": [other]})
    assert bad.status_code == 422
    exe = await _file_for("eng-scr2@example.com", mime="application/x-msdownload")
    assert (await client.post(f"/api/v1/applications/jobs/{job_id}", headers=eng, json={"attachment_ids": [exe]})).status_code == 422
    huge = await _file_for("eng-scr2@example.com", size=50 * 1024 * 1024)
    assert (await client.post(f"/api/v1/applications/jobs/{job_id}", headers=eng, json={"attachment_ids": [huge]})).status_code == 422
    cv = await _file_for("eng-scr2@example.com")
    ok = await client.post(f"/api/v1/applications/jobs/{job_id}", headers=eng, json={"attachment_ids": [cv]})
    assert ok.status_code == 201
    assert ok.json()["attachment_ids"] == [cv]
    app_id = ok.json()["id"]
    # A stranger can't fetch it; the owning organisation can try (storage may be off in tests).
    stranger_co, _, _, _ = await _company_job_and_engineer(client, "scr3")
    denied = await client.get(f"/api/v1/applications/{app_id}/attachments/{cv}", headers=stranger_co)
    assert denied.status_code == 404
    allowed = await client.get(f"/api/v1/applications/{app_id}/attachments/{cv}", headers=co)
    assert allowed.status_code in (200, 503)


def test_screening_question_limits():
    from pydantic import ValidationError

    from app.domains.jobs.schemas import JobPostUpdate

    six = [{"id": f"q{i}", "question": "Question?"} for i in range(6)]
    with pytest.raises(ValidationError):
        JobPostUpdate(screening_questions=six)
    with pytest.raises(ValidationError):
        JobPostUpdate(screening_questions=[{"id": "a", "question": "One?"}, {"id": "a", "question": "Two?"}])
    ok = JobPostUpdate(screening_questions=[{"id": "q1", "question": "Notice period?", "required": False}])
    assert ok.model_dump(exclude_unset=True)["screening_questions"][0]["required"] is False
