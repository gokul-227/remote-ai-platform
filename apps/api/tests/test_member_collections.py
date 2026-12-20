"""Member list permissions, stable pages and query budgets including authentication."""

import uuid
from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import event

from app.domains.auth.models import User, UserRole
from app.domains.channels.models import Channel, ChannelMember, ChannelMessage, ChannelSavedMessage
from app.domains.companies.models import CompanyProfile
from app.domains.contracts.models import Contract
from app.domains.documents.models import Document, DocumentShare
from app.domains.events.models import Event, EventRsvp
from app.domains.files.models import FileNode, FileShare, FileStar
from app.domains.meetings.models import Meeting, MeetingParticipant, MeetingRecording
from app.domains.network.models import Conversation, Message, UserBlock
from app.domains.projects.models import Project, ProjectMember, ProjectRelease


@pytest.fixture
async def other(db):
    user = User(email="owner@example.com", full_name="Owner", role=UserRole.COMPANY)
    db.add(user)
    await db.flush()
    return user


@pytest.fixture
async def project(db, other, test_user):
    company = CompanyProfile(user_id=other.id, name="Team")
    db.add(company)
    await db.flush()
    project = Project(company_id=company.id, title="Work", description="Board")
    db.add(project)
    await db.flush()
    db.add(ProjectMember(project_id=project.id, user_id=test_user.id))
    await db.commit()
    return project


@pytest.fixture
def fetch(client, db, auth_headers):
    async def get(path, budget=12):
        queries = []

        def count(conn, cursor, statement, *args):
            if statement.startswith("SELECT"):
                queries.append(statement[:80])

        engine = db.bind.sync_engine
        event.listen(engine, "before_cursor_execute", count)
        try:
            res = await client.get("/api/v1/" + path, headers=auth_headers)
        finally:
            event.remove(engine, "before_cursor_execute", count)
        assert res.status_code == 200, res.text
        assert len(queries) <= budget, queries
        return res.json()

    return get


@pytest.mark.parametrize("view", ["project:", "organisation:invalid"])
async def test_bad_file_space(client, auth_headers, view):
    assert (
        await client.get("/api/v1/files", params={"view": view}, headers=auth_headers)
    ).status_code == 422


async def test_expired_starred_and_deleted_project_files(db, project, other, test_user, fetch):
    item = FileNode(owner_id=other.id, name="Draft", kind="file", mime="text/plain")
    db.add(item)
    await db.flush()
    db.add(FileStar(user_id=test_user.id, node_id=item.id))
    grant = FileShare(node_id=item.id, principal_type="user", principal_id=test_user.id)
    db.add(grant)
    await db.commit()
    assert len(await fetch("files?view=starred")) == 1
    grant.expires_at = datetime.now(UTC) - timedelta(days=1)
    await db.commit()
    for view in ["recent", "shared", "type:documents", "starred"]:
        assert not await fetch("files?view=" + view, 18)
    grant.expires_at = None
    grant.principal_type, grant.principal_id = "project", project.id
    await db.commit()
    assert await fetch("files?view=starred")
    project.is_deleted = True
    await db.commit()
    assert not await fetch("files?view=starred")


async def test_inherited_and_direct_file_grants(db, other, test_user, fetch):
    folder = FileNode(owner_id=other.id, name="Plans", kind="folder")
    db.add(folder)
    await db.flush()
    db.add(FileShare(node_id=folder.id, principal_type="user", principal_id=test_user.id))
    for i in range(24):
        node = FileNode(parent_id=folder.id, owner_id=other.id, name=str(i), kind="file")
        db.add(node)
        await db.flush()
        db.add(
            FileShare(
                node_id=node.id, principal_type="user", principal_id=test_user.id, role="editor"
            )
        )
    await db.commit()
    children = await fetch(f"files?parent_id={folder.id}", 18)
    assert len(children) == 24
    assert {c["role"] for c in children} == {"editor"}
    assert len(await fetch("files?view=shared", 18)) == 25


