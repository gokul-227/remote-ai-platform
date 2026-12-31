"""RAP-F-060: the Stripe test-mode rehearsal script. Stripe is faked here; the webhook, the billing
handlers and the database are the real ones."""

import time
import uuid
from typing import Any

import pytest
import stripe
from conftest import TestingSessionLocal
from httpx import AsyncClient

from app.core.config import settings
from app.domains.billing.models import Plan
from app.scripts import billing_rehearsal as rh

PLUS = {"ai_allowance_multiplier": 2, "unlimited_applications": True, "premium_badge": True}
PRO = {"ai_allowance_multiplier": 4, "unlimited_applications": True, "profile_insights": True}


class FakeStripeTestMode:
    """Stripe's test mode in memory: every change records the event Stripe would send."""

    def __init__(self) -> None:
        self.events: list[dict[str, Any]] = []
        self.deleted: list[str] = []
        self.sub: dict[str, Any] = {}
        api = self

        def emit(kind: str, obj: dict[str, Any]) -> None:
            api.events.append(
                {"id": f"evt_{uuid.uuid4().hex}", "object": "event", "type": kind,
                 "created": int(time.time()), "data": {"object": dict(obj)}}
            )

        self.emit = emit

        class Event:
            @staticmethod
            def list(**kw: Any) -> dict[str, Any]:
                return {"data": [e for e in api.events if e["type"] == kw["type"]]}

        class PaymentMethod:
            @staticmethod
            def attach(pm: str, **kw: Any) -> dict[str, Any]:
                return {"id": "pm_1", "customer": kw["customer"]}

        class Subscription:
            @staticmethod
            def create(**kw: Any) -> dict[str, Any]:
                api.sub = {
                    "id": "sub_test_1", "customer": kw["customer"], "status": "active",
                    "metadata": kw["metadata"], "cancel_at_period_end": False,
                    "current_period_end": int(time.time()) + 30 * 86400,
                    "items": {"data": [{"id": "si_1", "quantity": 1, "price": {"id": kw["items"][0]["price"]}}]},
                }
                emit("customer.subscription.created", api.sub)
                emit("invoice.paid", {"id": "in_1", "customer": kw["customer"], "subscription": "sub_test_1",
                                      "amount_paid": 299, "currency": "eur", "lines": {"data": []}})
                return api.sub

            @staticmethod
            def retrieve(sub_id: str, **kw: Any) -> dict[str, Any]:
                return api.sub

            @staticmethod
            def modify(sub_id: str, **kw: Any) -> dict[str, Any]:
                api.sub = {**api.sub, "items": {"data": [{"id": "si_1", "quantity": 1,
                                                           "price": {"id": kw["items"][0]["price"]}}]}}
                emit("customer.subscription.updated", api.sub)
                return api.sub

            @staticmethod
            def cancel(sub_id: str, **kw: Any) -> dict[str, Any]:
                api.sub = {**api.sub, "status": "canceled"}
                emit("customer.subscription.deleted", api.sub)
                return api.sub

        class Charge:
            @staticmethod
            def list(**kw: Any) -> dict[str, Any]:
                return {"data": [{"id": "ch_1", "customer": kw["customer"]}]}

        class Refund:
            @staticmethod
            def create(**kw: Any) -> dict[str, Any]:
                emit("charge.refunded", {"id": kw["charge"], "customer": api.sub["customer"], "refunded": True,
                                         "amount": 299, "amount_refunded": 299, "payment_intent": "pi_1"})
                return {"id": "re_1"}

        class Customer:
            @staticmethod
            def delete(cus: str, **kw: Any) -> None:
                api.deleted.append(cus)

        self.Event, self.PaymentMethod, self.Subscription = Event, PaymentMethod, Subscription
        self.Charge, self.Refund, self.Customer = Charge, Refund, Customer


