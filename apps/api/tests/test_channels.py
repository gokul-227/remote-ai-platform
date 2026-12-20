"""Channels: membership-gated access, live project access, threads, mentions, unread, mute, retries."""

import uuid

import pytest
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.domains.network.models import Connection
from app.domains.notifications.models import Notification


async def _user(client: AsyncClient, role: str = "ENGINEER"):
    res = await client.post(
        "/api/v1/auth/register",
        json={"email": f"ch_{uuid.uuid4().hex[:8]}@test.com", "password": "Password123!", "full_name": "Chan", "role": role},
    )
    b = res.json()
    return uuid.UUID(b["user"]["id"]), {"Authorization": f"Bearer {b['access_token']}"}


async def _connect(db: AsyncSession, a, b):
    db.add(Connection(sender_id=a, receiver_id=b, status="ACCEPTED"))
    await db.commit()


@pytest.mark.asyncio
async def test_group_channel_flow(client: AsyncClient, db: AsyncSession):
    a, ah = await _user(client)
    b, bh = await _user(client)
    c, ch_h = await _user(client)
    await _connect(db, a, b)
    res = await client.post("/api/v1/channels", json={"kind": "GROUP", "name": "design", "member_ids": [str(b)]}, headers=ah)
    assert res.status_code == 201, res.text
    cid = res.json()["id"]
    # Not connected -> cannot be added; outsiders see nothing.
    assert (await client.post(f"/api/v1/channels/{cid}/members", json={"user_id": str(c)}, headers=ah)).status_code == 422
    assert (await client.get(f"/api/v1/channels/{cid}/messages", headers=ch_h)).status_code == 404
    assert (await client.post(f"/api/v1/channels/{cid}/messages", json={"body": "x"}, headers=ch_h)).status_code == 404

    m1 = await client.post(f"/api/v1/channels/{cid}/messages", json={"body": "hello @b", "mentions": [str(b)], "client_token": "tok-00000001"}, headers=ah)
    assert m1.status_code == 201
    retry = await client.post(f"/api/v1/channels/{cid}/messages", json={"body": "hello @b", "mentions": [str(b)], "client_token": "tok-00000001"}, headers=ah)
    assert retry.json()["id"] == m1.json()["id"]
    notes = (await db.execute(select(Notification).where(Notification.user_id == b))).scalars().all()
    assert len(notes) == 1

    mine = {x["id"]: x for x in (await client.get("/api/v1/channels", headers=bh)).json()}
    assert mine[cid]["unread"] == 1
    await client.post(f"/api/v1/channels/{cid}/read", headers=bh)
    assert {x["id"]: x for x in (await client.get("/api/v1/channels", headers=bh)).json()}[cid]["unread"] == 0

    # Threads.
    reply = await client.post(f"/api/v1/channels/{cid}/messages", json={"body": "reply", "parent_id": m1.json()["id"]}, headers=bh)
    assert reply.status_code == 201
    nested = await client.post(f"/api/v1/channels/{cid}/messages", json={"body": "x", "parent_id": reply.json()["id"]}, headers=bh)
    assert nested.status_code == 422
    roots = (await client.get(f"/api/v1/channels/{cid}/messages", headers=ah)).json()
    assert [r["reply_count"] for r in roots] == [1]
    assert len((await client.get(f"/api/v1/channels/{cid}/messages", params={"thread": m1.json()["id"]}, headers=ah)).json()) == 1

    # Removal takes effect immediately.
    assert (await client.delete(f"/api/v1/channels/{cid}/members/{b}", headers=bh)).status_code == 200
    assert (await client.get(f"/api/v1/channels/{cid}/messages", headers=bh)).status_code == 404


