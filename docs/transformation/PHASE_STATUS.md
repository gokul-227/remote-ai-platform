# Phase status

Live tracker for the end-to-end transformation (master prompt §15.2). Statuses: NOT STARTED ·
IN PROGRESS · BLOCKED · IMPLEMENTED · TESTING · COMPLETED. Nothing is COMPLETED without evidence
in TEST_RESULTS.md.

**Current state: 2026-12-18.** Read `ENTERPRISE_TRANSFORMATION_MASTER_PLAN.md` first; it supersedes the
release notes below where they differ. Commit ids written before 2026-12-18 no longer resolve (D-40).

Production runs `6c77e839` (2026-12-18). The third redesign (D-38) is on `transformation/discovery-refresh`:
member app, public site and staff console are done at list level; dialogs, editors and detail screens,
the full browser suite and the release gate remain before it goes live.

| Phase | Status | Done | Remaining / next step |
|---|---|---|---|
| 0 Discovery | COMPLETED | All Phase 0 documents; inventories generated from code; baseline measured (BASELINE_REPORT, TEST_RESULTS) | Refresh inventories with `tools/transformation/*.py` when routes change |
| — P0 release of ISS-27–30 | COMPLETED | Pre-deploy E2E 11/11; fresh backup; deploy rc 0; migration 096 at head; live web/API `c63dc2a`; all app containers healthy (TEST_RESULTS) | — |
| 1 Strategy | COMPLETED | PRODUCT_STRATEGY, PRODUCT_POSITIONING, COMPETITIVE_ANALYSIS, PRODUCT_ROADMAP (owner decisions D-11, D-12) | Competitor statements must be re-checked and dated before external use |
| 2 Frontend / UX | IN PROGRESS | A-11 filter dialog (`080fa18`, `fb3bddb`); A-12 ARIA tabs (`29ecb2a`); DESIGN_SYSTEM.md | Lost work A-05; landing/Home around the five pillars; page ledger written (PAGE_LEDGER.md), close its test gaps |
| 3 Backend / API | IN PROGRESS | SEC-01 reputation fields (commit on branch) | Review remaining composite responses and exercise queued uploads end to end |
| 4 Security / privacy | IN PROGRESS | Anonymous surface reviewed; IDOR triage | Domain-by-domain object access review; AI tool review |
| 5 Infrastructure / DevOps | IN PROGRESS | Local release gate required by manual-deploy.sh (A-02) | Backup restore evidence; production latency/error export |
| 6 AI | IN PROGRESS | A-10 feedback + match-quality bands + offline evaluation harness with a synthetic regression set (MATCH_QUALITY.md); A-07 worker and polling implemented | Measure parser latency and validate recommendations against judged examples |
| 7 Feature pass | NOT STARTED | — | — |
| 8 Admin console | IN PROGRESS | Funnel totals and match score bands | Review remaining staff journeys |
| 9 Testing | IN PROGRESS | Baseline unit runs | E2E backlog A-06 |
| 10 Growth / investor | IN PROGRESS | GROWTH_STRATEGY, MONETIZATION_STRATEGY, INVESTOR_DEMO_READINESS, PRODUCT_METRICS; funnel events signup/profile/search/match now recorded (2026-12-13) | Landing page pass; acquisition source |
| 11 Final readiness | NOT STARTED | — | Restore `prod` branch protection; turn off Chrome remote debugging (chrome://inspect) and drop `--autoConnect` if no longer wanted; remove shell-exported credentials from `~/.zshenv`/launchctl and have the owner rotate them (D-14) |

## Resume here (handoff to the next agent: Codex or a new Claude session)

The owner may hand this programme to another agent at any time. Start here; do not re-ask decisions
already in DECISIONS.md (D-01…D-33), and do not redo completed phases.

**Release handoff.** 2026-12-13: D-31 lifted for non-billing work (D-34). `ed406af3` (UI redesign,
worker résumé parsing, migration 099) is live after a passing gate, a pre-deploy backup and the health gate.
Production billing is off (`BILLING_ENABLED=false` in Infisical `prod:/vm`) and the hiring paywall
defaults off. Billing go-live still needs the owner's review.
The gate passed on `ae914a4`, and again on `adf8a668` (2026-12-13: the UI redesign branch,
every step including the full browser suite: 100 passed). Later commits need their own gate run. Active nonbilling work is on `transformation/platform-quality`.

**UI redesign in progress (D-33, owner's top priority: "bolder / more visual", Facebook feel).**
Done on `transformation/platform-quality`: shell v4/v5 layers, section heroes, Home dashboard, empty
profile, Feed reaction picker, coloured network/community covers, Notifications hero, public landing,
pricing, compare plans, remote-jobs, topic/hub/guide/help/legal heroes, company cover, sign-in/join
gradient, KPI tiles (`rap-kpi`, `.v2-metric`), section-coloured pill tabs, indigo Account hero, Search
hero with category tiles, GitHub card, solid-colour avatars (`rap-av-*`), Messenger empty pane,
job detail covers (app and public), coloured list logos, company/person covers, document templates
in Workspace, staff console headers and KPIs, WCAG AA pill tabs, dark public pages, project header
band with status-coloured board columns, one illustrated empty state (`v2-empty`) on every screen,
Find talent header, readable dark toast, feed duplicate-post fix; full phone + dark crawl reviewed.
Styles are appended to `apps/web/src/figma/index.css` (newest layer last). Still to do: populated-state
polish (boards with tasks, sheet/slide editors, meeting room, contract detail) as real data appears. Verify each batch with the audit crawl
(`tests/e2e/tests/zz-audit-crawl.spec.ts`, `AUDIT_SHOTS=1`) and send screenshots to the owner.

**Next steps**

1. Billing stays paused (owner review: Stripe Prices, portal, receipt emails, VAT). Deploys follow
   the usual gate. D-32 closes the earlier orphan inventory; do not repeat cleanup.
2. Done: the queued résumé journey runs through the worker against a mock provider
   (`tests/e2e/mock-resume`, `resume-worker.spec.ts`).
3. Review remaining nonbilling A-15 response contracts. Refresh the inventory before editing.
4. Isolated recovery drill done 2026-12-13 (`ops/backup/README.md`). Page ledger written (PAGE_LEDGER.md); close the test gaps it lists. Check the combined branch with a
   fresh local E2E stack and release gate. A passing gate does not override D-31.
5. Check A-10 with independently judged examples before tuning: run `python -m app.scripts.match_eval --cases <judged.json>` (format and asks in MATCH_QUALITY.md). D-29 rescoring of stored matches in production stays pending (runbook in MATCH_QUALITY.md).
6. End of programme: restore branch protection, remove the shell secrets (owner rotates), turn off
   Chrome remote debugging and drop `--autoConnect`, tear down Docker stacks, remove `../rap-next`
   and `../rap-paywall`.


1. Read this file, MASTER_AUDIT.md and DECISIONS.md. Do not redo Phase 0 inventories; re-run
   `tools/transformation/*.py` to refresh them.
2. Docker Desktop on the owner's Mac is capped (6 CPU / 8 GB / 64 GB disk, no auto-start). Its
   CLI is `/usr/local/bin/docker` (not on the default PATH). Tear down stacks after use:
   `docker compose -p rap-e2e down -v`.
3. Deploy prerequisites: `gh variable get VM_HOST` (run inside the repo), key `~/.ssh/oci_rap`,
   Infisical project id from the filenames in `~/.infisical/secrets-backup/` (the saved CLI
   profile works). Never print secret values.
4. Claude Code sessions here restart often. Run long operations (deploys) detached:
   `perl -MPOSIX -e 'exit 0 if fork; POSIX::setsid(); exec @ARGV' script.sh` (macOS has no
   `setsid`); write a return-code file and follow the log.
5. E2E harness: start the mock with `ISSUER=http://host.docker.internal:9999/auth/v1`; after
   restarting the mock, restart the API container (it caches the mock's signing key).

### Dialogs, editors and detail screens (2026-12-18)

- All dialogs share one layout: centred title, round close button, bottom sheet on phones. Cancel is grey everywhere.
- Checked at 1440, 1280, 768, 390 and 360 px: member pages have no API errors and no sideways scrolling. Dialogs, editors and detail screens were reviewed at 1440 and 390 px; a sample of them in dark mode.
- Fixed: browser address box unusable on small phones, message box hidden behind the bottom bar on tablets, dialog backdrop offset, spreadsheet tools covering the grid on phones.
- Not reviewed visually: time-log, proposal, deliverable-review and live-call dialogs (they need contract or call data). They use the same shared dialog.
