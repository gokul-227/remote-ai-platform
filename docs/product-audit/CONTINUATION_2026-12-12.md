# Redesign continuation checkpoint — 2026-12-12

## Resume here

The user asked to commit everything before the session/token limit. All implementation work from
this continuation is committed in the `redesign/phase-0-discovery` branch and pushed to `prod`.
Do not redo the earlier discovery or claim that all redesign phases are complete.

Starting production web/API SHA was independently verified as `f228c42`. No production deployment
has been performed by this continuation yet. Check live versions before acting; another session
may subsequently deploy. Manual per-unit releases remain authorized, Actions stays disabled.

## Committed implementation

- `5ddab22`: MFA method/path exemptions (GET `/auth/me` only, not PATCH/DELETE), account/factor
  row locks to prevent concurrent replay/lockout bypass, verified Supabase session IDs, exact
  token fingerprint fallback for legacy tokens, and migration `096_analytics_mfa_rls`.
- `6daef24`: owner/admin-only company Team activity log, safe paginated responses, mutation events,
  UI panel, privacy/permission tests and a phone/browser journey.
- `7d9bd07`: additive shared typography/spacing/motion/layer/breakpoint tokens and foundation docs.
- `1cd086f`: Home loading/error/retry/checklist improvements and Jobs filter/focus/keyboard refinements.
- `1d14693`: isolated Stripe Standard direct-charge adapter with mocked tests. **Not route-wired**;
  live money movement remains gated. Complete onboarding, ledger/webhooks/refunds/disputes later.
- `3c55ad9`: repaired architecture/OpenAPI generated-doc drift and domain classification.
- `57d7278`, `2bc7b3e`: honest phase/page ledger, local performance baseline, complete Phase 2
  proposal document (all ten fields for G1–G10), issue register and owner decisions.
- `d7243f5`: patched dependency overrides/lockfile and latest decisions. npm audit now reports
  0 critical/high/low and 5 moderate entries through legacy glob 7 / ExcelJS / archiver (ISS-31).

## Verification completed

- API suite: 1456 passed, 23 skipped. Later final focused security/company/payment tests:
  46 passed plus 17 subtests. Backend lint and affected-module typechecking pass.
- Disposable PostgreSQL migrated through 096: all 12 concurrency/RLS checks passed.
- Web: 410 tests passed, including after a fresh install of the patched dependency lockfile.
- Admin: 81 tests and typecheck passed. Web typecheck passes; lint has 0 errors (warnings remain).
- Combined Chromium E2E: 101 passed, 0 failures, 9 explicitly skipped. Staff console was included.
- Separate full member-screen refinement audit: light and dark both passed (2 tests).
- Separate screenshot crawl: desktop/phone light/dark Home/Jobs/company pages (2 tests);
  Home/Jobs screenshots visually inspected.
- Generated architecture and OpenAPI drift checks pass.

## Running/final release checks

The first web image rebuild with patched dependencies failed: the server compilation selected
ExcelJS's Node streaming reader, and patched unzipper references optional `@aws-sdk/client-s3`.
`apps/web/next.config.ts` now selects ExcelJS's published browser bundle for both compilation
passes, matching the spreadsheet tools' actual runtime. This avoids adding an unrelated AWS SDK.
That final build fix still needs a successful rebuilt image plus `files.spec.ts`,
`platform.spec.ts` and `workspace-navigation.spec.ts` before production deployment. Read the actual
result, not a shell-wrapper exit alone:

```
/tmp/rap-redesign-20261212-stack-patched.log
/tmp/rap-redesign-20261212-patched-e2e.log
```

Other local evidence: `/tmp/rap-redesign-20261212-{api,web-final,admin,e2e,refinement}.log`,
`/tmp/rap-redesign-20261212-npm-audit.json`, screenshots in `/tmp/rap-redesign-20261212-screens/`.
The fresh patched-dependency unit run is `/tmp/rap-redesign-20261212-web-patched.log`.
Some temporary files may disappear between sessions; verify what remains.

A clean detached release checkout exists at `/tmp/rap-redesign-release-20261212`, currently
at `d7243f5` before this documentation checkpoint. Update it to the final `origin/prod` SHA
before running the existing `ops/deploy/manual-deploy.sh`; that script requires exact equality.
Use the already established VM/Infisical deployment configuration, never print secrets. Verify
web and API live SHA plus health after deployment and record migration 096/rollback evidence.
Do not run two deploys concurrently.

## Settled decisions and concrete dependencies

- User explicitly asked for many subagents; seven workers were used for security, foundations,
  Home, Jobs, phase coverage, payments and performance. All submitted changes were reviewed.
- English only for now: additional translation locales deliberately deferred, not blocked.
- Sentry organisation has `api`, `web`, `admin` projects and an internal Slack relay integration.
  Production API has a EU ingest DSN and webhook signing secret. Official Slack integration is
  paid; preserve the free signed-webhook path. Actual Slack delivery still needs evidence.
- TURN Oracle ingress is recorded complete in the runbook; production relay configuration exists.
  Fresh real-browser relay-candidate acceptance remains a follow-up.
- Passkey is present in the production provider list. Real-device enrollment/sign-in is pending.
- Company SSO is explicitly excluded because it costs money. Existing seats/roles + new audit log
  are the agreed G8 scope; do not introduce WorkOS SSO connections or new charges.
- User authorized inspecting/configuring **free** Stripe options and signed in to the dashboard.
  Live account **Platform setup** shows direct charges, Stripe collects processing fees from sellers,
  Stripe is responsible for losses, but **dashboard: none**; Platform profile says onboarding is
  incomplete. This is not proof of Standard OAuth eligibility. No setting, financial transaction,
  liability acknowledgement or paid option was changed. Do not click liability/legal acknowledgements
  on the user's behalf. Continue provider/configuration review before wiring the full payment flow;
  surface the choice if modern hosted onboarding replaces the earlier Standard OAuth assumption.
- Remaining phases are explicit in MASTER_EXECUTION_TRACKER.md, PRODUCT_GAP_ANALYSIS.md,
  PHASE_COVERAGE_2026-12-12.md and PAGE_REDESIGN_PROGRESS.md (69 registered hash routes, plus
  separate auth/public/admin surfaces). PWA, remaining pages, performance changes, full WCAG/manual
  review and final acceptance remain unfinished.
- The generated architecture catalog still contains legacy Render/Supabase provider descriptions;
  reconcile these with the current Oracle/WorkOS deployment in a subsequent documentation unit.

Keep the user's unrelated `.claude/`, `.open-next/` and `.wrangler/` files untouched and uncommitted.