@pytest.fixture
def test_mode(monkeypatch: pytest.MonkeyPatch) -> FakeStripeTestMode:
    monkeypatch.setattr(settings, "STRIPE_SECRET_KEY", "sk_test_rehearsal")
    monkeypatch.setattr(settings, "STRIPE_WEBHOOK_SECRET", "whsec_rehearsal")
    monkeypatch.setattr(settings, "BILLING_ENABLED", True)
    monkeypatch.setattr(settings, "HIRING_PAYWALL_ENABLED", False)
    monkeypatch.setattr(settings, "APP_ENV", "development")
    # The checkout endpoint's own Stripe calls (stripe_gateway).
    monkeypatch.setattr(stripe.Customer, "create", lambda **k: {"id": "cus_test_rehearsal"})
    monkeypatch.setattr(
        stripe.checkout.Session, "create", lambda **k: {"id": "cs_test_1", "url": "https://checkout.stripe.com/c/pay/x"}
    )
    return FakeStripeTestMode()


async def _plans() -> None:
    async with TestingSessionLocal() as db:
        for slug, price, grants in (("launch_plus_monthly", 299, PLUS), ("launch_pro_monthly", 699, PRO)):
            db.add(Plan(name=slug, slug=slug, price_cents=price, billing_interval="month", entitlements=grants,
                        is_active=True, audience="member", mode="subscription", currency="eur",
                        sort_order=1, stripe_price_id=f"price_{slug}"))
        await db.commit()


def _rehearsal(api: Any, client: AsyncClient) -> rh.Rehearsal:
    async def deliver(body: bytes, signature: str) -> tuple[int, dict[str, Any]]:
        resp = await client.post(
            rh.WEBHOOK_PATH, content=body, headers={"stripe-signature": signature, "content-type": "application/json"}
        )
        return resp.status_code, resp.json()

    async def no_wait(_: float) -> None:
        return None

    return rh.Rehearsal(api, TestingSessionLocal, deliver, plan="launch_plus_monthly",
                        change_to="launch_pro_monthly", sleep=no_wait)


@pytest.mark.asyncio
async def test_every_step_passes_and_the_report_lists_them(client: AsyncClient, test_mode, tmp_path):
    await _plans()
    report = await _rehearsal(test_mode, client).run()
    assert [s.name for s in report.steps] == [
        "checkout", "payment", "webhook", "entitlement", "change", "cancel", "refund", "replay"
    ], report.steps
    assert report.ok, [s for s in report.steps if not s.ok]
    assert test_mode.deleted == ["cus_test_rehearsal"]  # the test customer is cleaned up
    text = report.markdown()
    assert "result: **PASS**" in text
    assert "| cancel | PASS |" in text


@pytest.mark.asyncio
async def test_a_broken_step_fails_the_report(client: AsyncClient, test_mode):
    await _plans()

    def no_events(**kw: Any) -> dict[str, Any]:
        return {"data": []}

    test_mode.Event.list = staticmethod(no_events)
    report = await _rehearsal(test_mode, client).run()
    assert not report.ok
    assert report.steps[-1].name == "payment"


@pytest.mark.parametrize(
    ("key", "env", "why"),
    [
        ("sk_live_abc", "development", "live"),
        ("rk_live_abc", "development", "live"),
        ("pk_test_abc", "development", "test key"),
        ("sk_test_abc", "production", "production"),
    ],
)
def test_refuses_live_keys_and_production(monkeypatch, key, env, why):
    monkeypatch.setattr(settings, "STRIPE_SECRET_KEY", key)
    monkeypatch.setattr(settings, "APP_ENV", env)
    with pytest.raises(rh.RefusedError, match=why):
        rh.test_key()
    assert rh.main(["--report", "/nonexistent/never-written.md"]) == 2


@pytest.mark.asyncio
async def test_unsynced_plans_are_refused(client: AsyncClient, test_mode):
    with pytest.raises(rh.RefusedError, match="stripe_sync"):
        await _rehearsal(test_mode, client).run()


def test_signature_matches_stripe_verification():
    body = b'{"id": "evt_1", "object": "event", "type": "ping", "data": {"object": {}}}'
    event = stripe.Webhook.construct_event(body, rh.sign(body, "whsec_x"), "whsec_x")
    assert event["id"] == "evt_1"
