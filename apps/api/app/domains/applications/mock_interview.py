"""Text mock interview (RAP-F-043).

A practice session for one of my applications, or for a role I type: the AI writes the questions once,
I answer them one at a time, each answer gets feedback, and the last one adds a summary. A session
counts as one AI call of my allowance (the questions call, reserve then settle); the feedback and
summary calls are logged as platform calls and bounded by the session's own caps: at most
question_count + 2 AI calls and MOCK_INTERVIEW_TOKEN_CAP tokens; at most MOCK_INTERVIEWS_PER_DAY new
sessions a day. Answers are stored for me only (and in my data export); they are never logged.
The job text and my answers reach the model as marked, untrusted data.

    POST /interviews/practice                     start (one AI call: the questions)
    GET  /interviews/practice                     my sessions
    GET  /interviews/practice/{id}                one session: answered turns and the current question
    POST /interviews/practice/{id}/answer         answer the current question (feedback; summary at the end)
    POST /interviews/practice/{id}/end            stop early
"""

import re
import uuid
from datetime import UTC, datetime, timedelta
from typing import Any, Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field, model_validator
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.database import get_db
from app.domains.applications.models import JobApplication, MockInterview, MockInterviewTurn
from app.domains.auth.dependencies import get_current_user
from app.domains.auth.models import User
from app.domains.engineers import ai_prompts
from app.domains.engineers.models import EngineerProfile
from app.domains.engineers.tailoring import build_prompt
from app.domains.jobs.models import JobPost
from app.services.ai.prompts import PromptTemplate
from app.services.ai.service import AIService

router = APIRouter(prefix="/interviews/practice", tags=["Applications"])

CATEGORIES = ("technical", "behavioural", "role")
ANSWER_LIMIT = 4000


class StartIn(BaseModel):
    application_id: uuid.UUID | None = None
    role: str | None = Field(default=None, min_length=2, max_length=120)
    questions: int = Field(default=5, ge=3, le=8)

    @model_validator(mode="after")
    def _one_target(self) -> "StartIn":
        if (self.application_id is None) == (not (self.role or "").strip()):
            raise ValueError("Give either an application or a role")
        return self


class AnswerIn(BaseModel):
    answer: str = Field(min_length=1, max_length=ANSWER_LIMIT)


class Feedback(BaseModel):
    good: list[str] = []
    improve: list[str] = []
    score: int | None = None


class Summary(BaseModel):
    overall: str = ""
    strengths: list[str] = []
    improve: list[str] = []
    score: int | None = None


class TurnOut(BaseModel):
    position: int
    category: Literal["technical", "behavioural", "role"]
    question: str
    answer: str | None = None
    feedback: Feedback | None = None


class SessionOut(BaseModel):
    id: uuid.UUID
    application_id: uuid.UUID | None = None
    role: str
    status: str
    question_count: int
    answered: int
    created_at: datetime | None = None
    completed_at: datetime | None = None
    summary: Summary | None = None
    turns: list[TurnOut] = []  # answered turns, then the current question (never later ones)


class SessionItem(BaseModel):
    id: uuid.UUID
    application_id: uuid.UUID | None = None
    role: str
    status: str
    question_count: int
    answered: int
    score: int | None = None
    created_at: datetime | None = None


def _text(value: Any, limit: int) -> str:
    return str(value).strip()[:limit] if isinstance(value, str | int | float) else ""


def _items(value: Any, n: int = 3, limit: int = 300) -> list[str]:
    return [t for t in (_text(v, limit) for v in (value if isinstance(value, list) else [])) if t][
        :n
    ]


def _score(value: Any) -> int | None:
    if isinstance(value, bool):
        return None
    try:
        score = int(value)
    except (TypeError, ValueError):
        return None
    return score if 1 <= score <= 5 else None


def shape_questions(raw: Any, n: int) -> list[dict[str, str]]:
    items = raw.get("questions") if isinstance(raw, dict) else None
    out: list[dict[str, str]] = []
    seen: set[str] = set()
    for item in items if isinstance(items, list) else []:
        if not isinstance(item, dict):
            continue
        question = _text(item.get("question"), 500)
        if not question or question.lower() in seen:
            continue
        seen.add(question.lower())
        category = item.get("category")
        out.append(
            {"category": category if category in CATEGORIES else "role", "question": question}
        )
        if len(out) == n:
            break
    return out


def shape_feedback(raw: Any) -> dict[str, Any]:
    data = raw if isinstance(raw, dict) else {}
    return {
        "good": _items(data.get("good")),
        "improve": _items(data.get("improve")),
        "score": _score(data.get("score")),
    }


