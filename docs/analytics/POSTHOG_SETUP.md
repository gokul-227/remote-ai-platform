# PostHog setup (owner checklist)

Analytics is fully off until the key is configured; nothing in the product depends on PostHog. The
staff console **Growth** screen works without it (it reads the product's own database).

## 1. Settings (Infisical, never in the repository)

| Name | Value |
| --- | --- |
| `POSTHOG_KEY` (or the existing `POSTHOG_KEY_RAP`) | the EU project's public project API key |
| `POSTHOG_HOST` | `https://eu.i.posthog.com` (default) |
| `ANALYTICS_ID_SALT` | a new random secret (for example 32+ random bytes, base64). Without it events are sent without person profiles. Never rotate casually: a new salt starts new person ids. |
| `POSTHOG_TIMEOUT_SECONDS` | optional, default `2` |

Then `ops/vm/render-env.sh` and recreate the `api` and `worker` services. No web build variable is
needed: the browser never talks to PostHog.

## 2. Project settings in PostHog

Already set per `RESOLUTIONS.md`: autocapture off, session recording off, heatmaps off. Also:
- Project settings → IP data capture: **discard client IP data** (the server already disables GeoIP).
- Data retention: the shortest the free plan allows.

## 3. Insights to create (names and definitions)

| Name | Type | Definition |
| --- | --- | --- |
| Visitor → sign-up | Trends (ratio) | `signup_completed` total ÷ `landing_viewed` total, weekly. Visits have no person, so this is a ratio of counts, not a person funnel. |
| Sign-up → activation | Funnel | `signup_completed` → `first_value_reached`, conversion window 7 days, by person |
| Activation → returning | Funnel | `first_value_reached` → `returning_session`, window 30 days |
| Sign-up → onboarding | Funnel | `signup_completed` → `onboarding_started` → `onboarding_completed`, window 7 days |
| Retention | Retention | start event `signup_completed`, return event `returning_session`, weekly, 8 periods |
| Sign-ups by source | Trends | `signup_completed`, breakdown `utm_source` (then `utm_medium`, `utm_campaign`) |
| Referred sign-ups | Trends | `referral_attributed` count, weekly |
| Visits by referrer | Trends | `landing_viewed`, breakdown `referrer_type`; second chart by `page` |
| Feature adoption | Trends | `feature_used`, unique users, breakdown `feature`, weekly |
| Searches | Trends | `search_performed`, breakdown `has_query` / `filter_count` |
| Support requests | Trends | `support_requested`, breakdown `category` |
| Integrations | Trends | `integration_used`, breakdown `integration` |
| Free → paying (billing on only) | Funnel | `upgrade_prompt_shown` → `upgrade_clicked` → `checkout_started` → `subscription_converted` |
| Paying → retained (billing on only) | Trends | `subscription_converted` vs `subscription_cancelled`, monthly |

Put them on one dashboard named **Growth**. Subscription insights stay empty while `BILLING_ENABLED`
is off; that is expected.

## 4. Check it works

Open the site in a private window **without** Do Not Track / GPC, then sign up with a test address: within
a minute PostHog's activity view shows `landing_viewed` (no person) and `signup_completed` with a `m_…`
person id. With GPC on, nothing should arrive.
