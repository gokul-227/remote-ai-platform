"""Account erasure against real PostgreSQL foreign keys (Phase 3 handoff).

SQLite in the main suite does not enforce every foreign key the way PostgreSQL does, so this checks
the migrated schema itself: nothing reachable from `users` by ON DELETE CASCADE is held by a
blocking key, and no SET NULL key sits on a NOT NULL column. Then it erases a member who has rows
across many domains, shared with another member, and checks the other member's data survives.

Skipped unless TEST_POSTGRES_URL points at a database migrated to head (`alembic upgrade head`).
"""

import os
import uuid

import pytest
from sqlalchemy import func, select, text
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

URL = os.environ.get("TEST_POSTGRES_URL")
pytestmark = pytest.mark.skipif(not URL, reason="TEST_POSTGRES_URL not set")

CASCADE_TREE = """
WITH RECURSIVE fk AS (
  SELECT c.conrelid AS child, c.confrelid AS parent, c.confdeltype AS t, c.conkey, c.conname
  FROM pg_constraint c WHERE c.contype = 'f'
), reach(tbl) AS (
  SELECT 'users'::regclass::oid
  UNION SELECT fk.child FROM fk JOIN reach ON fk.parent = reach.tbl WHERE fk.t = 'c'
)
"""


@pytest.fixture
async def sessions():
    engine = create_async_engine(URL)
    yield async_sessionmaker(engine, expire_on_commit=False)
    await engine.dispose()


@pytest.mark.asyncio
async def test_no_key_can_block_deleting_a_user(sessions):
    async with sessions() as db:
        blocking = (await db.execute(text(CASCADE_TREE + """
            SELECT fk.child::regclass::text, fk.conname FROM fk JOIN reach ON fk.parent = reach.tbl
            WHERE fk.t IN ('a', 'r')"""))).all()
        null_on_required = (await db.execute(text(CASCADE_TREE + """
            SELECT fk.child::regclass::text, a.attname FROM fk JOIN reach ON fk.parent = reach.tbl
            JOIN pg_attribute a ON a.attrelid = fk.child AND a.attnum = ANY(fk.conkey)
            WHERE fk.t = 'n' AND a.attnotnull"""))).all()
    assert blocking == [], f"keys that would block an account deletion: {blocking}"
    assert null_on_required == [], f"SET NULL on NOT NULL columns: {null_on_required}"


@pytest.mark.asyncio
async def test_erasing_a_member_with_rows_everywhere_keeps_the_other_members_data(sessions, monkeypatch):
    from app.domains.applications.models import JobApplication
    from app.domains.auth import erasure
    from app.domains.auth.models import User, UserRole
    from app.domains.companies.models import CompanyProfile, TalentPool, TalentPoolMember
    from app.domains.documents.models import Document, DocumentShare
    from app.domains.engineers.models import EngineerProfile
    from app.domains.files.models import FileNode
    from app.domains.jobs.models import JobPost
    from app.domains.network.models import Connection, Conversation, Message
    from app.domains.notifications.models import Notification
    from app.domains.social.models import Post, PostComment

    class NoStorage:
        async def delete_file(self, bucket: str, key: str) -> bool:
            return True

    monkeypatch.setattr(erasure, "get_storage", lambda: NoStorage())
    tag = uuid.uuid4().hex[:8]
    async with sessions() as db:
        leaver = User(email=f"leaver-{tag}@example.com", full_name="Leaver", role=UserRole.ENGINEER, is_active=True)
        stayer = User(email=f"stayer-{tag}@example.com", full_name="Stayer", role=UserRole.COMPANY, is_active=True)
        db.add_all([leaver, stayer])
        await db.flush()
        company = CompanyProfile(user_id=stayer.id, name=f"Stay Co {tag}")
        db.add(company)
        await db.flush()
        job = JobPost(company_id=company.id, title="Role", slug=f"role-{tag}", description="x",
                      company_name=company.name, is_remote=True, skills=[])
        db.add(job)
        await db.flush()
        stayer_post = Post(author_id=stayer.id, content="Stayer's post")
        leaver_post = Post(author_id=leaver.id, content="Leaver's post")
        db.add_all([stayer_post, leaver_post])
        await db.flush()
        conversation = Conversation(participant_one_id=leaver.id, participant_two_id=stayer.id)
        db.add(conversation)
        await db.flush()
        doc = Document(owner_id=leaver.id, kind="DOC", title="Shared", content={})
        db.add(doc)
        pool = TalentPool(company_id=company.id, name="Later", created_by=stayer.id)
        db.add(pool)
        await db.flush()
        db.add_all([
            EngineerProfile(user_id=leaver.id, skills=["Go"]),
            Connection(sender_id=leaver.id, receiver_id=stayer.id, status="ACCEPTED"),
            Message(conversation_id=conversation.id, sender_id=leaver.id, content="Hi"),
            Message(conversation_id=conversation.id, sender_id=stayer.id, content="Hello"),
            PostComment(post_id=stayer_post.id, author_id=leaver.id, content="Nice"),
            PostComment(post_id=leaver_post.id, author_id=stayer.id, content="Thanks"),
            JobApplication(user_id=leaver.id, job_id=job.id),
            Notification(user_id=leaver.id, title="t", body="b", kind="system"),
            Notification(user_id=stayer.id, title="t", body="b", kind="system"),
            FileNode(owner_id=leaver.id, kind="folder", name="Mine"),
            DocumentShare(document_id=doc.id, user_id=stayer.id, role="VIEW"),
            TalentPoolMember(pool_id=pool.id, user_id=leaver.id, added_by=stayer.id, tags=["Go"]),
        ])
        await db.commit()
        leaver_id, stayer_id, stayer_post_id = leaver.id, stayer.id, stayer_post.id

    async with sessions() as db:
        await erasure.erase_account(db, await db.get(User, leaver_id))

    async with sessions() as db:
        assert await db.get(User, leaver_id) is None
        assert await db.get(User, stayer_id) is not None
        assert await db.get(Post, stayer_post_id) is not None
        # The organisation keeps its pool; only the leaver's entry goes (RAP-F-056).
        assert await db.scalar(select(func.count()).select_from(TalentPool).where(TalentPool.company_id == company.id)) == 1
        assert await db.scalar(select(func.count()).select_from(Post).where(Post.author_id == leaver_id)) == 0
        assert await db.scalar(select(func.count()).select_from(CompanyProfile).where(CompanyProfile.user_id == stayer_id)) == 1
        assert await db.scalar(select(func.count()).select_from(Notification).where(Notification.user_id == stayer_id)) == 1
        for model, column in ((EngineerProfile, EngineerProfile.user_id), (JobApplication, JobApplication.user_id),
                              (FileNode, FileNode.owner_id), (Notification, Notification.user_id),
                              (TalentPoolMember, TalentPoolMember.user_id)):
            assert await db.scalar(select(func.count()).select_from(model).where(column == leaver_id)) == 0, model
