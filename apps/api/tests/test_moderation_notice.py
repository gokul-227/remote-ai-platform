"""Phase 07: moderation decisions are explained to the affected person with a
way to appeal, and never reveal who reported them or the moderator's notes."""

import uuid

import pytest
from auth_support import token_for
from httpx import AsyncClient
from sqlalchemy import select


async def _user(client: AsyncClient, role: str = "ENGINEER"):
    from conftest import TestingSessionLocal

    from app.domains.auth.models import User, UserRole

    email = f"m-{uuid.uuid4().hex[:8]}@example.com"
    await client.post("/api/v1/auth/register", json={"email": email, "password": "p", "full_name": "Reporter Person", "role": "ENGINEER"})
    async with TestingSessionLocal() as db:
        user = await db.scalar(select(User).where(User.email == email))
        if role == "ADMIN":
            user.role = UserRole.ADMIN
            await db.commit()
        return user


def _h(u) -> dict:
    return {"Authorization": f"Bearer {token_for(u)}"}


@pytest.mark.asyncio
async def test_removed_post_owner_is_told_why_and_how_to_appeal(client: AsyncClient):
    author, reporter, admin = await _user(client), await _user(client), await _user(client, "ADMIN")
    post = (await client.post("/api/v1/social/posts", headers=_h(author), json={"content": "buy followers"})).json()
    report = (await client.post("/api/v1/moderation/reports", headers=_h(reporter),
                                json={"target_type": "POST", "target_id": post["id"], "reason": "Spam or misleading content"})).json()
    decided = await client.patch(f"/api/v1/moderation/reports/{report['id']}", headers=_h(admin),
                                 json={"status": "RESOLVED", "decision": "REMOVE_POST", "note": "internal: repeat offender"})
    assert decided.status_code == 200

    notes = (await client.get("/api/v1/notifications", headers=_h(author))).json()
    notice = next(n for n in (notes if isinstance(notes, list) else notes["items"]) if n["kind"] == "moderation")
    text = f"{notice['title']} {notice['body']}"
    assert 'removed' in text.lower()
    assert 'appeal' in text.lower()
    assert 'contact@' in text
    assert 'Reporter Person' not in text
    assert 'repeat offender' not in text


@pytest.mark.asyncio
async def test_suspended_member_is_told_how_to_appeal(client: AsyncClient):
    member, reporter, admin = await _user(client), await _user(client), await _user(client, "ADMIN")
    report = (await client.post("/api/v1/moderation/reports", headers=_h(reporter),
                                json={"target_type": "USER", "target_id": str(member.id), "reason": "Harassment"})).json()
    await client.patch(f"/api/v1/moderation/reports/{report['id']}", headers=_h(admin),
                       json={"status": "RESOLVED", "decision": "SUSPEND_USER"})
    resp = await client.get("/api/v1/auth/me", headers=_h(member))
    assert resp.status_code == 403
    assert 'suspended' in resp.json()['detail'].lower()
    assert 'appeal' in resp.json()['detail'].lower()


def _items(resp):
    data = resp.json()
    return data if isinstance(data, list) else data["items"]


@pytest.mark.asyncio
async def test_every_reporter_hears_the_outcome_and_duplicates_close(client: AsyncClient):
    """Removing a post settles the other open reports about it and tells each reporter, without names or notes."""
    author, first, second, admin = await _user(client), await _user(client), await _user(client), await _user(client, "ADMIN")
    post = (await client.post("/api/v1/social/posts", headers=_h(author), json={"content": "send me your bank login"})).json()
    one = (await client.post("/api/v1/moderation/reports", headers=_h(first),
                             json={"target_type": "POST", "target_id": post["id"], "reason": "Asks for bank logins"})).json()
    two = (await client.post("/api/v1/moderation/reports", headers=_h(second),
                             json={"target_type": "POST", "target_id": post["id"], "reason": "Scam message here"})).json()
    decided = await client.patch(f"/api/v1/moderation/reports/{one['id']}", headers=_h(admin),
                                 json={"status": "RESOLVED", "decision": "REMOVE_POST", "note": "internal: scam wave"})
    assert decided.status_code == 200

    reports = {r["id"]: r for r in _items(await client.get("/api/v1/moderation/reports", headers=_h(admin)))}
    assert reports[two["id"]]["status"] == "RESOLVED"
    assert reports[two["id"]]["decision"] == "REMOVE_POST"
    # The second moderator is told it is already settled instead of acting twice.
    again = await client.patch(f"/api/v1/moderation/reports/{two['id']}", headers=_h(admin),
                               json={"status": "DISMISSED", "decision": "NO_ACTION"})
    assert again.status_code == 409

    for reporter in (first, second):
        notes = [n for n in _items(await client.get("/api/v1/notifications", headers=_h(reporter))) if n["kind"] == "moderation"]
        assert len(notes) == 1
        text = f"{notes[0]['title']} {notes[0]['body']}"
        assert "removed it" in text
        assert "scam wave" not in text
        assert "Reporter Person" not in text


