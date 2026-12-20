"""True concurrency on PostgreSQL (the SQLite unit-test harness shares one
connection and cannot prove it). Skipped unless TEST_POSTGRES_URL points at a
disposable, migrated database, as in CI's migration job.

Each request runs in its own session and transaction, as in production.
"""

import asyncio
import os
import uuid

import pytest
from fastapi import HTTPException
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

URL = os.environ.get("TEST_POSTGRES_URL")
pytestmark = pytest.mark.skipif(not URL, reason="TEST_POSTGRES_URL not set")


@pytest.fixture
async def sessions():
    engine = create_async_engine(URL)
    yield async_sessionmaker(engine, expire_on_commit=False)
    await engine.dispose()


async def _request(sessions, fn, *args):
    """Run an endpoint function like get_db does: its own session, commit or roll back."""
    async with sessions() as db:
        try:
            result = await fn(*args, db=db)
            await db.commit()
            return result
        except HTTPException as exc:
            await db.rollback()
            return exc


async def _seed(sessions, n_users: int):
    from app.domains.auth.models import User, UserRole
    from app.domains.companies.models import CompanyProfile
    from app.domains.jobs.models import JobPost
    from app.domains.social.models import Post

    async with sessions() as db:
        users = [
            User(email=f"pg-{uuid.uuid4().hex[:10]}@example.com", full_name="P", role=UserRole.ENGINEER, is_active=True)
            for _ in range(n_users)
        ]
        org = User(email=f"pg-org-{uuid.uuid4().hex[:8]}@example.com", full_name="O", role=UserRole.COMPANY, is_active=True)
        db.add_all([*users, org])
        await db.flush()
        company = CompanyProfile(user_id=org.id, name=f"Org {uuid.uuid4().hex[:6]}")
        db.add(company)
        await db.flush()
        job = JobPost(
            company_id=company.id, title="R", slug=f"r-{uuid.uuid4().hex[:8]}", description="x",
            company_name=company.name, is_remote=True, skills=[],
        )
        post = Post(author_id=org.id, content="hello", visibility="PUBLIC")
        db.add_all([job, post])
        await db.commit()
        return users, job.id, post.id


async def _mfa_account(sessions):
    import hashlib

    from app.domains.auth.mfa import _fernet
    from app.domains.auth.models import UserMfa

    (user,), _, _ = await _seed(sessions, 1)
    backup = "abcd-012345"
    async with sessions() as db:
        db.add(
            UserMfa(
                user_id=user.id,
                secret_encrypted=_fernet().encrypt(b"JBSWY3DPEHPK3PXP").decode(),
                backup_codes=[hashlib.sha256(backup.replace("-", "").encode()).hexdigest()],
            )
        )
        user.mfa_enabled = True
        await db.merge(user)
        await db.commit()
    return user.id, backup


async def _verify_mfa(sessions, user_id, code):
    from types import SimpleNamespace

    from starlette.requests import Request

    from app.domains.auth.mfa import CodeIn, mfa_verify
    from app.domains.auth.models import User

    async with sessions() as db:
        user = await db.get(User, user_id)
        request = Request({"type": "http", "state": {"auth_identity": SimpleNamespace(
            session_id=f"test-{uuid.uuid4()}", issued_at=1,
        )}})
        try:
            await mfa_verify(CodeIn(code=code), request, user, db)
            return 204
        except HTTPException as exc:
            await db.rollback()
            return exc.status_code


@pytest.mark.asyncio
async def test_mfa_backup_code_is_consumed_once_under_concurrency(sessions, monkeypatch):
    from app.core.config import settings
    from app.domains.auth.models import MfaSession

    monkeypatch.setattr(settings, "MFA_ENCRYPTION_KEY", "concurrency-test-key")
    user_id, backup = await _mfa_account(sessions)
    results = await asyncio.gather(*[_verify_mfa(sessions, user_id, backup) for _ in range(5)])
    assert results.count(204) == 1
    assert results.count(400) == 4
    async with sessions() as db:
        count = await db.scalar(select(func.count()).select_from(MfaSession).where(MfaSession.user_id == user_id))
    assert count == 1


