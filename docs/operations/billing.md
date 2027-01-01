# Billing (paid features on Stripe)

Paid features for members and employers, sold with Stripe Checkout and managed in the Stripe Customer
Portal. This is separate from marketplace money movement (escrow, Connect payouts), which stays off behind
`MARKETPLACE_PAYMENTS_ENABLED` and is out of scope here.

Code: `apps/api/app/domains/billing/` (catalogue, models, grants, placements, service, routers),
`apps/api/app/services/billing/stripe_gateway.py` (the only module that calls Stripe for billing),
`apps/api/app/scripts/stripe_sync.py`, `apps/api/app/scripts/billing_smoke.py` (read-only production check),
`apps/api/app/scripts/billing_rehearsal.py` (test-mode end-to-end rehearsal),
migrations `078_billing_catalog` and `081_monetize_v2` (Apply pack, weekly AI calls). Web: `/pricing`
(`apps/web/src/app/pricing`), Settings > Billing and `#billing` (`apps/web/src/figma/rap_billing.tsx`).
Staff console: Billing & Revenue (`apps/admin/src/console/billing.tsx`).

## The switch

| Setting | Default | Effect |
|---|---|---|
| `BILLING_ENABLED` | `false` | Off: `/pricing` and Settings say "coming soon", checkout/portal/spend endpoints answer 404, placements are empty, billing webhooks are acknowledged but ignored, AI allowances and proposals are not metered by billing. Nothing is chargeable. |
| `STRIPE_SECRET_KEY` | unset | `sk_test_`/`rk_test_` always allowed. A live key (`sk_live_`/`rk_live_`) is refused unless `APP_ENV=production` **and** `BILLING_ENABLED=true`. |
| `STRIPE_WEBHOOK_SECRET` | unset | Signing secret of the endpoint below. Without it the webhook answers 404. |
| `STRIPE_PUBLISHABLE_KEY` | unset | Not needed by Checkout (hosted page); kept for later client-side use. |
| `STRIPE_TAX_ENABLED` | `false` | Off: checkout requests no tax (no `automatic_tax`, no tax-id collection, no retry, no Slack warning); prices are final gross amounts and invoices carry no VAT line. On: Stripe Tax with the fallback described below. |
| `HIRING_PAYWALL_ENABLED` | `false` | Takes effect only with `BILLING_ENABLED`: when both are true, employer-side hiring needs the organisation's Max or Ultra plan (or a retired Pro Max) (see "Paid hiring" below). Off until the billing go-live sets it (D-34). Billing on with this off is safe: hiring stays free, `/billing/catalog` reports `hiring_paywall: false`, and the pricing and compare pages drop hiring taglines and show hiring as free on every plan. |
| `BILLING_FREE_TEAM_SEATS` | 3 | Organisation members (besides the owner) included free; Extra team seat adds one each. |
| `BILLING_REFERRAL_MAX_ATTEMPTS` | 8 | Retries of a failed referral credit before it stops and alerts. |
| `BILLING_FREE_PROPOSALS_MONTHLY` | 20 | Free proposals on freelance projects per month. |
| `BILLING_FREE_APPLICATIONS_WEEKLY` | 30 | Free job applications per rolling 7 days; beyond it a paid plan (or an earlier Plus or Freelancer subscription), or Apply pack credits bought earlier (402 with `upgrade_url`). |
| `AI_FREE_CALLS_PER_WEEK` | 1 | Free AI calls per rolling 7 days (any AI action); paid plans multiply it (Plus x2, Pro x5, Max x10, Ultra x20; retired D-37 plans x12, earlier Plus and Freelancer x5), then AI credits bought earlier (402 with `upgrade_url`). Applies even with billing off. |
| `BILLING_SPONSORED_DEFAULT_CPC_CENTS` | 50 | Default max cost per click for sponsored jobs. |
| `BILLING_REFERRAL_CREDIT_CENTS` | 1000 | Give/get referral credit (Stripe customer balance). |
| `BILLING_MESSAGE_REFUND_DAYS` | 14 | A messaging credit comes back if there is no reply in this many days. |

