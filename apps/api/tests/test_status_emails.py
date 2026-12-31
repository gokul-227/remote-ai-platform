"""RAP-F-057: organisation templates for candidate emails; one per transition, escaped, opt-out per job."""

import uuid

import pytest
from auth_support import token_for
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.domains.applications.models import JobApplication
from app.domains.auth.models import User, UserRole
from app.domains.companies.models import CompanyProfile, OrganisationMember
from app.domains.jobs.models import JobPost
from app.domains.notifications.models import EmailOutbox, Notification

TEMPLATES = "/api/v1/companies/me/hiring-emails"


async def _user(db: AsyncSession, role=UserRole.ENGINEER, name="Pat Example") -> User:
    user = User(id=uuid.uuid4(), auth_subject=str(uuid.uuid4()), email=f"u-{uuid.uuid4().hex[:6]}@example.com",
                full_name=name, role=role, is_active=True)
    db.add(user)
    await db.flush()
    return user


def h(user: User) -> dict[str, str]:
    return {"Authorization": f"Bearer {token_for(user)}"}


async def _setup(db: AsyncSession, candidate_name: str = "Cara Candidate"):
    owner = await _user(db, UserRole.COMPANY, "Olu Owner")
    org = CompanyProfile(user_id=owner.id, name="Acme & Co")
    db.add(org)
    await db.flush()
    job = JobPost(company_id=org.id, title="Writer", slug=f"w-{uuid.uuid4().hex[:6]}", description="x",
                  company_name="Acme & Co", source="DIRECT", skills=[])
    db.add(job)
    candidate = await _user(db, name=candidate_name)
    await db.commit()
    return owner, org, job, candidate


async def _mails(db: AsyncSession, user: User) -> list[EmailOutbox]:
    return list((await db.scalars(select(EmailOutbox).where(EmailOutbox.user_id == user.id))).all())


@pytest.mark.asyncio
async def test_templates_send_once_per_transition_and_escape_values(client: AsyncClient, db: AsyncSession, monkeypatch):
    monkeypatch.setattr(settings, "EMAIL_PROVIDER", "brevo")
    owner, org, job, candidate = await _setup(db, candidate_name="<b>Cara</b>")
    # Defaults are offered but off until saved.
    listed = (await client.get(TEMPLATES, headers=h(owner))).json()
    assert [(t["event"], t["enabled"], t["saved"]) for t in listed] == [
        ("received", False, False), ("interview", False, False), ("rejected", False, False)]
    for event, subject, body in (
        ("received", "Thanks for applying to {job_title}", "Hi {candidate_name}, {organisation} has your application."),
        ("rejected", "About {job_title}", "Hi {candidate_name}, we chose someone else."),
    ):
        res = await client.put(f"{TEMPLATES}/{event}", headers=h(owner), json={"subject": subject, "body": body})
        assert res.status_code == 200, res.text

    res = await client.post(f"/api/v1/applications/jobs/{job.id}", headers=h(candidate), json={"cover_note": "Hello"})
    assert res.status_code == 201, res.text
    application_id = res.json()["id"]
    mails = await _mails(db, candidate)
    assert [m.subject for m in mails] == ["Thanks for applying to Writer"]
    assert "&lt;b&gt;Cara&lt;/b&gt;" in mails[0].html
    assert "<b>Cara</b>" not in mails[0].html
    assert "Acme &amp; Co has your application." in mails[0].html
    assert mails[0].event_key == f"hiring-email:{application_id}:received"

    # Screening (no template for it): the generic notification as before. Rejection: their text, once.
    url = f"/api/v1/applications/{application_id}/stage"
    assert (await client.patch(url, headers=h(owner), json={"stage": "screen"})).status_code == 200
    assert (await client.patch(url, headers=h(owner), json={"stage": "rejected"})).status_code == 200
    subjects = [m.subject for m in await _mails(db, candidate)]
    assert subjects.count("About Writer") == 1
    assert "Application updated" in subjects
    notes = (await db.scalars(select(Notification).where(Notification.user_id == candidate.id))).all()
    assert any(n.body == "Hi <b>Cara</b>, we chose someone else." for n in notes)  # in-app text is shown as text
    assert (await client.patch(url, headers=h(owner), json={"stage": "rejected"})).status_code == 409
    assert [m.subject for m in await _mails(db, candidate)].count("About Writer") == 1


@pytest.mark.asyncio
async def test_status_endpoint_and_job_opt_out(client: AsyncClient, db: AsyncSession, monkeypatch):
    monkeypatch.setattr(settings, "EMAIL_PROVIDER", "brevo")
    owner, org, job, candidate = await _setup(db)
    await client.put(f"{TEMPLATES}/interview", headers=h(owner),
                     json={"subject": "Interviews for {job_title}", "body": "Hi {candidate_name}, let's talk."})
    application = JobApplication(user_id=candidate.id, job_id=job.id, status="REVIEWING")
    db.add(application)
    await db.commit()
    res = await client.patch(f"/api/v1/applications/{application.id}/status", headers=h(owner), json={"status": "SHORTLISTED"})
    assert res.status_code == 200, res.text
    assert [m.subject for m in await _mails(db, candidate)] == ["Interviews for Writer"]

    # This job turns its automatic emails off: back to the generic notification.
    emails = f"/api/v1/applications/jobs/{job.id}/status-emails"
    assert (await client.get(emails, headers=h(owner))).json()["enabled"] is True
    assert (await client.put(emails, headers=h(owner), json={"enabled": False})).json()["enabled"] is False
    other = await _user(db, name="Otto")
    second = JobApplication(user_id=other.id, job_id=job.id, status="REVIEWING")
    db.add(second)
    await db.commit()
    await client.patch(f"/api/v1/applications/{second.id}/status", headers=h(owner), json={"status": "SHORTLISTED"})
    assert [m.subject for m in await _mails(db, other)] == ["Application updated"]


@pytest.mark.asyncio
async def test_templates_are_text_with_known_variables_and_the_organisations_own(client: AsyncClient, db: AsyncSession):
    owner, org, job, candidate = await _setup(db)
    bad = await client.put(f"{TEMPLATES}/received", headers=h(owner), json={"subject": "Hi {email}", "body": "x"})
    assert bad.status_code == 422
    assert "{email}" in bad.text
    assert (await client.put(f"{TEMPLATES}/hired", headers=h(owner), json={"subject": "a", "body": "b"})).status_code == 422
    assert (await client.put(f"{TEMPLATES}/received", headers=h(owner), json={"subject": " ", "body": "b"})).status_code == 422
    # Another organisation, a professional without one, and a teammate.
    other = await _user(db, UserRole.COMPANY, "Sam")
    db.add(CompanyProfile(user_id=other.id, name="Other"))
    await db.commit()
    await client.put(f"{TEMPLATES}/received", headers=h(owner), json={"subject": "Ours", "body": "Ours"})
    assert all(not t["saved"] for t in (await client.get(TEMPLATES, headers=h(other))).json())
    assert (await client.get(TEMPLATES, headers=h(candidate))).status_code == 404
    assert (await client.put(f"/api/v1/applications/jobs/{job.id}/status-emails", headers=h(other), json={"enabled": False})).status_code == 403
    mate = await _user(db, UserRole.COMPANY, "Rae")
    db.add(OrganisationMember(company_id=org.id, user_id=mate.id, role="recruiter", status="active"))
    await db.commit()
    assert (await client.get(TEMPLATES, headers=h(mate))).json()[0]["subject"] == "Ours"
