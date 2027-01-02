"""Creating a project only adds people the creator is connected with."""

import uuid

from auth_support import token_for

from app.domains.auth.models import User, UserRole
from app.domains.network.models import Connection


async def _user(db, name: str) -> User:
    user = User(
        id=uuid.uuid4(), auth_subject=str(uuid.uuid4()), email=f"{name}-{uuid.uuid4().hex[:6]}@example.com",
        full_name=name, role=UserRole.ENGINEER, is_active=True,
    )
    db.add(user)
    await db.flush()
    return user


async def test_project_members_must_be_connections(client, db):
    owner = await _user(db, "Owner")
    friend = await _user(db, "Friend")
    stranger = await _user(db, "Stranger")
    db.add(Connection(sender_id=owner.id, receiver_id=friend.id, status="ACCEPTED"))
    await db.commit()
    headers = {"Authorization": f"Bearer {token_for(owner)}"}

    refused = await client.post(
        "/api/v1/projects", json={"title": "Spam", "description": "d", "member_ids": [str(stranger.id)]}, headers=headers
    )
    assert refused.status_code == 422
    assert "connected" in refused.text
    unknown = await client.post(
        "/api/v1/projects", json={"title": "Ghost", "description": "d", "member_ids": [str(uuid.uuid4())]}, headers=headers
    )
    assert unknown.status_code == 422

    ok = await client.post(
        "/api/v1/projects", json={"title": "Real work", "description": "d", "member_ids": [str(friend.id)]}, headers=headers
    )
    assert ok.status_code == 201, ok.text
    friend_headers = {"Authorization": f"Bearer {token_for(friend)}"}
    assert (await client.get(f"/api/v1/projects/{ok.json()['id']}", headers=friend_headers)).status_code == 200
    stranger_headers = {"Authorization": f"Bearer {token_for(stranger)}"}
    titles = [p["title"] for p in (await client.get("/api/v1/projects", headers=stranger_headers)).json()]
    assert "Spam" not in titles


async def test_a_contract_also_allows_adding_the_other_party(client, db):
    from app.domains.contracts.models import Contract

    owner = await _user(db, "Client")
    worker = await _user(db, "Worker")
    ended = await _user(db, "Ended")
    for other, state in ((worker, "OFFERED"), (ended, "TERMINATED")):
        db.add(Contract(client_id=owner.id, worker_id=other.id, title="Job", scope_description="s",
                        rate_amount=10, status=state))
    await db.commit()
    headers = {"Authorization": f"Bearer {token_for(owner)}"}

    ok = await client.post(
        "/api/v1/projects", json={"title": "Contract work", "description": "d", "member_ids": [str(worker.id)]},
        headers=headers,
    )
    assert ok.status_code == 201, ok.text
    terminated = await client.post(
        "/api/v1/projects", json={"title": "Over", "description": "d", "member_ids": [str(ended.id)]},
        headers=headers,
    )
    assert terminated.status_code == 422