Tests always mock Stripe (`apps/api/tests/test_billing_phase1.py`); never put a live key in a test or a
local `.env`. For a local manual run use a Stripe test-mode key and `stripe listen --forward-to
localhost:8000/api/v1/payments/webhooks/stripe`.

## Catalogue

Defined as data in `app/domains/billing/catalog.py`, seeded once into `plans` by migration
`078_billing_catalog` (existing slugs are never overwritten). After that the `plans` table is the source of
truth: staff change prices and availability in the console (Billing & Revenue > Prices). A price change
creates a new tax-inclusive Stripe Price at once when Stripe is configured (otherwise the sync script does);
existing subscribers keep their price until it is changed in Stripe.

**The launch price list (owner decision OD-RAP-01, 19 Dec 2026): Free, Plus, Pro, Max, Ultra and Business.**
One file holds the names, prices and planned limits: `apps/api/app/domains/payments/plans.json`. The
pricing pages read it (`shared/plans.ts`), and `catalog.py` builds the sellable rows from it (`LAUNCH_ITEMS`,
slugs `launch_<plan>_monthly` / `launch_<plan>_yearly`; yearly is ten times the monthly price). Migration
`109_launch_plans` added the eight rows (values frozen in the migration; `tests/test_launch_catalogue.py`
fails if they drift from plans.json) and retired the D-37 plans (Pro €9, Pro Max €29, Ultra €99). Staff
cannot change a launch plan's name or price in the console (409: change plans.json and add a migration);
availability and wording stay editable. Free is no row; Business is agreed by contact
(contact@remoteaiplatform.com). No trial, no add-on packs. While `BILLING_ENABLED` is off no price is shown
to members anywhere: every plan is free during launch and no feature is blocked behind a plan.

| Plan | Slugs | Price (EUR, final amount) | Grants |
|---|---|---|---|
| Free | (none) | 0 | See below; files up to `FILES_USER_QUOTA_MB` (2 GB) |
| Plus | `launch_plus_monthly`, `launch_plus_yearly` | 2.99 / month, 29.90 / year | 2x weekly AI calls (`ai_allowance_multiplier`), unlimited job applications, profile insights, plan badge (`premium_badge`), 5 GB of files (`storage_quota_mb`) |
| Pro | `launch_pro_monthly`, `launch_pro_yearly` | 6.99 / month, 69.90 / year | Everything in Plus, 5x AI calls, priority applicant flag, promoted freelancer profile (labelled "Promoted"), 80 proposals a month, 10 GB of files |
| Max | `launch_max_monthly`, `launch_max_yearly` | 12.99 / month, 129.90 / year | Everything in Pro, 10x AI calls, applicant pipeline (`applicant_pipeline`), up to 3 active direct jobs (`active_jobs_limit`), branded company page (`employer_branding`), 2 extra team seats, 10 messages a month to people you are not connected with, 25 GB of files |
| Ultra | `launch_ultra_monthly`, `launch_ultra_yearly` | 19.99 / month, 199.90 / year | Everything in Max, 20x AI calls, up to 25 active jobs, Featured and Urgent on any own job, talent search (`candidate_search`), 5 extra team seats, 50 messages a month, 1 social and newsletter boost a month, priority support, 50 GB of files |
| Business | (none) | Contact us | By agreement |

The AI multiplier is the plan's daily AI tokens in plans.json over Free's; storage and seats come from the
same file; the hiring grants follow D-37 (Max as Pro Max, Ultra as Ultra). The retired D-37 rows keep their
grants for anyone subscribed to them.

Extra team seats are on top of `BILLING_FREE_TEAM_SEATS`. Plan benefits that act on one job:
`POST /billing/jobs/{id}/feature`, `POST /billing/jobs/{id}/urgent` (30 days, renewable while subscribed)
and `POST /billing/jobs/{id}/social-boost` (Ultra, one a calendar month; it joins the staff fulfilment
queue as a zero-amount `social_boost` purchase, as bought boosts did). The active job limit is checked when
a direct job is posted or reopened, only while the hiring paywall is on (402 `JOB_LIMIT`); closing a job
frees a slot. A plan without `active_jobs_limit` (the retired Hire plans) has no limit.