@pytest.mark.asyncio
async def test_mfa_concurrent_failures_preserve_account_lockout(sessions, monkeypatch):
    from app.core.config import settings
    from app.domains.auth.models import UserMfa

    monkeypatch.setattr(settings, "MFA_ENCRYPTION_KEY", "concurrency-test-key")
    user_id, backup = await _mfa_account(sessions)
    results = await asyncio.gather(*[_verify_mfa(sessions, user_id, "wrong-code") for _ in range(5)])
    assert results == [400] * 5
    async with sessions() as db:
        factor = await db.get(UserMfa, user_id)
        assert factor.locked_until is not None
    assert await _verify_mfa(sessions, user_id, backup) == 429


@pytest.mark.asyncio
async def test_concurrent_duplicate_applies_make_one_row(sessions):
    from app.domains.applications.models import JobApplication
    from app.domains.applications.router import ApplicationCreate, apply_to_job

    (user,), job_id, _ = await _seed(sessions, 1)
    results = await asyncio.gather(
        *[_request(sessions, apply_to_job, job_id, ApplicationCreate(), user) for _ in range(5)]
    )
    conflicts = [r for r in results if isinstance(r, HTTPException)]
    assert len(conflicts) == 4
    assert all(r.status_code == 409 for r in conflicts)
    async with sessions() as db:
        n = await db.scalar(
            select(func.count()).select_from(JobApplication).where(
                JobApplication.user_id == user.id, JobApplication.job_id == job_id
            )
        )
    assert n == 1


@pytest.mark.asyncio
async def test_concurrent_likes_are_all_counted(sessions):
    from app.domains.social.models import Post, PostLike
    from app.domains.social.router import toggle_like

    users, _, post_id = await _seed(sessions, 8)
    results = await asyncio.gather(*[_request(sessions, toggle_like, post_id, u) for u in users])
    assert all(isinstance(r, dict) and r["liked"] for r in results)
    async with sessions() as db:
        rows = await db.scalar(select(func.count()).select_from(PostLike).where(PostLike.post_id == post_id))
        stored = (await db.get(Post, post_id)).like_count
    assert rows == stored == 8


@pytest.mark.asyncio
async def test_same_person_double_like_is_not_a_server_error(sessions):
    """The (post_id, user_id) primary key made a concurrent double like a 500."""
    from app.domains.social.models import Post, PostLike
    from app.domains.social.router import toggle_like

    (user,), _, post_id = await _seed(sessions, 1)
    results = await asyncio.gather(*[_request(sessions, toggle_like, post_id, user) for _ in range(2)])
    assert all(isinstance(r, dict) for r in results)
    async with sessions() as db:
        rows = await db.scalar(select(func.count()).select_from(PostLike).where(PostLike.post_id == post_id))
        stored = (await db.get(Post, post_id)).like_count
    assert rows == stored


@pytest.mark.asyncio
async def test_concurrent_ai_calls_cannot_all_slip_under_the_allowance(sessions, monkeypatch):
    """AI-01: quota was read before the call and written after, so N parallel
    requests all passed the check. Reservations are serialised and counted."""
    from app.core import database
    from app.core.config import settings
    from app.services.ai import metering

    monkeypatch.setattr(database, "AsyncSessionFactory", sessions)
    monkeypatch.setattr(settings, "AI_FREE_MONTHLY_TOKENS", 1)
    monkeypatch.setattr(settings, "AI_RESERVATION_TOKENS", 1)
    monkeypatch.setattr(settings, "AI_GLOBAL_DAILY_TOKENS", 10**12)
    (user,), _, _ = await _seed(sessions, 1)
    # Widen the gap between reading usage and reserving, so overlapping
    # requests really overlap (without the lock, all of them get through).
    real_tokens_used = metering.tokens_used

    async def slow_tokens_used(*args, **kwargs):
        value = await real_tokens_used(*args, **kwargs)
        await asyncio.sleep(0.05)
        return value

    monkeypatch.setattr(metering, "tokens_used", slow_tokens_used)
    async with sessions() as db:
        metering.set_ai_actor(user.id, db)

        async def attempt():
            try:
                await metering.reserve_ai_tokens()
                return True
            except metering.AIQuotaExceeded:
                return False

        results = await asyncio.gather(*[attempt() for _ in range(5)])
    assert results.count(True) == 1


