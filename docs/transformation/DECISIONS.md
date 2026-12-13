# Decisions

Binding decisions for the end-to-end transformation. Owner decisions recorded by earlier sessions
(`docs/product-audit/MASTER_EXECUTION_TRACKER.md`, `HANDOFF_TO_CODEX_2026-12-12.md` on the
integration branch) are carried forward here so they are not asked again.

## Owner decisions (carried forward, 2026-12-06 → 2026-12-12)

| ID | Decision | Source |
|---|---|---|
| D-01 | Look and feel: Facebook-style everywhere; Profile, Jobs and Freelance follow a LinkedIn *structure* in that theme; blue/white identity is kept. Workspace is redesigned so every tool is visible; Network lands on a people grid. | Handoff 2026-12-12 |
| D-02 | Nothing may cost money: stay within free tiers; no paid SSO, no paid Slack integration. | Tracker |
| D-03 | GitHub Actions stays disabled after the November incident; releases are manual, per unit, with local gates. | Tracker (ISS-19) |
| D-04 | The platform does not handle client→freelancer money. The Stripe Standard adapter stays unwired and `MARKETPLACE_PAYMENTS_ENABLED` stays off. | Handoff |
| D-05 | Billing has exactly five plans, no add-ons: Free · Plus €9/mo · Freelancer €12/mo · Hire €99/mo · Hire Pro €299/mo; yearly = 10× monthly. Never change live Stripe objects; list the Prices the owner must create. | Handoff |
| D-06 | Company features (G8) are seats/roles plus the Team activity log; no SSO. | Tracker |
| D-07 | MFA (G7) is optional authenticator app + backup codes, with passkeys through hosted AuthKit. | Tracker |
| D-08 | English only for now; more locales deferred. | Tracker |
| D-09 | Admin hostname is `admin.remoteaiplatform.com`. | Tracker (ISS-09) |
| D-10 | ~~Owner reviews the integration branch locally and approves before any deploy.~~ Superseded 2026-12-12: Claude may deploy tested work as it lands and restores branch protection at the end. | Handoff; owner 2026-12-12 |
| D-11 | Core identity: "find work, win it, deliver it" in one account. No current feature is removed; enhancements and additions are allowed. | Owner 2026-12-12 |
| D-12 | Two-sided product: professionals in any field (not only tech) and freelancers on one side; companies and clients hiring them on the other. Jobs are remote, hybrid and onsite. | Owner 2026-12-12 |
| D-13 | Push every piece of work to GitHub as it is done; nothing stays only on the Mac. | Owner 2026-12-12 |
| D-14 | Secret clean-up and rotation of the shell-exported credentials found on the Mac happens at the end of the programme, together with restoring branch protection. | Owner 2026-12-12 |
| D-15 | Deploy the integration-branch redesign (plus transformation fixes) once the full browser suite and release gate pass; owner reviews live, rollback available. | Owner 2026-12-12 |
| D-16 | The repository stays public. Public docs describe security fixes only after they are deployed. | Owner 2026-12-12 |
| D-17 | Job pages do not show applicant counts (the "Under 10 applicants" filter stays). | Owner 2026-12-12 |
| D-18 | "Actively recruiting" = posted directly on the platform, within 14 days, not expired (already implemented: `rap_jobs.tsx::activelyRecruiting`). | Owner 2026-12-12 |
| D-19 | Claude works on autopilot through the phases, raising questions as pop-ups only when a decision is genuinely the owner's. | Owner 2026-12-12 |
| D-20 | 2026-12-12 | Billing is exactly five plans: Free, Plus (EUR 9), Freelancer (12), Hire (99), Hire Pro (299); yearly = 10x monthly. Plus = former Premium; Freelancer = Plus + Freelancer Plus + profile boost; Hire adds employer branding, Urgent on any post, 2 extra seats, 10 messages a month; Hire Pro adds candidate search, 5 extra seats, 50 messages a month, one social/newsletter boost a month. One-off packs and sponsored top-ups stop being sold; earlier purchases keep working. | Owner (pop-up, recommended mapping) |
| D-21 | 2026-12-12 | The team activity log also records company page edits, jobs posted or closed and contract offers made by team members. | Owner (pop-up) |
| D-22 | 2026-12-12 | #earnings / #copayments are titled "Payment records": the platform records, but never holds or moves, money between clients and freelancers. | Owner (pop-up) |
| D-23 | 2026-12-13 | Orphaned stored files of accounts deleted before the erasure fix: dry run first (count and size only), delete only after the owner approves. | Privacy (stored personal files must go with the account) without an unreviewed destructive production step. |
| D-24 | 2026-12-13 | Hiring is paid, "as close to LinkedIn as possible": posting jobs and freelance projects, seeing applicants, sending contract offers and searching candidates need Hire or Hire Pro (candidate search: Hire Pro, as in D-20). Browsing people, the directory, Network, applying and freelancing stay free. Interpretation recorded by Claude: signed contracts already in progress are never blocked (legal records). | Owner answers 2026-12-13 ("only paid users can … posting jobs or checking applications or discovering entire people", "keep as close as LinkedIn"). |
| D-25 | 2026-12-13 | The hiring paywall ships behind a switch and goes live together with billing; until then hiring works as today. When it starts it applies to everything, existing posts and applicants included ("lock everything"). | Billing is off (D-05), so turning it on earlier would block every company with no way to pay. |
| D-26 | 2026-12-13 | A paid organisation's plan covers its owner, admins and recruiters within the plan's seats (Hire 2 extra, Hire Pro 5 extra); each use of a paid hiring benefit is recorded in the team activity log. | Owner chose the recommended option. |
| D-27 | 2026-12-13 | Billing go-live is wanted soon: Claude guides the owner through the remaining Stripe steps; `stripe_sync` (creates live Stripe products and prices) runs only after the owner approves it. | D-04 (no live payment change without the owner). |
| D-28 | 2026-12-13 | Billing and payment go-live is deferred: the owner decides later. Nothing in live Stripe is changed (Customer Portal still unsaved, payment and refund receipt emails off; both read on 2026-12-13). Work continues on everything else; the paid-hiring paywall is finished and merged switched off. | Owner answer, 2026-12-13. Supersedes the "soon" in D-27. |
| D-29 | 2026-12-13 | Match relevance is fixed now, alongside the UI work: unknown job data is not a match; skills are read from job text when none are listed; no evidence of fit caps the score below the recommendation threshold. Stored matches are rescored after deploy (`app.scripts.rescore_matches`). | Owner (pop-up, recommended): an AWS data engineer was shown a Swedish sales job at 93%. |
| D-30 | 2026-12-13 | Frontend redesign refines D-01 (blue/white, LinkedIn structure) rather than a new visual identity: one navigation per page, consistent widths, richer empty states, every page polished; web first, then the staff console. | Owner (pop-up, recommended) after the live audit of every route. |
| D-31 | 2026-12-13 | Hold production deployment until the billing review with the owner is complete and the owner explicitly lifts the hold. Keep production configuration and live payment objects unchanged. This supersedes automatic deployment after a green gate. | Owner instruction |
| D-32 | 2026-12-13 | Orphaned storage objects (D-23) are closed. A fresh dry run finds none; the earlier leftovers are gone and were files that were due for deletion anyway. No further action. The D-31 deployment hold stays in force; the billing review happens later, and only non-billing work continues on branches. One agent session works on the repository at a time. | Owner answer |
| D-33 | 2026-12-13 | UI redesign priority (owner): refine every page and screen end to end, enterprise level, keep the Facebook feel, and go **bolder / more visual** than the first batch: larger covers and imagery, more colour, illustrated empty states, richer dashboards. Takes priority over the remaining Phase 3 gaps. | Owner pop-up answers after the batch-1 screenshots (Home, Profile, Feed). Supersedes D-01's "no decorative gradients beyond the brand cover" for section heroes and empty-state art. |
| D-34 | 2026-12-13 | Owner lifted the D-31 deploy hold for the redesign and non-billing work once the release gate passed. Billing is switched off in production (`BILLING_ENABLED=false`; it had been on with nothing purchased), and the hiring paywall now defaults to off (`HIRING_PAYWALL_ENABLED=false`): it goes live only when the billing review switches it on. |
| D-35 | 2026-12-13 | Second full redesign, owner-directed: closest to a richer Facebook / Meta Workplace look across the public site, the member app and the staff console (admin gets the same Facebook-style treatment). Pages may be restructured and new UI widgets added where screens feel thin (small API additions allowed); imagery may use custom theme-aware SVG illustrations and self-hosted free-licence stock photos. Every feature and route stays. |
| D-36 | 2026-12-13 | For the D-35 redesign the owner authorised: deploying each batch that passes the full release gate (billing and paid hiring stay off); additive database migrations with a downgrade and tests; stock photos self-hosted and used only as decoration (never as members, companies or testimonials). |

