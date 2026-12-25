"""RAP-F-035: free, rule-based ATS check of the member's own CV against one job."""

import io
import uuid

import pytest
from docx import Document
from httpx import AsyncClient
from pypdf import PdfWriter
from sqlalchemy.ext.asyncio import AsyncSession

from app.domains.auth.models import User
from app.domains.engineers.models import EngineerProfile
from app.domains.jobs import ats
from app.domains.jobs.models import JobPost

CV = """Ada Lovelace
ada@example.com · +44 20 7946 0000

Summary
Backend engineer who builds reliable APIs for payment teams.

Experience
Senior Engineer, Analytical Engines Ltd, 2019 - 2026
Built Python and FastAPI services handling 2 million requests a day on PostgreSQL.
Led the move to Docker and cut deployment time from hours to minutes.

Education
BSc Mathematics, University of London

Skills
Python, FastAPI, PostgreSQL, Docker, C++
""" + "\n".join(f"Delivered project {i} with careful testing, reviews and documentation for users." for i in range(12))


def _docx(text: str) -> bytes:
    doc = Document()
    for line in text.splitlines():
        doc.add_paragraph(line)
    buf = io.BytesIO()
    doc.save(buf)
    return buf.getvalue()


def _blank_pdf() -> bytes:
    writer = PdfWriter()
    writer.add_blank_page(width=595, height=842)
    buf = io.BytesIO()
    writer.write(buf)
    return buf.getvalue()


def test_lists_missing_skills_and_concrete_fixes():
    result = ats.check_text(CV, "docx", ["Python", "Kubernetes", "postgresql", "Go", "C++", "python"], ["Kubernetes"])
    assert result.readable
    assert result.matched_skills == ["Python", "postgresql", "C++"]
    assert result.missing_skills == ["Kubernetes", "Go"]
    assert result.sections == {"experience": True, "education": True, "skills": True, "summary": True}
    assert result.has_contact
    assert any("“Kubernetes” is on your profile but not in your CV" in f for f in result.fixes)
    assert any("The job asks for “Go”" in f for f in result.fixes)
    assert 70 <= result.score < 100


def test_go_does_not_match_inside_other_words():
    assert not ats._mentions("we are going to google it", "go")
    assert ats._mentions("written in go, rust and c++.", "go")
    assert ats._mentions("node.js services", "node.js")


def test_missing_sections_and_contact_are_fixes():
    result = ats.check_text("Some text " * 60, "pdf", [], [])
    assert result.readable
    assert not any(result.sections.values())
    assert any("Experience" in f for f in result.fixes)
    assert any("email address or phone" in f for f in result.fixes)


class FakeStorage:
    def __init__(self, data: bytes | None) -> None:
        self.data = data
        self.reads: list[tuple[str, str]] = []

    async def read_file(self, bucket: str, key: str, max_bytes: int) -> bytes | None:
        self.reads.append((bucket, key))
        return self.data


async def _setup(db: AsyncSession, user: User, resume_url: str | None, skills: list[str]) -> uuid.UUID:
    db.add(EngineerProfile(user_id=user.id, headline="Engineer", resume_url=resume_url, skills=["Kubernetes"]))
    job = JobPost(
        title="Backend Engineer", slug=f"backend-{uuid.uuid4().hex[:6]}", description="APIs",
        company_name="Example", source="DIRECT", skills=skills,
    )
    db.add(job)
    await db.commit()
    return job.id


@pytest.mark.asyncio
async def test_checks_the_members_own_cv_against_the_job(
    client: AsyncClient, test_user: User, auth_headers, db: AsyncSession, monkeypatch
):
    storage = FakeStorage(_docx(CV))
    monkeypatch.setattr(ats, "get_storage", lambda: storage)
    job_id = await _setup(db, test_user, f"{test_user.id}/cv.docx", ["Python", "Kubernetes"])
    res = await client.post(f"/api/v1/jobs/{job_id}/ats-check", headers=auth_headers)
    assert res.status_code == 200, res.text
    body = res.json()
    assert body["file_format"] == "docx"
    assert body["matched_skills"] == ["Python"]
    assert body["missing_skills"] == ["Kubernetes"]
    assert body["fixes"]
    assert storage.reads[0][1] == f"{test_user.id}/cv.docx"


@pytest.mark.asyncio
async def test_scanned_pdf_is_flagged(client: AsyncClient, test_user: User, auth_headers, db: AsyncSession, monkeypatch):
    monkeypatch.setattr(ats, "get_storage", lambda: FakeStorage(_blank_pdf()))
    job_id = await _setup(db, test_user, f"{test_user.id}/cv.pdf", ["Python"])
    body = (await client.post(f"/api/v1/jobs/{job_id}/ats-check", headers=auth_headers)).json()
    assert body["readable"] is False
    assert body["score"] == 0
    assert "scanned image" in body["fixes"][0]


@pytest.mark.asyncio
async def test_needs_an_uploaded_cv_and_a_live_job(client: AsyncClient, test_user: User, auth_headers, db: AsyncSession):
    job_id = await _setup(db, test_user, None, ["Python"])
    res = await client.post(f"/api/v1/jobs/{job_id}/ats-check", headers=auth_headers)
    assert res.status_code == 409
    assert "Upload your CV" in res.text
    assert (await client.post(f"/api/v1/jobs/{uuid.uuid4()}/ats-check", headers=auth_headers)).status_code == 404
    assert (await client.post(f"/api/v1/jobs/{job_id}/ats-check")).status_code == 401