async def test_event_counts_are_batched(db, test_user, fetch):
    for i in range(15):
        row = Event(
            title=str(i),
            organizer_id=test_user.id,
            capacity=1,
            location="Hall",
            starts_at=datetime.now(UTC) + timedelta(days=i + 1),
        )
        db.add(row)
        await db.flush()
        db.add(
            EventRsvp(event_id=row.id, user_id=test_user.id, status="going" if i else "interested")
        )
    await db.commit()
    result = await fetch("events")
    assert result[0]["my_rsvp"] == "interested"
    assert not result[0]["is_full"]
    assert result[-1]["going"] == 1
    assert result[-1]["is_full"]
    assert result[-1]["public_page"]


async def test_workspace_and_release_lists(db, project, other, test_user, fetch):
    for i in range(20):
        db.add(ProjectRelease(project_id=project.id, name=str(i)))
        db.add(
            Contract(
                project_id=project.id,
                client_id=other.id,
                worker_id=test_user.id,
                title=str(i),
                scope_description="Terms",
                rate_amount=1,
                is_deleted=i == 0,
            )
        )
        doc = Document(
            owner_id=other.id, title=str(i), kind="DOC", content={}, project_id=project.id
        )
        db.add(doc)
        await db.flush()
        db.add(DocumentShare(document_id=doc.id, user_id=test_user.id, role="VIEW"))
    await db.commit()
    base = f"projects/{project.id}"
    assert len((await fetch(base + "/releases"))["releases"]) == 20
    workspace = await fetch(base + "/workspace", 19)
    assert len(workspace["contracts"]) == len(await fetch("contracts/me")) == 19
    assert len(workspace["documents"]) == 20
    assert {d["my_role"] for d in await fetch("documents")} == {"EDIT"}
    project.is_deleted = True
    await db.commit()
    assert {d["my_role"] for d in await fetch("documents")} == {"VIEW"}


async def test_channel_visibility_before_limit_and_unread(db, project, other, test_user, fetch):
    db.add_all(
        Channel(kind="PROJECT", project_id=uuid.uuid4(), owner_id=other.id, name="A")
        for _ in range(501)
    )
    for i in range(16):
        ch = Channel(kind="PROJECT", project_id=project.id, owner_id=other.id, name=f"Z{i}")
        db.add(ch)
        await db.flush()
        msg = ChannelMessage(
            created_at=datetime.now(UTC), channel_id=ch.id, author_id=other.id, body="Visible"
        )
        db.add_all(
            [
                msg,
                ChannelMessage(
                    created_at=datetime.now(UTC),
                    channel_id=ch.id,
                    author_id=other.id,
                    body="",
                    deleted_at=datetime.now(UTC),
                ),
            ]
        )
        await db.flush()
        db.add(ChannelSavedMessage(user_id=test_user.id, message_id=msg.id))
    await db.commit()
    channels = await fetch("channels")
    assert len(channels) == 16
    assert {c["unread"] for c in channels} == {1}
    assert len(await fetch("channels/saved", 17)) == 16
    project.is_deleted = True
    await db.commit()
    assert not await fetch("channels/saved")


async def test_meeting_lists_follow_live_channel_and_block(db, other, test_user, fetch):
    ch = Channel(kind="GROUP", owner_id=other.id, name="Calls")
    db.add(ch)
    await db.flush()
    membership = ChannelMember(channel_id=ch.id, user_id=test_user.id)
    db.add(membership)
    now = datetime.now(UTC)
    for i in range(16):
        m = Meeting(
            channel_id=ch.id,
            organizer_id=other.id,
            title=str(i),
            starts_at=now,
            ends_at=now + timedelta(hours=1),
            provider="JITSI",
            join_url="https://example.com",
        )
        node = FileNode(
            owner_id=other.id, name=str(i), kind="file", object_key=str(i), mime="audio/mp4"
        )
        db.add_all([m, node])
        await db.flush()
        db.add(MeetingParticipant(meeting_id=m.id, user_id=test_user.id))
        db.add(MeetingRecording(meeting_id=m.id, file_id=node.id, title=str(i)))
        if i:
            db.add(FileShare(node_id=node.id, principal_type="user", principal_id=test_user.id))
    await db.commit()
    meetings = await fetch("meetings")
    assert len(meetings) == 16
    assert all(m["participants"] for m in meetings)
    assert len(await fetch("meetings/recordings")) == 15
    membership.active = False
    await db.commit()
    assert not await fetch("meetings")
    assert not await fetch("meetings/recordings")
    membership.active = True
    db.add(UserBlock(blocker_id=other.id, blocked_id=test_user.id))
    await db.commit()
    assert not await fetch("meetings")