@pytest.mark.asyncio
async def test_every_public_table_has_row_level_security(sessions):
    """DATA-03: Supabase serves the public schema to the browser's public key.
    A table added without RLS (migration 042 covered the existing ones) would
    be readable there if the project grants the Data API roles access."""
    from sqlalchemy import text

    async with sessions() as db:
        missing = (
            await db.scalars(
                text("SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND NOT rowsecurity ORDER BY 1")
            )
        ).all()
    assert missing == [], f"enable row level security on: {missing}"


@pytest.mark.asyncio
async def test_concurrent_email_dispatchers_send_each_email_once(sessions, monkeypatch):
    """MAIL-01: SKIP LOCKED leases mean two dispatchers never send the same row,
    and concurrent enqueues of one event make one row."""
    from unittest.mock import AsyncMock

    from app.core.config import settings
    from app.domains.notifications.models import EmailOutbox
    from app.services.email import outbox
    from app.services.email.service import EmailResult

    monkeypatch.setattr(settings, "EMAIL_PROVIDER", "resend")
    sent: list[str] = []

    async def send(to, subject, html, idempotency_key=None):
        sent.append(idempotency_key)
        await asyncio.sleep(0.05)
        return EmailResult(sent=True, provider_message_id="m")

    monkeypatch.setattr(outbox, "get_email_provider", lambda: AsyncMock(send_email=send))
    users, _, _ = await _seed(sessions, 1)
    prefix = uuid.uuid4().hex[:8]

    async def enqueue(key):
        async with sessions() as db:
            await outbox.enqueue_email(db, users[0].id, key, "x", "S", "h")
            await db.commit()

    await asyncio.gather(*(enqueue(f"{prefix}-{i % 10}") for i in range(30)))

    async def dispatch():
        async with sessions() as db:
            return await outbox.dispatch_due(db, limit=10)

    await asyncio.gather(dispatch(), dispatch(), dispatch())
    mine = [k for k in sent if k.startswith(prefix)]
    assert sorted(mine) == sorted(f"{prefix}-{i}" for i in range(10))
    async with sessions() as db:
        statuses = (await db.execute(
            select(EmailOutbox.status).where(EmailOutbox.event_key.like(f"{prefix}-%"))
        )).scalars().all()
    assert statuses == ["SENT"] * 10


async def test_assistant_action_confirmed_twice_at_once_runs_once(sessions):
    """Two simultaneous confirms of one pending action execute it exactly once."""
    from datetime import UTC, datetime, timedelta

    from app.domains.assistant.models import AssistantAction
    from app.domains.assistant.router import confirm_action
    from app.domains.auth.models import User, UserRole
    from app.domains.support.models import SupportTicket

    async with sessions() as db:
        user = User(email=f"pg-as-{uuid.uuid4().hex[:8]}@example.com", full_name="A", role=UserRole.ENGINEER, is_active=True)
        db.add(user)
        await db.flush()
        action = AssistantAction(
            user_id=user.id, tool="open_support_ticket",
            args={"subject": "Help please", "category": "OTHER", "body": "x"},
            summary="Open ticket", expires_at=datetime.now(UTC) + timedelta(minutes=5),
        )
        db.add(action)
        await db.commit()
        user_id, action_id = user.id, action.id

    async def confirm():
        async with sessions() as db:
            me = await db.get(User, user_id)
            return await _request(sessions, lambda db: confirm_action(action_id, current_user=me, db=db))

    results = await asyncio.gather(confirm(), confirm())
    assert len(results) == 2
    async with sessions() as db:
        n = await db.scalar(select(func.count()).select_from(SupportTicket).where(SupportTicket.requester_id == user_id))
    assert n == 1


