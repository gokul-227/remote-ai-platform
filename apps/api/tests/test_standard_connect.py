"""Isolated tests: unittest avoids application conftest/settings and any secrets."""

# unittest keeps this unit runnable without the settings-loading pytest conftest.
# ruff: noqa: PT009, PT027

import asyncio
import importlib.util
import sys
import threading
import unittest
from pathlib import Path
from unittest.mock import patch
from urllib.parse import parse_qs, urlsplit

# The payments package __init__ imports the legacy settings-backed adapter.
# Load this standalone boundary without importing that package or application.
_SPEC = importlib.util.spec_from_file_location(
    "standard_connect_isolated",
    Path(__file__).parents[1] / "app/services/payments/standard_connect.py",
)
_module = importlib.util.module_from_spec(_SPEC)
sys.modules[_SPEC.name] = _module
_SPEC.loader.exec_module(_module)
StandardConnect = _module.StandardConnect


def ready():
    return {
        "id": "acct_seller",
        "type": "standard",
        "details_submitted": True,
        "charges_enabled": True,
        "payouts_enabled": True,
        "capabilities": {"card_payments": "active"},
        "requirements": {},
    }


class StandardConnectTests(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        self.adapter = StandardConnect("sk_test_dummy", "ca_dummy", "https://example.test/oauth")
        self.params = {
            "account_id": "acct_seller",
            "amount_cents": 1099,
            "currency": "EUR",
            "payment_id": "payment1",
            "project_id": "project1",
            "payer_id": "payer1",
            "payee_id": "payee1",
            "idempotency_key": "checkout:payment1:v1",
            "success_url": "https://example.test/success",
            "cancel_url": "https://example.test/cancel",
        }
        self.retrieve = patch.object(
            _module.stripe.Account, "retrieve", return_value=ready()
        ).start()
        self.create = patch.object(
            _module.stripe.checkout.Session, "create", return_value={"id": "cs_test_dummy"}
        ).start()
        self.token = patch.object(
            _module.stripe.OAuth,
            "token",
            return_value={
                "stripe_user_id": "acct_seller",
                "livemode": False,
                "scope": "read_write",
                "access_token": "never-return-this",
            },
        ).start()
        self.addCleanup(patch.stopall)

    def test_authorize(self):
        query = parse_qs(urlsplit(self.adapter.authorize_url(state="nonce & bound")).query)
        self.assertEqual(
            query,
            {
                "response_type": ["code"],
                "client_id": ["ca_dummy"],
                "scope": ["read_write"],
                "state": ["nonce & bound"],
                "redirect_uri": ["https://example.test/oauth"],
            },
        )
        self.assertNotIn("sk_test_dummy", repr(self.adapter))
        with self.assertRaises(ValueError):
            self.adapter.authorize_url(state="")

    async def test_exchange(self):
        result = await self.adapter.exchange_code(code="single-use")
        self.assertEqual(result.account_id, "acct_seller")
        self.assertFalse(hasattr(result, "access_token"))
        self.token.assert_called_once_with(
            api_key="sk_test_dummy", grant_type="authorization_code", code="single-use"
        )
        for change in ({"livemode": True}, {"scope": "read_only"}, {"stripe_user_id": "bad"}):
            self.token.return_value = {
                "stripe_user_id": "acct_seller",
                "livemode": False,
                "scope": "read_write",
            } | change
            with self.assertRaises(ValueError):
                await self.adapter.exchange_code(code="other")

    async def test_checkout_scope_metadata_and_retry(self):
        for _ in range(2):
            await self.adapter.create_checkout_session(**self.params)
        self.assertEqual(self.create.call_args_list[0], self.create.call_args_list[1])
        args = self.create.call_args.kwargs
        self.assertEqual(args["stripe_account"], "acct_seller")
        self.assertEqual(args["idempotency_key"], "checkout:payment1:v1")
        self.assertEqual(args["line_items"][0]["price_data"]["unit_amount"], 1099)
        self.assertEqual(args["line_items"][0]["price_data"]["currency"], "eur")
        self.assertEqual(args["metadata"], args["payment_intent_data"]["metadata"])
        self.assertEqual(args["metadata"]["payment_id"], "payment1")
        for forbidden in (
            "application_fee_amount",
            "transfer_data",
            "capture_method",
            "on_behalf_of",
        ):
            self.assertNotIn(forbidden, str(args))
        self.retrieve.assert_called_with("acct_seller", api_key="sk_test_dummy")

    async def test_invalid_inputs_never_call_stripe(self):
        cases = [("amount_cents", v) for v in (True, 1.0, "100", 0, -1, 100_000_000)]
        cases += [("currency", v) for v in ("JPY", "BHD", "ZZZ", " eur", None)]
        cases += [
            ("account_id", "bad"),
            ("payment_id", ""),
            ("idempotency_key", ""),
            ("idempotency_key", "x" * 256),
            ("success_url", "http://example.test"),
            ("cancel_url", "https://user:pass@example.test"),
        ]
        for name, value in cases:
            with self.subTest(name=name, value=value), self.assertRaises(ValueError):
                await self.adapter.create_checkout_session(**(self.params | {name: value}))
        self.retrieve.assert_not_called()
        self.create.assert_not_called()

    async def test_readiness_fails_closed(self):
        for field, value in (
            ("id", "acct_other"),
            ("type", "express"),
            ("details_submitted", False),
            ("charges_enabled", False),
            ("payouts_enabled", False),
            ("capabilities", {}),
            ("requirements", {"disabled_reason": "rejected.fraud"}),
        ):
            self.retrieve.return_value = ready() | {field: value}
            self.assertFalse((await self.adapter.verify_account("acct_seller")).ready)
            with self.assertRaises(ValueError):
                await self.adapter.create_checkout_session(**self.params)
        self.create.assert_not_called()

    async def test_network_operations_run_off_event_loop(self):
        loop_thread = threading.get_ident()
        observed = []

        def record(value):
            def call(*args, **kwargs):
                observed.append(threading.get_ident())
                return value

            return call

        self.token.side_effect = record(self.token.return_value)
        self.retrieve.side_effect = record(ready())
        self.create.side_effect = record({"id": "cs_test_dummy"})
        await self.adapter.exchange_code(code="code")
        await self.adapter.create_checkout_session(**self.params)
        self.assertEqual(len(observed), 3)
        self.assertTrue(all(thread != loop_thread for thread in observed))
        await asyncio.sleep(0)

    async def test_errors_propagate_without_fallback_charge(self):
        self.retrieve.side_effect = RuntimeError("network")
        with self.assertRaisesRegex(RuntimeError, "network"):
            await self.adapter.create_checkout_session(**self.params)
        self.create.assert_not_called()
        self.token.side_effect = RuntimeError("oauth")
        with self.assertRaisesRegex(RuntimeError, "oauth"):
            await self.adapter.exchange_code(code="code")
        self.retrieve.side_effect = None
        self.create.side_effect = RuntimeError("checkout")
        with self.assertRaisesRegex(RuntimeError, "checkout"):
            await self.adapter.create_checkout_session(**self.params)

    def test_explicit_mode_and_config_validation(self):
        for key, mode in (("sk_live_dummy", False), ("sk_test_dummy", True), ("", False)):
            with self.assertRaises(ValueError):
                StandardConnect(key, "ca_dummy", "https://example.test/oauth", mode)
        with self.assertRaises(ValueError):
            StandardConnect("sk_test_dummy", "bad", "https://example.test/oauth")
        with self.assertRaises(ValueError):
            StandardConnect("sk_test_dummy", "ca_dummy", "http://example.test/oauth")
        self.assertTrue(
            StandardConnect(
                "sk_live_dummy", "ca_dummy", "https://example.test/oauth", True
            ).livemode
        )