**Retired items** (`is_active = false`; rows kept so earlier purchases and subscriptions keep working, not
listed by `/billing/catalog`, refused by checkout): the D-37 plans `pro_monthly`, `pro_max_monthly`,
`ultra_monthly`; the D-20 plans `plus_monthly`, `plus_yearly`,
`freelancer_monthly`, `freelancer_yearly`, `hire`, `hire_yearly`, `hire_pro`, `hire_pro_yearly`; and,
retired earlier, `featured_job`, `job_pack_5`, `job_pack_10`, `urgent_badge`, `social_boost`,
`sponsored_topup_50/100/250`, `candidate_database`, `messaging_pack_10/50`, `extra_seat`,
`employer_branding`, `premium_monthly`, `premium_yearly`, `freelancer_plus`, `proposal_pack_20/80`,
`profile_boost`, `ai_pack_5/10/25`, `apply_pack_20`; `verified_badge` was never sold. Their grant logic
stays (subscriptions, credits, sponsored balance and boosts already bought are honoured). Rollback:
`alembic downgrade 108_milestone_position` re-activates the D-37 plans and removes the launch rows unless a
subscription or purchase refers to them.

### Stripe Prices the owner must create

No Stripe object has been created or changed for the launch plans. When going live, `stripe_sync` (go-live
step 6) creates one product and one tax-inclusive price per active plan, looked up by `rap_<slug>`; it
skips retired plans:

| Lookup key | Amount | Interval |
|---|---|---|
| `rap_launch_plus_monthly` | €2.99 | month |
| `rap_launch_plus_yearly` | €29.90 | year |
| `rap_launch_pro_monthly` | €6.99 | month |
| `rap_launch_pro_yearly` | €69.90 | year |
| `rap_launch_max_monthly` | €12.99 | month |
| `rap_launch_max_yearly` | €129.90 | year |
| `rap_launch_ultra_monthly` | €19.99 | month |
| `rap_launch_ultra_yearly` | €199.90 | year |

All eight are new. Products of retired items can stay in Stripe (archive them in the dashboard if you
like); nothing sells them. In the Customer Portal (step 3), allow switching only between these eight prices.

Free (owner decision, Nov 2026, replacing the earlier "applying is never paid" rule): job search and
viewing, 30 job applications a week, profiles, messaging connections, the member directory
("People you may know"), 1 AI call a week, 20 freelance proposals a month and 2 GB of files. Posting jobs needs Max or
Ultra once the hiring paywall is on (see "Paid hiring").

