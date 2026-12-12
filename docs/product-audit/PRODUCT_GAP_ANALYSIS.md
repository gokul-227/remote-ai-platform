# Product gap analysis — Phase 2 (2026-12-12)

Latest owner decisions (2026-12-12): keep the product English-only for now (defer G4 translations).
Stripe dashboard inspection and configuration of free options are authorized; provider eligibility and
the complete payment lifecycle still require evidence before activation.

This is the required `PRODUCT_GAP_ANALYSIS.md` deliverable for Phase 2 of `../remote-ai-platform-redesign.md`. Each G1–G10 proposal below contains the plan’s ten requested fields. It completes the proposal format, **not feature shipment or whole-programme acceptance**. The original `PRODUCT_STRATEGY_GAP_ANALYSIS.md` remains unchanged as the Dec 7 research snapshot; its obsolete approval requests and original gap descriptions do not override current owner decisions.

All G1–G10 are already authorized. Standard environment/deployment setup and manual per-unit production releases are authorized; keep GitHub Actions disabled and use recorded local quality gates. This worker performs documentation only. Preserve blue/white styling, working routes, API contracts and unrelated concurrent work. No new approval requirements are introduced for settled scope.

Evidence is bounded local source inspection plus attributed parent reports in `PHASE_COVERAGE_2026-12-12.md` and the current master tracker. Source/test presence is not runtime verification. Parent reports API/web live at `f228c42`, nonempty MFA/TURN/webhook configuration, EU Sentry configuration and live hosted-passkey entry. None of those configuration checks establish feature completeness, end-to-end notification delivery or production performance measurements. Fresh parent-reported test/browser results remain attributed rather than independently rerun here. Provider documentation/pricing statements in the payment runbook are research evidence, not newly verified provider facts or eligibility.

Priority indicates delivery order, not a newly confirmed incident severity. Each proposal includes user/business value, usability/discoverability, reliability, differentiation/product fit, estimated implementation and maintenance effort, and security considerations. Estimates are planning judgements, not measured schedules. Broad recommendations from the original reference inventory remain research context, not additional approved feature promises.

## G1 — Reliable calls through TURN

**Current implementation versus acceptance:** Source present: meeting relay credentials, `test_turn_credentials.py` and `docs/operations/turn-relay.md`. Parent reports production TURN configuration nonempty and Oracle security-list setup completed Dec 12. No new external allocation test was performed.

| Required proposal field | Assessment and remaining work |
|---|---|
| 1. The problem | Calls can fail behind strict or corporate NAT even when signaling works; configured relay infrastructure alone does not demonstrate relay success. |
| 2. The target user | Members using meetings, direct calls and channel collaboration, especially on restricted networks. |
| 3. The value | Reduces failed collaboration and support burden; reliable calls make existing workspaces useful without another calling product. |
| 4. How it fits the existing product | Extend existing WebRTC/meeting flows and retain current fallback and blue/white call controls; do not replace signaling or message history. |
| 5. Required frontend changes | Clarify connecting, relay failure, retry and fallback states; keep admission and call controls usable on phones. |
| 6. Required backend changes | Validate authenticated short-lived TURN credential issuance, expiry, revocation behavior, timeouts and relay configuration; no extra service allocation is proposed. |
| 7. Data model implications | No new product entity is required by this proposal; avoid persisting relay secrets. Review existing meeting/session retention if diagnostics are added. |
| 8. Security implications | Prevent unauthenticated relay abuse; enforce participant permissions and bounded credential lifetime; redact credentials and avoid sensitive call telemetry. |
| 9. Testing requirements | Run credential/authorization tests and controlled allocation/relay-candidate checks, then a two-peer call with restricted connectivity. Record expiry/fallback behavior; parent configuration verification is not allocation proof. |
| 10. Priority | P1 acceptance work; medium implementation/operations effort, ongoing relay bandwidth and monitoring cost. Reuse existing infrastructure within free-tier constraints; completion needs relay behavior evidence. |

## G2 — Permission-aware global search

**Current implementation versus acceptance:** Source present: `apps/api/app/domains/search/router.py`, shell typeahead and `test_search_more_groups.py`; `224632f` adds posts, groups, events and files and corrects office-result routing. Full lifecycle and performance acceptance remain open.

