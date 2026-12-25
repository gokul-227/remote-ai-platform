"""Stripe TEST-mode end-to-end rehearsal of billing (RAP-F-060). Never runs with a live key.

    python -m app.scripts.billing_rehearsal [--plan SLUG] [--change-to SLUG] [--browser-checkout]
                                            [--report PATH]

Walks one subscription through every billing step against Stripe's test mode and this API's own
webhook handler, then writes a checklist report:

1. checkout   our checkout endpoint logic creates a Stripe Checkout Session for --plan
2. payment    with --browser-checkout, the operator pays the printed Checkout URL with Stripe's test
              card 4242 4242 4242 4242 and the script waits for it; without it, the script makes the
              same subscription through the API with Stripe's test card `pm_card_visa`
3. webhook    the real Stripe events for this customer are signed and delivered to
              POST /api/v1/payments/webhooks/stripe (in process), as Stripe would
4. entitlement the member's grants match the plan
5. change     the plan changes to --change-to, as the customer portal does
6. cancel     the subscription is cancelled; grants are revoked
7. refund     the last charge is refunded; the charge.refunded event is accepted
8. replay     a duplicate delivery is ignored (idempotent webhook)

Refuses: a key that is not sk_test_/rk_test_, and APP_ENV=production (it writes a rehearsal member and
its billing rows to the configured database: run it against a local database). Needs the launch plans
synced to Stripe test mode first (python -m app.scripts.stripe_sync with the same test key).
The test customer is deleted in Stripe at the end. Exit 0 = every step passed, 1 = a step failed,
2 = refused or not configured.
"""

import argparse
import asyncio
import hashlib
import hmac
import json
import secrets
import time
import uuid
from collections.abc import Awaitable, Callable
from dataclasses import dataclass, field
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.core.config import settings

WEBHOOK_PATH = "/api/v1/payments/webhooks/stripe"
EVENT_WAIT_SECONDS = 30


class RefusedError(RuntimeError):
    """The rehearsal may not run here."""


@dataclass
class Step:
    name: str
    ok: bool
    detail: str


@dataclass
class Report:
    plan: str
    change_to: str
    steps: list[Step] = field(default_factory=list)
    started: datetime = field(default_factory=lambda: datetime.now(UTC))

    @property
    def ok(self) -> bool:
        return bool(self.steps) and all(s.ok for s in self.steps)

    def add(self, name: str, ok: bool, detail: str) -> bool:
        self.steps.append(Step(name, ok, detail))
        print(f"[{'PASS' if ok else 'FAIL'}] {name}: {detail}")
        return ok

    def markdown(self) -> str:
        lines = [
            "# Billing rehearsal (Stripe test mode)",
            "",
            f"Run: {self.started:%Y-%m-%d %H:%M} UTC · plan `{self.plan}` → `{self.change_to}` · "
            f"result: **{'PASS' if self.ok else 'FAIL'}**",
            "",
            "| Step | Result | Detail |",
            "|---|---|---|",
        ]
        lines += [f"| {s.name} | {'PASS' if s.ok else 'FAIL'} | {s.detail} |" for s in self.steps]
        return "\n".join(lines) + "\n"


def test_key() -> str:
    key = settings.STRIPE_SECRET_KEY or ""
    if key.startswith(("sk_live_", "rk_live_")):
        raise RefusedError("Refusing a live Stripe key: the rehearsal runs in test mode only")
    if not key.startswith(("sk_test_", "rk_test_")):
        raise RefusedError(
            "STRIPE_SECRET_KEY must be a Stripe test key (sk_test_... or rk_test_...)"
        )
    if settings.APP_ENV == "production":
        raise RefusedError(
            "Refusing APP_ENV=production: run the rehearsal against a local database"
        )
    return key


def sign(payload: bytes, secret: str, now: int | None = None) -> str:
    t = now or int(time.time())
    sig = hmac.new(secret.encode(), f"{t}.".encode() + payload, hashlib.sha256).hexdigest()
    return f"t={t},v1={sig}"


