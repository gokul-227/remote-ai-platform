# Remote AI Platform pricing

Paid plans are free while we launch. We will tell you before any charge.
No payment or plan selection is needed. Existing usage quotas still apply, and
no feature needs a paid plan while billing is off.

Open **Plans and pricing** in the account menu or the public footer. The same
plans appear at `/pricing` and `/upgrade`; **Billing & plans** shows your own plan
with **Compare plans**. While billing is off they show each plan's planned limits
and "Free during launch" (Business too: there is no sales contact while nothing is
sold), but no price: prices are shown only once billing is switched on, and they are then the
prices below, monthly or yearly (a year costs the same as ten months).

| Plan     |                                           Monthly |       Yearly |
| -------- | ------------------------------------------------: | -----------: |
| Free     |                                                €0 |           €0 |
| Plus     |                                             €2.99 |       €29.90 |
| Pro      |                                             €6.99 |       €69.90 |
| Max      |                                            €12.99 |      €129.90 |
| Ultra    |                                            €19.99 |      €199.90 |
| Business | [Contact us](mailto:contact@remoteaiplatform.com) | By agreement |

## Planned limits

The comparison shows daily AI tokens and applications, saved searches, job alerts,
monthly AI resume rewrites and profile boosts, workspace storage, meeting duration
and participants, documents and team seats. Free includes 20 applications a day,
five alerts and 2 GB of storage in the proposed schedule. These numbers do not
replace current quotas or grant access to restricted tools.

## Implementation

- `apps/api/app/domains/payments/plans.json` is the one price list (owner decision OD-RAP-01). The API validates it with Pydantic. Both frontends import it through `shared/plans.ts`. The sellable `plans` rows that checkout charges (`launch_<plan>_monthly` / `_yearly`) are built from it in `billing/catalog.py` and were added by migration `109_launch_plans`; `tests/test_launch_catalogue.py` fails if the migration, the catalogue and plans.json disagree. To change a price: edit plans.json, add a migration for the rows, rebuild both frontends. The €9/€29/€99 plans of D-37 are retired (kept for anyone subscribed). Copy that names plans (pricing and compare page text and metadata, the Terms' Paid services section, the API's hiring messages) derives the names from plans.json too (`shared/plans.ts`: `planNames`, `paidPlanNames`, `contactPlanNames`, `listNames`; `billing/hiring.py` from the catalogue), so renaming a plan needs no copy edits.
- The admin Prices screen shows a read-only comparison. The console refuses a name or price change on a launch plan (409); other payment products stay editable. Grants per plan: [billing runbook](../operations/billing.md).
- `plan_limit(user, key)` returns `None` with `PLAN_LIMITS_ENFORCED=false` (the default). This means no extra plan cap. Zero is a real limit. Existing AI metering and all other operational quotas continue independently.
- With the setting enabled, the helper reads a resolved plan name from `user.plan` and defaults to Free. Before any future enforcement, resolve active subscriptions and organisation membership, wire quota checks and reconcile the existing payment products with these plans. The setting alone does not enable purchases or apply new restrictions.
