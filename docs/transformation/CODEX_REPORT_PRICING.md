# Launch pricing report

## Changes

- Added six plans with EUR monthly prices and yearly prices calculated at ten months. Business uses the approved email link. The comparison covers eleven proposed limits. The values are product proposals, with no change to current quotas.
- Added launch cards, a period selector, a scrollable comparison with fixed feature labels, FAQ, page metadata and Product/Offer JSON-LD. Paid offers are marked unavailable for purchase. Business has no numeric offer. The public footer already linked to pricing. Added the account-menu link.
- Reused the cards in account billing. Added a read-only launch comparison above the existing staff payment controls. Existing billing-enabled paths and permission checks remain in place.
- Added a default-off plan helper. No changes to billing flags, payment processing, AI metering, schemas or dependencies. No commit, push or deployment.

## Files

- API — `apps/api/app/core/config.py`, `apps/api/app/domains/payments/plans.{json,py}`, `apps/api/tests/test_launch_plans.py`.
- Shared — `shared/plans.ts`, `tools/brand/tokens.json`, generated brand CSS in both apps and both frontend Dockerfiles.
- Web — `src/lib/billing.ts`, `src/app/pricing/`, `src/app/upgrade/`, and `src/figma/` files for the shell, billing, upgrade sheet, styles and tests.
- Admin — `src/console/billing.tsx` and its test.
- Docs — `docs/product/pricing.md`, `docs/product/account.md`, transformation changelog and this report.

## Verification

| Check                                                              | Result                                                              |
| ------------------------------------------------------------------ | ------------------------------------------------------------------- |
| API Ruff and mypy                                                  | Passed, 294 files checked by mypy                                   |
| Launch helper and catalogue tests                                  | 2 passed                                                            |
| Full API pytest                                                    | 1,668 passed, 30 skipped by the suite, 3 failed, 17 subtests passed |
| Web TypeScript, lint and Vitest                                    | Passed, 356 lint warnings, 648 tests including product claims       |
| Admin TypeScript, lint and Vitest                                  | Passed, 141 tests                                                   |
| Prettier on changed TS, TSX, authored CSS and catalogue/token JSON | Passed                                                              |
| Brand token generator check and git diff whitespace check          | Passed                                                              |

Updated pricing, billing and upgrade sheet assertions for the intentional replacement of coming-soon copy and disabled purchase buttons. Tests cover both price periods, absence of checkout, the bundled fallback, current plan, contact link, EUR offers and read-only admin data. Existing enabled checkout tests remain.

## Open items

- Three tests in `test_resume_upload_ai_parsing.py` failed when the sandbox denied local object storage connections. They cover successful upload, AI failure fallback and the parsing time budget. No tests were disabled or changed to bypass storage.
- No server or browser session was used. Visual checks at 1440, 1280, 768, 390 and 360 pixels and keyboard testing in a browser remain unverified. No container builds were run.
- No schema changes are needed for launch. Before charging, reconcile existing payment products and subscription assignments with the launch catalogue. The helper accepts a resolved plan name and falls back to Free for unassigned users. No endpoint enforces the proposed limits.
