"""F072: "How does my resume match this job?" -- quoted, checked, saved, metered."""

import asyncio
import io
import uuid

import pytest
from docx import Document
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.agents.llm_client import AIProviderError, LLMClient
from app.domains.auth.models import User
from app.domains.engineers.models import EngineerProfile
from app.domains.jobs import ats
from app.domains.jobs import resume_match as rm
from app.domains.jobs.models import JobPost
from app.domains.marketplace.models import AIReport
from app.services.ai import evals
from app.services.ai.models import AIUsageLog

CV = """Ada Lovelace
ada@example.com · +44 20 7946 0000 · https://example.com/ada

Summary
Backend engineer who builds reliable APIs for payment teams.

Experience
Senior Engineer, Analytical Engines Ltd, 2019 - 2026
Built Python and FastAPI services handling 2 million requests a day on PostgreSQL.

Skills
Python, FastAPI, PostgreSQL
""" + "\n".join(f"Delivered project {i} with careful testing and reviews." for i in range(8))

DESCRIPTION = (
    "We are hiring a Backend Engineer to build payment APIs. You will write Python services, run "
    "them on Kubernetes and keep PostgreSQL fast. At least 5 years of backend experience. "
    "You review code with a small, remote team and own services end to end."
)

GOOD = {
    "matches": [
        {
            "point": "You build Python services, which this job needs.",
            "job_quote": "You will write Python services",
            "resume_quote": "Built Python and FastAPI services",
        }
    ],
    "missing": [
        {"point": "The job runs services on Kubernetes; your resume does not mention it.",
         "job_quote": "run them on Kubernetes"}
    ],
    "changes": [
        {"point": "If you have used Kubernetes, say where in your experience.",
         "job_quote": "run them on Kubernetes"}
    ],
}


def _docx(text: str) -> bytes:
    doc = Document()
    for line in text.splitlines():
        doc.add_paragraph(line)
    buf = io.BytesIO()
    doc.save(buf)
    return buf.getvalue()


class FakeStorage:
    def __init__(self, data: bytes | None) -> None:
        self.data = data

    async def read_file(self, bucket: str, key: str, max_bytes: int) -> bytes | None:
        return self.data


def _job(**kw) -> JobPost:
    values = {
        "title": "Backend Engineer", "slug": f"backend-{uuid.uuid4().hex[:6]}", "description": DESCRIPTION,
        "company_name": "Example Payments", "source": "DIRECT", "skills": ["Python", "Kubernetes", "PostgreSQL"],
    }
    return JobPost(**(values | kw))


async def _setup(db: AsyncSession, user: User, monkeypatch, cv: str | None = CV, **job) -> uuid.UUID:
    monkeypatch.setattr(ats, "get_storage", lambda: FakeStorage(_docx(cv) if cv else None))
    db.add(EngineerProfile(
        user_id=user.id, headline="Engineer", resume_url=f"{user.id}/cv.docx" if cv else None,
    ))
    post = _job(**job)
    db.add(post)
    await db.commit()
    return post.id


def _model(monkeypatch, answer: dict) -> list[str]:
    prompts: list[str] = []

    async def fake(self, prompt, system_prompt):
        prompts.append(prompt)
        return answer

    monkeypatch.setattr(LLMClient, "complete_structured_json", fake)
    return prompts


# ── the checks, without the API ──
def test_contact_details_are_removed_but_dates_and_numbers_stay():
    text = rm.without_contacts(CV)
    assert "ada@example.com" not in text
    assert "7946" not in text
    assert "example.com/ada" not in text
    assert "2019 - 2026" in text
    assert "2 million" in text