@pytest.mark.asyncio
async def test_project_channel_follows_project_access(client: AsyncClient):
    _, co = await _user(client, "COMPANY")
    await client.post("/api/v1/companies/me", headers=co, json={"name": "Chan Co"})
    pid = (await client.post("/api/v1/projects", headers=co, json={"title": "P", "description": "D"})).json()["id"]
    _, outsider = await _user(client)
    res = await client.post("/api/v1/channels", json={"kind": "PROJECT", "name": "general", "project_id": pid}, headers=co)
    assert res.status_code == 201
    cid = res.json()["id"]
    assert (await client.post("/api/v1/channels", json={"kind": "PROJECT", "name": "x", "project_id": pid}, headers=outsider)).status_code == 404
    assert (await client.get(f"/api/v1/channels/{cid}/messages", headers=outsider)).status_code == 404
    assert cid not in [c["id"] for c in (await client.get("/api/v1/channels", headers=outsider)).json()]
    assert (await client.post(f"/api/v1/channels/{cid}/mute", json={"muted": True}, headers=co)).json()["muted"] is True
    people = (await client.get(f"/api/v1/channels/{cid}/members", headers=co)).json()
    assert [p["role"] for p in people] == ["OWNER"]
    assert (await client.get(f"/api/v1/channels/{cid}/members", headers=outsider)).status_code == 404


@pytest.mark.asyncio
async def test_polling_after_cursor(client: AsyncClient, db: AsyncSession):
    a, ah = await _user(client)
    b, _ = await _user(client)
    await _connect(db, a, b)
    cid = (await client.post("/api/v1/channels", json={"kind": "GROUP", "name": "g", "member_ids": [str(b)]}, headers=ah)).json()["id"]
    first = (await client.post(f"/api/v1/channels/{cid}/messages", json={"body": "1"}, headers=ah)).json()
    await client.post(f"/api/v1/channels/{cid}/messages", json={"body": "2"}, headers=ah)
    newer = (await client.get(f"/api/v1/channels/{cid}/messages", params={"after": first["created_at"]}, headers=ah)).json()
    assert [m["body"] for m in newer] == ["2"]


@pytest.mark.asyncio
async def test_retry_token_cannot_return_content_from_another_channel(client: AsyncClient, db: AsyncSession):
    owner, owner_headers = await _user(client)
    author, author_headers = await _user(client)
    await _connect(db, owner, author)
    private = (await client.post("/api/v1/channels", headers=owner_headers,
                                json={"kind": "GROUP", "name": "private", "member_ids": [str(author)]})).json()["id"]
    other = (await client.post("/api/v1/channels", headers=author_headers,
                              json={"kind": "GROUP", "name": "other"})).json()["id"]
    token = "retry-token-0001"
    message = await client.post(f"/api/v1/channels/{private}/messages", headers=author_headers,
                                json={"body": "private project history", "client_token": token})
    assert message.status_code == 201
    assert (await client.delete(f"/api/v1/channels/{private}/members/{author}", headers=owner_headers)).status_code == 200
    assert (await client.get(f"/api/v1/channels/{private}/messages", headers=author_headers)).status_code == 404
    retry = await client.post(f"/api/v1/channels/{other}/messages", headers=author_headers,
                              json={"body": "unrelated message", "client_token": token})
    assert retry.status_code == 409
    assert "private project history" not in retry.text
    assert (await client.get(f"/api/v1/channels/{other}/messages", headers=author_headers)).json() == []


@pytest.mark.asyncio
async def test_composite_cursors_cover_tied_timestamps_across_pages(client: AsyncClient, db: AsyncSession):
    from datetime import UTC, datetime

    from app.domains.channels.models import ChannelMessage

    author, headers = await _user(client)
    channel = (await client.post("/api/v1/channels", headers=headers,
                                json={"kind": "GROUP", "name": "tied messages"})).json()["id"]
    stamp = datetime(2026, 11, 5, 12, 0, tzinfo=UTC)
    ids = [uuid.UUID(int=i) for i in range(1, 8)]
    db.add_all([ChannelMessage(id=mid, channel_id=uuid.UUID(channel), author_id=author,
                              body=f"message {i}", created_at=stamp) for i, mid in enumerate(ids)])
    await db.commit()
    endpoint = f"/api/v1/channels/{channel}/messages"
    newest = (await client.get(endpoint, headers=headers, params={"limit": 3})).json()
    assert [m["id"] for m in newest] == [str(mid) for mid in ids[-3:]]
    older = (await client.get(endpoint, headers=headers,
                             params={"limit": 3, "before": newest[0]["created_at"], "before_id": newest[0]["id"]})).json()
    assert [m["id"] for m in older] == [str(mid) for mid in ids[1:4]]
    oldest = (await client.get(endpoint, headers=headers,
                              params={"limit": 3, "before": older[0]["created_at"], "before_id": older[0]["id"]})).json()
    assert [m["id"] for m in oldest] == [str(ids[0])]
    assert len({m["id"] for m in oldest + older + newest}) == len(ids)
    cursor = oldest[-1]
    polled = []
    while True:
        batch = (await client.get(endpoint, headers=headers,
                                  params={"limit": 2, "after": cursor["created_at"], "after_id": cursor["id"]})).json()
        if not batch:
            break
        polled.extend(batch)
        cursor = batch[-1]
    assert [m["id"] for m in polled] == [str(mid) for mid in ids[1:]]


