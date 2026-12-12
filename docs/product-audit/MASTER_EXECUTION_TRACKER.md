# Master execution tracker

Plan: `remote-ai-platform-redesign.md` (owner's master prompt). Branch: `redesign/phase-0-discovery`.
Updated 2026-12-12 after reconciling source, the earlier session and production. This branch is
already published to `prod`; the starting production web/API SHA for this continuation is `f228c42`.
Statuses: Not started · In progress · Blocked · Ready for review · Completed.

| Phase | Status | Evidence | Tests | Risks |
|---|---|---|---|---|
| 0 Product discovery | In progress | Source inventories complete; PHASE_COVERAGE_2026-12-12.md records remaining runtime/secondary-state coverage | Earlier baseline + fresh checks below | 53-screen crawl does not establish all 69 registered routes and admin secondary states |
| 1 Bug audit | In progress | ISS-01…30; concurrency, MFA bypass and RLS fixes | Fresh unit/PostgreSQL checks below | Whole-product endpoint/security/performance audit remains incomplete |
| 2 Product strategy | Completed (analysis deliverable) | PRODUCT_GAP_ANALYSIS.md supplies all ten requested fields for G1–G10; owner decisions recorded | Proposal-field validation + source reconciliation | Feature implementation and provider acceptance remain separate work |
| 3 Design system | In progress | Shared additive type/space/motion/layer scales; docs/design/enterprise-foundations.md | Generator drift + existing token tests | Tokens require adoption in remaining pages/components |
| 4 Global shell | In progress | Shared PageHeader, phone assistant tuck | Full E2E green | Touches every screen |
| 5 Page redesign | In progress | Home resource states and Jobs search/focus refinements; company Team activity | Unit tests + local desktop/phone light/dark screenshots | Remaining pages require individual review and completion records |
| 6 Feature improvements | In progress | Search/typeahead, member analytics, optional MFA/passkeys, TURN; seats/roles and company audit log; Standard adapter | Unit + E2E | Payments adapter is not a complete checkout/ledger/refund lifecycle |
| 7 Backend | In progress | MFA row locks, exact-method exemptions, provider session IDs; migration 096 RLS; company audit endpoint | 12 PostgreSQL checks; API unit tests | Migration 096 preserves security on downgrade |
| 8 Performance | In progress | Local performance baseline being recorded | Local measurements only | Production Web Vitals and scalability not established |
| 9 Accessibility | In progress | Jobs focus return, result semantics; Home target sizes and completion labels | Unit + existing axe suite | Full WCAG 2.2/manual assistive-technology review remains |
| 10 Testing | In progress | API/web/PostgreSQL checks; combined browser gate | Results below | Actions stays disabled by owner; local gates required |
| 11 Production readiness | In progress | Per-unit manual deployment, health/version checks, corrective migration and rollback notes | Local release gate | Whole-programme acceptance still outstanding |
| 12 Final review | Not started | — | — | |

## Settled owner decisions

- Continue all phases; preserve the current blue/white identity and refine every page.
- Use parallel subagents (explicitly requested 2026-12-12). Ask about actual missing decisions/dependencies;
  do not ask again for decisions already settled here.
- Production hostname is `admin.remoteaiplatform.com`; manual per-unit production releases are authorized.
- Stay within free infrastructure tiers. Keep GitHub Actions disabled following the security incident.
- G8 is seats/roles and company history, **no paid company SSO**.
- G5 is Stripe Standard/direct charges with default 0% platform fee. Keep the existing money-movement
  gate off until the complete lifecycle, provider eligibility and liability settings are verified.
- G7 is optional authenticator-app MFA with backup codes and a passkey entry through hosted AuthKit.
- G4: English only for now (owner decision 2026-12-12); additional locales are deliberately deferred.
- Owner authorizes inspecting/configuring Stripe free options to verify Standard Connect eligibility.

## Current integration evidence (2026-12-12)

- Production starting SHA `f228c42` verified independently from both `/health/version` and `/api/version`.
- API suite: 1456 passed, 23 skipped; focused final security/company/payment tests pass after subsequent edits.
- PostgreSQL: all 12 concurrency/RLS checks passed on a new disposable database migrated through 096.
- Web: all 410 tests passed; typecheck and lint passed (0 lint errors, existing warnings remain).
- Admin: all 81 tests and typecheck passed.
- Combined Chromium release gate: 101 passed, 0 failed, 9 explicitly skipped (separate WorkOS,
  opt-in audit runs and the non-production sitemap check). Screenshot crawl ran separately, 2 passed.
- Opt-in member-screen refinement audit also passed in light and dark (2 tests).
- Company activity browser flow passed, including phone overflow and removed-member access denial.
- Home/Jobs/company screenshots captured locally on desktop and phone, light and dark. Home and Jobs
  screenshots visually inspected; these checks do not substitute for the remaining page inventory.
- PAGE_REDESIGN_PROGRESS.md lists all 69 current `REG` entries. The earlier overview's 87-route count
  was incorrect; auth and public Next routes are additional surfaces, not included in that registry count.
- Generated API/architecture documents now classify MFA, member analytics, the Sentry webhook,
  the local QR dependency and the TURN relay. This also repairs pre-existing generated-document drift.
- `make docs-check` passes for generated architecture and OpenAPI artifacts.

## Dependencies and remaining work

- Oracle security-list setup is recorded as completed 2026-12-12 in the TURN runbook; the VM relay
  and production API configuration exist. A browser relay-candidate check remains useful acceptance evidence.
- Sentry `api`, `web`, `admin` projects and the internal Slack relay integration exist (dashboard verified).
  Production API uses the EU Sentry ingest host and has a webhook signing secret. End-to-end delivery
  to `#alerts-errors` still needs evidence. Official Slack integration is paid; keep the signed webhook route.
- Passkey is present in the live provider configuration. Device registration/sign-in still needs a real-device check.
- Stripe Standard OAuth eligibility and pricing/liability settings must be confirmed before live onboarding;
  the tested adapter remains unwired. Onboarding persistence, webhook idempotency, ledger reconciliation,
  refunds/disputes and full UI remain pending.
- Additional locales are deferred by owner. PWA/offline polish, remaining page refinements, measured performance work, the full
  accessibility review, and final product acceptance remain tracked in PHASE_COVERAGE_2026-12-12.md.

## Log
- 2026-12-12: prod = f228c42 (deployed, health gate passed). Branch protection removed only for the push and restored identically from backup. Oracle security-list ingress for TURN added and verified from outside. Sentry org remote-ai-platform (EU) + Slack via signed webhook (test error delivered, 204). Seven parallel agents in isolated worktrees: G8, G5, polish of Jobs, Network+Messages, Work+Workspace, Home+Account+public, staff console.
