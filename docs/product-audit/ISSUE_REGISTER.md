# Issue register (initial, Phase 0)

Severity: S1 critical · S2 high · S3 medium · S4 low. Phase 1 will verify each with a live/local reproduction.

| ID | Sev | Area | Issue | Evidence | Proposed action | Needs approval |
|---|---|---|---|---|---|---|
| ISS-01 | S2 | Calls | **Fixed 2026-12-07 (coturn relay, docs/operations/turn-relay.md)** — WebRTC calls used free STUN only, no TURN: calls fail behind symmetric NAT / corporate networks | `apps/api/app/domains/meetings/router.py:728` (Google STUN only), `rap_collab.tsx:2428` | Offer Jitsi fallback prominently; evaluate free TURN | Infra |
| ISS-02 | S2 | Auth | Dual auth providers (Supabase + WorkOS) during migration; Google OAuth client was deleted | `auth/supabase_auth.py`, `workos_router.py` | Out of redesign scope; track owner action | Yes (auth) |
| ISS-03 | S3 | UX | Native `confirm()/alert()` in 11 places | grep `apps/web/src/figma` | Replace with accessible modal | No |
| ISS-04 | S3 | A11y | 362 buttons, many without explicit `type`; 5 `<img>` without `alt` | grep | Fix during page redesign; axe in E2E | No |
| ISS-05 | S3 | UX | Reviews & Deliverables are tabs of another page with the same heading → disorienting | feature-audit.md | Own headings in Work redesign | No |
| ISS-06 | S3 | UX | Members without org see 404-backed empty states across hiring screens, with network errors in console | feature-audit.md | Gate hiring nav behind clear "set up organisation" CTA | No |
| ISS-07 | S3 | Visual | Inconsistent spacing/type rhythm and 5 ad-hoc breakpoints (colours are token-mapped) | EXISTING_DESIGN_SYSTEM.md | Phase 3 tokens | No |
| ISS-08 | S3 | Perf | Large lazy chunks (single module per area of 2–3k lines) | TD-01 | Split per screen | No |
| ISS-09 | S4 | Admin | Hostname in plan (`remoteauplatform`) differs from repo (`remoteaiplatform`) | `apps/admin` deploy docs | Confirm with owner | Owner |
| ISS-10 | S4 | Search | Global search is a single endpoint; no people/groups/docs facets verified | search domain (1 route) | Phase 6 improvement | No |
| ISS-11 | S4 | Tooling | `npm run lint` in apps/web lints untracked `.open-next/` and `.wrangler/` build output → 1,354 false errors locally | BASELINE.md | Add both to ESLint ignores | No |

Security quick scan (no findings needing immediate action): `.env` is gitignored and untracked; CORS from
settings; request query secrets scrubbed before Sentry; rate limiting present in `main.py` and several
routers; `dangerouslySetInnerHTML` used only for JSON-LD (escaped `<`) and the theme boot script. A full
Phase 1 security audit (authz per endpoint, IDOR, upload validation, SSRF in browser/news fetchers) is pending.

## Phase 1 findings (local E2E stack, 2026-12-06)

Baseline E2E on unmodified `prod`: **71 passed, 16 failed** (Chromium). GitHub Actions is disabled repo-wide
since the November incident, so this suite had not guarded releases since 27 Nov and had drifted from the UI.

| ID | Sev | Area | Issue | Status |
|---|---|---|---|---|
| ISS-12 | S2 | Privacy | Suspended/deactivated members still listed in anonymous `GET /engineers` and `/engineers/search` | **Fixed** (`engineers/repository.py` joins `users.is_active`; `tests/test_people_search_inactive.py`) |
| ISS-13 | S2 | Messaging | Floating assistant button covers the chat **Send** button (unclickable; Enter still worked) | **Fixed** (composer reserves 72px) |
| ISS-14 | S3 | Feed | Post search, sort and audience unreachable since 08ec88e (tabs removed) | **Fixed** per owner: controls card above the single stream |
| ISS-15 | S3 | A11y | Job match heading 4.28:1 (light) / 2.57:1 (dark) contrast | **Fixed** (`--rap-primary-text`) |
| ISS-16 | S3 | Profile | Cover banner narrower than the card (fixed height + aspect-ratio) | **Fixed** |
| ISS-17 | S4 | Jobs | "1 results" | **Fixed** |
| ISS-18 | S3 | Tests | 14 E2E specs drifted from UI copy/structure (More… menu, settings tab names, Office titles, workbook format) | **Fixed** — specs updated, features verified present |
| ISS-19 | S2 | Ops | GitHub Actions disabled → no CI/E2E gate, manual deploys | Open — owner decision (see tracker) |
| ISS-20 | S3 | Repo | Repository is public while incident notes say all repos were made private on 27 Nov | Open — owner to confirm intended |
| ISS-21 | S4 | A11y | Filter drawer is `role=region`, not a modal dialog, though it overlays the page | Open — Phase 9 |

