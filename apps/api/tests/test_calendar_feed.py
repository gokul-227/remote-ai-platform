"""Private calendar feed (RAP-F-088): one revocable ICS link per member."""

import hashlib
import importlib.util
import io
import uuid
from datetime import UTC, datetime, timedelta
from pathlib import Path

from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.domains.auth.models import User
from app.domains.events.models import Event, EventRsvp
from app.domains.groups.models import Group, GroupMembership
from app.domains.meetings.models import CalendarFeed, Meeting, MeetingParticipant
from app.domains.network.models import Connection

FEED = "/api/v1/calendar/feed"


async def _register(client: AsyncClient) -> tuple[uuid.UUID, dict[str, str]]:
    res = await client.post(
        "/api/v1/auth/register",
        json={"email": f"cal_{uuid.uuid4().hex[:8]}@test.com", "password": "Password123!",
              "full_name": "Calendar User", "role": "ENGINEER"},
    )
    body = res.json()
    return uuid.UUID(body["user"]["id"]), {"Authorization": f"Bearer {body['access_token']}"}


def _path(url: str) -> str:
    return url[url.index("/api/v1/"):]


def _unfold(text: str) -> list[str]:
    return text.replace("\r\n ", "").split("\r\n")


async def _meeting(client, db, organiser_h, invitee: uuid.UUID, title: str, days: int = 2) -> str:
    start = datetime.now(UTC) + timedelta(days=days)
    res = await client.post(
        "/api/v1/meetings",
        json={"title": title, "agenda": "Talk, then plan", "starts_at": start.isoformat(),
              "ends_at": (start + timedelta(hours=1)).isoformat(), "participant_ids": [str(invitee)]},
        headers=organiser_h,
    )
    assert res.status_code == 201, res.text
    return res.json()["id"]


async def test_feed_lifecycle_contents_and_revocation(client: AsyncClient, db: AsyncSession):
    a, ah = await _register(client)
    b, bh = await _register(client)
    db.add(Connection(sender_id=a, receiver_id=b, status="ACCEPTED"))
    await db.commit()

    assert (await client.get(FEED, headers=bh)).json() == {"active": False, "created_at": None, "last_used_at": None}
    assert (await client.get(FEED)).status_code == 401

    kept = await _meeting(client, db, ah, b, "Design review")
    declined = await _meeting(client, db, ah, b, "Declined sync")
    far = await _meeting(client, db, ah, b, "Too far ahead", days=400)
    r = await client.post(f"/api/v1/meetings/{declined}/respond", json={"response": "DECLINED"}, headers=bh)
    assert r.status_code == 200, r.text

    # A public event b is going to, one they are only interested in, and one in a private group b left.
    now = datetime.now(UTC)
    group = Group(name="Private circle", slug=f"pc-{uuid.uuid4().hex[:6]}", is_private=True, owner_id=a)
    db.add(group)
    await db.flush()
    db.add(GroupMembership(group_id=group.id, user_id=b, status="left"))
    going = Event(organizer_id=a, title="Remote meetup", starts_at=now + timedelta(days=3), location="Online")
    interested = Event(organizer_id=a, title="Maybe later", starts_at=now + timedelta(days=3))
    private = Event(organizer_id=a, group_id=group.id, title="Circle only", starts_at=now + timedelta(days=3))
    db.add_all([going, interested, private])
    await db.flush()
    db.add_all([
        EventRsvp(event_id=going.id, user_id=b, status="going"),
        EventRsvp(event_id=interested.id, user_id=b, status="interested"),
        EventRsvp(event_id=private.id, user_id=b, status="going"),
    ])
    await db.commit()

    made = await client.post(FEED, headers=bh)
    assert made.status_code == 200, made.text
    url = made.json()["url"]
    token = url.rsplit("/", 1)[1].removesuffix(".ics")
    assert len(token) >= 40
    stored = await db.scalar(select(CalendarFeed).where(CalendarFeed.user_id == b))
    assert stored is not None
    assert stored.token_hash == hashlib.sha256(token.encode()).hexdigest()
    assert token not in stored.token_hash

    ics = await client.get(_path(url))
    assert ics.status_code == 200
    assert ics.headers["content-type"].startswith("text/calendar")
    assert "no-store" in ics.headers["cache-control"]
    lines = _unfold(ics.text)
    assert lines[0] == "BEGIN:VCALENDAR"
    assert lines[-2] == "END:VCALENDAR"
    assert lines[-1] == ""
    assert lines.count("BEGIN:VEVENT") == lines.count("END:VEVENT") == 2
    assert f"UID:{kept}@remoteaiplatform.com" in lines
    assert f"UID:event-{going.id}@remoteaiplatform.com" in lines
    assert "LOCATION:Online" in lines
    for absent in (declined, far, str(interested.id), str(private.id)):
        assert absent not in ics.text
    # No participant names, emails or the video-room link.
    assert "Calendar User" not in ics.text
    assert "@test.com" not in ics.text
    assert "meet.jit.si" not in ics.text
    assert all(len(line.encode()) <= 75 for line in ics.text.split("\r\n"))

    status = (await client.get(FEED, headers=bh)).json()
    assert status["active"] is True
    assert status["last_used_at"] is not None

    # A new link revokes the old one at once; turning the feed off revokes the new one.
    again = (await client.post(FEED, headers=bh)).json()["url"]
    assert again != url
    assert (await client.get(_path(url))).status_code == 404
    assert (await client.get(_path(again))).status_code == 200
    assert (await client.delete(FEED, headers=bh)).status_code == 204
    assert (await client.get(_path(again))).status_code == 404
    assert (await client.get(FEED, headers=bh)).json()["active"] is False
    assert (await client.delete(FEED, headers=bh)).status_code == 204


async def test_feed_shows_meeting_organised_and_rejects_bad_tokens(client: AsyncClient, db: AsyncSession):
    a, ah = await _register(client)
    b, _ = await _register(client)
    db.add(Connection(sender_id=a, receiver_id=b, status="ACCEPTED"))
    await db.commit()
    mine = await _meeting(client, db, ah, b, "Organised by me")
    url = (await client.post(FEED, headers=ah)).json()["url"]
    assert f"UID:{mine}@remoteaiplatform.com" in _unfold((await client.get(_path(url))).text)

    for bad in ("short", "x" * 43, "y" * 150):
        assert (await client.get(f"/api/v1/calendar/{bad}.ics")).status_code == 404

    # A deactivated account's feed stops answering.
    user = await db.get(User, a)
    user.is_active = False
    await db.commit()
    assert (await client.get(_path(url))).status_code == 404
    assert await db.scalar(select(MeetingParticipant.id).where(MeetingParticipant.user_id == b)) is not None
    assert await db.get(Meeting, uuid.UUID(mine)) is not None


def test_migration_enables_deny_by_default_rls():
    """Verify emitted PostgreSQL DDL; this is not a live RLS role test."""
    from alembic.migration import MigrationContext
    from alembic.operations import Operations

    path = Path(__file__).parents[1] / "alembic/versions/124_calendar_feeds.py"
    spec = importlib.util.spec_from_file_location("calendar_feeds_migration", path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    sql = io.StringIO()
    context = MigrationContext.configure(dialect_name="postgresql", opts={"as_sql": True, "output_buffer": sql})
    with Operations.context(context):
        module.upgrade()
    emitted = sql.getvalue()
    assert "ALTER TABLE calendar_feeds ENABLE ROW LEVEL SECURITY" in emitted
    assert "CREATE POLICY" not in emitted
    assert "FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE CASCADE" in emitted
    assert "UNIQUE (token_hash)" in emitted
    assert len(module.revision) <= 32