| Required proposal field | Assessment and remaining work |
|---|---|
| 1. The problem | Members cannot reliably discover useful content if search groups, suggestions or deep links are incomplete or expose inaccessible records. |
| 2. The target user | Visitors and members finding jobs, professionals, communities, collaboration content and their own files. |
| 3. The value | Improves discovery and time to action across existing features, with product coherence rather than another standalone search screen. |
| 4. How it fits the existing product | Use the shared shell and existing search endpoint with established hash routes and public-page contracts. |
| 5. Required frontend changes | Validate grouped suggestions, loading/empty/error states, keyboard selection/Escape/focus return, stale-response handling and result destinations including sheets/slides. |
| 6. Required backend changes | Retain permission-filtered queries, bounded pagination and escaped search inputs; measure latency/query counts before indexing or cache changes. |
| 7. Data model implications | Reuse existing searchable entities. Any later index change needs measured justification and additive migration; do not duplicate content into a new store by default. |
| 8. Security implications | Enforce anonymous/member/private-resource visibility server-side; prevent snippets or counts revealing hidden content and avoid query-sensitive logging. |
| 9. Testing requirements | Run search/privacy tests; exercise anonymous, owner, member and non-member cases, pagination, rapid queries, keyboard use and every result route. Measure representative search latency. |
| 10. Priority | P1 broad-reach acceptance; medium effort with ongoing query/index maintenance. Differentiate through connected discovery, not new infrastructure; close only with permission and navigation evidence. |

## G3 — Saved-search email alerts

**Current implementation versus acceptance:** Source/test present: `apps/api/tests/test_job_alert_email.py` covers hourly dedup; saved-search/worker infrastructure is documented. Real delivery and complete retry lifecycle are not established by this document.

| Required proposal field | Assessment and remaining work |
|---|---|
| 1. The problem | Saved searches lose value if relevant job alerts are missing, duplicated, stale or sent despite changed preferences. |
| 2. The target user | Job seekers who save searches and want timely opportunities without repeatedly searching. |
| 3. The value | Improves return engagement and opportunity discovery while avoiding noisy mail and support complaints. |
| 4. How it fits the existing product | Build on existing saved searches, notification preferences, Celery scheduling and Brevo boundary. |
| 5. Required frontend changes | Make opt-in, frequency/status, unsubscribe and no-match behavior clear within existing settings/saved searches; show actionable failure feedback without claiming delivery prematurely. |
| 6. Required backend changes | Validate matching/scheduling, per-search dedup, recipient eligibility, retries and unsubscribe checks before send; use mocked mail in isolated tests. |
| 7. Data model implications | Review existing saved-search preference and delivery-checkpoint storage; persist durable dedup state where needed with uniqueness and retention rules. |
| 8. Security implications | Honor account state and unsubscribe, limit recipient scope, sanitize links and avoid leaking another member’s search or email in logs. |
| 9. Testing requirements | Test saved search→matching→worker→mock mail, hourly dedup, retries, concurrent runs, changed preferences and empty results. Provider delivery remains distinct evidence; never test against customer recipients. |
| 10. Priority | P2 small-to-medium completion effort; ongoing provider quota/delivery monitoring. Reuse configured services and measure acceptance through correct recipient/dedup behavior. |

## G4 — Localisation

**Current implementation versus acceptance:** English UI is the existing strategy baseline; no dedicated locale catalog surfaced in the bounded source inventory. Locale-aware date formatting is not translated UI. **Owner decided English-only for now on 2026-12-12. Additional locales are deliberately deferred**, so no translation dependency blocks this release.

| Required proposal field | Assessment and remaining work |
|---|---|
| 1. The problem | English-only journeys limit comprehension and consistent task completion for members who need another language. |
| 2. The target user | Non-English members, visitors and administrators; exact target locales remain a product input. |
| 3. The value | Improves reach, usability and trust; coherent translated workflows matter more than partial decorative translations. |
| 4. How it fits the existing product | Extend existing member/admin/public/auth/notification experiences while preserving working routes, contracts and visual identity. |
| 5. Required frontend changes | Inventory strings and add catalog-backed labels, validation, feedback and locale preference; handle plurals, dates, number formats and text expansion. Locale selection is unknown; do not invent translated copy or routes. |
| 6. Required backend changes | Define locale propagation for validation/notifications and stable error codes; retain API compatibility and English fallback until locale requirements are supplied. |
| 7. Data model implications | Assess an optional user locale preference and catalog versioning; avoid translating user-authored content or persisting browser guesses as an explicit user choice. |
| 8. Security implications | Keep localization from changing authorization, consent meaning or output escaping; protect locale preference and review translated security/legal messaging. |
| 9. Testing requirements | Check catalog completeness, interpolation/plurals, fallback, preference persistence, dates, expanded layouts and screen-reader labels across full journeys once locales are known. |
| 10. Priority | P2 string inventory/architecture; P3 locale rollout after the missing locale input. XL implementation and continuing translation/review cost; approved programme, not an additional approval gate. |

