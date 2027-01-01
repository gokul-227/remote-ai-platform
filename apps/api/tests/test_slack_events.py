"""Slack event registry, staff policies (on/off, thresholds, audit) and the producers
added for incidents, AI failures, queue backlog, safety tickets, new staff devices and
growth milestones. Slack is faked with httpx.MockTransport."""

import ast
import json
import uuid
from datetime import UTC, datetime, timedelta
from pathlib import Path

import httpx
import pytest
from auth_support import token_for
from conftest import TestingSessionLocal
from httpx import AsyncClient
from sqlalchemy import select

from app.core.config import settings
from app.domains.admin import staff_devices
from app.domains.admin.models import AuditEvent
from app.domains.admin.slack_policy_models import SlackEventPolicy, StaffDevice
from app.domains.auth.models import User, UserRole
from app.services import slack, slack_events

APP = Path(__file__).resolve().parents[1] / "app"
UA_MAC = (
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_5) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36"
)
UA_WIN = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Gecko/20100101 Firefox/133.0"


@pytest.fixture(autouse=True)
def env(monkeypatch):
    monkeypatch.setattr(settings, "SLACK_BOT_TOKEN", "xoxb-test")
    for name, cid in {
        "SLACK_CHANNEL_SECURITY": "C_SEC",
        "SLACK_CHANNEL_ALERTS_CRITICAL": "C_CRIT",
        "SLACK_CHANNEL_ALERTS_ERRORS": "C_ERR",
        "SLACK_CHANNEL_SUPPORT": "C_SUP",
        "SLACK_CHANNEL_KPIS": "C_KPI",
        "SLACK_CHANNEL_PAYMENTS": "C_PAY",
    }.items():
        monkeypatch.setattr(settings, name, cid)
    slack.reset()
    staff_devices.reset()
    yield
    slack.reset()
    staff_devices.reset()


@pytest.fixture
def posts(monkeypatch):
    sent: list[dict] = []

    def handler(request: httpx.Request) -> httpx.Response:
        sent.append(json.loads(request.content))
        return httpx.Response(200, json={"ok": True})

    monkeypatch.setattr(slack, "_transport", httpx.MockTransport(handler))
    return sent


async def make_user(role=UserRole.ADMIN, created_at: datetime | None = None) -> User:
    async with TestingSessionLocal() as db:
        u = User(
            email=f"{uuid.uuid4().hex[:8]}@example.com",
            full_name="Someone",
            role=role,
            is_active=True,
            auth_subject=str(uuid.uuid4()),
        )
        if created_at is not None:
            u.created_at = created_at
        db.add(u)
        await db.commit()
        await db.refresh(u)
        return u


def headers(user: User, ua: str = UA_MAC) -> dict[str, str]:
    return {"Authorization": f"Bearer {token_for(user)}", "User-Agent": ua}


# ── registry ────────────────────────────────────────────────────────────────


def _calls():
    for path in APP.rglob("*.py"):
        if path.name in {"slack.py", "slack_events.py"} and path.parent.name == "services":
            continue
        tree = ast.parse(path.read_text())
        for node in ast.walk(tree):
            if (
                isinstance(node, ast.Call)
                and isinstance(node.func, ast.Attribute)
                and node.func.attr in {"post", "notify"}
                and isinstance(node.func.value, ast.Name)
                and node.func.value.id == "slack"
            ):
                yield path, node


def test_every_producer_names_a_registered_event():
    seen = 0
    for path, node in _calls():
        seen += 1
        kw = {k.arg: k.value for k in node.keywords}
        assert "event" in kw, f"{path}:{node.lineno} posts to Slack without event="
        value = kw["event"]
        names = (
            [value.value]
            if isinstance(value, ast.Constant)
            else [
                v.value
                for v in ast.walk(value)
                if isinstance(v, ast.Constant) and isinstance(v.value, str)
            ]
        )
        assert names, f"{path}:{node.lineno} event must be a literal"
        for name in names:
            assert name in slack_events.EVENTS, f"{path}:{node.lineno} unknown event {name}"
    assert seen >= 25


def test_registry_is_consistent():
    for name, spec in slack_events.EVENTS.items():
        assert spec.channel in slack.CHANNELS, name
        assert spec.severity in slack_events.SEVERITIES, name
        if spec.threshold_setting:
            assert isinstance(getattr(settings, spec.threshold_setting), int), name
    for route in slack.AUDIT_ROUTES.values():
        assert not route[2] or route[2] in slack_events.EVENTS
    assert slack.AUDIT_ROUTES["slack_event.update"][2] == ""  # never switchable


