"""The member list: everyone who joined, for signed-in members only, with an opt-out."""

import uuid

import pytest
from auth_support import token_for
from conftest import TestingSessionLocal
from httpx import AsyncClient

from app.domains.auth.models import User, UserRole
from app.domains.engineers.models import EngineerProfile
from app.domains.network.models import Connection, UserBlock

URL = "/api/v1/members"


async def _user(db, name: str, *, profile: bool | None = None, **kw) -> User:
    """profile: None = no professional profile, True = public, False = hidden."""
    u = User(
        id=uuid.uuid4(), auth_subject=str(uuid.uuid4()), email=f"{uuid.uuid4().hex[:8]}@x.org",
        full_name=name, **{"role": UserRole.ENGINEER, "is_active": True, **kw},
    )
    db.add(u)
    await db.flush()
    if profile is not None:
        db.add(EngineerProfile(user_id=u.id, skills=["sql"], is_public=profile, headline=f"{name} headline"))
        await db.flush()
    return u


def _h(u: User) -> dict[str, str]:
    return {"Authorization": f"Bearer {token_for(u)}"}


@pytest.mark.asyncio
async def test_everyone_is_listed_from_sign_up_except_hidden_members(client: AsyncClient):
    async with TestingSessionLocal() as db:
        me = await _user(db, "Me")
        new = await _user(db, "New Joiner")
        full = await _user(db, "Full Profile", profile=True)
        private = await _user(db, "Hidden Profile", profile=False)
        blocker = await _user(db, "Blocker")
        hidden = [
            await _user(db, "Opted Out", listed_in_directory=False),
            await _user(db, "Opted Out Too", profile=True, listed_in_directory=False),
            await _user(db, "Staff", role=UserRole.ADMIN),
            await _user(db, "Gone", is_active=False),
            await _user(db, "Member"),
            await _user(db, "someone@example.org"),
            blocker,
        ]
        db.add(UserBlock(blocker_id=blocker.id, blocked_id=me.id))
        await db.commit()

    assert (await client.get(URL)).status_code == 401  # never public
    r = await client.get(URL, headers=_h(me))
    assert r.status_code == 200, r.text
    assert r.json()[0]["full_name"] == "Full Profile"  # completed profiles lead
    assert {p["full_name"] for p in r.json()} == {"Full Profile", "Hidden Profile", "New Joiner"}
    assert r.headers["X-Total-Count"] == "3"
    assert all("email" not in p for p in r.json())
    # A hidden profile shows a name and photo only, and cannot be found by its contents.
    card = (await client.get(f"{URL}/{private.id}", headers=_h(me))).json()
    assert (card["engineer_profile_id"], card["headline"], card["skills"]) == (None, None, [])
    assert (await client.get(URL, params={"q": "Hidden Profile headline"}, headers=_h(me))).json() == []
    # A skill finds the people who show it, never a hidden profile.
    skilled = (await client.get(URL, params={"q": "SQL"}, headers=_h(me))).json()
    assert [p["full_name"] for p in skilled] == ["Full Profile"]
    tips = {p["full_name"]: p for p in (await client.get("/api/v1/connections/suggestions", headers=_h(me))).json()}
    assert (tips["Hidden Profile"]["engineer_profile_id"], tips["Hidden Profile"]["headline"]) == (None, None)

    assert (await client.get(f"{URL}/{new.id}", headers=_h(me))).json()["full_name"] == "New Joiner"
    assert (await client.get(f"{URL}/{new.id}")).status_code == 401
    for u in hidden:
        assert (await client.get(f"{URL}/{u.id}", headers=_h(me))).status_code == 404
    # Guests still see only public professional profiles.
    names = {p["full_name"] for p in (await client.get("/api/v1/engineers")).json()}
    assert names == {"Full Profile"}
    assert full.id != new.id


@pytest.mark.asyncio
async def test_member_can_leave_and_rejoin_the_list(client: AsyncClient):
    async with TestingSessionLocal() as db:
        me = await _user(db, "Me")
        other = await _user(db, "Other")
        await db.commit()
    assert (await client.get("/api/v1/auth/me", headers=_h(other))).json()["listed_in_directory"] is True
    off = await client.patch("/api/v1/auth/me", json={"listed_in_directory": False}, headers=_h(other))
    assert off.status_code == 200
    assert off.json()["listed_in_directory"] is False
    assert off.json()["full_name"] == "Other"
    assert (await client.get(URL, headers=_h(me))).json() == []
    assert (await client.get("/api/v1/connections/suggestions", headers=_h(me))).json() == []
    await client.patch("/api/v1/auth/me", json={"listed_in_directory": True}, headers=_h(other))
    assert len((await client.get(URL, headers=_h(me))).json()) == 1
    assert (await client.patch("/api/v1/auth/me", json={}, headers=_h(other))).status_code == 422


@pytest.mark.asyncio
async def test_connection_state_search_and_pages(client: AsyncClient):
    async with TestingSessionLocal() as db:
        me = await _user(db, "Me")
        people = {n: await _user(db, n) for n in ("Sent", "Received", "Connected", "Declined", "Refused", "Stranger")}
        db.add_all([
            Connection(sender_id=me.id, receiver_id=people["Sent"].id, status="PENDING"),
            Connection(sender_id=people["Received"].id, receiver_id=me.id, status="PENDING"),
            Connection(sender_id=people["Connected"].id, receiver_id=me.id, status="ACCEPTED"),
            Connection(sender_id=people["Declined"].id, receiver_id=me.id, status="REJECTED"),
            Connection(sender_id=me.id, receiver_id=people["Refused"].id, status="REJECTED"),
        ])
        await db.commit()
    state = {p["full_name"]: p["connection"] for p in (await client.get(URL, headers=_h(me))).json()}
    assert state == {
        "Sent": "sent", "Received": "received", "Connected": "connected",
        "Declined": "declined", "Refused": "sent", "Stranger": "none",
    }
    new = (await client.get(URL, params={"exclude_connected": True}, headers=_h(me))).json()
    assert [p["full_name"] for p in new] == ["Stranger"]
    found = (await client.get(URL, params={"q": "stran"}, headers=_h(me))).json()
    assert [p["full_name"] for p in found] == ["Stranger"]
    assert (await client.get(URL, params={"q": "%"}, headers=_h(me))).json() == []
    pages = [(await client.get(URL, params={"limit": 2, "skip": n}, headers=_h(me))).json() for n in (0, 2, 4)]
    assert len({p["id"] for page in pages for p in page}) == 6
