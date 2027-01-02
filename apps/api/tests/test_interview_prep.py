"""RAP-F-042: interview preparation for my application: metered, saved, revisitable, grounded."""

import uuid

import pytest
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.agents.llm_client import LLMClient
from app.domains.applications.interview_prep import shape
from app.domains.applications.models import JobApplication
from app.domains.auth.models import User
from app.domains.engineers.models import EngineerProfile
from app.domains.jobs.models import JobPost
from app.services.ai.models import AIUsageLog

ANSWER = {
    "questions": [
        {
            "category": "technical",
            "question": "How do you design a Python API?",
            "why": "The job is Python-heavy.",
            "answer": "At Northwind Labs I built APIs in Python.",
        },
        {
            "category": "nonsense",
            "question": "Tell us about Kubernetes.",
            "why": "It is listed.",
            "answer": "I ran Kubernetes for 5 years.",
        },
        {"category": "role", "question": "", "answer": "dropped: no question"},
        "not an object",
    ],
    "tips": ["Revisit your Northwind Labs work.", "", 7],
}


def _profile(user_id: uuid.UUID) -> EngineerProfile:
    return EngineerProfile(
        user_id=user_id,
        headline="Backend Engineer",
        skills=["Python"],
        experience=[{"company": "Northwind Labs", "title": "Engineer", "description": "Built APIs in Python."}],
    )


def _job() -> JobPost:
    return JobPost(
        title="Platform Engineer",
        slug=f"platform-{uuid.uuid4().hex[:6]}",
        description="Kubernetes platform.",
        company_name="Bluefin Systems",
        source="DIRECT",
        skills=["Python", "Kubernetes"],
    )


def test_shape_keeps_real_questions_and_flags_unsupported_answers():
    questions, tips = shape(ANSWER, _profile(uuid.uuid4()), _job())
    assert [q["question"] for q in questions] == ["How do you design a Python API?", "Tell us about Kubernetes."]
    assert questions[0]["check"] == []
    assert questions[1]["category"] == "role"
    assert questions[1]["check"] == [
        "adds the number 5",
        "adds Kubernetes, which your profile does not mention",
    ]
    assert tips == ["Revisit your Northwind Labs work.", "7"]
    assert shape("garbage", _profile(uuid.uuid4()), _job()) == ([], [])


async def _setup(db: AsyncSession, user: User, status: str = "SUBMITTED") -> uuid.UUID:
    db.add(_profile(user.id))
    job = _job()
    db.add(job)
    await db.flush()
    application = JobApplication(user_id=user.id, job_id=job.id, status=status)
    db.add(application)
    await db.commit()
    return application.id


def _model_says(monkeypatch, answer) -> list[str]:
    calls: list[str] = []

    async def fake(self, prompt, system_prompt):
        calls.append(prompt)
        return answer

    monkeypatch.setattr(LLMClient, "complete_structured_json", fake)
    return calls


@pytest.mark.asyncio
async def test_prepares_saves_and_reopens(
    client: AsyncClient, test_user: User, auth_headers, db: AsyncSession, monkeypatch
):
    app_id = await _setup(db, test_user)
    url = f"/api/v1/applications/{app_id}/interview-prep"
    assert (await client.get(url, headers=auth_headers)).status_code == 404
    calls = _model_says(monkeypatch, ANSWER)
    assert (await client.get(url + "?allow_missing=true", headers=auth_headers)).status_code == 204
    res = await client.post(url, headers=auth_headers)
    assert res.status_code == 200, res.text
    body = res.json()
    assert body["application_id"] == str(app_id)
    assert body["job_title"] == "Platform Engineer"
    assert len(body["questions"]) == 2
    assert "<job_posting>" in calls[0]
    again = await client.get(url, headers=auth_headers)
    assert again.json() == body
    usage = (await db.scalars(select(AIUsageLog).where(AIUsageLog.user_id == test_user.id))).all()
    assert [(u.prompt_key, u.prompt_version) for u in usage] == [("interview_prep", "1")]


@pytest.mark.asyncio
async def test_only_my_open_applications(
    client: AsyncClient, test_user: User, auth_headers, db: AsyncSession, monkeypatch, engineer_token
):
    calls = _model_says(monkeypatch, ANSWER)
    app_id = await _setup(db, test_user)
    other = {"Authorization": f"Bearer {engineer_token}"}
    assert (await client.post(f"/api/v1/applications/{app_id}/interview-prep", headers=other)).status_code == 404
    assert (await client.get(f"/api/v1/applications/{app_id}/interview-prep", headers=other)).status_code == 404
    application = await db.get(JobApplication, app_id)
    application.status = "WITHDRAWN"
    await db.commit()
    assert (await client.post(f"/api/v1/applications/{app_id}/interview-prep", headers=auth_headers)).status_code == 409
    assert calls == []


@pytest.mark.asyncio
async def test_no_questions_is_an_error_and_used_up_allowance_is_402(
    client: AsyncClient, test_user: User, auth_headers, db: AsyncSession, monkeypatch
):
    from app.services.ai import metering

    app_id = await _setup(db, test_user)
    url = f"/api/v1/applications/{app_id}/interview-prep"
    _model_says(monkeypatch, {"questions": []})
    assert (await client.post(url, headers=auth_headers)).status_code == 502
    assert (await client.get(url, headers=auth_headers)).status_code == 404  # nothing saved

    async def none_left(_actor):
        return 0

    monkeypatch.setattr(metering, "weekly_call_allowance", none_left)
    assert (await client.post(url, headers=auth_headers)).status_code == 402