def test_screen_keeps_only_points_with_real_quotes_and_supported_claims():
    resume = rm.without_contacts(CV)
    job = rm.job_text(_job())
    raw = {
        "score": 88,
        "matches": [
            GOOD["matches"][0],
            {"point": "You run Kubernetes clusters.", "job_quote": "run them on Kubernetes",
             "resume_quote": "Built Python and FastAPI services"},  # claims a skill the resume lacks
            {"point": "You led teams.", "job_quote": "lead a team of 12",
             "resume_quote": "Built Python"},  # job quote is invented
            {"point": "You have 11 years of Python.", "job_quote": "write Python services",
             "resume_quote": "Built Python"},  # invented number
            {"point": "You build APIs.", "job_quote": "build payment APIs"},  # no resume quote
        ],
        "missing": GOOD["missing"],
        "changes": [
            GOOD["changes"][0],
            {"point": "Add Kubernetes to your skills.", "job_quote": "run them on Kubernetes"},
        ],
    }
    kept, dropped, problems = rm.screen(raw, resume, job, ["Python", "Kubernetes", "PostgreSQL"])
    assert [p["point"] for p in kept["matches"]] == [GOOD["matches"][0]["point"]]
    assert kept["missing"] == [GOOD["missing"][0] | {"resume_quote": None}]
    assert [p["point"] for p in kept["changes"]] == [GOOD["changes"][0]["point"]]
    assert dropped == 5
    assert any("claims Kubernetes" in p for p in problems)
    assert any("job quote is not in the job text" in p for p in problems)
    assert any("adds the number 11" in p for p in problems)


def test_quotes_match_across_html_curly_quotes_and_line_breaks():
    job = rm.job_text(_job(description="<p>You’ll own the   billing\nservice.</p><ul><li>Remote</li></ul>"))
    assert "<p>" not in job
    point, problems = rm.check_point(
        "missing", {"point": "Billing ownership.", "job_quote": "You'll own the billing service..."},
        "resume", job, [],
    )
    assert point is not None, problems


def test_the_evaluation_set_catches_unsupported_claims():
    assert len(evals.SUITES["resume_match"].cases()) >= 12

    async def invents(_template, _text):
        return {"score": 95, "matches": [{"point": "You are an expert.", "job_quote": "expert",
                                          "resume_quote": "expert"}], "missing": [], "changes": []}

    result = asyncio.run(evals.run_eval("resume_match", invents))
    assert result.passed == 0
    problems = [p for _, ps in result.failures for p in ps]
    assert "gives a score" in problems
    assert any("quote is not in the" in p for p in problems)


def test_the_evaluation_set_catches_a_skill_called_missing_that_the_resume_shows():
    case = evals.SUITES["resume_match"].cases()[0]
    have = case.facts["have"]
    answer = evals._match_fake(case) | {"missing": [{"point": f"No {have}.", "job_quote": have}]}
    assert any("is missing, but the resume shows it" in p for p in evals._match_check(answer, case))


# ── the API ──
@pytest.mark.asyncio
async def test_explains_once_then_reopens_for_free(
    client: AsyncClient, test_user: User, auth_headers, db: AsyncSession, monkeypatch
):
    job_id = await _setup(db, test_user, monkeypatch)
    url = f"/api/v1/jobs/{job_id}/resume-match"
    assert (await client.get(url, headers=auth_headers)).status_code == 404
    empty = await client.get(url, headers=auth_headers, params={"optional": "true"})
    assert empty.status_code == 200
    assert empty.json() is None
    prompts = _model(monkeypatch, GOOD)

    res = await client.post(url, headers=auth_headers)
    assert res.status_code == 200, res.text
    body = res.json()
    assert body["matches"][0]["resume_quote"] == "Built Python and FastAPI services"
    assert body["missing"][0]["job_quote"] == "run them on Kubernetes"
    assert body["dropped"] == 0
    assert "score" not in body
    # Only marked data goes out, without contact details.
    assert "<resume>" in prompts[0]
    assert "<job_posting>" in prompts[0]
    assert "ada@example.com" not in prompts[0]
    assert "7946" not in prompts[0]

    again = await client.post(url, headers=auth_headers)
    assert again.json()["id"] == body["id"]
    assert (await client.get(url, headers=auth_headers)).json()["id"] == body["id"]
    assert len(prompts) == 1  # reopening costs nothing
    usage = (await db.scalars(select(AIUsageLog).where(AIUsageLog.user_id == test_user.id))).all()
    assert [(u.prompt_key, u.status) for u in usage] == [("resume_match", "SUCCESS")]