def _plain(obj: Any) -> Any:
    if hasattr(obj, "to_dict_recursive"):
        return obj.to_dict_recursive()
    if hasattr(obj, "to_dict"):
        return obj.to_dict()
    return obj


class Rehearsal:
    """`api` is the `stripe` module (tests pass a fake); `deliver` posts a signed body to the webhook."""

    def __init__(
        self,
        api: Any,
        sessions: async_sessionmaker[AsyncSession],
        deliver: Callable[[bytes, str], Awaitable[tuple[int, dict[str, Any]]]],
        *,
        plan: str,
        change_to: str,
        browser_checkout: bool = False,
        sleep: Callable[[float], Awaitable[None]] = asyncio.sleep,
    ) -> None:
        self.api, self.sessions, self.deliver = api, sessions, deliver
        self.key = test_key()
        self.report = Report(plan, change_to)
        self.browser_checkout, self.sleep = browser_checkout, sleep
        self.started = int(time.time()) - 5
        self.delivered: list[dict[str, Any]] = []
        self.customer: str | None = None

    # ── helpers ──────────────────────────────────────────────────────────────

    async def _events(self, kind: str, match: Callable[[dict[str, Any]], bool]) -> list[dict]:
        """The Stripe events of `kind` since the start whose object matches, oldest first."""
        for _ in range(EVENT_WAIT_SECONDS):
            listing = self.api.Event.list(
                api_key=self.key, type=kind, created={"gte": self.started}, limit=100
            )
            pages = (
                listing.auto_paging_iter()
                if hasattr(listing, "auto_paging_iter")
                else listing["data"]
            )
            items = [_plain(e) for e in pages]
            found = [e for e in items if match(e["data"]["object"])]
            if found:
                return sorted(found, key=lambda e: e.get("created", 0))
            await self.sleep(1)
        return []

    async def _deliver(self, events: list[dict]) -> bool:
        ok = True
        for event in events:
            body = json.dumps(event).encode()
            status, answer = await self.deliver(
                body, sign(body, settings.STRIPE_WEBHOOK_SECRET or "")
            )
            ok = ok and status == 200 and answer.get("received") is True
            self.delivered.append(event)
        return ok

    def _mine(self, obj: dict[str, Any]) -> bool:
        return obj.get("customer") == self.customer

    async def _grant_keys(self, db: AsyncSession, user_id: uuid.UUID, ref: str) -> set[str]:
        from app.domains.billing.models import Entitlement

        rows = await db.scalars(
            select(Entitlement.key).where(
                Entitlement.user_id == user_id,
                Entitlement.source_ref == ref,
                Entitlement.revoked_at.is_(None),
            )
        )
        return set(rows.all())

    # ── the run ──────────────────────────────────────────────────────────────

    async def run(self) -> Report:
        from app.domains.auth.models import User, UserRole
        from app.domains.billing import service
        from app.domains.billing.models import Plan, Subscription

        r = self.report
        async with self.sessions() as db:
            plans = {
                p.slug: p
                for p in (
                    await db.scalars(select(Plan).where(Plan.slug.in_([r.plan, r.change_to])))
                ).all()
            }
            for slug in (r.plan, r.change_to):
                plan = plans.get(slug)
                if plan is None or not plan.stripe_price_id or plan.mode != "subscription":
                    raise RefusedError(
                        f"Plan {slug} is not a subscription synced to Stripe: run "
                        "python -m app.scripts.stripe_sync with this test key first"
                    )
            # Plain values: the session is expired between steps to read what the webhook wrote.
            price = {slug: str(plans[slug].stripe_price_id) for slug in plans}
            plan_id = {slug: plans[slug].id for slug in plans}
            grants_of = {slug: set((plans[slug].entitlements or {}).keys()) for slug in plans}
            user = User(
                id=uuid.uuid4(),
                auth_subject=f"billing-rehearsal-{uuid.uuid4().hex[:8]}",
                email=f"billing-rehearsal+{uuid.uuid4().hex[:8]}@example.invalid",
                full_name="Billing rehearsal",
                role=UserRole.ENGINEER,
                is_active=True,
            )
            db.add(user)
            await db.flush()

            # 1. checkout
            out = await service.start_checkout(db, user, r.plan, None)
            user_id = user.id
            await db.commit()
            customer = await db.get(service.BillingCustomer, user_id)
            self.customer = customer.stripe_customer_id if customer else None
            if not r.add(
                "checkout",
                bool(out.get("url")) and self.customer is not None,
                f"Checkout Session created for {r.plan}; customer {self.customer}",
            ):
                return r
            purchase = await db.get(service.Purchase, uuid.UUID(out["purchase_id"]))
            assert purchase is not None
            metadata = {
                "purchase_id": str(purchase.id),
                "user_id": str(user_id),
                "plan_slug": r.plan,
                "subject_id": "",
            }

            try:
                # 2. payment
                if self.browser_checkout:
                    print(f"Pay with card 4242 4242 4242 4242 at:\n{out['url']}")
                    done = await self._events(
                        "checkout.session.completed",
                        lambda o: o.get("id") == purchase.stripe_checkout_session_id,
                    )
                    paid = bool(done)
                    detail = "paid in the browser on Stripe's hosted Checkout"
                else:
                    pm = self.api.PaymentMethod.attach(
                        "pm_card_visa", api_key=self.key, customer=self.customer
                    )
                    self.api.Subscription.create(
                        api_key=self.key,
                        customer=self.customer,
                        items=[{"price": price[r.plan]}],
                        default_payment_method=pm["id"],
                        metadata=metadata,
                    )
                    done, paid = [], True
                    detail = "subscription paid by API with Stripe's test card (pm_card_visa)"
                created = await self._events("customer.subscription.created", self._mine)
                invoices = await self._events("invoice.paid", self._mine)
                if not r.add("payment", paid and bool(created), detail):
                    return r

                # 3. webhook
                ok = await self._deliver(done + created + invoices)
                r.add(
                    "webhook",
                    ok,
                    f"{len(done + created + invoices)} signed event(s) accepted by {WEBHOOK_PATH}",
                )
                sub_id = created[-1]["data"]["object"]["id"]

                # 4. entitlement
                db.expire_all()
                sub = await db.scalar(
                    select(Subscription).where(Subscription.stripe_subscription_id == sub_id)
                )
                want = grants_of[r.plan]
                have = await self._grant_keys(db, user_id, sub_id)
                r.add(
                    "entitlement",
                    sub is not None and sub.status == "active" and want == have,
                    f"subscription {sub.status if sub else 'missing'}; grants {sorted(have)}",
                )

                # 5. change (what the customer portal does)
                stripe_sub = _plain(self.api.Subscription.retrieve(sub_id, api_key=self.key))
                item_id = stripe_sub["items"]["data"][0]["id"]
                self.api.Subscription.modify(
                    sub_id,
                    api_key=self.key,
                    items=[{"id": item_id, "price": price[r.change_to]}],
                    proration_behavior="create_prorations",
                )
                updated = await self._events(
                    "customer.subscription.updated",
                    lambda o: (
                        o.get("id") == sub_id
                        and o["items"]["data"][0]["price"]["id"] == price[r.change_to]
                    ),
                )
                ok = bool(updated) and await self._deliver(updated[-1:])
                db.expire_all()
                sub = await db.scalar(
                    select(Subscription).where(Subscription.stripe_subscription_id == sub_id)
                )
                want = grants_of[r.change_to]
                have = await self._grant_keys(db, user_id, sub_id)
                r.add(
                    "change",
                    ok and sub is not None and sub.plan_id == plan_id[r.change_to] and want == have,
                    f"plan now {r.change_to if sub and sub.plan_id == plan_id[r.change_to] else 'unchanged'}",
                )

                # 6. cancel
                self.api.Subscription.cancel(sub_id, api_key=self.key)
                deleted = await self._events(
                    "customer.subscription.deleted", lambda o: o.get("id") == sub_id
                )
                ok = bool(deleted) and await self._deliver(deleted)
                db.expire_all()
                sub = await db.scalar(
                    select(Subscription).where(Subscription.stripe_subscription_id == sub_id)
                )
                left = await self._grant_keys(db, user_id, sub_id)
                r.add(
                    "cancel",
                    ok and sub is not None and sub.status == "canceled" and not left,
                    f"subscription {sub.status if sub else 'missing'}; {len(left)} grant(s) left",
                )

                # 7. refund
                charges = _plain(
                    self.api.Charge.list(api_key=self.key, customer=self.customer, limit=1)
                )
                charge = (charges.get("data") or [None])[0]
                if charge is None:
                    r.add("refund", False, "no charge found to refund")
                else:
                    self.api.Refund.create(api_key=self.key, charge=charge["id"])
                    refunded = await self._events(
                        "charge.refunded", lambda o: o.get("id") == charge["id"]
                    )
                    ok = bool(refunded) and await self._deliver(refunded)
                    r.add(
                        "refund",
                        ok,
                        f"charge {charge['id']} refunded; event accepted "
                        "(subscription grants were already revoked at cancel)",
                    )

                # 8. replay
                if self.delivered:
                    body = json.dumps(self.delivered[0]).encode()
                    status, answer = await self.deliver(
                        body, sign(body, settings.STRIPE_WEBHOOK_SECRET or "")
                    )
                    r.add(
                        "replay",
                        status == 200 and answer.get("duplicate") is True,
                        "a second delivery of the same event was ignored",
                    )
            finally:
                if self.customer:
                    try:
                        self.api.Customer.delete(self.customer, api_key=self.key)
                    except Exception as exc:  # cleanup must not hide the report
                        print(
                            f"Could not delete test customer {self.customer}: {type(exc).__name__}"
                        )
        return r