async def test_owner_adds_and_removes_members_after_creation(client, db):
    from sqlalchemy import select

    from app.domains.notifications.models import Notification

    owner = await _user(db, "Owner")
    friend = await _user(db, "Friend")
    stranger = await _user(db, "Stranger")
    db.add(Connection(sender_id=owner.id, receiver_id=friend.id, status="ACCEPTED"))
    await db.commit()
    oh = {"Authorization": f"Bearer {token_for(owner)}"}
    fh = {"Authorization": f"Bearer {token_for(friend)}"}
    sh = {"Authorization": f"Bearer {token_for(stranger)}"}
    pid = (await client.post("/api/v1/projects", json={"title": "Board", "description": "d"}, headers=oh)).json()["id"]

    assert (await client.get(f"/api/v1/projects/{pid}", headers=fh)).status_code == 403
    refused = await client.post(f"/api/v1/projects/{pid}/members", json={"user_id": str(stranger.id)}, headers=oh)
    assert refused.status_code == 422
    added = await client.post(f"/api/v1/projects/{pid}/members", json={"user_id": str(friend.id)}, headers=oh)
    assert added.status_code == 201, added.text
    again = await client.post(f"/api/v1/projects/{pid}/members", json={"user_id": str(friend.id)}, headers=oh)
    assert again.status_code == 409
    detail = (await client.get(f"/api/v1/projects/{pid}", headers=fh)).json()
    assert str(friend.id) in detail["member_ids"]
    assert detail["owner_id"] == str(owner.id)
    told = (await db.execute(select(Notification).where(Notification.user_id == friend.id))).scalars().all()
    assert any(n.title == "Added to a project" and "Board" in n.body for n in told)

    # A member cannot add or remove others; a stranger cannot touch the board.
    assert (
        await client.post(f"/api/v1/projects/{pid}/members", json={"user_id": str(owner.id)}, headers=fh)
    ).status_code == 403
    assert (await client.delete(f"/api/v1/projects/{pid}/members/{friend.id}", headers=sh)).status_code == 403

    # The member leaves, is added back, and the owner removes them.
    assert (await client.delete(f"/api/v1/projects/{pid}/members/{friend.id}", headers=fh)).status_code == 204
    assert (await client.get(f"/api/v1/projects/{pid}", headers=fh)).status_code == 403
    await client.post(f"/api/v1/projects/{pid}/members", json={"user_id": str(friend.id)}, headers=oh)
    assert (await client.delete(f"/api/v1/projects/{pid}/members/{friend.id}", headers=oh)).status_code == 204
    assert (await client.delete(f"/api/v1/projects/{pid}/members/{friend.id}", headers=oh)).status_code == 404


async def test_someone_given_a_task_is_told_once_and_follows_it(client, db):
    from sqlalchemy import select

    from app.domains.notifications.models import Notification

    owner = await _user(db, "Owner")
    friend = await _user(db, "Friend")
    db.add(Connection(sender_id=owner.id, receiver_id=friend.id, status="ACCEPTED"))
    await db.commit()
    headers = {"Authorization": f"Bearer {token_for(owner)}"}
    project = (await client.post("/api/v1/projects", json={"title": "Launch", "description": "d"}, headers=headers)).json()
    assert (await client.post(f"/api/v1/projects/{project['id']}/members", json={"user_id": str(friend.id)}, headers=headers)).status_code == 201

    async def told() -> list[str]:
        rows = (await db.execute(select(Notification).where(Notification.user_id == friend.id))).scalars().all()
        return [n.body for n in rows if n.title == "You have a new task"]

    # Given on creation.
    made = await client.post(
        "/api/v1/projects/tasks",
        json={"project_id": project["id"], "title": "Pricing page", "assigned_user_id": str(friend.id)},
        headers=headers,
    )
    assert made.status_code == 201, made.text
    assert await told() == ["Owner gave you “Pricing page” on Launch."]
    friend_headers = {"Authorization": f"Bearer {token_for(friend)}"}
    watch = await client.get(f"/api/v1/projects/tasks/{made.json()['id']}/watch", headers=friend_headers)
    assert watch.json()["watching"] is True

    # Given later; an edit that leaves the assignee alone says nothing new to them as an assignee.
    other = (await client.post("/api/v1/projects/tasks", json={"project_id": project["id"], "title": "Mail"}, headers=headers)).json()
    assert (await client.patch(f"/api/v1/projects/tasks/{other['id']}", json={"assigned_user_id": str(friend.id)}, headers=headers)).status_code == 200
    assert (await client.patch(f"/api/v1/projects/tasks/{other['id']}", json={"priority": "HIGH"}, headers=headers)).status_code == 200
    assert sorted(await told()) == ["Owner gave you “Mail” on Launch.", "Owner gave you “Pricing page” on Launch."]

    # Taking an item yourself is not news to you.
    mine = await client.post(
        "/api/v1/projects/tasks",
        json={"project_id": project["id"], "title": "Own", "assigned_user_id": str(owner.id)},
        headers=headers,
    )
    assert mine.status_code == 201
    mine_told = (await db.execute(select(Notification).where(Notification.user_id == owner.id, Notification.title == "You have a new task"))).scalars().all()
    assert mine_told == []
