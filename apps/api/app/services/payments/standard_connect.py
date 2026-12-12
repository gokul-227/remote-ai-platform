"""Standalone Standard OAuth/direct-charge boundary; deliberately not route-wired.

All inputs must come from an authorized server-side lifecycle. No settings, keys,
state storage, ledger, or feature flags are read or changed by this module.
"""

import asyncio
import re
from dataclasses import dataclass, field
from urllib.parse import urlencode, urlsplit

import stripe

# Deliberately narrow: every supported currency has exactly 100 minor units.
# Expand only after reviewing Stripe's currency-specific rules and adding tests.
CENT_CURRENCIES = frozenset({"usd", "eur", "gbp", "chf", "cad", "aud"})


def _text(value: str, name: str, limit: int = 500) -> str:
    if not isinstance(value, str) or not value.strip() or len(value) > limit:
        raise ValueError(f"Invalid {name}")
    return value


def _account(value: object) -> str:
    if not isinstance(value, str) or not re.fullmatch(r"acct_[A-Za-z0-9]+", value):
        raise ValueError("Invalid connected account id")
    return value


def _https(value: str) -> str:
    _text(value, "URL", 2048)
    parsed = urlsplit(value)
    if parsed.scheme != "https" or not parsed.hostname or parsed.username or parsed.password:
        raise ValueError("An absolute HTTPS URL without credentials is required")
    return value


@dataclass(frozen=True)
class Connection:
    account_id: str
    livemode: bool


@dataclass(frozen=True)
class AccountReadiness:
    account_id: str
    ready: bool
    reasons: tuple[str, ...]


@dataclass(frozen=True)
class StandardConnect:
    """Explicit credentials; no mutation of Stripe's process-global api_key.

    Caller must generate, bind, expire and consume OAuth state before exchange.
    Caller must authorize the account/payment association before every operation.
    Stripe exceptions propagate unchanged; never log OAuth responses or codes.
    """

    api_key: str = field(repr=False)
    client_id: str
    redirect_uri: str
    livemode: bool = False

    def __post_init__(self) -> None:
        if type(self.livemode) is not bool:
            raise ValueError("livemode must be boolean")
        prefix = "sk_live_" if self.livemode else "sk_test_"
        if not isinstance(self.api_key, str) or not self.api_key.startswith(prefix):
            raise ValueError("Secret key must match the explicit mode")
        if not isinstance(self.client_id, str) or not re.fullmatch(
            r"ca_[A-Za-z0-9]+", self.client_id
        ):
            raise ValueError("Invalid OAuth client id")
        _https(self.redirect_uri)

    def authorize_url(self, *, state: str) -> str:
        """Build URL only. State validation/storage belongs to the caller."""
        return "https://connect.stripe.com/oauth/authorize?" + urlencode(
            {
                "response_type": "code",
                "client_id": self.client_id,
                "scope": "read_write",
                "redirect_uri": self.redirect_uri,
                "state": _text(state, "state"),
            }
        )

    async def exchange_code(self, *, code: str) -> Connection:
        """Use once, only after caller atomically validates/consumes callback state."""
        result = await asyncio.to_thread(
            stripe.OAuth.token,
            api_key=self.api_key,
            grant_type="authorization_code",
            code=_text(code, "OAuth code"),
        )
        if result.get("livemode") is not self.livemode or result.get("scope") != "read_write":
            raise ValueError("OAuth mode/scope mismatch")
        # Do not expose/store the returned bearer or refresh tokens.
        return Connection(_account(result.get("stripe_user_id")), self.livemode)

    async def verify_account(self, account_id: str) -> AccountReadiness:
        account_id = _account(account_id)
        account = await asyncio.to_thread(
            stripe.Account.retrieve,
            account_id,
            api_key=self.api_key,
        )
        reasons = []
        if account.get("id") != account_id:
            reasons.append("account_mismatch")
        if account.get("type") != "standard":
            reasons.append("not_standard")
        for name in ("details_submitted", "charges_enabled", "payouts_enabled"):
            if account.get(name) is not True:
                reasons.append(name)
        if (account.get("capabilities") or {}).get("card_payments") != "active":
            reasons.append("card_payments")
        if (account.get("requirements") or {}).get("disabled_reason"):
            reasons.append("disabled")
        return AccountReadiness(account_id, not reasons, tuple(reasons))

    async def create_checkout_session(
        self,
        *,
        account_id: str,
        amount_cents: int,
        currency: str,
        payment_id: str,
        project_id: str,
        payer_id: str,
        payee_id: str,
        idempotency_key: str,
        success_url: str,
        cancel_url: str,
    ) -> stripe.checkout.Session:
        """Create an immediate direct charge, with zero application fee.

        IDs and price must be derived from trusted records, never request metadata.
        A created session/return redirect does not establish payment completion.
        """
        account_id = _account(account_id)
        if type(amount_cents) is not int or not 1 <= amount_cents <= 99_999_999:
            raise ValueError("amount_cents must be an integer from 1 to 99999999")
        if not isinstance(currency, str) or currency.lower() not in CENT_CURRENCIES:
            raise ValueError("Unsupported two-decimal currency")
        currency = currency.lower()
        metadata = {
            "payment_id": _text(payment_id, "payment_id"),
            "project_id": _text(project_id, "project_id"),
            "payer_id": _text(payer_id, "payer_id"),
            "payee_id": _text(payee_id, "payee_id"),
            "connected_account_id": account_id,
            "payment_flow": "standard_direct_charge",
        }
        _text(idempotency_key, "idempotency_key", 255)
        _https(success_url)
        _https(cancel_url)
        readiness = await self.verify_account(account_id)
        if not readiness.ready:
            raise ValueError("Connected account is not ready: " + ", ".join(readiness.reasons))
        return await asyncio.to_thread(
            stripe.checkout.Session.create,
            api_key=self.api_key,
            stripe_account=account_id,
            idempotency_key=idempotency_key,
            mode="payment",
            payment_method_types=["card"],
            line_items=[
                {
                    "price_data": {
                        "currency": currency,
                        "unit_amount": amount_cents,
                        "product_data": {"name": "Professional services"},
                    },
                    "quantity": 1,
                }
            ],
            client_reference_id=payment_id,
            metadata=metadata,
            payment_intent_data={"metadata": dict(metadata)},
            success_url=success_url,
            cancel_url=cancel_url,
        )
