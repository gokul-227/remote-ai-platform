"""Interview scorecards and team notes (RAP-F-052).

Each hiring teammate of the job's organisation keeps one scorecard per interview (a meeting linked to the
application, RAP-F-051): criteria rated 1-5, a recommendation and notes. Teammates also leave notes on the
application. Everything here is the organisation's record: the professional never sees it, even when the
applicant is also a member of the hiring organisation (they are refused, not filtered).

    GET    /applications/{application_id}/scorecards      every teammate's scorecards
    PUT    /applications/interviews/{meeting_id}/scorecard your scorecard for that interview (create or replace)
    DELETE /applications/interviews/{meeting_id}/scorecard remove yours
    GET    /applications/{application_id}/notes           team notes, newest first
    POST   /applications/{application_id}/notes           add a note
    DELETE /applications/notes/{note_id}                  remove your own note
"""

import uuid
from datetime import datetime
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Response
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.domains.applications.models import (
    ApplicationNote,
    InterviewScorecard,
    JobApplication,
)
from app.domains.applications.pipeline import _org_application
from app.domains.auth.dependencies import require_role
from app.domains.auth.models import User, UserRole
from app.domains.jobs.models import JobPost
from app.domains.meetings.models import Meeting

router = APIRouter(prefix="/applications", tags=["Applications"])

Recommendation = Literal["strong_yes", "yes", "no", "strong_no"]
MAX_NOTES_PER_APPLICATION = 500


class Rating(BaseModel):
    criterion: str = Field(min_length=1, max_length=60)
    score: int = Field(ge=1, le=5)

    @field_validator("criterion")
    @classmethod
    def _strip(cls, v: str) -> str:
        v = " ".join(v.split())
        if not v:
            raise ValueError("name the criterion")
        return v


class ScorecardIn(BaseModel):
    ratings: list[Rating] = Field(min_length=1, max_length=12)
    recommendation: Recommendation | None = None
    notes: str | None = Field(default=None, max_length=10_000)

    @field_validator("ratings")
    @classmethod
    def _unique(cls, v: list[Rating]) -> list[Rating]:
        names = [r.criterion.lower() for r in v]
        if len(names) != len(set(names)):
            raise ValueError("each criterion once")
        return v


class ScorecardOut(BaseModel):
    id: uuid.UUID
    meeting_id: uuid.UUID
    meeting_title: str
    meeting_starts_at: datetime
    author_id: uuid.UUID | None
    author_name: str | None
    mine: bool
    ratings: list[Rating]
    recommendation: str | None
    notes: str | None
    updated_at: datetime


class NoteIn(BaseModel):
    body: str = Field(min_length=1, max_length=5_000)


class NoteOut(BaseModel):
    id: uuid.UUID
    author_id: uuid.UUID | None
    author_name: str | None
    mine: bool
    body: str
    created_at: datetime


async def _team_application(
    db: AsyncSession, user: User, application_id: uuid.UUID
) -> tuple[JobApplication, JobPost]:
    """The application, for a hiring role of its organisation who is not the applicant."""
    application, job = await _org_application(db, user, application_id)
    if application.user_id == user.id:
        raise HTTPException(
            403, "Scorecards and team notes about your own application are not shown to you"
        )
    return application, job


async def _team_interview(db: AsyncSession, user: User, meeting_id: uuid.UUID) -> Meeting:
    meeting = await db.get(Meeting, meeting_id)
    if meeting is None or meeting.application_id is None:
        raise HTTPException(404, "Interview not found")
    await _team_application(db, user, meeting.application_id)
    return meeting


async def _scorecards(
    db: AsyncSession, user: User, application_id: uuid.UUID
) -> list[ScorecardOut]:
    rows = (
        await db.execute(
            select(InterviewScorecard, Meeting.title, Meeting.starts_at, User.full_name)
            .join(Meeting, Meeting.id == InterviewScorecard.meeting_id)
            .outerjoin(User, User.id == InterviewScorecard.author_id)
            .where(InterviewScorecard.application_id == application_id)
            .order_by(Meeting.starts_at, InterviewScorecard.created_at)
        )
    ).all()
    return [
        ScorecardOut(
            id=s.id,
            meeting_id=s.meeting_id,
            meeting_title=title,
            meeting_starts_at=starts_at,
            author_id=s.author_id,
            author_name=name,
            mine=s.author_id == user.id,
            ratings=[Rating(**r) for r in s.ratings],
            recommendation=s.recommendation,
            notes=s.notes,
            updated_at=s.updated_at,
        )
        for s, title, starts_at, name in rows
    ]


@router.get("/{application_id}/scorecards", response_model=list[ScorecardOut])
async def list_scorecards(
    application_id: uuid.UUID,
    user: User = Depends(require_role(UserRole.COMPANY, UserRole.ADMIN)),
    db: AsyncSession = Depends(get_db),
) -> list[ScorecardOut]:
    await _team_application(db, user, application_id)
    return await _scorecards(db, user, application_id)