@pytest.mark.asyncio
async def test_bulk_job_upsert_inserts_then_updates_and_unexpires(sessions):
    """Imports save 500 jobs per statement on PostgreSQL (ON CONFLICT on external_id)."""
    import uuid
    from datetime import UTC, datetime

    from app.domains.jobs.models import JobPost
    from app.domains.jobs.repository import JobRepository
    from app.domains.jobs.schemas import JobPostCreate

    ext = f"bulk_{uuid.uuid4().hex}"

    def job(title: str) -> JobPostCreate:
        return JobPostCreate(title=title, description="d", company_name="C", external_id=ext, source="TEST")

    async with sessions() as db:
        inserted, updated = await JobRepository(db).bulk_upsert_external_jobs([job("First")])
        await db.commit()
    assert (len(inserted), updated) == (1, 0)
    async with sessions() as db:
        row = await db.get(JobPost, inserted[0])
        row.expired_at = datetime.now(UTC)
        await db.commit()
    async with sessions() as db:
        # A duplicate within one batch is merged rather than failing the statement.
        again, updated = await JobRepository(db).bulk_upsert_external_jobs([job("Renamed"), job("Renamed again")])
        await db.commit()
    assert (again, updated) == ([], 1)
    async with sessions() as db:
        row = await db.get(JobPost, inserted[0])
        assert row.title == "Renamed again"
        assert row.expired_at is None
        await db.delete(row)
        await db.commit()


@pytest.mark.asyncio
async def test_concurrent_document_saves_return_one_conflict(sessions):
    from app.domains.documents.models import Document, DocumentVersion
    from app.domains.documents.router import (
        DocumentCreate,
        DocumentSave,
        create_document,
        save_document,
    )

    (user,), _, _ = await _seed(sessions, 1)
    document = await _request(sessions, create_document, DocumentCreate(kind="DOC", title="Original"), user)
    results = await asyncio.gather(
        *[_request(sessions, save_document, document.id,
                   DocumentSave(expected_version=1, title=f"Edit {i}"), user) for i in range(2)]
    )
    conflicts = [r for r in results if isinstance(r, HTTPException)]
    assert len(conflicts) == 1
    assert conflicts[0].status_code == 409
    winners = [r for r in results if not isinstance(r, HTTPException)]
    assert len(winners) == 1
    assert winners[0].version == 2
    async with sessions() as db:
        saved = await db.get(Document, document.id)
        versions = (await db.execute(
            select(DocumentVersion).where(DocumentVersion.document_id == document.id)
            .order_by(DocumentVersion.version)
        )).scalars().all()
        assert saved.version == 2
        assert [v.version for v in versions] == [1, 2]
        assert versions[-1].title == saved.title == winners[0].title


@pytest.mark.asyncio
async def test_concurrent_document_restores_create_distinct_revisions(sessions):
    from app.domains.documents.models import Document, DocumentVersion
    from app.domains.documents.router import (
        DocumentCreate,
        DocumentSave,
        create_document,
        restore_version,
        save_document,
    )

    (user,), _, _ = await _seed(sessions, 1)
    document = await _request(sessions, create_document, DocumentCreate(kind="DOC", title="Original"), user)
    await _request(sessions, save_document, document.id, DocumentSave(expected_version=1, title="Edited"), user)
    results = await asyncio.gather(
        *[_request(sessions, restore_version, document.id, 1, None, user) for _ in range(2)]
    )
    assert all(not isinstance(r, HTTPException) for r in results)
    async with sessions() as db:
        saved = await db.get(Document, document.id)
        versions = list((await db.execute(
            select(DocumentVersion.version).where(DocumentVersion.document_id == document.id)
            .order_by(DocumentVersion.version)
        )).scalars())
        assert saved.version == 4
        assert saved.title == "Original"
        assert versions == [1, 2, 3, 4]


