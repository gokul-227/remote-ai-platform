"""RAP-F-043: text mock interview: a 5-question session completes with feedback and a summary;
caps, metering and ownership."""

import uuid

import pytest
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.agents.llm_client import LLMClient
from app.core.config import settings
from app.domains.applications.mock_interview import shape_feedback, shape_questions
from app.domains.applications.models import JobApplication
from app.domains.auth.models import User
from app.domains.engineers import ai_prompts
from app.domains.jobs.models import JobPost
from app.services.ai.models import AIUsageLog

URL = "/api/v1/interviews/practice"
QUESTIONS = {
    "questions": [
        {"category": "role", "question": f"Question {n}?"} for n in range(1, 7)
    ]
}
FEEDBACK = {"good": ["Clear structure."], "improve": ["State the result."], "score": 4}
SUMMARY = {"overall": "Good practice.", "strengths": ["Clear"], "improve": ["Results"], "score": 4}


def _model(monkeypatch, tokens: int = 0) -> list[tuple[str, str]]:
    calls: list[tuple[str, str]] = []

    async def fake(self, prompt, system_prompt):
        self.last_usage = {"total_tokens": tokens} if tokens else {}
        key = next(
            k
            for k, t in (
                ("questions", ai_prompts.MOCK_INTERVIEW_QUESTIONS),
                ("feedback", ai_prompts.MOCK_INTERVIEW_FEEDBACK),
                ("summary", ai_prompts.MOCK_INTERVIEW_SUMMARY),
            )
            if t.content == system_prompt
        )
        calls.append((key, prompt))
        return {"questions": QUESTIONS, "feedback": FEEDBACK, "summary": SUMMARY}[key]

    monkeypatch.setattr(LLMClient, "complete_structured_json", fake)
    return calls


def test_shapes_drop_bad_items_and_clamp_scores():
    raw = {"questions": [{"category": "x", "question": "A?"}, {"question": "a?"}, "junk", {"question": ""},
                         {"category": "technical", "question": "B?"}]}
    assert shape_questions(raw, 5) == [
        {"category": "role", "question": "A?"},
        {"category": "technical", "question": "B?"},
    ]
    assert shape_feedback({"good": ["x", 3, ""], "score": 9})["score"] is None
    assert shape_feedback({"score": True})["score"] is None
    assert shape_feedback("garbage") == {"good": [], "improve": [], "score": None}


async def _application(db: AsyncSession, user: User) -> uuid.UUID:
    job = JobPost(title="Platform Engineer", slug=f"p-{uuid.uuid4().hex[:6]}", description="Run the platform.",
                  company_name="Bluefin", source="DIRECT", skills=["Python"])
    db.add(job)
    await db.flush()
    application = JobApplication(user_id=user.id, job_id=job.id, status="SUBMITTED")
    db.add(application)
    await db.commit()
    return application.id


@pytest.mark.asyncio
async def test_a_five_question_session_completes_with_feedback_and_summary(
    client: AsyncClient, test_user: User, auth_headers, db: AsyncSession, monkeypatch
):
    calls = _model(monkeypatch)
    app_id = await _application(db, test_user)
    started = await client.post(URL, headers=auth_headers, json={"application_id": str(app_id), "questions": 5})
    assert started.status_code == 201, started.text
    body = started.json()
    assert body["role"] == "Platform Engineer"
    assert body["question_count"] == 5
    assert [t["question"] for t in body["turns"]] == ["Question 1?"]  # later questions stay hidden
    assert "<job_posting>" in calls[0][1]
    assert "QUESTIONS: 5" in calls[0][1]
    sid = body["id"]

    for n in range(1, 6):
        res = await client.post(f"{URL}/{sid}/answer", headers=auth_headers, json={"answer": f"My answer {n}"})
        assert res.status_code == 200, res.text
        out = res.json()
        assert out["answered"] == n
        assert out["turns"][n - 1]["feedback"] == FEEDBACK
    assert out["status"] == "COMPLETED"
    assert out["summary"] == SUMMARY
    assert len(out["turns"]) == 5
    assert "<answer>\nMy answer 5\n</answer>" in calls[-2][1]
    assert [k for k, _ in calls] == ["questions", *["feedback"] * 5, "summary"]

    # One call of the member's allowance (the questions); feedback and summary are platform calls.
    usage = (await db.scalars(select(AIUsageLog).where(AIUsageLog.user_id == test_user.id))).all()
    assert sorted((u.prompt_key, u.billing_source) for u in usage) == sorted(
        [
            ("mock_interview_questions", "weekly"),
            *[("mock_interview_feedback", "platform")] * 5,
            ("mock_interview_summary", "platform"),
        ]
    )
    again = await client.post(f"{URL}/{sid}/answer", headers=auth_headers, json={"answer": "late"})
    assert again.status_code == 409
    [item] = (await client.get(URL, headers=auth_headers)).json()
    assert item["answered"] == 5
    assert item["score"] == 4
    assert item["status"] == "COMPLETED"


