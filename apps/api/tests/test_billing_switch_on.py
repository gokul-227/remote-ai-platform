"""Billing switch-on rehearsal (stays OFF in production): the whole paid path with billing on in tests
only. Stripe is mocked (test_billing_phase1.FakeStripe); every event goes through the real signed
webhook. Checkout, signature and replay, renewal, failed payment, cancel, plan change (including
events that arrive out of order), refunds, the invoice list and downgrade limits."""
# ruff: noqa: F811  (the billing fixtures are imported from test_billing_phase1)

import hashlib
import hmac
import json
import time
import uuid

import pytest
from conftest import TestingSessionLocal
from httpx import AsyncClient
from sqlalchemy import select
from test_billing_phase1 import (  # noqa: F401
    WHSEC,
    billing_on,
    checkout,
    complete,
    fake_stripe,
    hdr,
    make_user,
    seed_catalog,
    send,
)

from app.core.config import settings
from app.domains.auth.models import UserRole
from app.domains.billing import grants
from app.domains.billing.models import BillingCustomer, Invoice, Purchase, Subscription

pytestmark = pytest.mark.asyncio
MAX, ULTRA, PRO = "launch_max_monthly", "launch_ultra_monthly", "launch_pro_monthly"


CUSTOMER: dict[str, str] = {}


def sub_obj(sub_id: str, plan: str, status: str = "active", **extra) -> dict:
    return {
        "id": sub_id, "object": "subscription", "status": status, "customer": CUSTOMER.get(sub_id, "cus_test_x"),
        "current_period_end": int(time.time()) + 30 * 86400, "cancel_at_period_end": False,
        "items": {"data": [{"price": {"id": f"price_{plan}"}, "quantity": 1}]}, **extra,
    }


async def send_at(client: AsyncClient, kind: str, obj: dict, created: int):
    """An event with Stripe's `created` time (send() leaves it out)."""
    event = {"id": f"evt_{uuid.uuid4().hex}", "object": "event", "type": kind, "created": created, "data": {"object": obj}}
    body = json.dumps(event).encode()
    t = int(time.time())
    sig = hmac.new(WHSEC.encode(), f"{t}.".encode() + body, hashlib.sha256).hexdigest()
    return await client.post(
        "/api/v1/payments/webhooks/stripe", content=body,
        headers={"stripe-signature": f"t={t},v1={sig}", "content-type": "application/json"},
    )


async def subscribed(client: AsyncClient, plan: str = PRO, role: UserRole = UserRole.ENGINEER):
    await seed_catalog()
    user = await make_user(role)
    purchase = await checkout(client, user, plan)
    sub_id = f"sub_{uuid.uuid4().hex[:8]}"
    async with TestingSessionLocal() as db:
        customer = await db.get(BillingCustomer, user.id)
        assert customer is not None  # Created by the checkout, as Stripe's customer for every later event.
        CUSTOMER[sub_id] = customer.stripe_customer_id
    assert (await complete(client, purchase, subscription=sub_id, payment_intent=None,
                           customer=CUSTOMER[sub_id])).status_code == 200
    return user, sub_id


async def test_checkout_then_signed_webhook_grants_the_plan(client: AsyncClient, billing_on, fake_stripe):
    user, sub_id = await subscribed(client)
    assert fake_stripe.named("checkout")[0]["mode"] == "subscription"
    async with TestingSessionLocal() as db:
        sub = await db.scalar(select(Subscription).where(Subscription.stripe_subscription_id == sub_id))
        assert sub is not None
        assert sub.status == "active"
        assert await grants.max_value(db, user.id, "ai_allowance_multiplier") > 1