@pytest.mark.asyncio
async def test_a_dismissed_report_tells_the_reporter_it_stays_up(client: AsyncClient):
    author, reporter, other, admin = await _user(client), await _user(client), await _user(client), await _user(client, "ADMIN")
    post = (await client.post("/api/v1/social/posts", headers=_h(author), json={"content": "hello team"})).json()
    mine = (await client.post("/api/v1/moderation/reports", headers=_h(reporter),
                              json={"target_type": "POST", "target_id": post["id"], "reason": "I do not like it"})).json()
    theirs = (await client.post("/api/v1/moderation/reports", headers=_h(other),
                                json={"target_type": "POST", "target_id": post["id"], "reason": "Looks like spam"})).json()
    await client.patch(f"/api/v1/moderation/reports/{mine['id']}", headers=_h(admin),
                       json={"status": "DISMISSED", "decision": "NO_ACTION"})
    notes = [n for n in _items(await client.get("/api/v1/notifications", headers=_h(reporter))) if n["kind"] == "moderation"]
    assert "stays up" in notes[0]["body"]
    # Dismissing one report leaves other reports about the same item for their own decision.
    reports = {r["id"]: r for r in _items(await client.get("/api/v1/moderation/reports", headers=_h(admin)))}
    assert reports[theirs["id"]]["status"] == "OPEN"
    author_notes = [n for n in _items(await client.get("/api/v1/notifications", headers=_h(author))) if n["kind"] == "moderation"]
    assert author_notes == []


@pytest.mark.asyncio
async def test_a_report_about_a_deleted_post_closes_with_a_true_outcome(client: AsyncClient):
    """When the author already deleted the post, closing the report settles every report about it and says so."""
    author, first, second, admin = await _user(client), await _user(client), await _user(client), await _user(client, "ADMIN")
    post = (await client.post("/api/v1/social/posts", headers=_h(author), json={"content": "spam spam"})).json()
    one = (await client.post("/api/v1/moderation/reports", headers=_h(first),
                             json={"target_type": "POST", "target_id": post["id"], "reason": "Spam link in a post"})).json()
    two = (await client.post("/api/v1/moderation/reports", headers=_h(second),
                             json={"target_type": "POST", "target_id": post["id"], "reason": "Same spam link again"})).json()
    assert (await client.delete(f"/api/v1/social/posts/{post['id']}", headers=_h(author))).status_code in (200, 204)
    closed = await client.patch(f"/api/v1/moderation/reports/{one['id']}", headers=_h(admin),
                                json={"status": "RESOLVED", "decision": "REMOVE_POST"})
    assert closed.status_code == 200
    reports = {r["id"]: r for r in _items(await client.get("/api/v1/moderation/reports", headers=_h(admin)))}
    assert reports[two["id"]]["status"] == "RESOLVED"
    for reporter in (first, second):
        notes = [n for n in _items(await client.get("/api/v1/notifications", headers=_h(reporter))) if n["kind"] == "moderation"]
        assert "no longer on the platform" in notes[0]["body"]
    assert [n for n in _items(await client.get("/api/v1/notifications", headers=_h(author))) if n["kind"] == "moderation"] == []