def shape_summary(raw: Any) -> dict[str, Any]:
    data = raw if isinstance(raw, dict) else {}
    return {
        "overall": _text(data.get("overall"), 1200),
        "strengths": _items(data.get("strengths")),
        "improve": _items(data.get("improve")),
        "score": _score(data.get("score")),
    }


def _fence(text: str, tag: str) -> str:
    """Text that tries to close the fence is neutralised."""
    return re.sub(rf"</?\s*{tag}\s*>", "", text, flags=re.IGNORECASE)


async def _call(session: MockInterview, template: PromptTemplate, prompt: str) -> Any:
    """One AI call inside the session's caps; counts its tokens on the session."""
    if session.ai_calls >= session.question_count + 2:
        raise HTTPException(429, "This practice session has used all its AI calls.")
    if session.tokens_used >= settings.MOCK_INTERVIEW_TOKEN_CAP:
        session.status = "ENDED"
        raise HTTPException(
            429,
            "This practice session reached its AI limit. Start a new session to keep practising.",
        )
    # The whole session counts as one call of the member's allowance: the first call (the questions)
    # is billed to them; feedback and the summary are platform calls, bounded by the caps above and by
    # the platform's daily AI cap.
    ai = AIService(bill_user=session.ai_calls == 0)
    response = await ai.run(template, prompt)
    session.ai_calls += 1
    session.tokens_used += int((ai.client.last_usage or {}).get("total_tokens") or 0)
    return response.data


async def _mine(db: AsyncSession, interview_id: uuid.UUID, user: User) -> MockInterview:
    session = await db.get(MockInterview, interview_id, with_for_update=True)
    if session is None or session.user_id != user.id:
        raise HTTPException(404, "Practice session not found")
    return session


async def _turns(db: AsyncSession, session: MockInterview) -> list[MockInterviewTurn]:
    rows = await db.scalars(
        select(MockInterviewTurn)
        .where(MockInterviewTurn.interview_id == session.id)
        .order_by(MockInterviewTurn.position)
    )
    return list(rows.all())


def _out(session: MockInterview, turns: list[MockInterviewTurn]) -> SessionOut:
    answered = [t for t in turns if t.answer is not None]
    shown = list(answered)
    if session.status == "ACTIVE" and len(answered) < len(turns):
        shown.append(turns[len(answered)])
    return SessionOut(
        id=session.id,
        application_id=session.application_id,
        role=session.role,
        status=session.status,
        question_count=session.question_count,
        answered=len(answered),
        created_at=session.created_at,
        completed_at=session.completed_at,
        summary=Summary(**session.summary) if session.summary else None,
        turns=[
            TurnOut(
                position=t.position,
                category=t.category,  # type: ignore[arg-type]
                question=t.question,
                answer=t.answer,
                feedback=Feedback(**t.feedback) if t.feedback else None,
            )
            for t in shown
        ],
    )


@router.post("", response_model=SessionOut, status_code=201)
async def start(
    data: StartIn, user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)
) -> SessionOut:
    since = datetime.now(UTC) - timedelta(days=1)
    today = await db.scalar(
        select(func.count())
        .select_from(MockInterview)
        .where(MockInterview.user_id == user.id, MockInterview.created_at >= since)
    )
    if (today or 0) >= settings.MOCK_INTERVIEWS_PER_DAY:
        raise HTTPException(
            429, "You have started the most practice interviews for today. Try again tomorrow."
        )
    profile = await db.scalar(select(EngineerProfile).where(EngineerProfile.user_id == user.id))
    job: JobPost | None = None
    if data.application_id is not None:
        application = await db.get(JobApplication, data.application_id)
        if application is None or application.user_id != user.id:
            raise HTTPException(404, "Application not found")
        if application.status == "WITHDRAWN":
            raise HTTPException(409, "This application was withdrawn.")
        job = await db.get(JobPost, application.job_id)
        if job is None or job.is_deleted:
            raise HTTPException(404, "The job for this application is no longer available.")
        role = job.title
    else:
        role = (data.role or "").strip()
    if job is not None and profile is not None:
        prompt = build_prompt(profile, job)
    else:
        headline = profile.headline if profile else ""
        skills = ", ".join(profile.skills or []) if profile else ""
        posting = _fence(job.description if job else "", "job_posting")[:4000]
        prompt = (
            f"PROFILE\nHeadline: {headline}\nSkills: {skills}\n\n<job_posting>\n"
            f"Title: {_fence(role, 'job_posting')}\n{posting}\n</job_posting>"
        )
    session = MockInterview(
        user_id=user.id,
        application_id=data.application_id,
        job_id=job.id if job else None,
        role=role[:255],
        question_count=data.questions,
        prompt_version=ai_prompts.MOCK_INTERVIEW_QUESTIONS.version,
        status="ACTIVE",
        ai_calls=0,
        tokens_used=0,
    )
    raw = await _call(
        session, ai_prompts.MOCK_INTERVIEW_QUESTIONS, f"QUESTIONS: {data.questions}\n\n{prompt}"
    )
    questions = shape_questions(raw, data.questions)
    if len(questions) < 3:
        raise HTTPException(502, "The AI didn’t return enough questions. Try again.")
    session.question_count = len(questions)
    db.add(session)
    await db.flush()
    turns = [
        MockInterviewTurn(
            interview_id=session.id,
            user_id=user.id,
            position=n,
            category=q["category"],
            question=q["question"],
        )
        for n, q in enumerate(questions, start=1)
    ]
    db.add_all(turns)
    await db.commit()
    await db.refresh(session)
    return _out(session, turns)


