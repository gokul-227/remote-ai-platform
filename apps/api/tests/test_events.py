"""Events API validation, permissions and PostgreSQL concurrency."""

import asyncio
import os
import uuid
from datetime import UTC, datetime, timedelta

import pytest
from fastapi import HTTPException
from sqlalchemy import func, select, text
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

from app.domains.auth.models import User, UserRole
from app.domains.events.models import Event, EventRsvp
from app.domains.events.router import EventUpdate, RsvpIn, rsvp, update_event
from app.domains.groups.models import Group, GroupMembership

ROOT = "/api/v1/events"


def payload(**changes):
    return {
        "title": "Meetup",
        "starts_at": (datetime.now(UTC) + timedelta(days=2)).isoformat(),
        "ends_at": (datetime.now(UTC) + timedelta(days=2, hours=1)).isoformat(),
        "location": "Berlin",
        **changes,
    }


async def create(client, headers, **changes):
    response = await client.post(ROOT, headers=headers, json=payload(**changes))
    assert response.status_code == 201, response.text
    return response.json()


async def test_crud_and_rsvp(client, auth_headers, company_token):
    other = {"Authorization": f"Bearer {company_token}"}
    event = await create(client, auth_headers, capacity=2)
    url = f"{ROOT}/{event['id']}"
    assert event["going"] == 1
    assert event["my_rsvp"] == "going"
    assert (await client.get(url)).json()["my_rsvp"] is None
    assert (await client.patch(url, headers=other, json={"title": "Stolen"})).status_code == 404
    for value, going, interested in [
        ("going", 2, 0),
        ("going", 2, 0),
        ("interested", 1, 1),
        ("none", 1, 0),
        ("none", 1, 0),
    ]:
        response = await client.put(f"{url}/rsvp", headers=other, json={"status": value})
        assert response.status_code == 200, response.text
        assert (response.json()["going"], response.json()["interested"]) == (going, interested)
    response = await client.patch(
        url, headers=auth_headers, json={"title": "Updated", "is_cancelled": True}
    )
    assert response.status_code == 200
    assert response.json()["title"] == "Updated"
    assert (await client.get(ROOT)).json() == []
    assert len((await client.get(ROOT, params={"when": "mine"}, headers=auth_headers)).json()) == 1
    assert (
        await client.put(f"{url}/rsvp", headers=other, json={"status": "going"})
    ).status_code == 409
    assert (
        await client.put(f"{url}/rsvp", headers=auth_headers, json={"status": "none"})
    ).status_code == 200


@pytest.mark.parametrize(
    "changes",
    [
        {"starts_at": "2027-01-01T10:00:00"},
        {"ends_at": "2027-01-01T10:00:00"},
        {"timezone": "Mars/Olympus"},
        {"timezone": ""},
        {"location": "   "},
        {"online_url": "javascript:alert(1)"},
        {"online_url": "https://example.com/" + "x" * 1000},
        {"title": "   "},
        {"capacity": 0},
        {"ends_at": "2000-01-01T10:00:00Z"},
    ],
)
async def test_create_validation(client, auth_headers, changes):
    assert (
        await client.post(ROOT, headers=auth_headers, json=payload(**changes))
    ).status_code == 422


@pytest.mark.parametrize(
    "changes",
    [
        {"title": None},
        {"starts_at": None},
        {"timezone": None},
        {"is_cancelled": None},
        {"starts_at": "2027-01-01T10:00:00"},
        {"timezone": "Invalid/Zone"},
        {"location": None},
        {"location": " "},
        {"ends_at": "2000-01-01T10:00:00Z"},
    ],
)
async def test_patch_invalid_state(client, auth_headers, changes):
    event = await create(client, auth_headers)
    url = f"{ROOT}/{event['id']}"
    assert (await client.patch(url, headers=auth_headers, json=changes)).status_code == 422
    assert (await client.get(url)).json()["location"] == "Berlin"


async def test_explicit_null_and_capacity(client, auth_headers, company_token):
    event = await create(
        client, auth_headers, capacity=2, description="Details", online_url="https://example.com"
    )
    url = f"{ROOT}/{event['id']}"
    other = {"Authorization": f"Bearer {company_token}"}
    assert (
        await client.put(f"{url}/rsvp", headers=other, json={"status": "going"})
    ).status_code == 200
    assert (await client.patch(url, headers=auth_headers, json={"capacity": 1})).status_code == 409
    response = await client.patch(
        url,
        headers=auth_headers,
        json={
            "description": None,
            "ends_at": None,
            "capacity": None,
            "location": None,
            "timezone": "Europe/Berlin",
        },
    )
    assert response.status_code == 200, response.text
    assert all(
        response.json()[key] is None for key in ("description", "ends_at", "capacity", "location")
    )
    assert response.json()["timezone"] == "Europe/Berlin"
    assert (
        await client.patch(url, headers=auth_headers, json={"online_url": None})
    ).status_code == 422
    assert (
        await client.patch(
            url, headers=auth_headers, json={"online_url": None, "location": "Paris"}
        )
    ).status_code == 200