async def _main(args: argparse.Namespace) -> int:
    import httpx
    import stripe

    from app.core import database
    from app.main import app

    try:
        test_key()
    except RefusedError as exc:
        print(f"RefusedError: {exc}")
        return 2
    # Events are delivered by this script, so a local signing secret is enough; billing is switched on
    # in this process only, never in the configured environment.
    if not settings.STRIPE_WEBHOOK_SECRET:
        settings.STRIPE_WEBHOOK_SECRET = "whsec_rehearsal_" + secrets.token_hex(16)
    settings.BILLING_ENABLED = True

    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app), base_url="http://rehearsal"
    ) as client:

        async def deliver(body: bytes, signature: str) -> tuple[int, dict[str, Any]]:
            resp = await client.post(
                WEBHOOK_PATH,
                content=body,
                headers={"stripe-signature": signature, "content-type": "application/json"},
            )
            return resp.status_code, resp.json() if resp.content else {}

        try:
            rehearsal = Rehearsal(
                stripe,
                database.AsyncSessionFactory,
                deliver,
                plan=args.plan,
                change_to=args.change_to,
                browser_checkout=args.browser_checkout,
            )
            report = await rehearsal.run()
        except RefusedError as exc:
            print(f"RefusedError: {exc}")
            return 2
    path = Path(args.report or f"billing-rehearsal-{report.started:%Y%m%d-%H%M}.md")
    path.write_text(report.markdown())
    print(f"Report saved to {path}")
    return 0 if report.ok else 1


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    parser.add_argument("--plan", default="launch_plus_monthly")
    parser.add_argument("--change-to", default="launch_pro_monthly")
    parser.add_argument("--browser-checkout", action="store_true")
    parser.add_argument("--report", default=None)
    return asyncio.run(_main(parser.parse_args(argv)))


if __name__ == "__main__":
    raise SystemExit(main())