@pytest.mark.asyncio
async def test_only_my_sessions_and_my_applications(
    client: AsyncClient, test_user: User, auth_headers, db: AsyncSession, monkeypatch, engineer_token
):
    _model(monkeypatch)
    other = {"Authorization": f"Bearer {engineer_token}"}
    app_id = await _application(db, test_user)
    assert (await client.post(URL, headers=other, json={"application_id": str(app_id)})).status_code == 404
    sid = (await client.post(URL, headers=auth_headers, json={"role": "Data analyst"})).json()["id"]
    assert (await client.get(f"{URL}/{sid}", headers=other)).status_code == 404
    assert (await client.post(f"{URL}/{sid}/answer", headers=other, json={"answer": "x"})).status_code == 404
    assert (await client.post(f"{URL}/{sid}/end", headers=other)).status_code == 404
    assert (await client.get(URL, headers=other)).json() == []
    # Exactly one of application or role.
    assert (await client.post(URL, headers=auth_headers, json={})).status_code == 422
    both = {"application_id": str(app_id), "role": "Analyst"}
    assert (await client.post(URL, headers=auth_headers, json=both)).status_code == 422
    ended = await client.post(f"{URL}/{sid}/end", headers=auth_headers)
    assert ended.json()["status"] == "ENDED"
    assert (await client.post(f"{URL}/{sid}/answer", headers=auth_headers, json={"answer": "x"})).status_code == 409


@pytest.mark.asyncio
async def test_session_token_cap_and_daily_cap(
    client: AsyncClient, test_user: User, auth_headers, monkeypatch
):
    monkeypatch.setattr(settings, "MOCK_INTERVIEW_TOKEN_CAP", 2500)
    calls = _model(monkeypatch, tokens=1000)
    sid = (await client.post(URL, headers=auth_headers, json={"role": "Designer", "questions": 3})).json()["id"]
    assert (await client.post(f"{URL}/{sid}/answer", headers=auth_headers, json={"answer": "a"})).status_code == 200
    assert (await client.post(f"{URL}/{sid}/answer", headers=auth_headers, json={"answer": "b"})).status_code == 200
    capped = await client.post(f"{URL}/{sid}/answer", headers=auth_headers, json={"answer": "c"})
    assert capped.status_code == 429
    session = (await client.get(f"{URL}/{sid}", headers=auth_headers)).json()
    assert session["status"] == "ENDED"
    assert session["answered"] == 2
    assert len(calls) == 3  # no call was made past the cap

    monkeypatch.setattr(settings, "MOCK_INTERVIEWS_PER_DAY", 2)
    monkeypatch.setattr(settings, "AI_FREE_CALLS_PER_WEEK", 10)
    assert (await client.post(URL, headers=auth_headers, json={"role": "Designer"})).status_code == 201
    assert (await client.post(URL, headers=auth_headers, json={"role": "Designer"})).status_code == 429


@pytest.mark.asyncio
async def test_failed_or_unpaid_ai_saves_nothing(client: AsyncClient, test_user: User, auth_headers, monkeypatch):
    from app.services.ai import metering

    async def no_questions(self, prompt, system_prompt):
        return {"questions": [{"question": "Only one?"}]}

    monkeypatch.setattr(LLMClient, "complete_structured_json", no_questions)
    assert (await client.post(URL, headers=auth_headers, json={"role": "Writer"})).status_code == 502
    assert (await client.get(URL, headers=auth_headers)).json() == []

    async def none_left(_actor):
        return 0

    monkeypatch.setattr(metering, "weekly_call_allowance", none_left)
    assert (await client.post(URL, headers=auth_headers, json={"role": "Writer"})).status_code == 402