@pytest.mark.parametrize("channel", [False, True])
async def test_attachment_access_is_batched(db, other, test_user, channel, fetch):
    ch = Channel(kind="GROUP", owner_id=test_user.id, name="Team")
    conv = Conversation(participant_one_id=test_user.id, participant_two_id=other.id)
    db.add_all([ch, conv])
    await db.flush()
    db.add(ChannelMember(channel_id=ch.id, user_id=test_user.id))
    now = datetime.now(UTC)
    for i in range(25):
        node = FileNode(owner_id=other.id, name=str(i), kind="file", object_key=str(i))
        db.add(node)
        await db.flush()
        if i:
            db.add(FileShare(node_id=node.id, principal_type="user", principal_id=test_user.id))
        ids = [str(node.id)]
        if channel:
            db.add(
                ChannelMessage(
                    created_at=datetime.now(UTC),
                    channel_id=ch.id,
                    author_id=other.id,
                    body=str(i),
                    attachment_ids=ids,
                )
            )
        else:
            db.add(
                Message(
                    conversation_id=conv.id,
                    sender_id=other.id,
                    content=str(i),
                    attachment_ids=ids,
                    created_at=now,
                )
            )
    await db.commit()
    path = f"channels/{ch.id}" if channel else f"conversations/{conv.id}"
    rows = await fetch(path + "/messages", 20)
    assert sum(len(m["attachments"]) for m in rows) == 24
    if not channel:
        assert [m["id"] for m in rows] == sorted(m["id"] for m in rows)


@pytest.mark.parametrize("flag", ["is_deleted", "is_active"])
async def test_saved_jobs_respect_detail_access(db, client, auth_headers, flag):
    from app.domains.jobs.models import JobPost

    jobs = [
        JobPost(title=str(i), slug=str(i), description="Details", company_name="Team")
        for i in range(3)
    ]
    db.add_all(jobs)
    await db.commit()
    base = "/api/v1/saved-jobs"
    for job in jobs:
        assert (await client.post(f"{base}/{job.id}", headers=auth_headers)).status_code == 201
    setattr(jobs[0], flag, flag == "is_deleted")
    await db.commit()
    assert (await client.post(f"{base}/{jobs[0].id}", headers=auth_headers)).status_code == 404
    pages = [
        await client.get(f"{base}?skip={skip}&limit=1", headers=auth_headers) for skip in range(2)
    ]
    assert {page.headers["X-Total-Count"] for page in pages} == {"2"}
    assert {page.json()[0]["id"] for page in pages} == {str(j.id) for j in jobs[1:]}

    filtered = await client.get(base, params={"job_ids": str(jobs[1].id)}, headers=auth_headers)
    assert [j["id"] for j in filtered.json()] == [str(jobs[1].id)]


async def test_notification_pages_count_only_current_members_matches(
    db, test_user, other, client, auth_headers
):
    from app.domains.notifications.models import Notification

    for user in [test_user, other]:
        db.add_all(
            Notification(user_id=user.id, title=str(i), body="Update", is_read=i == 0)
            for i in range(3)
        )
    await db.commit()
    pages = [
        await client.get(
            "/api/v1/notifications",
            params={"skip": i, "limit": 1, "unread_only": True},
            headers=auth_headers,
        )
        for i in range(2)
    ]
    assert {page.headers["X-Total-Count"] for page in pages} == {"2"}
    assert {page.json()[0]["title"] for page in pages} == {"1", "2"}


async def test_joined_group_search_precedes_pagination(client, auth_headers, fetch):
    for name in ["Alpha", "Beta", "Beta group"]:
        response = await client.post("/api/v1/groups", json={"name": name}, headers=auth_headers)
        assert response.status_code == 201
    result = await fetch("groups/me/joined?search=beta&page=2&page_size=1")
    assert result["total"] == 2
    assert [g["name"] for g in result["groups"]] == ["Beta group"]