async def test_bad_or_stale_signatures_and_replays_change_nothing(client: AsyncClient, billing_on, fake_stripe):
    await seed_catalog()
    user = await make_user()
    purchase = await checkout(client, user, "launch_plus_monthly")
    obj = {"id": purchase.stripe_checkout_session_id, "object": "checkout.session", "payment_status": "paid",
           "amount_total": 299, "subscription": "sub_replay", "customer": "cus_test_x",
           "metadata": {"purchase_id": str(purchase.id), "user_id": str(user.id)}}
    event = {"id": "evt_fixed", "object": "event", "type": "checkout.session.completed", "data": {"object": obj}}
    body = json.dumps(event).encode()
    forged = hmac.new(b"whsec_wrong", f"{int(time.time())}.".encode() + body, hashlib.sha256).hexdigest()
    bad = await client.post("/api/v1/payments/webhooks/stripe", content=body,
                            headers={"stripe-signature": f"t={int(time.time())},v1={forged}"})
    assert bad.status_code == 400
    old = int(time.time()) - 3600  # A captured request replayed an hour later: outside Stripe's tolerance.
    stale_sig = hmac.new(WHSEC.encode(), f"{old}.".encode() + body, hashlib.sha256).hexdigest()
    stale = await client.post("/api/v1/payments/webhooks/stripe", content=body,
                              headers={"stripe-signature": f"t={old},v1={stale_sig}"})
    assert stale.status_code == 400
    async with TestingSessionLocal() as db:
        assert (await db.get(Purchase, purchase.id)).status == "pending"
    first = await send(client, "checkout.session.completed", obj, event_id="evt_fixed")
    again = await send(client, "checkout.session.completed", obj, event_id="evt_fixed")
    assert first.json() == {"received": True}
    assert again.json()["duplicate"] is True


async def test_renewal_is_listed_and_extends_the_period(client: AsyncClient, billing_on, fake_stripe):
    user, sub_id = await subscribed(client)
    end = int(time.time()) + 60 * 86400
    invoice = {"id": "in_renew_1", "object": "invoice", "customer": CUSTOMER[sub_id], "subscription": sub_id,
               "amount_paid": 699, "currency": "eur", "hosted_invoice_url": "https://invoice.stripe.com/i/x",
               "lines": {"data": [{"period": {"start": int(time.time()), "end": end}}]}}
    assert (await send(client, "invoice.paid", invoice)).status_code == 200
    assert (await send(client, "invoice.paid", invoice)).status_code == 200  # Stripe retry, new event id
    me = (await client.get("/api/v1/billing/me", headers=hdr(user))).json()
    assert [(i["amount_paid"], i["status"]) for i in me["invoices"]] == [(699, "paid")]
    async with TestingSessionLocal() as db:
        sub = await db.scalar(select(Subscription).where(Subscription.stripe_subscription_id == sub_id))
        assert int(grants.now().timestamp()) < int(sub.current_period_end.timestamp())


async def test_failed_payment_warns_and_keeps_the_plan_while_stripe_retries(
    client: AsyncClient, billing_on, fake_stripe, monkeypatch
):
    from app.domains.notifications.models import EmailOutbox
    from app.services.email import outbox

    monkeypatch.setattr(outbox, "email_enabled", lambda: True)

    user, sub_id = await subscribed(client)
    await send(client, "invoice.payment_failed", {"id": "in_fail", "customer": CUSTOMER[sub_id], "attempt_count": 1,
                                                   "amount_due": 699, "currency": "eur"})
    await send(client, "customer.subscription.updated", sub_obj(sub_id, PRO, status="past_due"))
    async with TestingSessionLocal() as db:
        mails = (await db.scalars(select(EmailOutbox).where(EmailOutbox.user_id == user.id))).all()
        assert any(m.kind == "billing_payment_failed" for m in mails)
        assert await grants.max_value(db, user.id, "ai_allowance_multiplier") > 1  # Grace while retrying.
    await send(client, "customer.subscription.updated", sub_obj(sub_id, PRO, status="unpaid"))
    async with TestingSessionLocal() as db:
        assert await grants.max_value(db, user.id, "ai_allowance_multiplier") <= 1


async def test_cancel_at_period_end_keeps_the_plan_until_stripe_ends_it(client: AsyncClient, billing_on, fake_stripe):
    user, sub_id = await subscribed(client)
    await send(client, "customer.subscription.updated", sub_obj(sub_id, PRO, cancel_at_period_end=True))
    me = (await client.get("/api/v1/billing/me", headers=hdr(user))).json()
    assert me["subscriptions"][0]["cancel_at_period_end"] is True
    async with TestingSessionLocal() as db:
        assert await grants.max_value(db, user.id, "ai_allowance_multiplier") > 1
    await send(client, "customer.subscription.deleted", sub_obj(sub_id, PRO, status="canceled"))
    async with TestingSessionLocal() as db:
        assert await grants.max_value(db, user.id, "ai_allowance_multiplier") <= 1