# ── policies ────────────────────────────────────────────────────────────────


@pytest.mark.asyncio
async def test_switched_off_event_is_not_sent_and_severity_comes_from_event(posts):
    assert await slack.post("critical", "down", event="health.degraded")
    assert posts[-1]["blocks"][0]["text"]["text"].startswith("*RAP · critical*")
    slack_events.set_policies({"health.degraded": (False, None)})
    assert not await slack.post("critical", "down again", event="health.degraded")
    slack.notify("critical", "down again", event="health.degraded")
    await slack.drain()
    assert len(posts) == 1
    assert await slack.post("critical", "resolved", event="incident.resolved")
    assert posts[-1]["blocks"][0]["text"]["text"].startswith("*RAP · info*")


@pytest.mark.asyncio
async def test_billing_events_quiet_while_billing_off(posts, monkeypatch):
    monkeypatch.setattr(settings, "BILLING_ENABLED", False)
    assert not await slack.post("payments", "paid", event="payment.event")
    assert not await slack.post("errors", "stripe down", event="payment.provider_failure")
    monkeypatch.setattr(settings, "BILLING_ENABLED", True)
    assert await slack.post("payments", "paid", event="payment.event")


def test_threshold_override_and_default(monkeypatch):
    monkeypatch.setattr(settings, "SLACK_AUTH_FAILURE_BURST", 30)
    assert slack_events.threshold("security.auth_failures") == 30
    slack_events.set_policies({"security.auth_failures": (None, 3)})
    assert slack_events.threshold("security.auth_failures") == 3
    assert slack_events.is_enabled("security.auth_failures")
    assert slack_events.threshold("incident.opened") is None


@pytest.mark.asyncio
async def test_auth_failure_burst_uses_staff_threshold(posts, monkeypatch):
    from app.domains.auth import dependencies

    monkeypatch.setattr(dependencies, "_auth_failures", [])
    slack_events.set_policies({"security.auth_failures": (None, 3)})
    for _ in range(3):
        dependencies.record_auth_failure("expired")
    await slack.drain()
    assert len(posts) == 1
    assert posts[0]["channel"] == "C_SEC"


@pytest.mark.asyncio
async def test_worker_refreshes_policies_through_loader(posts):
    async with TestingSessionLocal() as db:
        db.add(SlackEventPolicy(event="queue.dead_letter", enabled=False, reason="noisy week"))
        await db.commit()
    slack_events.set_loader(lambda: TestingSessionLocal)
    try:
        assert not await slack.post("critical", "dead", event="queue.dead_letter")
        assert slack_events.is_enabled("queue.dead_letter") is False
    finally:
        slack_events.set_loader(None)
    assert posts == []


# ── staff console ───────────────────────────────────────────────────────────


@pytest.mark.asyncio
async def test_console_lists_and_changes_policies_with_audit(client: AsyncClient, posts):
    admin = await make_user()
    res = await client.get("/api/v1/admin/slack-events", headers=headers(admin))
    assert res.status_code == 200
    body = res.json()
    names = {e["event"]: e for e in body["events"]}
    assert set(slack_events.EVENTS) <= set(names)
    assert names["deploy.workflow"]["external"] is True
    assert (
        names["security.auth_failures"]["threshold_effective"] == settings.SLACK_AUTH_FAILURE_BURST
    )
    assert names["security.auth_failures"]["channel_configured"] is True

    res = await client.put(
        "/api/v1/admin/slack-events/imports.discovery",
        json={"enabled": False, "reason": "too chatty"},
        headers=headers(admin),
    )
    assert res.status_code == 200
    assert res.json()["effective_enabled"] is False
    assert not slack_events.is_enabled("imports.discovery")

    res = await client.put(
        "/api/v1/admin/slack-events/queue.backlog",
        json={"threshold": 10, "reason": "small queue"},
        headers=headers(admin),
    )
    assert res.json()["threshold_effective"] == 10

    async with TestingSessionLocal() as db:
        rows = (
            (await db.execute(select(AuditEvent).where(AuditEvent.action == "slack_event.update")))
            .scalars()
            .all()
        )
    assert {r.resource_id for r in rows} == {"imports.discovery", "queue.backlog"}
    assert all(r.payload["reason"] for r in rows)
    await slack.drain()
    announced = [p for p in posts if "notification policy changed" in p["text"]]
    assert len(announced) == 2
    assert all(p["channel"] == "C_SEC" for p in announced)

    res = await client.put(
        "/api/v1/admin/slack-events/imports.discovery",
        json={"enabled": None, "reason": "back to default"},
        headers=headers(admin),
    )
    assert res.json()["enabled_override"] is None
    assert slack_events.is_enabled("imports.discovery")
    async with TestingSessionLocal() as db:
        assert await db.get(SlackEventPolicy, "imports.discovery") is None


