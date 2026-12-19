# Remote AI Platform pricing

Paid plans are free while we launch. We will tell you before any charge.
No payment or plan selection is needed. Existing usage quotas still apply.

Open **Plans and pricing** in the account menu or the public footer. The same
plans appear at `/pricing`, `/upgrade` and in **Billing & plans**. Switch between
Monthly and Yearly to compare prices. A year costs the same as ten months.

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

- `apps/api/app/domains/payments/plans.json` holds the launch catalogue. The API validates it with Pydantic. Both frontends import it through `shared/plans.ts`. Rebuild both frontends after edits.
- The admin Prices screen shows a read-only comparison. Its separate payment product controls do not edit the launch catalogue.
- `plan_limit(user, key)` returns `None` with `PLAN_LIMITS_ENFORCED=false` (the default). This means no extra plan cap. Zero is a real limit. Existing AI metering and all other operational quotas continue independently.
- With the setting enabled, the helper reads a resolved plan name from `user.plan` and defaults to Free. Before any future enforcement, resolve active subscriptions and organisation membership, wire quota checks and reconcile the existing payment products with these plans. The setting alone does not enable purchases or apply new restrictions.
