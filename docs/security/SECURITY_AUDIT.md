# Security review · 17 December 2026

Partial local review at 7776ed92. Gitleaks with repository exclusions reported zero findings across 920 locally reachable commits (all refs). A separate web source directory scan also reported zero. Neither proves absence of credentials. Seven tracked SQL files were named for initialization or load testing. Review their contents before distribution.

The [route inventory](../audit/COMPLETE_PRODUCT_INVENTORY.md) identifies 355 member, 91 admin, 52 public and 18 optional operations by dependency. Handler checks and webhook signatures require separate review. See [prior access review](../transformation/ACCESS_REVIEW.md). New regression tests reject non-admin requests before returning user totals and exclude private and suspended profiles from public totals.

Generated OpenNext deployment output included fetch caches and local identifiers. Removed 129 entries from the index, retained local files and ignored future output. Review historical bundles privately. Remaining work includes dependency triage, credentials beyond scanner rules, session and upload controls, job permissions, deployment policy and cross-account tests. No production security testing or certification.

## Production-based reassessment

The corrected baseline is 7d6e8ef0. Candidate 566e805d exposes 517 operations including 92 classified as admin. The earlier total was from the older checkout. Gitleaks reported no matches in 922 scanned commits across local refs, using the repository exclusions. The staged candidate scan also reported no matches.

The package audit reported one critical development-server finding and six moderate findings. After updating Vite and semver, five moderate entries remain through ExcelJS, archiver, zip-stream, archiver-utils and glob. The offered downgrade crosses major versions. Verify export compatibility before replacing this dependency. GitHub Actions was disabled at review time. Local checks and the exact-commit release marker remain important.

The deployment uses a separate production-based worktree. No payment changes, infrastructure replacements or new database migrations are included.

The isolated API container dependency list contained 112 third-party pinned packages. pip-audit reported no known vulnerabilities and no skipped packages. This result applies only to the tested image. The test excluded the application package itself. The staff console's environment mismatch protection blocked a simulated cross-environment write. All three targeted staff tests passed after matching the local test environments.
