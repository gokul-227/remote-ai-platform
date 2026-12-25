"""Monetize v2 (owner decisions, Nov 2026). Stripe and LiteLLM are always mocked.

- AI is paid: AI_FREE_CALLS_PER_WEEK free calls per rolling week, then 402 with
  an upgrade link; the assistant and AI tools work end to end through LiteLLM.
- Job applications: 30 free per rolling week, then Premium or an Apply pack.
- Payments end to end: checkout for every product, idempotent fulfilment,
  entitlements, refunds and the portal.
"""

import uuid
from types import SimpleNamespace
from typing import Any

import pytest
import test_billing_phase1 as phase1
from conftest import TestingSessionLocal
from httpx import AsyncClient
from sqlalchemy import select
from test_billing_phase1 import checkout, complete, hdr, make_job, make_user, seed_catalog, send

from app.core.config import settings
from app.domains.auth.models import UserRole
from app.domains.billing import grants
from app.domains.billing.catalog import CATALOG
from app.domains.billing.models import Purchase

# Shared Stripe fixtures from the Phase 1 suite.
billing_on = phase1.billing_on
fake_stripe = phase1.fake_stripe

# ── AI end to end (LiteLLM mocked) ───────────────────────────────────────────


def _completion(content: str, tokens: int = 120) -> Any:
    return SimpleNamespace(
        model="groq/openai/gpt-oss-20b",
        usage=SimpleNamespace(prompt_tokens=tokens // 2, completion_tokens=tokens // 2, total_tokens=tokens),
        choices=[SimpleNamespace(message=SimpleNamespace(content=content))],
    )


@pytest.fixture
def litellm_mock(monkeypatch: pytest.MonkeyPatch) -> dict[str, Any]:
    import litellm

    monkeypatch.setattr(settings, "AI_PROVIDER", "auto")
    monkeypatch.setattr(settings, "AI_API_KEY", None)
    monkeypatch.setattr(settings, "AI_FREE_TIER_CHAIN", "groq/openai/gpt-oss-120b,groq/openai/gpt-oss-20b")
    monkeypatch.setattr(settings, "GROQ_API_KEY", "test-key")
    monkeypatch.setattr(settings, "AI_FREE_CALLS_PER_WEEK", 1)
    monkeypatch.setattr(settings, "AI_GLOBAL_DAILY_TOKENS", 10**9)
    state: dict[str, Any] = {"content": '{"reply": "Hello", "tool": null}', "fail": False, "models": []}

    async def fake(**kwargs: Any) -> Any:
        state["models"].append(kwargs["model"])
        if state["fail"]:
            raise RuntimeError("RateLimitError: provider over quota")
        return _completion(state["content"])

    monkeypatch.setattr(litellm, "acompletion", fake)
    monkeypatch.setattr(litellm, "completion_cost", lambda completion_response: 0)
    return state


async def _member(client: AsyncClient, role: str = "ENGINEER") -> dict[str, str]:
    reg = await client.post(
        "/api/v1/auth/register",
        json={"email": f"m_{uuid.uuid4().hex[:8]}@example.com", "password": "SecurePass123!",
              "full_name": "Ada Lovelace", "role": role},
    )
    h = {"Authorization": f"Bearer {reg.json()['access_token']}"}
    await client.post("/api/v1/engineers/me", headers=h, json={"headline": "Writer", "skills": ["Python"]})
    return h


@pytest.mark.asyncio
async def test_assistant_end_to_end_then_upgrade_prompt(client: AsyncClient, litellm_mock):
    h = await _member(client)
    first = await client.post("/api/v1/assistant/chat", headers=h, json={"message": "hi"})
    assert first.status_code == 200, first.text
    assert first.json()["reply"] == "Hello"
    assert litellm_mock["models"] == ["groq/openai/gpt-oss-120b"]
    second = await client.post("/api/v1/assistant/chat", headers=h, json={"message": "again"})
    assert second.status_code == 402
    body = second.json()
    assert body["upgrade_url"] == "/pricing?feature=ai"
    assert "Upgrade" not in body["detail"]
    assert "last 7 days" in body["detail"]
    assert len(litellm_mock["models"]) == 1  # no provider call once the allowance is used


@pytest.mark.asyncio
async def test_ai_tools_fall_back_and_fail_gracefully(client: AsyncClient, litellm_mock, monkeypatch):
    monkeypatch.setattr(settings, "AI_FREE_CALLS_PER_WEEK", 5)
    h = await _member(client)
    litellm_mock["content"] = '{"summary": "Sharper headline", "skills": ["Python"]}'
    ok = await client.post("/api/v1/engineers/me/ai-enhance", headers=h)
    assert ok.status_code == 200, ok.text

    litellm_mock["fail"] = True
    for path, body in (("/api/v1/assistant/chat", {"message": "hi"}), ("/api/v1/engineers/me/ai-enhance", None)):
        resp = await client.post(path, headers=h, json=body)
        assert resp.status_code == 503
        assert "provider over quota" not in resp.text  # provider errors never reach members
    # Both chain models were tried for each failed call; failures did not use calls.
    usage = (await client.get("/api/v1/auth/me/ai-usage", headers=h)).json()
    assert usage["calls_used_this_week"] == 1
    assert usage["calls_remaining_this_week"] == 4


@pytest.mark.asyncio
async def test_job_enrichment_on_posting_is_platform_paid(client: AsyncClient, litellm_mock):
    from app.services.ai.models import AIUsageLog

    litellm_mock["content"] = '{"summary": "A job", "skills": ["Go"]}'
    h = await _member(client, "COMPANY")
    await client.post("/api/v1/companies/me", headers=h, json={"name": "Co"})
    for i in range(2):
        resp = await client.post(
            "/api/v1/jobs", headers=h,
            json={"title": f"Go dev {i}", "description": "Write Go services for our platform.", "is_remote": True},
        )
        assert resp.status_code in (200, 201), resp.text
    async with TestingSessionLocal() as db:
        sources = (await db.scalars(select(AIUsageLog.billing_source))).all()
    assert sources
    assert set(sources) == {"platform"}
    assert (await client.post("/api/v1/assistant/chat", headers=h, json={"message": "hi"})).status_code == 200


# ── job applications: 30 free per rolling week ──────────────────────────────


async def _apply(client: AsyncClient, member, job: uuid.UUID):
    return await client.post(f"/api/v1/applications/jobs/{job}", headers=hdr(member), json={})


@pytest.mark.asyncio
async def test_applications_beyond_the_weekly_free_need_premium_or_a_pack(client, billing_on, monkeypatch):
    monkeypatch.setattr(settings, "BILLING_FREE_APPLICATIONS_WEEKLY", 2)
    employer, member = await make_user(UserRole.COMPANY), await make_user()
    jobs = [await make_job(employer) for _ in range(5)]
    freelance = await make_job(employer, job_type="freelance")

    for job in jobs[:2]:
        assert (await _apply(client, member, job)).status_code == 201
    allowance = (await client.get("/api/v1/applications/me/allowance", headers=hdr(member))).json()
    assert allowance["used_this_week"] == 2
    assert allowance["free_remaining"] == 0
    assert allowance["remaining"] == 0
    assert allowance["upgrade_url"] == "/pricing?feature=applications"

    blocked = await _apply(client, member, jobs[2])
    assert blocked.status_code == 402
    body = blocked.json()
    assert body["code"] == "APPLICATION_LIMIT"
    assert body["upgrade_url"] == "/pricing?feature=applications"
    assert "Upgrade" not in body["detail"]
    assert "last 7 days" in body["detail"]

    # Freelance proposals use proposal credits, not the application allowance.
    assert (await _apply(client, member, freelance)).status_code == 201

    async with TestingSessionLocal() as db:
        await grants.grant(db, user_id=member.id, key="application_credits", quantity=1,
                           source="purchase", source_ref="apply_pk")
        await db.commit()
    assert (await client.get("/api/v1/applications/me/allowance", headers=hdr(member))).json()["remaining"] == 1
    assert (await _apply(client, member, jobs[2])).status_code == 201
    assert (await _apply(client, member, jobs[3])).status_code == 402

    async with TestingSessionLocal() as db:
        await grants.grant(db, user_id=member.id, key="premium_badge", quantity=1,
                           source="subscription", source_ref="sub_prem")
        await db.commit()
    assert (await _apply(client, member, jobs[3])).status_code == 201
    status = (await client.get("/api/v1/applications/me/allowance", headers=hdr(member))).json()
    assert status["unlimited"] is True
    assert status["remaining"] is None


@pytest.mark.asyncio
async def test_application_limit_is_off_while_billing_is_off(client, monkeypatch):
    monkeypatch.setattr(settings, "BILLING_ENABLED", False)
    monkeypatch.setattr(settings, "BILLING_FREE_APPLICATIONS_WEEKLY", 1)
    employer, member = await make_user(UserRole.COMPANY), await make_user()
    for _ in range(3):
        assert (await _apply(client, member, await make_job(employer))).status_code == 201
    status = (await client.get("/api/v1/applications/me/allowance", headers=hdr(member))).json()
    assert status["enforced"] is False
    assert status["remaining"] is None


# ── payments end to end (Stripe mocked) ─────────────────────────────────────

ENABLED = [item for item in CATALOG if item.get("enabled", True)]


@pytest.mark.asyncio
@pytest.mark.parametrize("item", ENABLED, ids=[i["slug"] for i in ENABLED])
async def test_checkout_session_for_every_product(client, billing_on, fake_stripe, item):
    from app.domains.engineers.models import EngineerProfile

    await seed_catalog()
    buyer = await make_user(UserRole.COMPANY)
    subject = None
    if item["target"] == "job":
        subject = str(await make_job(buyer))
    elif item["target"] == "profile":
        async with TestingSessionLocal() as db:
            db.add(EngineerProfile(user_id=buyer.id, headline="Writer"))
            await db.commit()
    purchase = await checkout(client, buyer, item["slug"], subject)
    params = fake_stripe.named("checkout")[-1]
    assert params["mode"] == item["mode"]
    assert params["line_items"][0]["price"] == f"price_{item['slug']}"
    assert params["metadata"]["purchase_id"] == str(purchase.id)
    assert purchase.status == "pending"


@pytest.mark.asyncio
async def test_apply_pack_is_fulfilled_once_and_refund_revokes_it(client, billing_on, fake_stripe):
    await seed_catalog()
    member = await make_user()
    purchase = await checkout(client, member, "apply_pack_20")
    obj = {
        "id": purchase.stripe_checkout_session_id, "payment_status": "paid", "amount_total": 499,
        "payment_intent": "pi_apply", "customer": "cus_x", "metadata": {"purchase_id": str(purchase.id)},
    }
    assert (await send(client, "checkout.session.completed", obj, "evt_apply")).status_code == 200
    assert (await send(client, "checkout.session.completed", obj, "evt_apply")).json()["duplicate"] is True
    await send(client, "checkout.session.completed", obj)  # replay with a new event id
    async with TestingSessionLocal() as db:
        assert await grants.balance(db, member.id, "application_credits") == 20
        assert (await db.get(Purchase, purchase.id)).fulfilment_status == "done"
    me = (await client.get("/api/v1/billing/me", headers=hdr(member))).json()
    assert me["balances"]["application_credits"] == 20

    await send(client, "charge.refunded",
               {"payment_intent": "pi_apply", "amount": 499, "amount_refunded": 499, "refunded": True})
    async with TestingSessionLocal() as db:
        assert (await db.get(Purchase, purchase.id)).status == "refunded"
        assert await grants.balance(db, member.id, "application_credits") == 0


@pytest.mark.asyncio
async def test_premium_subscription_unlocks_unlimited_applications_and_5x_ai(client, billing_on, fake_stripe, monkeypatch):
    from app.services.ai import metering

    monkeypatch.setattr(settings, "BILLING_FREE_APPLICATIONS_WEEKLY", 0)
    await seed_catalog()
    member = await make_user()
    purchase = await checkout(client, member, "premium_monthly")
    await complete(client, purchase, subscription="sub_prem_v2", amount_total=900)
    async with TestingSessionLocal() as db:
        assert await grants.has_entitlement(db, member.id, "unlimited_applications")
        actor = metering.AIActor(user_id=member.id, db=db)
        assert await metering.weekly_call_allowance(actor) == 5 * settings.AI_FREE_CALLS_PER_WEEK
    employer = await make_user(UserRole.COMPANY)
    assert (await _apply(client, member, await make_job(employer))).status_code == 201
    portal = await client.post("/api/v1/billing/portal", headers=hdr(member))
    assert portal.status_code == 200
    assert portal.json()["url"].startswith("https://billing.stripe.com/")


def test_apply_pack_is_in_the_catalog():
    by = {c["slug"]: c for c in CATALOG}
    assert by["apply_pack_20"]["price_cents"] == 499
    assert by["apply_pack_20"]["grants"] == {"application_credits": 20}
    assert by["premium_monthly"]["grants"]["unlimited_applications"] is True


# ── production smoke script: read-only ──────────────────────────────────────


def _install_read_only_stripe(monkeypatch, *, drop: str | None = None, webhook_status: str = "enabled",
                              events: list[str] | None = None) -> list[str]:
    import stripe

    from app.scripts import billing_smoke
    from app.scripts.stripe_sync import WEBHOOK_EVENTS

    calls: list[str] = []

    def forbidden(*args: Any, **kwargs: Any) -> Any:
        raise AssertionError("billing_smoke must never write to Stripe")

    for cls, names in (
        (stripe.Product, ("create", "modify")), (stripe.Price, ("create", "modify")),
        (stripe.WebhookEndpoint, ("create", "modify")), (stripe.Refund, ("create",)),
        (stripe.Customer, ("create",)), (stripe.checkout.Session, ("create",)),
        (stripe.PaymentIntent, ("create",)),
    ):
        for name in names:
            monkeypatch.setattr(cls, name, forbidden)

    specs = billing_smoke._specs_from_catalog()

    def prices(**kwargs: Any) -> dict:
        calls.append("price.list")
        assert len(kwargs["lookup_keys"]) <= 10
        out = []
        for s in specs:
            lookup = f"rap_{s.slug}"
            if lookup in kwargs["lookup_keys"] and s.slug != drop:
                out.append({"id": f"price_{s.slug}", "lookup_key": lookup, "unit_amount": s.price_cents,
                            "currency": s.currency, "recurring": {"interval": s.interval} if s.interval else None})
        return {"data": out}

    def products(**kwargs: Any) -> dict:
        calls.append("product.list")
        return {"data": [{"id": f"rap_{s.slug}", "active": True} for s in specs]}

    def webhooks(**kwargs: Any) -> dict:
        calls.append("webhook.list")
        return {"data": [{"id": "we_1", "url": billing_smoke.DEFAULT_WEBHOOK_URL, "status": webhook_status,
                          "enabled_events": events if events is not None else WEBHOOK_EVENTS}]}

    monkeypatch.setattr(stripe.Product, "list", products)
    monkeypatch.setattr(stripe.Price, "list", prices)
    monkeypatch.setattr(stripe.WebhookEndpoint, "list", webhooks)
    return calls


def test_billing_smoke_passes_read_only_with_a_live_key(monkeypatch, capsys):
    from app.scripts import billing_smoke

    monkeypatch.setattr(settings, "STRIPE_SECRET_KEY", "rk_live_readonly")
    calls = _install_read_only_stripe(monkeypatch)
    assert billing_smoke.main(["--from-catalog"]) == 0
    out = capsys.readouterr().out
    assert "LIVE" in out
    assert "rk_live_readonly" not in out
    assert out.strip().endswith("OK")
    assert set(calls) == {"product.list", "price.list", "webhook.list"}


def test_billing_smoke_reports_missing_prices_and_webhook_problems(monkeypatch, capsys):
    from app.scripts import billing_smoke

    monkeypatch.setattr(settings, "STRIPE_SECRET_KEY", "sk_test_x")
    _install_read_only_stripe(monkeypatch, drop="launch_ultra_monthly", webhook_status="disabled",
                              events=["checkout.session.completed"])
    assert billing_smoke.main(["--from-catalog"]) == 1
    out = capsys.readouterr().out
    assert "rap_launch_ultra_monthly has no active price" in out
    assert "is disabled" in out
    assert "charge.refunded" in out


@pytest.mark.asyncio
async def test_billing_smoke_reads_plans_from_the_database(billing_on):
    from app.scripts import billing_smoke

    await seed_catalog(sell_retired=False)
    specs = await billing_smoke._specs_from_db()
    assert {s.slug for s in specs} == {i["slug"] for i in ENABLED}


def test_billing_smoke_needs_a_key(monkeypatch):
    from app.scripts import billing_smoke

    monkeypatch.setattr(settings, "STRIPE_SECRET_KEY", "")
    assert billing_smoke.main(["--from-catalog"]) == 2


# ── sign-up with Google, Microsoft and GitHub ───────────────────────────────


@pytest.mark.parametrize(
    ("raw", "expected"),
    [
        ("google", ["google"]),
        ("google,microsoft,github", ["google", "github", "microsoft"]),
        (" Google , MICROSOFT ,github,unknown", ["google", "github", "microsoft"]),
        ("", []),
    ],
)
def test_oauth_providers_setting(monkeypatch, raw, expected):
    from app.domains.auth import workos_client

    monkeypatch.setattr(settings, "WORKOS_OAUTH_PROVIDERS", raw)
    assert workos_client.enabled_providers() == expected


@pytest.mark.parametrize(("app_name", "workos_name"), [("google", "GoogleOAuth"), ("microsoft", "MicrosoftOAuth"), ("github", "GitHubOAuth")])
def test_authorization_url_uses_the_workos_provider(monkeypatch, app_name, workos_name):
    from urllib.parse import parse_qs, urlparse

    from app.domains.auth import workos_client

    monkeypatch.setattr(settings, "WORKOS_CLIENT_ID", "client_test")
    url = workos_client.authorization_url(app_name, "https://app.example/auth/callback", "s" * 20)
    assert parse_qs(urlparse(url).query)["provider"] == [workos_name]


@pytest.mark.asyncio
async def test_resume_uses_platform_tokens_and_leaves_assistant_call(client, litellm_mock, monkeypatch):
    from app.agents.llm_client import AIQuotaExceededError
    from app.agents.resume_parser import ResumeParserAgent
    from app.domains.auth.models import User
    from app.services.ai.metering import calls_used_this_week, set_ai_actor
    from app.services.ai.models import AIUsageLog

    headers = await _member(client)
    async with TestingSessionLocal() as db:
        member = (await db.scalars(select(User))).first()
        set_ai_actor(member.id, db)
        parser = ResumeParserAgent()
        await parser.parse_resume_text("Professional history")
        usage = await db.scalar(select(AIUsageLog).where(AIUsageLog.prompt_key == "resume_parser"))
        assert usage.billing_source == "platform"
        assert usage.total_tokens == 120
        assert await calls_used_this_week(db, member.id) == 0
        with monkeypatch.context() as patch:
            patch.setattr(settings, "AI_GLOBAL_DAILY_TOKENS", 1)
            with pytest.raises(AIQuotaExceededError):
                await parser.parse_resume_text("Professional history")
    assert (await client.post("/api/v1/assistant/chat", headers=headers, json={"message": "hi"})).status_code == 200