@pytest.mark.asyncio
async def test_message_id_cursor_requires_its_timestamp(client: AsyncClient):
    _, headers = await _user(client)
    channel = (await client.post("/api/v1/channels", headers=headers,
                                json={"kind": "GROUP", "name": "cursor validation"})).json()["id"]
    for key in ("after_id", "before_id"):
        res = await client.get(f"/api/v1/channels/{channel}/messages", headers=headers,
                               params={key: str(uuid.uuid4())})
        assert res.status_code == 422


@pytest.mark.asyncio
async def test_channel_list_reports_last_activity(client: AsyncClient):
    _, ah = await _user(client)
    quiet = (await client.post("/api/v1/channels", json={"kind": "GROUP", "name": "aaa-quiet"}, headers=ah)).json()
    busy = (await client.post("/api/v1/channels", json={"kind": "GROUP", "name": "zzz-busy"}, headers=ah)).json()
    assert (await client.post(f"/api/v1/channels/{busy['id']}/messages", json={"body": "hello"}, headers=ah)).status_code == 201
    rows = {c["id"]: c for c in (await client.get("/api/v1/channels", headers=ah)).json()}
    assert rows[quiet["id"]]["last_activity_at"] is not None
    assert rows[busy["id"]]["last_activity_at"] >= rows[quiet["id"]]["last_activity_at"]


@pytest.mark.asyncio
async def test_pins_are_shared_and_saves_are_private(client: AsyncClient, db: AsyncSession):
    a, ah = await _user(client)
    b, bh = await _user(client)
    _, outsider = await _user(client)
    await _connect(db, a, b)
    cid = (await client.post("/api/v1/channels", json={"kind": "GROUP", "name": "ops", "member_ids": [str(b)]}, headers=ah)).json()["id"]
    base = f"/api/v1/channels/{cid}"
    first = (await client.post(f"{base}/messages", json={"body": "first"}, headers=ah)).json()["id"]
    second = (await client.post(f"{base}/messages", json={"body": "second"}, headers=ah)).json()["id"]

    for mid in (first, second, second):  # pinning twice is the same as once
        pinned = await client.put(f"{base}/messages/{mid}/pin", headers=bh)
        assert pinned.status_code == 200
        assert pinned.json()["pinned"] is True
    assert {m["body"] for m in (await client.get(f"{base}/pins", headers=ah)).json()} == {"first", "second"}

    assert (await client.put(f"{base}/messages/{first}/save", headers=bh)).json()["saved"] is True
    saved = (await client.get("/api/v1/channels/saved", headers=bh)).json()
    assert [(s["channel_name"], s["message"]["body"]) for s in saved] == [("ops", "first")]
    assert (await client.get("/api/v1/channels/saved", headers=ah)).json() == []
    seen_by_a = {m["id"]: m for m in (await client.get(f"{base}/messages", headers=ah)).json()}
    assert seen_by_a[first]["pinned"] is True
    assert seen_by_a[first]["saved"] is False

    # Outsiders can do none of it.
    for method, path in (("PUT", f"messages/{first}/pin"), ("DELETE", f"messages/{first}/pin"), ("GET", "pins"),
                         ("PUT", f"messages/{first}/save"), ("GET", "members")):
        assert (await client.request(method, f"{base}/{path}", headers=outsider)).status_code == 404, path
    # A message id from another channel does not work either.
    other = (await client.post("/api/v1/channels", json={"kind": "GROUP", "name": "else"}, headers=outsider)).json()["id"]
    assert (await client.put(f"/api/v1/channels/{other}/messages/{first}/pin", headers=outsider)).status_code == 404

    # Deleting a message removes its pin and everyone's saved copy.
    await client.delete(f"{base}/messages/{first}", headers=ah)
    assert [m["body"] for m in (await client.get(f"{base}/pins", headers=ah)).json()] == ["second"]
    assert (await client.get("/api/v1/channels/saved", headers=bh)).json() == []
    assert (await client.put(f"{base}/messages/{first}/pin", headers=ah)).status_code == 409
    assert (await client.delete(f"{base}/messages/{second}/pin", headers=ah)).json()["pinned"] is False

    # Saved messages disappear with access to the channel.
    await client.put(f"{base}/messages/{second}/save", headers=bh)
    await client.delete(f"{base}/members/{b}", headers=ah)
    assert (await client.get("/api/v1/channels/saved", headers=bh)).json() == []