async def test_full_and_auth(client, auth_headers, company_token):
    event = await create(client, auth_headers, capacity=1)
    url = f"{ROOT}/{event['id']}"
    other = {"Authorization": f"Bearer {company_token}"}
    assert event["is_full"]
    assert (
        await client.put(f"{url}/rsvp", headers=other, json={"status": "going"})
    ).status_code == 409
    assert (
        await client.put(f"{url}/rsvp", headers=other, json={"status": "interested"})
    ).status_code == 200
    assert (await client.get(ROOT, params={"when": "mine"})).status_code == 401
    assert (await client.post(ROOT, json=payload())).status_code == 401
    assert (await client.patch(url, json={})).status_code == 401
    assert (await client.put(f"{url}/rsvp", json={"status": "going"})).status_code == 401
    assert (
        await client.put(f"{url}/rsvp", headers=other, json={"status": "maybe"})
    ).status_code == 422
    assert (await client.get(f"{ROOT}/{uuid.uuid4()}")).status_code == 404


async def test_group_visibility_before_limit(client, db, test_user, auth_headers, company_token):
    group = Group(
        name="Secret", slug=f"secret-{uuid.uuid4()}", is_private=True, owner_id=test_user.id
    )
    db.add(group)
    await db.flush()
    member = GroupMembership(group_id=group.id, user_id=test_user.id, status="active")
    db.add(member)
    await db.commit()
    other = {"Authorization": f"Bearer {company_token}"}
    secret = await create(client, auth_headers, group_id=str(group.id))
    url = f"{ROOT}/{secret['id']}"
    for headers in ({}, other):
        assert (await client.get(url, headers=headers)).status_code == 404
        assert (
            await client.get(ROOT, headers=headers, params={"group_id": str(group.id)})
        ).json() == []
    assert (
        await client.put(f"{url}/rsvp", headers=other, json={"status": "going"})
    ).status_code == 404
    assert (
        await client.post(ROOT, headers=other, json=payload(group_id=str(group.id)))
    ).status_code == 403
    assert (await client.get(url, headers=auth_headers)).status_code == 200
    for _ in range(3):
        await create(client, auth_headers, group_id=str(group.id))
    public = await create(client, auth_headers)
    assert [e["id"] for e in (await client.get(ROOT, params={"limit": 1})).json()] == [public["id"]]
    member.status = "pending"
    await db.commit()
    assert (await client.get(url, headers=auth_headers)).status_code == 404
    assert (
        await client.patch(url, headers=auth_headers, json={"title": "No access"})
    ).status_code == 404
    group.is_private = False
    await db.commit()
    assert (await client.get(url)).status_code == 200


async def test_ongoing_not_also_past(client, auth_headers):
    now = datetime.now(UTC)
    ongoing = await create(
        client,
        auth_headers,
        starts_at=(now - timedelta(hours=1)).isoformat(),
        ends_at=(now + timedelta(hours=1)).isoformat(),
    )
    past = await create(
        client, auth_headers, starts_at=(now - timedelta(days=1)).isoformat(), ends_at=None
    )
    assert [e["id"] for e in (await client.get(ROOT)).json()] == [ongoing["id"]]
    assert [e["id"] for e in (await client.get(ROOT, params={"when": "past"})).json()] == [
        past["id"]
    ]