## G5 — Standard Connect direct-charge payments

**Current implementation versus acceptance:** Built but unwired: `apps/api/app/services/payments/standard_connect.py`, mocked `test_standard_connect.py` and `docs/operations/stripe-standard-connect.md`. Adapter provides OAuth URL/exchange, readiness checks and direct-charge Checkout creation. `MARKETPLACE_PAYMENTS_ENABLED` remains off; provider eligibility and full lifecycle remain pending.

| Required proposal field | Assessment and remaining work |
|---|---|
| 1. The problem | Freelance work cannot complete a trustworthy payment lifecycle merely because contract states or a Checkout adapter exist. |
| 2. The target user | Professionals receiving payment and clients buying their services. |
| 3. The value | Connects marketplace work to actual payment with clear merchant responsibility and accurate status, improving usefulness without platform subscription infrastructure. |
| 4. How it fits the existing product | Settled scope: Standard Connect direct charges, default 0% platform fee, no escrow and no platform recurring cost. Do not wire the legacy manual-capture/escrow semantics into this flow or describe processing as free. |
| 5. Required frontend changes | Build account connection/readiness, checkout, pending/success/failure, receipt and refund/dispute visibility with accurate provider/account context. A success redirect must not mark payment complete. |
| 6. Required backend changes | After provider eligibility is confirmed, wire authorized OAuth callbacks, durable account association, trusted amount/account derivation, direct-charge checkout, signed account-scoped webhooks, idempotency, reconciliation and refund/dispute handling. Adapter alone is not an integrated provider. |
| 7. Data model implications | Persist mode-partitioned account links, expiring single-use OAuth state, logical payments/idempotency keys, unique webhook events and reconciliation history using safe compatible migrations; reuse existing records where suitable. |
| 8. Security implications | Validate state binding/replay protection, ownership, account/mode context, webhook signatures and amount/currency; redact tokens. Confirm actual provider eligibility and pricing/liability settings satisfy the settled constraints; this is a dependency, not a request to approve the model again. |
| 9. Testing requirements | Mock network calls for adapter tests; exercise isolated callback, duplicate/concurrent checkout, timeout recovery, webhook replay/order, disconnect, refund/dispute and reconciliation tests. Keep gate off until eligibility and complete lifecycle acceptance; never infer payment from a created Session. |
| 10. Priority | P1 provider-eligibility dependency; P2 lifecycle integration after it is resolved. XL effort and high financial/security maintenance burden. Zero platform recurring cost is a constraint to verify, not a promise of zero processing fees or liability. |

## G6 — PWA polish, with native apps separately scoped

**Current implementation versus acceptance:** Source present: `apps/web/src/app/manifest.ts`, `apps/web/src/lib/push.ts`, `apps/web/public/push-sw.js` and push tests. Inspected worker handles push/click but not offline fetch caching. Native-app delivery is not established; native apps are distinct from PWA acceptance.

| Required proposal field | Assessment and remaining work |
|---|---|
| 1. The problem | Phone users need reliable installation, navigation, notification behavior and honest offline feedback; a manifest alone is insufficient. |
| 2. The target user | Members using mobile browsers or an installed PWA. Native-app users form a separate delivery scope. |
| 3. The value | Improves repeat mobile use and resilience with existing web capabilities, avoiding duplicate product surfaces before their requirements are defined. |
| 4. How it fits the existing product | Polish the existing responsive web application and PWA; do not claim native iOS/Android apps from service-worker or standalone-browser support. |
| 5. Required frontend changes | Validate install guidance, standalone/deep-link navigation, notification opt-in/out, unsupported-device help, offline/stale status and reconnect behavior. Native features/store distribution require a separate requirements record, not assumed PWA work. |
| 6. Required backend changes | Validate push subscriptions, revoked endpoints, delivery/retry boundaries and notification targets; define safe offline synchronization semantics before adding queued mutations. |
| 7. Data model implications | Reuse push subscription records; define lifecycle/retention. Any offline cache must have explicit ownership, expiration and logout clearing. No native-app schema is implied. |
| 8. Security implications | Avoid caching sensitive member data by default; prevent cross-account cache leakage and stale unauthorized mutation replay; require user-controlled notification permission. |
| 9. Testing requirements | Test install/standalone flows, denied permission, unsubscribe, unsupported browsers, iOS behavior, notification destinations, offline/reconnect and logout/account switching on appropriate devices. Native acceptance must be separate. |
| 10. Priority | P2 PWA acceptance; L effort with browser/device compatibility maintenance. Native apps remain a distinct programme whose delivery requirements are unspecified; neither PWA completion nor native shipment is asserted. |