@pytest.mark.asyncio
@pytest.mark.parametrize(
    ("event", "body", "code"),
    [
        ("nope", {"enabled": False, "reason": "xyz"}, 404),
        ("deploy.workflow", {"enabled": False, "reason": "xyz"}, 404),
        ("incident.opened", {"threshold": 5, "reason": "xyz"}, 422),
        ("incident.opened", {"enabled": False, "reason": ""}, 422),
        ("queue.backlog", {"threshold": 0, "reason": "xyz"}, 422),
    ],
)
async def test_console_validation(client: AsyncClient, posts, event, body, code):
    admin = await make_user()
    res = await client.put(f"/api/v1/admin/slack-events/{event}", json=body, headers=headers(admin))
    assert res.status_code == code


@pytest.mark.asyncio
async def test_console_requires_ops_or_super_admin(client: AsyncClient, posts, auth_headers):
    from app.domains.admin.staff import StaffRole

    support = await make_user()
    async with TestingSessionLocal() as db:
        db.add(StaffRole(user_id=support.id, role="support"))
        await db.commit()
    res = await client.put(
        "/api/v1/admin/slack-events/incident.opened",
        json={"enabled": False, "reason": "quiet"},
        headers=headers(support),
    )
    assert res.status_code == 403
    assert (await client.get("/api/v1/admin/slack-events", headers=auth_headers)).status_code == 403
    assert slack_events.is_enabled("incident.opened")


# ── producers ───────────────────────────────────────────────────────────────


@pytest.mark.asyncio
async def test_staff_new_device_announced_once_without_ip(client: AsyncClient, posts):
    admin = await make_user()
    assert (
        await client.get("/api/v1/admin/slack-events", headers=headers(admin))
    ).status_code == 200
    await slack.drain()
    assert not [p for p in posts if "new device" in p["text"]]  # first device: recorded quietly
    # A browser update is the same device.
    newer = UA_MAC.replace("131.0.0.0", "132.0.1.2")
    await client.get("/api/v1/admin/slack-events", headers=headers(admin, newer))
    staff_devices.reset()  # another process: decided by the table, not the cache
    await client.get("/api/v1/admin/slack-events", headers=headers(admin, newer))
    await client.get("/api/v1/admin/slack-events", headers=headers(admin, UA_WIN))
    await client.get("/api/v1/admin/slack-events", headers=headers(admin, UA_WIN))
    await slack.drain()
    alerts = [p for p in posts if "new device" in p["text"]]
    assert len(alerts) == 1
    assert alerts[0]["channel"] == "C_SEC"
    assert "Firefox on Windows" in alerts[0]["text"]
    assert "testclient" not in alerts[0]["text"]
    assert "127.0.0.1" not in alerts[0]["text"]
    async with TestingSessionLocal() as db:
        rows = (
            (await db.execute(select(StaffDevice).where(StaffDevice.user_id == admin.id)))
            .scalars()
            .all()
        )
    assert len(rows) == 2
    assert all(len(r.fingerprint) == 64 for r in rows)


@pytest.mark.asyncio
async def test_safety_ticket_alerts_support_with_ids_only(client: AsyncClient, posts, auth_headers):
    res = await client.post(
        "/api/v1/support/tickets",
        json={"subject": "Someone threatened me", "category": "SAFETY", "body": "private details"},
        headers=auth_headers,
    )
    assert res.status_code == 201, res.text
    ticket = res.json()["ticket"]["id"]
    await client.post(
        "/api/v1/support/tickets",
        json={"subject": "Login help", "category": "ACCOUNT", "body": "cannot sign in"},
        headers=auth_headers,
    )
    await slack.drain()
    alerts = [p for p in posts if p["channel"] == "C_SUP"]
    assert len(alerts) == 1
    assert ticket in alerts[0]["text"]
    assert "threatened" not in alerts[0]["text"]
    assert "private" not in alerts[0]["text"]