@pytest.mark.asyncio
async def test_other_members_cannot_see_my_result(
    client: AsyncClient, test_user: User, auth_headers, db: AsyncSession, monkeypatch, engineer_token
):
    job_id = await _setup(db, test_user, monkeypatch)
    _model(monkeypatch, GOOD)
    assert (await client.post(f"/api/v1/jobs/{job_id}/resume-match", headers=auth_headers)).status_code == 200
    other = {"Authorization": f"Bearer {engineer_token}"}
    assert (await client.get(f"/api/v1/jobs/{job_id}/resume-match", headers=other)).status_code == 404
    assert (await client.get(f"/api/v1/jobs/{job_id}/resume-match")).status_code == 401


@pytest.mark.asyncio
async def test_no_resume_and_a_short_job_make_no_ai_call(
    client: AsyncClient, test_user: User, auth_headers, db: AsyncSession, monkeypatch
):
    prompts = _model(monkeypatch, GOOD)
    job_id = await _setup(db, test_user, monkeypatch, cv=None)
    res = await client.post(f"/api/v1/jobs/{job_id}/resume-match", headers=auth_headers)
    assert res.status_code == 409
    assert "Upload your CV" in res.text

    profile = await db.scalar(select(EngineerProfile).where(EngineerProfile.user_id == test_user.id))
    profile.resume_url = f"{test_user.id}/cv.docx"
    monkeypatch.setattr(ats, "get_storage", lambda: FakeStorage(_docx(CV)))
    short = _job(description="Python dev.", skills=["Python"])
    db.add(short)
    await db.commit()
    res = await client.post(f"/api/v1/jobs/{short.id}/resume-match", headers=auth_headers)
    assert res.status_code == 422
    assert "too short" in res.text

    monkeypatch.setattr(ats, "get_storage", lambda: FakeStorage(_docx("Scan")))
    res = await client.post(f"/api/v1/jobs/{job_id}/resume-match", headers=auth_headers)
    assert res.status_code == 409
    assert "could not read text" in res.text
    assert prompts == []


@pytest.mark.asyncio
async def test_used_allowance_and_provider_down_save_nothing(
    client: AsyncClient, test_user: User, auth_headers, db: AsyncSession, monkeypatch
):
    from app.services.ai import metering

    job_id = await _setup(db, test_user, monkeypatch)
    url = f"/api/v1/jobs/{job_id}/resume-match"

    async def down(self, prompt, system_prompt):
        raise AIProviderError("every provider failed")

    monkeypatch.setattr(LLMClient, "complete_structured_json", down)
    res = await client.post(url, headers=auth_headers)
    assert res.status_code == 503
    assert "every provider" not in res.text

    async def none_left(_actor):
        return 0

    prompts = _model(monkeypatch, GOOD)
    monkeypatch.setattr(metering, "weekly_call_allowance", none_left)
    assert (await client.post(url, headers=auth_headers)).status_code == 402
    assert prompts == []
    assert (await db.scalars(select(AIReport))).all() == []


@pytest.mark.asyncio
async def test_a_new_resume_deletes_the_saved_results(
    client: AsyncClient, test_user: User, auth_headers, db: AsyncSession, monkeypatch
):
    from app.agents.resume_parser import ResumeParserAgent
    from app.core.config import settings
    from app.core.storage import StorageService

    job_id = await _setup(db, test_user, monkeypatch)
    _model(monkeypatch, GOOD)
    assert (await client.post(f"/api/v1/jobs/{job_id}/resume-match", headers=auth_headers)).status_code == 200

    async def upload(self, bucket_name, object_name, data, content_type="application/pdf"):
        return object_name

    async def delete_file(self, bucket_name, object_name):
        return None

    async def parse(self, resume_text: str) -> dict:
        return {}

    monkeypatch.setattr(StorageService, "upload_file", upload)
    monkeypatch.setattr(StorageService, "delete_file", delete_file)
    monkeypatch.setattr(ResumeParserAgent, "parse_resume_text", parse)
    monkeypatch.setattr(settings, "RESUME_PARSE_IN_WORKER", False)
    res = await client.post(
        "/api/v1/engineers/me/resume",
        files={"file": ("cv.docx", _docx(CV),
                        "application/vnd.openxmlformats-officedocument.wordprocessingml.document")},
        headers=auth_headers,
    )
    assert res.status_code == 200, res.text
    remaining = (await db.scalars(select(AIReport).where(AIReport.report_type == "resume_match"))).all()
    assert remaining == []
