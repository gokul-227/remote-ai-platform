"""Reusable application forms (RAP-F-058): an organisation's library of screening question sets.

A form holds up to five questions of the types jobs accept (text, choice, number, yes/no, file), checked
by the same rules as a job's own questions. Attaching a form to a job copies its questions into the job,
so editing the form later changes only jobs it is attached to afterwards. A job that already has
applications keeps its questions: changing them would orphan the answers people gave.

    GET    /companies/me/application-forms               the library
    POST   /companies/me/application-forms               create
    PUT    /companies/me/application-forms/{form_id}     replace name and questions
    DELETE /companies/me/application-forms/{form_id}     delete (jobs keep their copied questions)
    POST   /applications/jobs/{job_id}/form              attach: copy a form's questions into the job
"""

import uuid
from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException, Response
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import exists, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.domains.applications.models import JobApplication
from app.domains.applications.pipeline import _org_job
from app.domains.auth.dependencies import require_role
from app.domains.auth.models import User, UserRole
from app.domains.billing.hiring import require_hiring
from app.domains.companies.access import resolve_company_for
from app.domains.companies.models import HIRING_ROLES, ApplicationForm, CompanyProfile
from app.domains.jobs.schemas import ScreeningQuestion, _check_questions

router = APIRouter(tags=["Applications"])

MAX_FORMS = 50


class FormIn(BaseModel):
    name: str = Field(min_length=1, max_length=80)
    questions: list[ScreeningQuestion] = Field(min_length=1)

    @field_validator("name")
    @classmethod
    def _name(cls, v: str) -> str:
        v = " ".join(v.split())
        if not v:
            raise ValueError("name the form")
        return v

    _questions = field_validator("questions")(classmethod(lambda cls, v: _check_questions(v)))


class FormOut(BaseModel):
    id: uuid.UUID
    name: str
    questions: list[ScreeningQuestion]
    updated_at: datetime


class AttachIn(BaseModel):
    form_id: uuid.UUID


async def _company(db: AsyncSession, user: User) -> CompanyProfile:
    company = await resolve_company_for(db, user, HIRING_ROLES)
    if company is None:
        raise HTTPException(404, "Create your organisation profile first")
    await require_hiring(db, user, company)
    return company


async def _form(db: AsyncSession, company: CompanyProfile, form_id: uuid.UUID) -> ApplicationForm:
    form = await db.get(ApplicationForm, form_id)
    if form is None or form.company_id != company.id:
        raise HTTPException(404, "Form not found")
    return form


def _out(f: ApplicationForm) -> FormOut:
    return FormOut(
        id=f.id,
        name=f.name,
        questions=[ScreeningQuestion(**q) for q in f.questions or []],
        updated_at=f.updated_at,
    )


async def _name_free(
    db: AsyncSession, company: CompanyProfile, name: str, except_id: uuid.UUID | None = None
) -> None:
    query = select(ApplicationForm.id).where(
        ApplicationForm.company_id == company.id, func.lower(ApplicationForm.name) == name.lower()
    )
    if except_id is not None:
        query = query.where(ApplicationForm.id != except_id)
    if await db.scalar(query):
        raise HTTPException(409, "A form with that name already exists")


@router.get("/companies/me/application-forms", response_model=list[FormOut])
async def list_forms(
    user: User = Depends(require_role(UserRole.COMPANY, UserRole.ADMIN)),
    db: AsyncSession = Depends(get_db),
) -> list[FormOut]:
    company = await _company(db, user)
    rows = await db.execute(
        select(ApplicationForm)
        .where(ApplicationForm.company_id == company.id)
        .order_by(ApplicationForm.name)
    )
    return [_out(f) for f in rows.scalars()]


@router.post("/companies/me/application-forms", response_model=FormOut, status_code=201)
async def create_form(
    body: FormIn,
    user: User = Depends(require_role(UserRole.COMPANY, UserRole.ADMIN)),
    db: AsyncSession = Depends(get_db),
) -> FormOut:
    company = await _company(db, user)
    count = await db.scalar(
        select(func.count())
        .select_from(ApplicationForm)
        .where(ApplicationForm.company_id == company.id)
    )
    if (count or 0) >= MAX_FORMS:
        raise HTTPException(409, f"An organisation can keep up to {MAX_FORMS} forms")
    await _name_free(db, company, body.name)
    form = ApplicationForm(
        company_id=company.id,
        name=body.name,
        questions=[q.model_dump() for q in body.questions],
        updated_by=user.id,
    )
    db.add(form)
    await db.commit()
    await db.refresh(form)
    return _out(form)


@router.put("/companies/me/application-forms/{form_id}", response_model=FormOut)
async def update_form(
    form_id: uuid.UUID,
    body: FormIn,
    user: User = Depends(require_role(UserRole.COMPANY, UserRole.ADMIN)),
    db: AsyncSession = Depends(get_db),
) -> FormOut:
    company = await _company(db, user)
    form = await _form(db, company, form_id)
    await _name_free(db, company, body.name, form.id)
    form.name = body.name
    form.questions = [q.model_dump() for q in body.questions]
    form.updated_by = user.id
    await db.commit()
    await db.refresh(form)
    return _out(form)


@router.delete("/companies/me/application-forms/{form_id}", status_code=204)
async def delete_form(
    form_id: uuid.UUID,
    user: User = Depends(require_role(UserRole.COMPANY, UserRole.ADMIN)),
    db: AsyncSession = Depends(get_db),
) -> Response:
    company = await _company(db, user)
    await db.delete(await _form(db, company, form_id))
    await db.commit()
    return Response(status_code=204)


@router.post("/applications/jobs/{job_id}/form", response_model=list[ScreeningQuestion])
async def attach_form(
    job_id: uuid.UUID,
    body: AttachIn,
    user: User = Depends(require_role(UserRole.COMPANY, UserRole.ADMIN)),
    db: AsyncSession = Depends(get_db),
) -> list[ScreeningQuestion]:
    job = await _org_job(db, user, job_id)
    company = await db.get(CompanyProfile, job.company_id)
    if company is None:
        raise HTTPException(404, "Job not found")
    form = await _form(db, company, body.form_id)
    if await db.scalar(select(exists().where(JobApplication.job_id == job.id))):
        raise HTTPException(
            409, "This job already has applications; its questions stay as they are."
        )
    questions = [ScreeningQuestion(**q) for q in form.questions or []]
    job.screening_questions = [q.model_dump() for q in questions]
    await db.commit()
    return questions