## Owner-requested enhancements (2026-12-06)
- Jobs: keyword **+ location** search row; filter panel gains **Distance** (browser location, 10–250 km) and **Minimum yearly salary**.
- Freelance (`#work`): keyword + location search, quick filter chips and the full Jobs filter panel, always limited to contract/freelance.

## Phase 1 screen audit (all 53 member screens × desktop/phone × light/dark, 2026-12-07)
No page errors on any screen. Fixed in this unit:

| ID | Sev | Issue | Status |
|---|---|---|---|
| ISS-22 | S2 | Phone: floating assistant button covered primary actions (e.g. Post a job "Continue") | **Fixed** per owner: 44px on phones/tablets, tucks away on scroll down until scroll up |
| ISS-23 | S3 | Inconsistent page headers (6 screens bare or none) | **Fixed** per owner: shared `PageHeader` card (`rap_kit.tsx`) on Workspace, Code review, Company profile, Files, My network, Invitations |
| ISS-24 | S3 | No main heading on Feed, Jobs, Network, Invitations, Files | **Fixed** (visible or screen-reader h1) |
| ISS-25 | S4 | 14 E2E specs always skipped locally (staff console, WorkOS, refinement audit) | Run and green; auth-workos Google selector drift fixed |
| ISS-26 | S4 | Expected 404s (`/engineers/me`, `/matching/*` without profile) logged as console errors | Open (TD-08; changing to 200 alters tested contracts) |

## Resumed audit (2026-12-12)

| ID | Sev | Issue | Status / verification |
|---|---|---|---|
| ISS-27 | S1 | Path-only MFA exemption for `/auth/me` also allowed PATCH and DELETE without a second factor | Fixed with explicit method/path pairs; regression checks preserve GET while refusing edits/deletion |
| ISS-28 | S2 | Concurrent code verification could reuse a backup code or lose failed-attempt/lockout updates | Fixed with account/factor row locks; PostgreSQL tests prove one successful use and a lock after five concurrent failures |
| ISS-29 | S2 | Supabase session claim omitted from MFA identity; issuance-time fallback mixed sessions and lost verification on refresh | Fixed verified top-level `session_id`; legacy tokens bind to their exact fingerprint; malformed claims rejected |
| ISS-30 | S2 | Analytics/MFA tables added by 094/095 omitted repository-required RLS | Corrective migration 096; all public-table RLS checks pass on a disposable migrated PostgreSQL database |

The company Team activity endpoint is owner/admin-only, paginated and scoped to one organisation.
Its response excludes raw audit payloads, emails, IPs and platform-admin history. Role-change/no-op,
membership removal and cross-company access are covered by API tests; the rendered history and phone
layout are covered by an isolated browser journey.

## Dependency audit during release preparation (2026-12-12)

GitHub reported ten open alerts when the tested branch was pushed. Compatible overrides now resolve
`cross-spawn` to 7.1.1, `unzipper` to 0.12.5, modern `glob` to 14.0.6, `terser` to 5.51.3 and modern
`minimatch` to 11.0.10. The lockfile audit reports no critical/high findings after those updates.

**ISS-31 (S3, open):** five moderate npm audit entries remain through the legacy glob 7 / ExcelJS /
archiver dependency chain (GHSA-c6wh-w8c3-cv3g). Older glob 7 callers are not forced onto the incompatible
glob 14 API. Track the upstream upgrade or a separately tested replacement; do not report the dependency
tree as vulnerability-free. The relevant ignore-pattern handling needs a reachability review before
treating this as a runtime exploit or closing it.
