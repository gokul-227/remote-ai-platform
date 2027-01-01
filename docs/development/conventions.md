# Conventions

## Branches

Feature branch → `dev` (CI only) → `prod` (deploys). `enforce-branch-flow.yml` checks the order. Commit
small, tested changes; never commit secrets (see [secrets-and-config](../operations/secrets-and-config.md)).

## Backend

- One package per bounded context in `app/domains/`; routers under `/api/v1`.
- Every endpoint declares a Pydantic `response_model`; public endpoints use public-only schemas (the schema
  is the privacy filter and the typed contract — ADR-004).
- One member account: roles `ENGINEER` and `COMPANY` pass the same gates; ownership checks decide who may
  act. Staff endpoints require `ADMIN`; every staff mutation writes `audit_events` with a reason.
- AI calls go through LiteLLM only and reserve then settle quota (`services/ai/metering.py`). Assistant
  tools declare their kind; consequential writes need user confirmation.
- Every AI prompt is registered with a key and version (`register()` in `services/ai/prompts.py`) and sent
  with `AIService.run(template, text)`, so `ai_usage_logs` records which prompt version answered. Changing a
  prompt's text means raising its version and updating `tests/test_prompt_registry.py`. Each prompt has an
  evaluation set of at least 20 synthetic cases in `services/ai/evals.py` that checks shape and grounding
  (no invented employers, skills or tools; unsafe code never approved). CI runs it with a reference model;
  `python -m app.services.ai.evals [key ...]` scores the live model (needs AI keys; pass mark 90%).
- Contract and milestone state changes only via `app/domains/contracts/lifecycle.py`. Money movement stays
  behind `MARKETPLACE_PAYMENTS_ENABLED`.
- Contract rates and milestone amounts are also stored exactly in cents (`rate_amount_cents`, `amount_cents`;
  migration `110_money_cents`). ORM writes keep both equal (`to_cents`, half up); the daily worker task
  `contracts.backfill_money_cents` fills older rows; responses read the cents only with `MONEY_READ_CENTS=true`
  (same JSON numbers). Write amounts through the ORM, or set both columns. The float columns stay.
- User-supplied links must be http(s) (`HttpUrlIn` server-side, `safeHref` client-side).
- New user-linked tables must be classified in the data export (`auth/export.py`); a test fails otherwise.
- Background work is a Celery task recorded in `task_runs`; never rely on Redis as the record.
- Catch the errors you expect (a provider's error answer, a network fault, a bad body) and handle them
  quietly; a broad `except Exception` kept for best-effort work logs with `logger.exception` (no personal
  data in the fields) so the fault reaches Sentry, and the member sees the same answer. WorkOS calls list
  their expected errors in `workos_client.PROVIDER_ERRORS`. A database fault while checking a sign-in is
  503, never a 401 that would sign the member out.

## Frontend

- Product UI in `apps/web/src/figma`, hash-routed. A new screen needs a route in `App.tsx`, an entry in the
  navigation catalog (`rap_shell.tsx`), a feature in `tools/architecture/product.yaml`, and — if the
  assistant should open it — an entry in `SCREENS` in `apps/api/app/domains/assistant/tools.py`.
- Own CSS/Tailwind utilities, no component library. Data fetching through `useApi` (keyed by account,
  path and params — ADR-001).
- Copy says "professional", never "engineer". No escrow claims, no "personal picks", no unverified numbers;
  unfinished features are labelled honestly ("Coming soon") behind a feature flag.
- Strict CSP; no third-party scripts; no `dangerouslySetInnerHTML` with user content.

## Docs

Update the matching page in `docs/` in the same change as the behaviour. Run `make docs-sync` after changing
routers or `tools/architecture/*.yaml`.