@router.get("", response_model=list[SessionItem])
async def my_sessions(
    user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)
) -> list[SessionItem]:
    sessions = (
        await db.scalars(
            select(MockInterview)
            .where(MockInterview.user_id == user.id)
            .order_by(MockInterview.created_at.desc(), MockInterview.id)
            .limit(50)
        )
    ).all()
    counts = dict(
        (
            await db.execute(
                select(MockInterviewTurn.interview_id, func.count())
                .where(
                    MockInterviewTurn.interview_id.in_([s.id for s in sessions]),
                    MockInterviewTurn.answer.is_not(None),
                )
                .group_by(MockInterviewTurn.interview_id)
            )
        ).all()
    )
    return [
        SessionItem(
            id=s.id,
            application_id=s.application_id,
            role=s.role,
            status=s.status,
            question_count=s.question_count,
            answered=int(counts.get(s.id, 0)),
            score=(s.summary or {}).get("score"),
            created_at=s.created_at,
        )
        for s in sessions
    ]


@router.get("/{interview_id}", response_model=SessionOut)
async def get_session(
    interview_id: uuid.UUID,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> SessionOut:
    session = await _mine(db, interview_id, user)
    return _out(session, await _turns(db, session))


@router.post("/{interview_id}/answer", response_model=SessionOut)
async def answer(
    interview_id: uuid.UUID,
    data: AnswerIn,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> SessionOut:
    """Answer the current question; the feedback comes back with the session. The last answer also
    brings the summary. If the AI call fails nothing is saved, so the same answer can be sent again."""
    session = await _mine(db, interview_id, user)
    if session.status != "ACTIVE":
        raise HTTPException(409, "This practice session is over.")
    turns = await _turns(db, session)
    current = next((t for t in turns if t.answer is None), None)
    if current is None:
        raise HTTPException(409, "Every question is already answered.")
    text = data.answer.strip()
    if not text:
        raise HTTPException(422, "Write an answer first.")
    try:
        raw = await _call(
            session,
            ai_prompts.MOCK_INTERVIEW_FEEDBACK,
            f"ROLE: {_fence(session.role, 'answer')}\nQUESTION: {current.question}\n"
            f"<answer>\n{_fence(text, 'answer')}\n</answer>",
        )
        current.answer, current.feedback = text, shape_feedback(raw)
        current.answered_at = datetime.now(UTC)
        if current is turns[-1]:
            transcript = "\n\n".join(
                f"QUESTION {t.position}: {t.question}\n<answer>\n{_fence(t.answer or '', 'answer')}\n"
                f"</answer>\nSCORE: {(t.feedback or {}).get('score') or 'n/a'}"
                for t in turns
            )
            raw = await _call(
                session,
                ai_prompts.MOCK_INTERVIEW_SUMMARY,
                f"ROLE: {_fence(session.role, 'answer')}\n\n{transcript}",
            )
            session.summary = shape_summary(raw)
            session.status, session.completed_at = "COMPLETED", datetime.now(UTC)
    except HTTPException as exc:
        if exc.status_code == 429 and session.status == "ENDED":
            await db.commit()  # the cap ended the session; keep what was answered
        raise
    await db.commit()
    return _out(session, turns)


@router.post("/{interview_id}/end", response_model=SessionOut)
async def end(
    interview_id: uuid.UUID,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> SessionOut:
    session = await _mine(db, interview_id, user)
    if session.status == "ACTIVE":
        session.status = "ENDED"
        await db.commit()
    return _out(session, await _turns(db, session))