@pytest.mark.skipif(not os.environ.get("TEST_POSTGRES_URL"), reason="TEST_POSTGRES_URL not set")
async def test_postgres_capacity_race():
    """Independent transactions, deliberately overlapping, on isolated tables."""
    schema = f"events_test_{uuid.uuid4().hex}"
    engine = create_async_engine(os.environ["TEST_POSTGRES_URL"])
    scoped = create_async_engine(
        os.environ["TEST_POSTGRES_URL"], connect_args={"server_settings": {"search_path": schema}}
    )
    try:
        async with engine.begin() as conn:
            await conn.execute(text(f'CREATE SCHEMA "{schema}"'))
            await conn.execute(text(f'SET LOCAL search_path TO "{schema}"'))
            await conn.execute(
                text("CREATE TYPE user_role_enum AS ENUM ('ENGINEER', 'COMPANY', 'ADMIN')")
            )
            await conn.run_sync(User.__table__.create)
            await conn.execute(text("CREATE TABLE groups (id uuid PRIMARY KEY)"))
            await conn.run_sync(Event.__table__.create)
            await conn.run_sync(EventRsvp.__table__.create)
        sessions = async_sessionmaker(scoped, expire_on_commit=False)
        users = [
            User(
                id=uuid.uuid4(),
                email=f"{uuid.uuid4()}@example.com",
                full_name="Guest",
                role=UserRole.ENGINEER,
            )
            for _ in range(6)
        ]
        async with sessions() as db:
            db.add_all(users)
            await db.flush()
            event = Event(
                organizer_id=users[0].id,
                title="Race",
                starts_at=datetime.now(UTC),
                location="Berlin",
                capacity=1,
            )
            db.add(event)
            await db.commit()
            event_id = event.id

        async def attempt(user):
            async with sessions() as db:
                try:
                    await rsvp(event_id, RsvpIn(status="going"), user, db)
                    await db.commit()
                    return 200
                except HTTPException as exc:
                    await db.rollback()
                    return exc.status_code

        async with sessions() as blocker:
            await blocker.scalar(select(Event).where(Event.id == event_id).with_for_update())
            tasks = [asyncio.create_task(attempt(user)) for user in users]
            await asyncio.sleep(0.15)
            assert all(not task.done() for task in tasks)
            await blocker.commit()
        results = await asyncio.gather(*tasks)
        assert results.count(200) == 1
        assert results.count(409) == 5
        winner = users[results.index(200)]
        assert await asyncio.gather(*(attempt(winner) for _ in range(3))) == [200] * 3
        async with sessions() as db:
            assert await db.scalar(select(func.count()).select_from(EventRsvp)) == 1
        # A capacity reduction must hold the SAME lock as joining. Start at
        # two places, reduce to one without committing, then try the last seat.
        async with sessions() as db:
            await update_event(event_id, EventUpdate(capacity=2), users[0], db)
            await db.commit()
        async with sessions() as editor:
            await update_event(event_id, EventUpdate(capacity=1), users[0], editor)
            challenger = next(user for user in users if user.id != winner.id)
            task = asyncio.create_task(attempt(challenger))
            await asyncio.sleep(0.15)
            assert not task.done()
            await editor.commit()
        assert await task == 409
    finally:
        await scoped.dispose()
        async with engine.begin() as conn:
            await conn.execute(text(f'DROP SCHEMA IF EXISTS "{schema}" CASCADE'))
        await engine.dispose()


async def test_complete_ui_patch_and_offset_instants(client, auth_headers):
    event = await create(
        client,
        auth_headers,
        starts_at="2027-01-01T12:00:00+02:00",
        ends_at="2027-01-01T11:00:00+00:00",
    )
    # Compare absolute instants, not local clock labels or timezone names.
    assert datetime.fromisoformat(event["starts_at"]).replace(tzinfo=UTC).hour == 10
    url = f"{ROOT}/{event['id']}"
    response = await client.patch(
        url,
        headers=auth_headers,
        json={
            "title": "Updated meetup",
            "description": None,
            "starts_at": "2027-01-01T10:00:00Z",
            "ends_at": None,
            "location": None,
            "online_url": "https://example.com/meeting",
            "capacity": None,
        },
    )
    assert response.status_code == 200, response.text
    assert response.json()["location"] is None
    assert response.json()["online_url"] == "https://example.com/meeting"
    assert response.json()["going"] == 1
    assert response.json()["organizer_name"] == event["organizer_name"]


async def test_online_event_without_a_link_gets_a_video_room(client, auth_headers):
    """A host who picks Online and has no link of their own still gets a place to meet."""
    event = await create(client, auth_headers, location=None, video_room=True)
    assert event["online_url"].startswith("https://")
    other = await create(client, auth_headers, location=None, video_room=True)
    assert other["online_url"] != event["online_url"]
    # An own link is kept as given.
    own = await create(client, auth_headers, location=None, video_room=True, online_url="https://example.com/room")
    assert own["online_url"] == "https://example.com/room"
    # Without the room or a place there is still nowhere to meet.
    assert (await client.post(ROOT, headers=auth_headers, json=payload(location=None))).status_code == 422