async def _project(sessions, title="Night shift"):
    from app.domains.auth.models import User
    from app.domains.companies.models import CompanyProfile
    from app.domains.projects.router import ProjectCreate, create_project

    users, _, _ = await _seed(sessions, 1)
    async with sessions() as db:
        company = CompanyProfile(user_id=users[0].id, name=f"Org {uuid.uuid4().hex[:6]}")
        db.add(company)
        await db.commit()
        owner = await db.get(User, users[0].id)
    data = ProjectCreate(title=title, description="d")
    return owner, data, await _request(sessions, create_project, data, owner)


@pytest.mark.asyncio
async def test_concurrent_creates_never_share_an_item_number(sessions):
    from app.domains.marketplace.models import ProjectTask
    from app.domains.projects.router import TaskCreate, create_task, project_detail

    owner, _, project = await _project(sessions)
    # Rows the previous release inserted while the new one was starting.
    async with sessions() as db:
        db.add_all(ProjectTask(project_id=project.id, title=f"old {i}") for i in range(5))
        await db.commit()
    results = await asyncio.gather(
        *[
            _request(sessions, create_task, TaskCreate(project_id=project.id, title=f"new {i}"), owner)
            for i in range(8)
        ],
        *[_request(sessions, project_detail, project.id, owner) for _ in range(3)],
        return_exceptions=True,
    )
    assert not [r for r in results if isinstance(r, Exception)]
    async with sessions() as db:
        rows = (
            await db.execute(
                select(ProjectTask.title, ProjectTask.number)
                .where(ProjectTask.project_id == project.id)
                .order_by(ProjectTask.number)
            )
        ).all()
    assert [number for _, number in rows] == list(range(1, 14))
    assert {title.split()[0] for title, number in rows if number <= 5} == {"old"}


@pytest.mark.asyncio
async def test_concurrent_projects_never_share_a_key(sessions):
    from app.domains.projects.router import (
        ProjectSettingsUpdate,
        create_project,
        update_project_settings,
    )

    owner, data, first = await _project(sessions)
    made = await asyncio.gather(*[_request(sessions, create_project, data, owner) for _ in range(5)])
    assert sorted([first.key, *(p.key for p in made)]) == ["NS", "NS2", "NS3", "NS4", "NS5", "NS6"]
    # Two people pick the same new key at once: one gets it, the other is told.
    results = await asyncio.gather(
        *[_request(sessions, update_project_settings, p.id, ProjectSettingsUpdate(key="SAME"), owner) for p in made[:2]]
    )
    assert [r.status_code for r in results if isinstance(r, HTTPException)] == [409]


@pytest.mark.asyncio
async def test_concurrent_limit_edits_keep_both_columns(sessions):
    from app.domains.projects.models import Project
    from app.domains.projects.router import ProjectSettingsUpdate, update_project_settings

    owner, _, project = await _project(sessions)
    await asyncio.gather(
        *[
            _request(sessions, update_project_settings, project.id, ProjectSettingsUpdate(wip_limits=limits), owner)
            for limits in ({"TODO": 4}, {"REVIEW": 2})
        ]
    )
    async with sessions() as db:
        assert (await db.get(Project, project.id)).wip_limits == {"TODO": 4, "REVIEW": 2}


@pytest.mark.asyncio
async def test_concurrent_first_recommendations(sessions):
    from app.domains.engineers.models import EngineerProfile
    from app.domains.jobs.models import JobPost
    from app.domains.matching.service import MatchingService

    users, job_id, _ = await _seed(sessions, 1)
    async with sessions() as db:
        profile = EngineerProfile(user_id=users[0].id, skills=["Python"])
        db.add(profile)
        await db.commit()

    async def first():
        async with sessions() as db:
            row = await MatchingService(db).calculate_match(
                await db.get(EngineerProfile, profile.id), await db.get(JobPost, job_id)
            )
            await db.commit()
            return row.id

    assert len(set(await asyncio.gather(first(), first()))) == 1
