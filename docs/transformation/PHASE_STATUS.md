# Phase status

Live tracker for the end-to-end transformation (master prompt §15.2). Statuses: NOT STARTED ·
IN PROGRESS · BLOCKED · IMPLEMENTED · TESTING · COMPLETED. Nothing is COMPLETED without evidence
in TEST_RESULTS.md.

Branch: `transformation/end-to-end` (pushed to origin). Production: `c63dc2a` (deployed and verified 2026-12-12 ~22:40 UTC).

| Phase | Status | Done | Remaining / next step |
|---|---|---|---|
| 0 Discovery | COMPLETED | All Phase 0 documents; inventories generated from code; baseline measured (BASELINE_REPORT, TEST_RESULTS) | Refresh inventories with `tools/transformation/*.py` when routes change |
| — P0 release of ISS-27–30 | COMPLETED | Pre-deploy E2E 11/11; fresh backup; deploy rc 0; migration 096 at head; live web/API `c63dc2a`; all app containers healthy (TEST_RESULTS) | — |
| 1 Strategy | COMPLETED | PRODUCT_STRATEGY, PRODUCT_POSITIONING, COMPETITIVE_ANALYSIS, PRODUCT_ROADMAP (owner decisions D-11, D-12) | Competitor statements must be re-checked and dated before external use |
| 2 Frontend / UX | IN PROGRESS | A-11 filter dialog (`080fa18`, `fb3bddb`); A-12 ARIA tabs (`29ecb2a`); DESIGN_SYSTEM.md | Lost work A-05; landing/Home around the five pillars; page ledger |
| 3 Backend / API | IN PROGRESS | SEC-01 reputation fields (commit on branch) | Response-model sweep; resume parsing on worker |
| 4 Security / privacy | IN PROGRESS | Anonymous surface reviewed; IDOR triage | Domain-by-domain object access review; AI tool review |
| 5 Infrastructure / DevOps | IN PROGRESS | Local release gate required by manual-deploy.sh (A-02) | Backup restore evidence; production latency/error export |
| 6 AI | NOT STARTED | — | Matching evaluation (A-10) |
| 7 Feature pass | NOT STARTED | — | — |
| 8 Admin console | NOT STARTED | — | — |
| 9 Testing | IN PROGRESS | Baseline unit runs | E2E backlog A-06 |
| 10 Growth / investor | NOT STARTED | — | — |
| 11 Final readiness | NOT STARTED | — | Restore `prod` branch protection; turn off Chrome remote debugging (chrome://inspect) and drop `--autoConnect` if no longer wanted; remove shell-exported credentials from `~/.zshenv`/launchctl and have the owner rotate them (D-14) |

## Resume here (handoff to the next agent: Codex or a new Claude session)

The owner may hand this programme to another agent at any time. Start here; do not re-ask decisions
already in DECISIONS.md (D-01…D-22), and do not redo completed phases.

**Branches.** `transformation/end-to-end` = what is on `prod` (`88c5df5`, deployed 2026-12-13).
`transformation/next` (worktree `../rap-next`) = work after that: five-plan billing (D-20, migration
098), team activity log (D-21), "Payment records" (D-22). It needs the release gate (with `E2E=1`) and a
deploy; then fast-forward `prod` and `transformation/end-to-end` to it.

**Next steps, in order** (keep this list current after every batch):
1. Privacy fix (D-23): `erase_account` also purges the member's stored files (draft applied on
   `transformation/next`); gate + deploy; then a dry run listing orphaned objects of earlier deleted
   accounts (count and size only) for the owner to approve before anything is deleted.
2. Hiring paywall (D-24…D-26) behind a switch that turns on with billing; owner/admin/recruiter seats.
3. Billing go-live (D-27), one release with the paywall: owner connects Chrome (remote debugging on,
   session restarted) so Claude can read the Stripe settings (public details, Customer Portal,
   customer emails); VAT not decided, so `STRIPE_TAX_ENABLED=false`; `stripe_sync --dry-run` shown to
   the owner before the real run (creates 6 live prices); then `BILLING_ENABLED=true`, `billing_smoke`,
   owner's real-card test on Plus, refund.
4. Screenshots of Home, Feed, Notifications, Messages, Settings, Jobs, Pricing (phone/desktop,
   light/dark, test stack only) sent to the owner.
5. A-15 remaining untyped endpoints (mostly projects); A-07 resume parsing on the worker; A-10 AI
   evaluation; backup restore drill; Phases 10–11 docs.
6. End of programme: restore branch protection, remove the shell secrets (owner rotates), turn off
   Chrome remote debugging and drop `--autoConnect`, tear down Docker stacks, remove `../rap-next`.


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
