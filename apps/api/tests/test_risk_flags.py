"""RAP-F-029: rule-based risk flags go to the staff queue with reasons; nothing acts on its own."""

import uuid
from datetime import UTC, datetime, timedelta

import pytest
from auth_support import token_for
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.domains.admin.models import AuditEvent, ModerationReport, RiskFlag
from app.domains.admin.risk_rules import compute_risk_flags
from app.domains.auth.models import User, UserRole
from app.domains.network.models import Connection, Conversation, Message
from app.domains.social.models import Post


async def _person(db: AsyncSession, role=UserRole.ENGINEER, age_days: int = 60) -> User:
    user = User(
        id=uuid.uuid4(),
        auth_subject=str(uuid.uuid4()),
        email=f"p-{uuid.uuid4().hex[:8]}@example.com",
        full_name="Pat Example",
        role=role,
        is_active=True,
        created_at=datetime.now(UTC) - timedelta(days=age_days),
    )
    db.add(user)
    await db.commit()
    return user


async def _flags(db: AsyncSession) -> list[RiskFlag]:
    return list((await db.scalars(select(RiskFlag).order_by(RiskFlag.rule))).all())


@pytest.mark.asyncio
async def test_normal_behaviour_raises_no_flag(db: AsyncSession):
    alice, bob = await _person(db), await _person(db)
    db.add(Connection(sender_id=alice.id, receiver_id=bob.id))
    conv = Conversation(participant_one_id=alice.id, participant_two_id=bob.id)
    db.add(conv)
    await db.flush()
    db.add(Message(conversation_id=conv.id, sender_id=alice.id, content="Hi, see https://example.com"))
    db.add(Post(author_id=alice.id, content="Shipped a new release today."))
    await db.commit()
    assert sum((await compute_risk_flags(db)).values()) == 0
    assert await _flags(db) == []


@pytest.mark.asyncio
async def test_each_rule_flags_with_a_reason_and_acts_on_nothing(db: AsyncSession, monkeypatch):
    monkeypatch.setattr(settings, "RISK_CONNECTIONS_PER_DAY", 3)
    monkeypatch.setattr(settings, "RISK_DM_CONVERSATIONS_PER_DAY", 3)
    spammer = await _person(db)
    others = [await _person(db) for _ in range(3)]
    for other in others:
        db.add(Connection(sender_id=spammer.id, receiver_id=other.id))
        conv = Conversation(participant_one_id=spammer.id, participant_two_id=other.id)
        db.add(conv)
        await db.flush()
        db.add(Message(conversation_id=conv.id, sender_id=spammer.id, content="hello"))
    newbie = await _person(db, age_days=1)
    for i in range(3):
        db.add(Post(author_id=newbie.id, content=f"Great deal {i} at https://spam.example"))
    scam = Post(author_id=others[0].id, content="Remote job! Pay the Training Fee first, then start.")
    db.add(scam)
    reported = Post(author_id=others[1].id, content="An ordinary post")
    db.add(reported)
    await db.flush()
    for reporter in (spammer, newbie, others[2]):
        db.add(ModerationReport(reporter_id=reporter.id, target_type="POST", target_id=str(reported.id), reason="spam spam"))
    await db.commit()

    counts = await compute_risk_flags(db)
    assert counts == {
        "burst_connections": 1,
        "burst_messages": 1,
        "many_reports": 1,
        "new_account_links": 1,
        "blocked_terms": 1,
    }
    flags = {f.rule: f for f in await _flags(db)}
    assert flags["burst_connections"].target_id == str(spammer.id)
    assert flags["burst_connections"].reason == "Sent 3 connection requests in 24 hours."
    assert flags["new_account_links"].target_id == str(newbie.id)
    assert flags["blocked_terms"].target_id == str(scam.id)
    assert "training fee" in flags["blocked_terms"].reason
    assert flags["many_reports"].reason == "Reported by 3 different members in 7 days."
    # Nothing was suspended or removed.
    await db.refresh(spammer)
    assert spammer.is_active
    assert await db.get(Post, scam.id) is not None

    # A second run adds no duplicates.
    assert sum((await compute_risk_flags(db)).values()) == 0


@pytest.mark.asyncio
async def test_staff_review_closes_a_flag_with_an_audit_row_and_dismissed_stays_quiet(
    client: AsyncClient, db: AsyncSession
):
    admin = await _person(db, role=UserRole.ADMIN)
    member = await _person(db)
    scam = Post(author_id=member.id, content="Send a gift card to get hired")
    db.add(scam)
    await db.commit()
    await compute_risk_flags(db)
    staff = {"Authorization": f"Bearer {token_for(admin)}"}
    member_h = {"Authorization": f"Bearer {token_for(member)}"}

    assert (await client.get("/api/v1/moderation/risk-flags", headers=member_h)).status_code == 403
    [flag] = (await client.get("/api/v1/moderation/risk-flags", headers=staff)).json()
    assert flag["target_label"] == "Send a gift card to get hired"
    assert flag["target_detail"] == "Pat Example"
    done = await client.patch(
        f"/api/v1/moderation/risk-flags/{flag['id']}", headers=staff, json={"status": "DISMISSED", "note": "test"}
    )
    assert done.status_code == 200, done.text
    assert done.json()["status"] == "DISMISSED"
    again = await client.patch(f"/api/v1/moderation/risk-flags/{flag['id']}", headers=staff, json={"status": "REVIEWED"})
    assert again.status_code == 409
    assert (await client.get("/api/v1/moderation/risk-flags", headers=staff)).json() == []
    decided = (await client.get("/api/v1/moderation/risk-flags?status=DECIDED", headers=staff)).json()
    assert [f["reviewed_by_name"] for f in decided] == ["Pat Example"]
    audit = await db.scalar(select(AuditEvent).where(AuditEvent.action == "admin.risk_flag.decision"))
    assert audit is not None
    # Dismissed: not raised again for the same post and rule.
    assert sum((await compute_risk_flags(db)).values()) == 0