@router.put("/interviews/{meeting_id}/scorecard", response_model=ScorecardOut)
async def save_scorecard(
    meeting_id: uuid.UUID,
    body: ScorecardIn,
    user: User = Depends(require_role(UserRole.COMPANY, UserRole.ADMIN)),
    db: AsyncSession = Depends(get_db),
) -> ScorecardOut:
    meeting = await _team_interview(db, user, meeting_id)
    application_id = meeting.application_id
    if application_id is None:  # _team_interview already refuses these
        raise HTTPException(404, "Interview not found")
    card = (
        await db.execute(
            select(InterviewScorecard).where(
                InterviewScorecard.meeting_id == meeting.id, InterviewScorecard.author_id == user.id
            )
        )
    ).scalar_one_or_none()
    if card is None:
        card = InterviewScorecard(
            application_id=application_id,
            meeting_id=meeting.id,
            author_id=user.id,
            ratings=[],
        )
        db.add(card)
    card.ratings = [r.model_dump() for r in body.ratings]
    card.recommendation = body.recommendation
    card.notes = (body.notes or "").strip() or None
    await db.commit()
    mine = [s for s in await _scorecards(db, user, application_id) if s.id == card.id]
    return mine[0]


@router.delete("/interviews/{meeting_id}/scorecard", status_code=204)
async def delete_scorecard(
    meeting_id: uuid.UUID,
    user: User = Depends(require_role(UserRole.COMPANY, UserRole.ADMIN)),
    db: AsyncSession = Depends(get_db),
) -> Response:
    meeting = await _team_interview(db, user, meeting_id)
    card = (
        await db.execute(
            select(InterviewScorecard).where(
                InterviewScorecard.meeting_id == meeting.id, InterviewScorecard.author_id == user.id
            )
        )
    ).scalar_one_or_none()
    if card is None:
        raise HTTPException(404, "You have no scorecard for this interview")
    await db.delete(card)
    await db.commit()
    return Response(status_code=204)


async def _notes(db: AsyncSession, user: User, application_id: uuid.UUID) -> list[NoteOut]:
    rows = (
        await db.execute(
            select(ApplicationNote, User.full_name)
            .outerjoin(User, User.id == ApplicationNote.author_id)
            .where(ApplicationNote.application_id == application_id)
            .order_by(ApplicationNote.created_at.desc())
            .limit(MAX_NOTES_PER_APPLICATION)
        )
    ).all()
    return [
        NoteOut(
            id=n.id,
            author_id=n.author_id,
            author_name=name,
            mine=n.author_id == user.id,
            body=n.body,
            created_at=n.created_at,
        )
        for n, name in rows
    ]


@router.get("/{application_id}/notes", response_model=list[NoteOut])
async def list_notes(
    application_id: uuid.UUID,
    user: User = Depends(require_role(UserRole.COMPANY, UserRole.ADMIN)),
    db: AsyncSession = Depends(get_db),
) -> list[NoteOut]:
    await _team_application(db, user, application_id)
    return await _notes(db, user, application_id)


@router.post("/{application_id}/notes", response_model=NoteOut, status_code=201)
async def add_note(
    application_id: uuid.UUID,
    body: NoteIn,
    user: User = Depends(require_role(UserRole.COMPANY, UserRole.ADMIN)),
    db: AsyncSession = Depends(get_db),
) -> NoteOut:
    await _team_application(db, user, application_id)
    text = body.body.strip()
    if not text:
        raise HTTPException(422, "Write the note first")
    count = len(
        (
            await db.execute(
                select(ApplicationNote.id)
                .where(ApplicationNote.application_id == application_id)
                .limit(MAX_NOTES_PER_APPLICATION)
            )
        ).all()
    )
    if count >= MAX_NOTES_PER_APPLICATION:
        raise HTTPException(409, "This application has reached the note limit")
    note = ApplicationNote(application_id=application_id, author_id=user.id, body=text)
    db.add(note)
    await db.commit()
    await db.refresh(note)
    return NoteOut(
        id=note.id,
        author_id=user.id,
        author_name=user.full_name,
        mine=True,
        body=note.body,
        created_at=note.created_at,
    )


@router.delete("/notes/{note_id}", status_code=204)
async def delete_note(
    note_id: uuid.UUID,
    user: User = Depends(require_role(UserRole.COMPANY, UserRole.ADMIN)),
    db: AsyncSession = Depends(get_db),
) -> Response:
    note = await db.get(ApplicationNote, note_id)
    if note is None:
        raise HTTPException(404, "Note not found")
    await _team_application(db, user, note.application_id)
    if note.author_id != user.id:
        raise HTTPException(403, "Only the author can remove a note")
    await db.delete(note)
    await db.commit()
    return Response(status_code=204)