@pytest.mark.asyncio
async def test_member_list_shows_who_can_read_the_channel(client: AsyncClient, db: AsyncSession):
    a, ah = await _user(client)
    b, bh = await _user(client)
    c, _ = await _user(client)
    await _connect(db, a, b)
    await _connect(db, a, c)
    cid = (await client.post(
        "/api/v1/channels", json={"kind": "GROUP", "name": "team", "member_ids": [str(b), str(c)]}, headers=ah
    )).json()["id"]
    people = (await client.get(f"/api/v1/channels/{cid}/members", headers=bh)).json()
    assert people[0]["user_id"] == str(a)
    assert people[0]["role"] == "OWNER"
    assert {p["user_id"] for p in people} == {str(a), str(b), str(c)}
    assert all("email" not in p for p in people)
    await client.delete(f"/api/v1/channels/{cid}/members/{c}", headers=ah)
    assert len((await client.get(f"/api/v1/channels/{cid}/members", headers=bh)).json()) == 2


@pytest.mark.asyncio
async def test_typing_is_shown_to_other_members_briefly(client: AsyncClient, db: AsyncSession, monkeypatch):
    from app.domains.channels import typing as typing_mod

    a, ah = await _user(client)
    b, bh = await _user(client)
    _, outsider = await _user(client)
    await _connect(db, a, b)
    cid = (await client.post("/api/v1/channels", json={"kind": "GROUP", "name": "typing", "member_ids": [str(b)]}, headers=ah)).json()["id"]
    base = f"/api/v1/channels/{cid}"

    assert (await client.post(f"{base}/typing", headers=ah)).status_code == 204
    seen = (await client.get(f"{base}/typing", headers=bh)).json()["typing"]
    assert [p["user_id"] for p in seen] == [str(a)]
    # Never yourself.
    assert (await client.get(f"{base}/typing", headers=ah)).json()["typing"] == []
    # Outsiders can neither report nor see typing.
    assert (await client.post(f"{base}/typing", headers=outsider)).status_code == 404
    assert (await client.get(f"{base}/typing", headers=outsider)).status_code == 404

    # Sending the message clears it.
    await client.post(f"{base}/messages", json={"body": "done"}, headers=ah)
    assert (await client.get(f"{base}/typing", headers=bh)).json()["typing"] == []

    # Marks expire on their own.
    await client.post(f"{base}/typing", headers=ah)
    real = typing_mod.time.time
    with monkeypatch.context() as m:
        m.setattr(typing_mod.time, "time", lambda: real() + typing_mod.TYPING_TTL + 1)
        assert (await client.get(f"{base}/typing", headers=bh)).json()["typing"] == []

    # Stopping clears it too.
    await client.post(f"{base}/typing", headers=bh)
    assert (await client.delete(f"{base}/typing", headers=bh)).status_code == 204
    assert (await client.get(f"{base}/typing", headers=ah)).json()["typing"] == []


@pytest.mark.asyncio
async def test_channel_archive_requires_owner_and_hides_history(client, db):
    a, owner = await _user(client)
    b, member = await _user(client)
    await _connect(db, a, b)
    created = await client.post("/api/v1/channels", headers=owner,
                                json={"kind": "GROUP", "name": "planning", "member_ids": [str(b)]})
    url = "/api/v1/channels/" + created.json()["id"]
    assert (await client.delete(url, headers=member)).status_code == 403
    assert (await client.delete(url, headers=owner)).status_code == 204
    assert (await client.get(url + "/messages", headers=member)).status_code == 404
    assert not (await client.get("/api/v1/channels", headers=owner)).json()