## G7 — Optional TOTP and hosted passkey entry

**Current implementation versus acceptance:** Source present: auth MFA, `TwoStep.tsx`, hosted WorkOS passkey entry and MFA tests in `224632f`, plus concurrent hardening. Parent verifies nonempty production MFA key and passkey presence in live provider configuration; successful device enrollment/sign-in is not proven here.

| Required proposal field | Assessment and remaining work |
|---|---|
| 1. The problem | Members need stronger optional sign-in protection without breaking existing sessions, recovery or supported provider paths. |
| 2. The target user | Members choosing an authenticator app or hosted passkey sign-in, and staff using existing security gates. |
| 3. The value | Improves account trust and reduces takeover exposure while retaining accessible recovery and adoption choice. |
| 4. How it fits the existing product | Settled scope is optional in-app TOTP with backup codes and a passkey entry through hosted AuthKit; no mandatory MFA or replacement authentication architecture. |
| 5. Required frontend changes | Validate setup QR/manual secret, confirmation, challenge, backup-code presentation/recovery, disable flow and hosted passkey launch with clear failures and focus handling. |
| 6. Required backend changes | Validate per-session challenge enforcement, narrow exemptions, provider session identity, rate limits, atomic backup-code consumption and lock-safe enrollment/disable; retain old-provider compatibility. |
| 7. Data model implications | Review migration 095 MFA storage and subsequent 096 hardening, encryption/backup-code hash handling and export/deletion classification. Additive migrations require disposable-DB validation. |
| 8. Security implications | Prevent bypass via alternate methods/routes or cross-session challenges; keep secrets encrypted/redacted, backup codes single-use and recovery no weaker than the chosen controls. |
| 9. Testing requirements | Run MFA/session/security and PostgreSQL race tests, setup/challenge/recovery/disable journeys, provider-disabled fallbacks and real-device hosted passkey registration/sign-in. Report configuration evidence separately. |
| 10. Priority | P1 hardening and lifecycle acceptance; medium effort with ongoing provider/recovery maintenance. Existing owner authorization covers this scope; no new approval request. |

## G8 — Organisation seats and audit log

**Current implementation versus acceptance:** Source present: company members/roles/invitations, `apps/api/app/domains/billing/team.py`, company audit endpoint and `OrganisationAudit.tsx`. Parent’s current tracker reports company activity browser flow including phone overflow and removed-member denial, plus PostgreSQL checks; those are attributed results, not rerun here.

| Required proposal field | Assessment and remaining work |
|---|---|
| 1. The problem | Companies need understandable seat usage and trustworthy membership-change history without ambiguous access or invite races. |
| 2. The target user | Company owners/admins managing teams, and members receiving or accepting invitations. |
| 3. The value | Improves operational accountability and reduces team-management confusion within existing company workspaces. |
| 4. How it fits the existing product | Settled G8 scope is seats/roles plus organisation audit log; no SSO or paid company SSO delivery is required. Preserve existing free behavior and billing gates. |
| 5. Required frontend changes | Validate seat usage/availability and enforcement copy plus paginated Team activity, loading/empty/error/retry states, phone layout and role-aware controls. |
| 6. Required backend changes | Validate server-side role/tenant checks, seat accounting and invite concurrency, and transactional audit recording for invitation/acceptance/decline/role/removal events. Do not add a new SSO system. |
| 7. Data model implications | Reuse organisation membership, seat entitlements and AuditEvent records; define stable ordering, actor/history behavior and retention without allowing historical data to escape tenant boundaries. |
| 8. Security implications | Enforce owner/admin audit access in the backend, deny removed/non-member/cross-org access and limit sensitive audit payloads. Seat UI visibility never substitutes for authorization. |
| 9. Testing requirements | Run organisation tests and PostgreSQL invite/seat races; assert each mutation’s event, atomic failure, pagination/order, role denials and phone rendering. Retain parent browser evidence with its tested snapshot. |
| 10. Priority | P1 security/concurrency acceptance; P2 remaining UX/history cases. Medium-to-large effort, moderate audit retention/permission maintenance; excluded SSO is not an outstanding gap. |

## G9 — Member content analytics

