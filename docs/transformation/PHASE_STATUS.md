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

## Resume here (context-limit handoff)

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
