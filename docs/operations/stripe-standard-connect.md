# Stripe Standard Connect adapter (isolated; not enabled)

Reviewed official Stripe documentation/pricing on 2026-12-12. This unit is an
unwired adapter, not a released payment lifecycle. Keep
`MARKETPLACE_PAYMENTS_ENABLED` OFF in production. No routes, models, settings,
provider selection, webhook handling, or deployment were changed by this unit.

## Approved money flow

A buyer pays the professional's connected Standard account using a one-time,
card-only, Stripe-hosted Checkout Session. The professional is the direct-charge
merchant; the Session and PaymentIntent live on their account. The adapter sends
`stripe_account=acct_…`, which the synchronous Stripe SDK maps to Stripe-Account.
There is no application fee parameter (0% platform fee), destination transfer,
manual capture, escrow, release step, subscription, or payout API call. Stripe
handles the connected account's normal settlement/payout schedule.

[Stripe direct-charge Checkout documentation](https://docs.stripe.com/connect/direct-charges?platform=web&ui=stripe-hosted)
explains the account scoping and full Dashboard suitability.

## Availability and costs: owner prerequisites

Standard OAuth is still documented, but Stripe explicitly discourages OAuth for
new Connect platforms. The Standard account-type guide is marked as a legacy
feature and directs new platforms to newer Connect configurations. An owner must
confirm with Stripe that this platform is eligible for the requested Standard
OAuth model before integration or launch. This adapter implements the expressly
requested flow; it does not prove account eligibility. Accounts controlled by
another platform may not accept a read_write OAuth connection.
See [Standard OAuth](https://docs.stripe.com/connect/oauth-standard-accounts),
[OAuth reference](https://docs.stripe.com/connect/oauth-reference), and
[Standard account guidance](https://docs.stripe.com/connect/standard-accounts).

The approved commercial choice is **Stripe handles pricing**, without platform
pricing control or optional paid products. Stripe currently describes this choice
as having no platform fees; its alternative platform-controlled pricing model has
separate account/payout charges. The owner must confirm the actual country,
Dashboard configuration and contract match the no-platform-recurring-cost choice.
Do not enable optional paid services to achieve onboarding or checkout.
See [Connect pricing](https://stripe.com/connect/pricing) and
[Stripe's pricing-model explanation](https://support.stripe.com/questions/monetizing-payments-with-stripe-connect?locale=en-GB).

A 0% application fee is not free payment processing or a guarantee of zero
financial risk. Connected professionals can incur processing, currency conversion,
refund, dispute and other applicable charges. Liability and loss handling depend
on account configuration, activity, jurisdiction and agreements. Review regional
[Payments pricing](https://stripe.com/pricing), Connect pricing and the applicable
Stripe contract before launch; do not promise a universal fee or risk exemption.

The owner must also activate/verify the platform business, confirm supported
platform/professional countries and business categories, obtain professional
consent, and enable OAuth with exact HTTPS callback URLs in the Dashboard. Use
the correct mode-specific OAuth client ID and platform secret key. Professionals
complete Stripe verification and maintain an active card_payments capability,
charges and payouts. This adapter does not create accounts or collect KYC data.

## Adapter contract and caller responsibilities

`StandardConnect(api_key, client_id, redirect_uri, livemode=False)` receives
credentials explicitly. It neither loads settings/secrets nor sets global
`stripe.api_key`. Credentials are excluded from its repr. Secret key prefix and
explicit mode must agree; the OAuth client ID's mode cannot be inferred locally.
Every network call uses `asyncio.to_thread` around the installed synchronous
Stripe SDK (11.6.0). Stripe exceptions propagate; sanitize boundary logging and
never log OAuth codes, full token responses, keys or bearer tokens.

1. `authorize_url(state=...)` builds an encoded read_write OAuth URL. The caller
   generates a cryptographically random state bound to the authenticated user,
   intended professional, redirect URI and mode, stores it with a short expiry,
   and validates/consumes it atomically before exchanging the callback code.
   Handle denial/error callbacks without exchanging codes. This module does not
   authenticate callbacks, store state or prevent callback replay itself.
2. `exchange_code(code=...)` exchanges a single-use code and rejects a mode or
   scope mismatch. It returns only account ID and mode, discarding bearer/refresh
   tokens. Persist the verified account-to-professional association and mode in
   the future lifecycle. Never accept a buyer-supplied account ID as authority.
3. `verify_account(account_id)` retrieves through the platform key and checks
   returned ID, Standard type, details submitted, charges enabled, payouts enabled,
   active card_payments and absence of a disabled reason. It fails closed for
   missing readiness fields. Account objects do not provide a reliable mode check:
   use the validated OAuth mode and mode-partitioned persistent association.
   Readiness is a snapshot, not a promise of future payment/payout success.
4. `create_checkout_session(...)` rechecks readiness immediately before creating a
   direct charge. Derive price, currency, account ID and payment/project/party IDs
   from authorized server records. URLs must be trusted server-configured values;
   HTTPS syntax validation here is not an application redirect allowlist.

Amounts are exact positive Python integers in cents, not floats, booleans,
Decimals or numeric strings; the adapter never rounds or converts major units.
The supported currency allowlist is intentionally limited to USD, EUR, GBP, CHF,
CAD and AUD, normalized to lowercase. Each uses 100 minor units per major unit.
JPY, three-decimal currencies and unknown codes are rejected rather than silently
mispriced. The generic ceiling is 99,999,999 cents; Stripe still enforces regional,
method and currency-specific minimums/maximums and availability. See
[Stripe currency rules](https://docs.stripe.com/currencies). Expand the allowlist
only with reviewed rules and tests.

The caller supplies a durable idempotency key (1–255 characters), tied to the
same logical payment/version/account/mode and unchanged request parameters on
retry. Stripe idempotency is not a permanent application duplicate-payment ledger:
add database uniqueness and concurrency control in the later lifecycle. After a
timeout or task cancellation the worker request may still finish; reconcile or
retry with the same key, never create a fresh key blindly.

Only fixed server-built metadata is accepted: payment_id, project_id, payer_id,
payee_id, connected_account_id and payment_flow. It is placed on both Checkout
Session and PaymentIntent because Session metadata does not automatically become
PaymentIntent metadata. Use opaque record IDs, no sensitive personal data.
Metadata links records; it does not replace authorization or webhook verification.

## Test/live separation and future integration gate

Use distinct test/sandbox and live keys, OAuth client IDs, callback state storage,
account associations, idempotency records, webhook secrets and ledger namespaces.
Test OAuth must return livemode=false; live must return true. Never reuse test
accounts or codes for live. Validate both connected-account context and mode on
future signed Connect webhook events. A success URL or created Session is not
proof of payment. Completion, failure, refunds, disputes, disconnect/revocation,
reconciliation, ownership and concurrent retries remain future lifecycle work.
No adapter method captures, refunds or marks money as paid.

Tests use fabricated credentials and mock every Stripe network call. Run without
the application conftest, which imports settings and the wider application:

```sh
cd apps/api
.venv/bin/python -m unittest discover -s tests -p test_standard_connect.py -v
.venv/bin/ruff check app/services/payments/standard_connect.py tests/test_standard_connect.py
```

The test loader intentionally bypasses the legacy payments package initializer,
which imports the existing settings-backed provider. No live API, Dashboard,
secrets, actual OAuth authorization, payment, commit, push or deployment is needed
or authorized by this unit. A later reviewed lifecycle must preserve the production
gate until its complete authorization, persistence, webhook and reconciliation
behavior has been verified and separately approved for activation.