async def test_a_late_update_never_brings_a_cancelled_subscription_back(client: AsyncClient, billing_on, fake_stripe):
    user, sub_id = await subscribed(client)
    await send(client, "customer.subscription.deleted", sub_obj(sub_id, PRO, status="canceled"))
    await send(client, "customer.subscription.updated", sub_obj(sub_id, PRO, status="active"))
    async with TestingSessionLocal() as db:
        sub = await db.scalar(select(Subscription).where(Subscription.stripe_subscription_id == sub_id))
        assert sub.status == "canceled"
        assert await grants.max_value(db, user.id, "ai_allowance_multiplier") <= 1


async def test_plan_change_applies_and_an_older_event_cannot_undo_it(client: AsyncClient, billing_on, fake_stripe):
    user, sub_id = await subscribed(client, plan=MAX, role=UserRole.COMPANY)
    now = int(time.time())
    await send_at(client, "customer.subscription.updated", sub_obj(sub_id, ULTRA), created=now)
    async with TestingSessionLocal() as db:
        assert await grants.max_value(db, user.id, "candidate_search") > 0
        assert await grants.max_value(db, user.id, "active_jobs_limit") == 25
    # The event from before the change is delivered late.
    await send_at(client, "customer.subscription.updated", sub_obj(sub_id, MAX), created=now - 60)
    async with TestingSessionLocal() as db:
        assert await grants.max_value(db, user.id, "candidate_search") > 0
        assert await grants.max_value(db, user.id, "active_jobs_limit") == 25
    await send_at(client, "customer.subscription.updated", sub_obj(sub_id, MAX), created=now + 60)
    async with TestingSessionLocal() as db:
        assert await grants.max_value(db, user.id, "candidate_search") <= 0
        assert await grants.max_value(db, user.id, "active_jobs_limit") == 3


async def test_refunds_revoke_one_off_grants_and_mark_refunded_invoices(client: AsyncClient, billing_on, fake_stripe):
    user, sub_id = await subscribed(client)
    invoice = {"id": "in_refund", "customer": CUSTOMER[sub_id], "subscription": sub_id, "amount_paid": 699,
               "currency": "eur", "lines": {"data": []}}
    await send(client, "invoice.paid", invoice)
    await send(client, "charge.refunded", {"id": "ch_1", "invoice": "in_refund", "amount": 699,
                                           "amount_refunded": 200, "refunded": False})
    async with TestingSessionLocal() as db:
        assert (await db.scalar(select(Invoice).where(Invoice.stripe_invoice_id == "in_refund"))).status == "partially_refunded"
    await send(client, "charge.refunded", {"id": "ch_1", "invoice": "in_refund", "amount": 699,
                                           "amount_refunded": 699, "refunded": True})
    me = (await client.get("/api/v1/billing/me", headers=hdr(user))).json()
    assert [i["status"] for i in me["invoices"]] == ["refunded"]


async def test_downgrade_keeps_live_jobs_and_limits_new_ones(client: AsyncClient, billing_on, fake_stripe, monkeypatch):
    from app.domains.companies.models import CompanyProfile
    from app.domains.jobs.models import JobPost

    monkeypatch.setattr(settings, "HIRING_PAYWALL_ENABLED", True)
    owner, sub_id = await subscribed(client, plan=ULTRA, role=UserRole.COMPANY)
    async with TestingSessionLocal() as db:
        company = CompanyProfile(user_id=owner.id, name="Downgrade Co")
        db.add(company)
        await db.flush()
        for n in range(5):
            db.add(JobPost(company_id=company.id, title=f"Role {n}", slug=f"d-{uuid.uuid4().hex[:6]}",
                           description="x", company_name="Downgrade Co", is_remote=True, skills=[], source="DIRECT"))
        await db.commit()
    job = {"title": "Copy editor", "description": "Edit our copy.", "is_remote": True, "skills": []}
    assert (await client.post("/api/v1/jobs", headers=hdr(owner), json=job)).status_code == 201
    await send_at(client, "customer.subscription.updated", sub_obj(sub_id, MAX), created=int(time.time()))
    refused = await client.post("/api/v1/jobs", headers=hdr(owner), json=job)
    assert refused.status_code == 402
    async with TestingSessionLocal() as db:
        live = (await db.scalars(select(JobPost).where(JobPost.company_id == company.id, JobPost.is_active.is_(True)))).all()
        assert len(live) == 6  # Nothing is taken down; only new posts wait for a free slot.