@pytest.mark.asyncio
async def test_ai_provider_exhaustion_burst(posts, monkeypatch):
    from app.agents import llm_client

    monkeypatch.setattr(llm_client, "_exhausted", [])
    slack_events.set_policies({"ai.provider_failure": (None, 2)})
    llm_client.note_provider_exhausted(["groq/llama", "gemini/flash"])
    await slack.drain()
    assert posts == []
    llm_client.note_provider_exhausted(["groq/llama", "gemini/flash"])
    llm_client.note_provider_exhausted(["groq/llama", "gemini/flash"])
    await slack.drain()
    assert len(posts) == 1  # deduplicated inside the window
    assert posts[0]["channel"] == "C_ERR"
    assert "groq/llama" in posts[0]["text"]


@pytest.mark.asyncio
async def test_queue_backlog(posts, monkeypatch):
    from app.domains.tasks.models import TaskRun
    from app.worker import ops

    old = datetime.now(UTC) - timedelta(hours=2)
    async with TestingSessionLocal() as db:
        for i in range(3):
            db.add(
                TaskRun(
                    task_name="jobs.import_source",
                    idempotency_key=f"backlog-{i}",
                    args={},
                    status="QUEUED",
                    created_at=old,
                )
            )
        db.add(
            TaskRun(
                task_name="jobs.import_source", idempotency_key="fresh", args={}, status="QUEUED"
            )
        )
        await db.commit()
    monkeypatch.setattr(settings, "SLACK_QUEUE_BACKLOG", 4)
    async with TestingSessionLocal() as db:
        assert await ops.queue_backlog(db) == 3
    assert posts == []
    slack_events.set_policies({"queue.backlog": (None, 3)})
    async with TestingSessionLocal() as db:
        assert await ops.queue_backlog(db) == 3
    assert len(posts) == 1
    assert posts[0]["channel"] == "C_ERR"
    slack.reset()
    slack_events.set_policies({"queue.backlog": (False, 1)})
    async with TestingSessionLocal() as db:
        await ops.queue_backlog(db)
    assert len(posts) == 1


@pytest.mark.asyncio
async def test_member_milestone_in_daily_digest(posts, monkeypatch):
    from app.worker import ops

    slack_events.set_policies({"growth.milestone": (None, 3)})
    for _ in range(2):
        await make_user(UserRole.ENGINEER, created_at=datetime.now(UTC) - timedelta(days=3))
    await make_user(UserRole.ENGINEER)
    async with TestingSessionLocal() as db:
        out = await ops.daily_kpi_digest(db)
    assert out["users"] == 3
    milestone = [p for p in posts if "members reached" in p["text"]]
    assert len(milestone) == 1
    assert ":tada: 3 members reached" in milestone[0]["text"]
    # Zero counts are reported as zero, not left out.
    daily = [p for p in posts if "Daily KPIs" in p["text"]][0]["text"]
    assert "*support tickets (24 h)*: 0" in daily
    assert "*feedback (24 h)*: 0" in daily
    assert "*enterprise inquiries (24 h)*: 0" in daily
    # No new milestone the next day (in another process: no in-memory dedup).
    slack.reset()
    slack_events.set_policies({"growth.milestone": (None, 3)})
    posts.clear()
    tomorrow = datetime.now(UTC) + timedelta(days=1, minutes=5)
    monkeypatch.setattr(ops, "_now", lambda: tomorrow)
    async with TestingSessionLocal() as db:
        await ops.daily_kpi_digest(db)
    assert not [p for p in posts if "members reached" in p["text"]]


@pytest.mark.asyncio
async def test_inquiry_and_feedback_counts(client: AsyncClient, posts, auth_headers):
    from app.worker import ops

    for subject in ("Enterprise inquiry", "Feedback"):
        res = await client.post(
            "/api/v1/support/tickets",
            json={"subject": subject, "category": "OTHER", "body": "confidential details"},
            headers=auth_headers,
        )
        assert res.status_code == 201
    await slack.drain()
    alerts = [p for p in posts if p["channel"] == "C_SUP"]
    assert len(alerts) == 1
    assert "confidential" not in str(alerts)
    async with TestingSessionLocal() as db:
        await ops.daily_kpi_digest(db)
    daily = next(p["text"] for p in posts if "Daily KPIs" in p["text"])
    assert "*feedback (24 h)*: 1" in daily
    assert "*enterprise inquiries (24 h)*: 1" in daily
