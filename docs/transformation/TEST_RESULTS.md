# Test results

Evidence log for the transformation, newest first. Each entry records what ran, on which commit,
and the actual result. A failure is recorded as a failure, with its cause once known.

## 2026-12-12

### Production release of `c63dc2a` (ISS-27–30) — SUCCEEDED

- Pre-checks: E2E 11/11 on `c63dc2a` (below); on-demand encrypted backup succeeded 22:03 UTC.
- `ops/deploy/manual-deploy.sh` (run detached): images built for arm64, shipped, migration
  `095_user_mfa -> 096_analytics_mfa_rls` applied, health gate passed, exit code 0.
- Independent verification: `/health/version` and `/api/version` both `c63dc2a`;
  `/health/ready`, `/`, `/remote-jobs`, admin console all HTTP 200; api, web, admin, worker
  containers healthy; `alembic current` = `096_analytics_mfa_rls (head)`.
- A first attempt was cut off locally while shipping images (session restart) before anything
  reached the VM; production stayed on `f228c42` until the second, detached run.

### Release gate on `transformation/end-to-end` @ `4abdc13` — PASSED

`ops/deploy/release-gate.sh`: api-lint, api-types, api-tests (1,477 passed, 23 skipped, 91%
coverage), web-lint, web-types, web-tests (442 passed), admin-types, admin-tests (93 passed),
docs-drift — all pass. A false "MinIO did not start" warning was printed although MinIO was
serving; fixed in `92bac51`.

### E2E on `origin/prod` @ `c63dc2a` (pre-deploy check) — PASSED after harness fixes

Specs `files`, `platform`, `workspace-navigation` (Chromium), required by the earlier handoff
before releasing the ExcelJS build fix.

| Run | Result | Cause |
|---|---|---|
| 1 | 11 failed at sign-up | Harness: mock auth started without the documented `ISSUER` |
| 2 | 11 failed at sign-up | Harness: API had cached the signing key of the first mock instance; fixed by restarting the API container |
| 3 | **11 passed** (21.7 s) | — |

Neither failure was a product defect: a token from the mock was accepted by the API (`/auth/me`
200) once the harness was configured as documented.

### SEC-01 regression (`tests/test_project_management.py`)

Fails against the previous `router.py` (another member sees `project_id`/`reviewer_id`), passes
with the fix; the whole file passes (7 tests).

### A-11 filter dialog (`job_filters.test.tsx`, `work_refinement.test.tsx`)

Fails against the previous `JobFilters.tsx` (no element with role dialog), passes with the fix
(7 tests). Focus-in and focus-return are asserted.

### Initial baseline run (before any change)

API run with `-x` stopped at 1,076 passed, 1 failed: `test_resume_upload_succeeds_and_stores_url`
needs object storage on `localhost:9000`, which was not running. Environmental; the test passes
when MinIO is available (see release gate above). Web 442 passed; web typecheck clean; admin
93 passed.


## 2026-12-13 combined branch checks

- Production version endpoints both reported `7776ed9`. API readiness returned HEALTHY.
- API suite started before the storage changes and integration merge. 1,490 passed, 23 skipped,
  22 warnings. A closed logging stream error followed the pytest summary during teardown.
- Admin suite after the generated-match label correction passed 95 tests.
- At `8307252`, API lint and 52 focused tests passed across deletion, storage, resume uploads,
  cleanup review IDs, match relevance and score bands. The full combined gate is pending.
- The local Chromium showcase passed and produced 40 images. ZIP integrity checked.
  The running test stack predates the combined build.


## 2026-12-13 release candidate verification

The combined gate on `8307252` failed nine Chromium tests. After the mobile layout and
settings journey changes, the recorded gate for `ae914a4` passed API lint, types and
tests (1,515 passed, 23 skipped), web lint, types and tests (481 passed), admin types
and tests (95 passed), docs drift and Chromium (103 passed, 10 skipped).
The standalone showcase also passed. D-31 holds deployment independently of tests.


## 2026-12-13 nonbilling follow-up

- Two résumé replacement regressions reproduced before the change. The focused API suite
  passed 58 tests after the change. Ruff, mypy (283 files) and docs drift checks passed.
- A local Chromium journey passed in 7.3 seconds including setup, acceptance, messaging
  in both directions and persistence after reload.
- Five synthetic restore failure cases reproduced false success before the change.
  All six cases including a valid fixture passed afterward. Bash syntax passed.
  This exercises the verification logic only. A complete isolated restore remains open.
- B-06 field messages passed the full web suite (483 tests in 94 files), TypeScript and targeted ESLint.


## 2026-12-13 job search and worker verification

- Job and SEO tests passed 190 cases. Résumé and hardening tests passed 31 cases.
- PostgreSQL 17 passed 23 tests in six suites and a separate two-session upload race test.
  The job scale and landing suites passed again with the replacement test. Each run used
  disposable databases. Migration 099 added three parse columns, downgrade to 098 removed
  them and re-upgrade restored all three.
- Web passed 491 tests across 95 files. TypeScript passed. ESLint reported 370 warnings
  and zero errors. API Ruff, mypy and generated document checks passed.
- Four release recording tests and six synthetic restore verification tests passed.
  The full combined release gate remains open.

- Rebuilt the isolated API, Celery worker and web app. All 11 Chromium tests in
  `journeys.spec.ts` passed. The synthetic résumé upload returned `processing`, the worker
  recorded `failed` without configured AI providers, and the browser confirmed upload success
  and offered manual profile entry. Successful extraction by a live model was not tested.