**Current implementation versus acceptance:** Source present: `apps/api/app/domains/analytics/views.py`, migration 094, analytics UI/beacon and `test_member_analytics.py`; subsequent RLS/concurrency work is recorded by the parent. Counts are not independently validated by this document.

| Required proposal field | Assessment and remaining work |
|---|---|
| 1. The problem | Creators and hirers lack useful feedback when profile, post or job views are absent, inflated or exposed to the wrong member. |
| 2. The target user | Professionals, content creators and hirers assessing reach of their own content. |
| 3. The value | Makes existing publishing/hiring activity more understandable with restrained counts rather than speculative insights or tracking claims. |
| 4. How it fits the existing product | Extend existing profile and hiring/content screens; present count definitions and time windows consistently with current analytics routes. |
| 5. Required frontend changes | Validate ownership-visible cards, understandable count labels/windows, zero/loading/error states and accessible mobile charts or tables. |
| 6. Required backend changes | Validate daily deduplication, exclusion/visibility rules, owner-only aggregates, bounded time windows/query cost and concurrent view writes. |
| 7. Data model implications | Review ContentView/migration 094 uniqueness, indexes, retention and deletion/export classification; validate subsequent RLS migration without inferring production application. |
| 8. Security implications | Prevent cross-owner access, private-content leakage and unnecessary viewer identity exposure; restrict direct table access and avoid misleading precision. |
| 9. Testing requirements | Run analytics, beacon, privacy/RLS and PostgreSQL dedup tests; check repeated/concurrent views, date boundaries, deleted/inactive content and owner/non-owner access. Measure aggregate-query cost. |
| 10. Priority | P2 acceptance and query/UX refinement; medium effort with storage/retention and query maintenance. Counts support product differentiation only when semantics and privacy are verified. |

## G10 — Accessibility statement and WCAG 2.2 AA flow audit

**Current implementation versus acceptance:** Source present: public `/accessibility` page, `legal_content.ts`, `tests/e2e/tests/accessibility.spec.ts` and focus tests. Current axe coverage targets eight public routes with WCAG 2/2.1 tags and serious/critical failure filtering; no whole-product 2.2 AA conformance is claimed.

| Required proposal field | Assessment and remaining work |
|---|---|
| 1. The problem | Members can be excluded by keyboard, screen-reader, contrast, dialog, reflow or touch-target defects despite a published accessibility goal. |
| 2. The target user | Visitors, members and administrators using assistive technology, keyboards, zoom or touch devices. |
| 3. The value | Improves task completion, consistency and trust across all product areas; reduces repeated component defects and support burden. |
| 4. How it fits the existing product | Extend the existing shared kit and blue/white tokens through Phase 9 and each page unit; retain the accessibility statement as honest guidance, not a certification. |
| 5. Required frontend changes | Fix evidenced semantics, labels, focus/return, drawer/dialog behavior, errors, reduced motion, contrast and targets; update statement limitations as findings are resolved. |
| 6. Required backend changes | Preserve meaningful validation/error responses and server-side behavior supporting accessible UI; backend permissions must remain unchanged by presentation fixes. |
| 7. Data model implications | No new user-data model required. Maintain a route/state/criterion findings ledger with reproduction, severity and retest evidence in documentation. |
| 8. Security implications | Ensure hidden or disabled UI does not replace authorization; accessible confirmations and error feedback must not expose sensitive records or weaken consequential-action controls. |
| 9. Testing requirements | Expand axe to authenticated/admin/editor/overlay states and applicable 2.2 criteria; record all impacts. Manually test keyboard, screen reader, zoom/reflow, contrast and touch; run Chromium plus another engine and representative devices. |
| 10. Priority | P1 shared blocking accessibility defects; P2 full flow audit alongside pages. Medium programme effort and continuing regression/review cost; completion requires scoped findings/retest evidence, not zero serious axe findings alone. |

## Completion and validation boundary

Next delivery order: finish G1/G7/G8 security and behavior acceptance, validate G2/G3/G9 cross-feature journeys, and integrate G10 checks into every page unit. Resolve G5 provider eligibility before wiring the approved payment lifecycle; prepare G4 string coverage while the target-locale question remains open; deliver bounded G6 PWA work with native-app requirements separate. This does not postpone already authorized implementation or reopen settled decisions.

The documentation check parses G1–G10 and requires each of the ten named fields exactly once, in order, with nonempty content; it also checks a current-implementation/acceptance statement per proposal. All 100 fields are present. No product tests, provider calls, credentials, migrations, production operations, commits or pushes were used for this deliverable. Only this file was written; the original strategy snapshot and global tracker were not edited by this worker.
