"""Guests hear about changed events; group admins hear about requests; the guest list respects hidden members."""

from datetime import UTC, datetime, timedelta

from auth_support import token_for
from sqlalchemy import select

from app.domains.auth.models import User, UserRole
from app.domains.network.models import UserBlock
from app.domains.notifications.models import Notification


async def member(db, name: str, **extra) -> tuple[User, dict[str, str]]:
    user = User(email=f"{name.lower()}@example.com", full_name=name, role=UserRole.ENGINEER, is_active=True, **extra)
    db.add(user)
    await db.commit()
    await db.refresh(user)
    return user, {"Authorization": f"Bearer {token_for(user)}"}


async def titles(db, user: User) -> list[str]:
    rows = await db.scalars(select(Notification.title).where(Notification.user_id == user.id).order_by(Notification.created_at))
    return list(rows.all())


async def test_guests_hear_about_changes_and_the_host_does_not(client, db):
    host, as_host = await member(db, "Hanna")
    guest, as_guest = await member(db, "Gwen")
    start = datetime.now(UTC) + timedelta(days=3)
    event = (await client.post("/api/v1/events", headers=as_host, json={
        "title": "Meetup", "starts_at": start.isoformat(), "location": "Berlin"})).json()
    url = f"/api/v1/events/{event['id']}"
    await client.put(f"{url}/rsvp", headers=as_guest, json={"status": "interested"})
    # Text only, and the same time and place again: no message.
    await client.patch(url, headers=as_host, json={"description": "Bring a laptop", "starts_at": start.isoformat()})
    assert await titles(db, guest) == []
    await client.patch(url, headers=as_host, json={"starts_at": (start + timedelta(hours=1)).isoformat()})
    await client.patch(url, headers=as_host, json={"is_cancelled": True})
    await client.patch(url, headers=as_host, json={"is_cancelled": False})
    assert sorted(await titles(db, guest)) == ["Back on: Meetup", "Cancelled: Meetup", "Changed: Meetup"]
    assert await titles(db, host) == []


async def test_guest_list_hides_members_who_left_the_list_and_blocked_pairs(client, db):
    _, as_host = await member(db, "Hanna")
    gwen, as_gwen = await member(db, "Gwen")
    hidden, as_hidden = await member(db, "Hidden", listed_in_directory=False)
    other, as_other = await member(db, "Otto")
    event = (await client.post("/api/v1/events", headers=as_host, json={
        "title": "Meetup", "starts_at": (datetime.now(UTC) + timedelta(days=3)).isoformat(), "location": "Berlin"})).json()
    url = f"/api/v1/events/{event['id']}"
    for headers in (as_gwen, as_hidden, as_other):
        await client.put(f"{url}/rsvp", headers=headers, json={"status": "going"})
    db.add(UserBlock(blocker_id=other.id, blocked_id=gwen.id))
    await db.commit()

    async def names(headers):
        return [g["full_name"] for g in (await client.get(f"{url}/guests", headers=headers)).json()]

    assert sorted(await names(as_host)) == ["Gwen", "Hanna", "Hidden", "Otto"]
    assert sorted(await names(as_gwen)) == ["Gwen", "Hanna"]
    assert "Hidden" in await names(as_hidden)
    assert (await client.get(f"{url}/guests")).status_code == 401


async def test_private_group_request_and_welcome_reach_the_right_people(client, db):
    owner, as_owner = await member(db, "Olga")
    guest, as_guest = await member(db, "Gwen")
    group = (await client.post("/api/v1/groups", headers=as_owner, json={"name": "Quiet group", "is_private": True})).json()
    url = f"/api/v1/groups/{group['id']}"
    assert (await client.post(f"{url}/join", headers=as_guest)).status_code == 201
    assert await titles(db, owner) == ["Gwen asks to join Quiet group"]
    await client.patch(f"{url}/members/{guest.id}/status", headers=as_owner, json={"status": "active"})
    assert await titles(db, guest) == ["Welcome to Quiet group"]