- **AI is paid.** Every AI action (assistant, AI resume parsing and review, cover letters drafted by the
  assistant, quality checks) uses one call of `AI_FREE_CALLS_PER_WEEK` (rolling 7 days, counted in
  `ai_usage_logs.billing_source = 'weekly'`). Paid plans multiply it (`ai_allowance_multiplier`: Plus 2, Pro 5,
  Max 10, Ultra 20; the retired D-37 plans 12, earlier Plus and Freelancer subscriptions 5).
  Beyond it a call runs only if AI credit tokens bought earlier cover the reservation, and its real tokens are taken from
  the packs (`billing_source = 'pack'`). Otherwise the API answers **402** `{detail, code:
  "AI_ALLOWANCE_USED", upgrade_url: "/pricing?feature=ai"}`. Calls that fail on every provider are not
  counted; platform work (job enrichment when a job is posted) is `platform` and never uses a member's
  calls. The platform cap `AI_GLOBAL_DAILY_TOKENS` still answers 429. Capacity and provider limits:
  [free-tier limits](free-tier-limits.md#ai-providers-can-the-free-chain-carry-the-load).
- **Applications.** The first `BILLING_FREE_APPLICATIONS_WEEKLY` (30) job applications in a rolling 7 days
  are free; then a paid plan (`unlimited_applications` or `premium_badge`) removes the limit, or one
  Apply pack credit bought earlier (`application_credits`) is spent per application; otherwise **402** `{code:
  "APPLICATION_LIMIT", upgrade_url: "/pricing?feature=applications"}`. Invitations and freelance proposals
  do not count. `GET /applications/me/allowance` drives the "N of 30 free applications left" indicator.
  Enforced only while `BILLING_ENABLED`.
- **Upgrade prompts (web).** The API client (`apps/web/src/lib/api.ts`) turns a 402 with code
  `APPLICATION_LIMIT`, `AI_ALLOWANCE_USED`, `HIRE_REQUIRED`, `HIRE_PRO_REQUIRED`, `JOB_LIMIT` or `NO_SEAT`
  into a `rap:upgrade` window event; the shell's upgrade sheet (`apps/web/src/figma/rap_upgrade.tsx`) shows
  the matching plan (Plus for allowances, Max for hiring, Ultra for talent search and the job limit)
  with its price from `/billing/catalog` and one "Get <plan>" button (`POST /billing/checkout`), or
  "Free during launch" while billing is off. Free members see "Upgrade" in the account menu and profile card,
  paying members a badge with their plan's name. Plan links elsewhere (`UpgradeLink`) read "(coming soon)" and go nowhere
  while billing is off. `/upgrade` compares Free, Plus, Pro, Max and Ultra at catalogue prices (rows from each plan's grants); `/pricing`
  and Settings > Billing show Free and one card per paid plan with "Choose <plan>" (or "Coming soon");
  plan buttons start Stripe checkout directly (signed-out visitors sign up first: the plan is kept in
  `sessionStorage` and Settings > Billing starts that checkout once after sign-up and the existing onboarding return step). `/billing/catalog`
  carries `limits` (free weekly applications, free and Pro weekly AI calls, free monthly proposals, free
  storage, from `BILLING_FREE_*` / `AI_FREE_CALLS_PER_WEEK` / `FILES_USER_QUOTA_MB` and the database Pro plan
  multiplier); `/pricing` and `/upgrade` render those, never hard-coded numbers.
  Conversion events go to the first-party `/analytics/events` only: `upgrade_prompt_shown`,
  `upgrade_clicked`, `checkout_started` (plus `cta_clicked` for sign-up links on public job pages).
- **Directory.** `GET /connections/suggestions` (free): mutual connections, same organisation or previous
  company, shared skills, public groups and location, with `display_name`; accounts still on the "Member"
  placeholder name are not suggested. The advanced candidate search (`/billing/candidates`) stays paid.

## How it works

- **Checkout** (`POST /billing/checkout`): one Stripe Customer per member; Checkout Session with required
  billing address, promotion codes, terms-of-service consent and the immediate-performance / withdrawal text.
  With `STRIPE_TAX_ENABLED=true` it also sets `automatic_tax` and tax-id collection; if Stripe Tax is not active
  the session is retried without them (prices are tax-inclusive) and a warning goes to the `errors` Slack
  channel. With it off (the default) no tax is requested at all.
- **Portal** (`POST /billing/portal`): cancel, change plan, update card, download invoices.
- **Webhook**: the existing signed receiver `POST /api/v1/payments/webhooks/stripe` deduplicates by event id
  (`stripe_webhook_events`) and passes billing events to `billing/service.py`: `checkout.session.completed`
  / `expired`, `invoice.paid` (records invoices incl. PDF link), `invoice.payment_failed` (dunning email
  through the email outbox), `customer.subscription.created/updated/deleted` (status, period end, plan and
  quantity changes; grants follow), `charge.refunded` (full refund revokes the purchase's grants). Handlers
  are idempotent on their own as well (unique session/invoice ids; grants unique on `(source_ref, key)`).
- **Entitlements** (`entitlements` table, helper `billing/grants.py`): `has_entitlement`, `balance`,
  `consume`, monthly allowances + packs. Used by job labels (`promotions` on job responses), the
  Featured/Sponsored block (`/billing/placements/jobs`, also on the public hubs), badges, AI allowance
  (`services/ai/metering.py`), proposal credits (freelance applications only), messaging credits and
  candidate search.
- **Sponsored jobs**: campaign per job with daily budget and max CPC; `POST
  /billing/placements/sponsored/{id}/click` charges a click unless it is a bot user agent, the advertiser,
  a repeat by the same visitor that day (keyed hash, no IP stored; a visitor is the signed-in member, else
  the client IP the proxy recorded, never a client-set header such as the user agent) or over the daily budget; the campaign
  stops (`exhausted`) when the balance can't pay a click.
- **Messaging credits**: spent with `POST /billing/messages/spend`; Celery Beat `billing.refund_unanswered_messages`
  (daily 05:10 UTC) returns credits after 14 days without a reply (also runnable from the console API).
- **Referrals**: Settings > Billing shows the member's code and share link (`/#billing?ref=CODE`, which
  pre-fills the code box) and lets a member enter a code before their first purchase. On the referred
  member's first paid checkout both get €10 customer-balance credit, each side once; a Stripe failure is
  retried by Celery Beat `billing.retry_referral_credits` (every 10 minutes, exponential backoff capped at a
  day, up to `BILLING_REFERRAL_MAX_ATTEMPTS`, then a Slack alert).
- **Team seats**: while billing is on, inviting to an organisation beyond `BILLING_FREE_TEAM_SEATS` plus the
  owner's extra team seats (Max 2, Ultra 5; retired Pro Max 2; earlier Hire and Hire Pro plans and Extra seats bought earlier still count) is refused (402) with an upgrade prompt; `GET /organisations/{id}/seats` drives the
  "Team seats: used of included" note on the team screen. Pending invites count; re-inviting does not.
- **Employer branding**: with the entitlement, Settings > Billing has an editor for an http(s) cover video
  link and testimonials (`/billing/branding/me...`); the company page shows them only while entitled.
- **Composer messaging credits**: an employer's first message to a candidate they are not connected with
  spends one credit in `POST /conversations/{id}/messages` (402 when none are left); the composer shows the
  balance (`GET /billing/messages/quote`). Replies, connections and non-employers are free.
- **Open to opportunities** is opt-in (migration `080_billing_followups` set it off for everyone, since there
  was no record of deliberate opt-ins). Profiles show a one-time banner inviting members to turn it on. It
  governs only the paid candidate search: free job matching, ranked candidates, task offers and the member
  directory neither filter on it nor score members lower without it.
- **Account deletion** (`auth/retention.py`): live subscriptions are cancelled at period end in Stripe first
  (a Stripe failure refuses the deletion with 503); entitlements go with the account; purchases and invoices
  are kept with `user_id` cleared for accounting. The data export includes purchases, invoices,
  entitlements, campaigns, credit usage and referrals without provider ids.
- **Revenue** (`GET /admin/billing/revenue`): MRR, trials, 30-day churn, one-off revenue, subscription
  invoices and ad spend, computed only from rows written by Stripe webhooks.

## Paid hiring

Decided in D-24 to D-26 (`docs/transformation/DECISIONS.md`), code in `apps/api/app/domains/billing/hiring.py`,
tests in `apps/api/tests/test_hiring_paywall.py`. On only while `BILLING_ENABLED` and `HIRING_PAYWALL_ENABLED`.

- **Free, as on LinkedIn:** finding and applying to jobs, freelancing (proposals, contracts once signed),
  browsing people and the network, messaging.
- **Max or Ultra (`applicant_pipeline`; also the retired Pro Max):** posting and editing jobs, the organisation's job list, applicants and
  their status, inviting candidates, matching candidates to a job, contract offers and task offers.
  Closing a job (`is_active=false`) and cancelling an invitation stay free.
- **Ultra (`candidate_search`):** searching all candidates. Active direct jobs are limited to 3 on Max
  and 25 on Ultra (`active_jobs_limit`, 402 `JOB_LIMIT`).
- **Who uses the plan:** the owner pays; the owner, admins and recruiters use it within the organisation's
  seats. Members beyond the seats (latest joiners first) get 402 `NO_SEAT`. Featuring, urgent badges and
  social boosts by team members draw on the owner's plan and appear in the team activity log.
- **Without the plan ("lock everything", D-25):** the organisation's direct job posts leave listings,
  answer 404 to everyone outside the organisation and take no new applications. They come back as soon
  as the plan is bought. Imported jobs are never affected.
- **Errors:** 402 with `code` `HIRE_REQUIRED`, `HIRE_PRO_REQUIRED`, `JOB_LIMIT` or `NO_SEAT`; the web app
  opens the upgrade sheet (`apps/web/src/figma/rap_upgrade.tsx`), which offers Max or Ultra, or for
  `NO_SEAT` points to the owner.

## Switch-on checklist

Billing stays **off** (`BILLING_ENABLED=false`). This is what has to be true, and checked, on the day it is
switched on. The engineering part is proven in tests with billing on in the test process only and Stripe
mocked; no live key is used or needed for it.

**Proven in tests** (`cd apps/api && .venv/bin/python -m pytest -q tests/test_billing_switch_on.py
tests/test_billing_phase1.py tests/test_billing_rehearsal.py tests/test_hiring_paywall.py
tests/test_payments_webhook_security.py`):

| Step | What is checked | Test |
|---|---|---|
| Checkout | A plan checkout creates a pending purchase; the signed `checkout.session.completed` activates the subscription and its grants | `test_checkout_then_signed_webhook_grants_the_plan` |
| Webhook signature | A wrong signing secret and a correctly signed request replayed an hour later are refused (400) and change nothing | `test_bad_or_stale_signatures_and_replays_change_nothing` |
| Replay | The same event id twice is acknowledged once (`duplicate: true`); a second delivery of the same invoice adds no second row | same, and `test_renewal_is_listed_and_extends_the_period` |
| Renewal | `invoice.paid` extends the period and is listed under Settings > Billing (`/billing/me` invoices) | `test_renewal_is_listed_and_extends_the_period` |
| Failed payment | `invoice.payment_failed` queues the dunning email once; `past_due` keeps the plan while Stripe retries; `unpaid` ends it | `test_failed_payment_warns_and_keeps_the_plan_while_stripe_retries` |
| Cancel | Cancel at period end keeps the plan until `customer.subscription.deleted`, which removes its grants | `test_cancel_at_period_end_keeps_the_plan_until_stripe_ends_it` |
| Out of order | A late `subscription.updated` never brings a cancelled subscription back; an older plan event never undoes a newer plan change (`subscriptions.last_event_at`, migration `129_subscription_event_order`) | `test_a_late_update_never_brings_a_cancelled_subscription_back`, `test_plan_change_applies_and_an_older_event_cannot_undo_it` |
| Refund | A refunded one-off purchase loses its grants; a refunded subscription invoice is listed as refunded or partially refunded | `test_refunds_revoke_one_off_grants_and_mark_refunded_invoices` (+ phase 1 refund tests) |
| Plan change | Max to Ultra grants talent search and 25 active jobs; back to Max removes them | `test_plan_change_applies_and_an_older_event_cannot_undo_it` |
| Downgrade limits | After Ultra to Max, jobs already live stay live; a new post waits for a free slot (402 `JOB_LIMIT`) with the hiring paywall on | `test_downgrade_keeps_live_jobs_and_limits_new_ones` |
| Live key guard | A live key is refused unless `APP_ENV=production` and `BILLING_ENABLED=true` | `test_live_key_only_in_production_with_billing_on` |
| Rehearsal script | Test-mode end-to-end run refuses live keys and production | `test_billing_rehearsal.py` |

**On the day** (owner and coordinator, in this order; details in the go-live checklist below):

1. Migrations through `129_subscription_event_order` are applied (the deploy does it).
2. Stripe test-mode rehearsal on a local stack passes (`app.scripts.billing_rehearsal`, step 4 below).
3. Customer Portal saved (cancel at period end, plan switching between the launch prices, invoice history).
4. Secrets in Infisical: `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`; `PAYMENT_PROVIDER=sandbox` and
   `MARKETPLACE_PAYMENTS_ENABLED=false` stay as they are (money movement stays off).
5. `stripe_sync --dry-run`, then `stripe_sync`; `billing_smoke` exits 0.
6. `BILLING_ENABLED=true`, restart, one real Plus purchase, check Settings > Billing and the console,
   refund it from the console.
7. Watch `#payments` in Slack and the console (Purchases, Revenue) for the first day.

Rollback: `BILLING_ENABLED=false` and restart (nothing new can be bought; Stripe keeps billing existing
subscriptions until they are cancelled there).

## Owner go-live checklist

1. Stripe account: activated, and public details are done (trading name Remote AI Platform, support email
   `contact@remoteaiplatform.com`, website, privacy and terms URLs). Our pages show only that contact
   address, never the owner's name or address; Stripe shows the legal name on receipts.
2. Tax: **pending** the owner's tax adviser (Steuerberater). Until decided, keep `STRIPE_TAX_ENABLED=false`:
   prices are final gross amounts and invoices carry no VAT line. If VAT applies, activate Stripe Tax
   (origin address, registrations, OSS where needed) and set `STRIPE_TAX_ENABLED=true`. If the small-business
   rule (Kleinunternehmer, §19 UStG) applies, invoices need a note that no VAT is charged; that would be a
   future toggle adding the note to Checkout invoices (not built yet).
3. Customer Portal: Settings > Billing > Customer portal: allow cancel (at period end), plan switching
   between the eight `rap_launch_*` prices above, payment
   method updates and invoice history; add the privacy and terms links; save. Until it is saved the app's
   "Manage billing" button fails in live mode.
4. Infisical (project secrets, production environment): `STRIPE_SECRET_KEY`, `STRIPE_PUBLISHABLE_KEY`,
   `STRIPE_WEBHOOK_SECRET`, and `BILLING_ENABLED=true` when you are ready. Keep `PAYMENT_PROVIDER=sandbox`
   and `MARKETPLACE_PAYMENTS_ENABLED=false`. Render `/opt/rap/.env` (`ops/vm/render-env.sh`).
   Before go-live, rehearse in Stripe TEST mode on a local stack (RAP-F-060): with `STRIPE_SECRET_KEY` set
   to a test key, run `python -m app.scripts.stripe_sync` (test mode) and then
   `python -m app.scripts.billing_rehearsal [--browser-checkout]`. It walks one Plus subscription through
   checkout → payment (Stripe's test card) → signed webhook → entitlement → plan change to Pro → cancel →
   refund → duplicate delivery, against this API's own webhook handler, and saves a PASS/FAIL checklist
   (`billing-rehearsal-<date>.md`). It refuses live keys and `APP_ENV=production` (it writes a rehearsal
   member to the database it is pointed at) and deletes its Stripe test customer at the end.
   `--browser-checkout` prints the hosted Checkout URL and waits for you to pay with 4242 4242 4242 4242.
5. Deploy, run `alembic upgrade head` (seeds the catalogue; `109_launch_plans` adds the eight launch rows).
6. Products and webhook: on the VM, with the production env loaded and `BILLING_ENABLED=true`, run
   `python -m app.scripts.stripe_sync --dry-run` (it should list exactly the eight new prices above), then
   `python -m app.scripts.stripe_sync`. It creates
   products `rap_<slug>`, tax-inclusive prices with lookup key `rap_<slug>`, and the webhook endpoint
   `https://api.remoteaiplatform.com/api/v1/payments/webhooks/stripe` with the needed events. It prints ids
   only. If it created the endpoint, reveal its signing secret in the Stripe dashboard, put it in Infisical
   as `STRIPE_WEBHOOK_SECRET`, re-render the env and restart the API.
7. Flip `BILLING_ENABLED=true` (if not already) and restart. Check `/pricing` shows "Choose Plus", "Choose
   Pro", "Choose Max" and "Choose Ultra" at the plans.json prices. Turn on `HIRING_PAYWALL_ENABLED` in the same release only if the owner
   decides so (D-27, D-34).
8. Read-only check (never charges): `python -m app.scripts.billing_smoke` (or `--from-catalog` without a
   database). It lists `rap_*` products, checks every active plan's lookup key resolves to a price with the
   right amount and interval, and that the webhook endpoint is enabled with the billing events. Exit 0 = OK.
   On 23 Nov 2026 it passed for the earlier catalogue. After migration `109_launch_plans` it reports the eight
   launch prices missing until `stripe_sync` runs (see the table above).
9. Smoke test with a real card on the cheapest plan (Plus, €2.99; there is no trial), check
   Settings > Billing and the console (Purchases, Revenue), then refund it from the console.
10. Turn on Stripe emails for successful payments and refunds (Settings > Customer emails).

To turn billing off again set `BILLING_ENABLED=false` and restart: nothing new can be bought; existing
subscriptions keep billing in Stripe until cancelled there.