## Transformation decisions (this programme)

| ID | Date | Decision | Why |
|---|---|---|---|
| T-01 | 2026-12-12 | Work on `transformation/end-to-end`, branched from `integrate/polish-20261212` (`d5631c3`), not from `prod`. | The integration branch holds the newest UI work (184 files) that the owner is reviewing; branching from `prod` would fork the redesign. |
| T-02 | 2026-12-12 | `docs/transformation/` is the tracker for this programme; `docs/product-audit/` stays as the detailed evidence it already is and is linked, not copied. | Avoid two diverging sets of the same documents. |
| T-03 | 2026-12-12 | Feature and endpoint inventories are generated from code (`tools/transformation/*.py`), not hand-written. | Prompt §2.3: evidence over documentation. |
| T-04 | 2026-12-12 | Keep the architecture: modular FastAPI monolith, Next.js hash app, one VM with Compose. No framework migration, Kubernetes or microservices. | Prompt §2.4; no measured reason to change, and D-02. |
| T-05 | 2026-12-12 | The four agent branches named in the handoff (profile cover/097, Workspace hub, Home second pass, five-plan billing) do not exist on origin or on disk. They are re-planned as new work, not resumed. | Verified with `git ls-remote` and a disk search. |
| T-06 | 2026-12-12 | Phase 1 strategy documents build on `docs/product-audit/PRODUCT_GAP_ANALYSIS.md` (G1–G10, owner-reviewed) rather than restarting the analysis. | Prompt §15.4: do not repeat completed work. |
