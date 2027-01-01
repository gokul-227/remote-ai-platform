# Product analytics: event taxonomy

One taxonomy for the whole product. Names are `object_action`, snake_case, from a closed set.
Every event lists the **only** properties it may carry; anything else is dropped before it is stored
or forwarded, and a test fails when code sends a property outside the list.

- Authoritative list: `apps/api/app/domains/analytics/schemas.py` (`EVENT_PROPERTIES`, `CLIENT_EVENTS`).
- Browser copy: `apps/web/src/lib/analytics_taxonomy.ts` (typed; `tests/test_analytics_taxonomy.py`
  fails if it drifts from the server list).
- Property values are short tokens (`[A-Za-z0-9][A-Za-z0-9_.:-]{0,63}`), numbers or booleans. Free text
  cannot pass: no names, emails, messages, profile or resume text, prompts, files, source code, search
  words or precise location, ever.

## Where events go

1. **The product's own database** (`analytics_events`): every event, for the staff Growth screen.
   Member events carry the user id (server-side only, never from the request body); visitor events have none.
   Account deletion detaches a member's rows (`auth/erasure.py`); the data export lists them.
2. **PostHog EU**, from the server only, when `POSTHOG_KEY` is set (`analytics/posthog.py`):
   - sent after the database commit (a rolled-back change is never reported), fire-and-forget,
     `POSTHOG_TIMEOUT_SECONDS` (default 2 s), never blocks or fails a request;
   - members: `distinct_id` = `m_` + HMAC-SHA256(`ANALYTICS_ID_SALT`, user id); without the salt no person
     profile is created;
   - visitors: a fresh random id per event and `$process_person_profile: false` (aggregate counts only);
   - `$geoip_disable: true`; no URL, referrer URL, IP or user agent is sent.
   No PostHog script runs in the browser, so there are no analytics cookies, no session replay, no
   autocapture and nothing for an ad blocker to remove from the funnel.

## Privacy signals

- Browser: when `navigator.doNotTrack` is `1` or `navigator.globalPrivacyControl` is true, the web app
  sends no events at all (`apps/web/src/lib/analytics.ts`).
- Server: a request with `DNT: 1` or `Sec-GPC: 1` (`analytics/context.py`) records no browser event (204)
  and forwards nothing to PostHog. State changes in that request (for example the account being created)
  are still stored in the product's own tables, because the service needs them.

## Attribution

First touch only. On the first page of a browser-tab visit, `utm_source`, `utm_medium`, `utm_campaign`,
`utm_content` and the landing page category go to `sessionStorage` (`apps/web/src/lib/attribution.ts`;
never a cookie). They travel once, as the `X-RAP-Attribution` header on `GET /auth/me` (the call that
creates an account), are sanitised server-side and attached to `signup_completed` only, then cleared.
`utm_term` is never kept. Member referrals use the existing invite link (`X-RAP-Referral`), recorded as
`referral_attributed` and `signup_completed.referred`.

## Events

Source: **S** = recorded by the server where the change happens (clients cannot send these);
**C** = sent by the browser.

| Event | Src | Properties | When |
| --- | --- | --- | --- |
| `landing_viewed` | C | `page` (category), `referrer_type` (search/social/referral/direct/internal) | first page of a browser-tab visit, signed out or in; no visitor id |
| `cta_clicked` | C | `source`, `cta` | a tracked sign-up / upgrade link was clicked |
| `signup_started` | C | `method` (email or provider), `source` | the sign-up form sent a code or started OAuth |
| `signup_completed` | S | `provider`, `referred`, `utm_source`, `utm_medium`, `utm_campaign`, `utm_content`, `landing_page` | account created (`auth/service.py`) |
| `email_verified` | S | `provider` | account created with a provider-verified email (sign-up requires it) |
| `onboarding_started` | C | `step` | the profile set-up screen opened (once per tab session) |
| `onboarding_completed` | S | `has_resume` | first profile saved (`engineers/router.py`); before 31 Dec 2026 named `profile_completed` |
| `first_value_reached` | S | `action` (application_submitted/job_saved/job_posted/project_created), `days_since_signup` | activation, once per member |
| `search_performed` | C | `surface`, `has_query`, `has_location`, `filter_count`, `result_bucket` | a job search was run (the words are never sent) |
| `match_viewed` | S | `job_id` | a match explanation was opened |
| `application_submitted` | S | `job_id` | an application was sent |
| `project_created` | S | – | a project was created |
| `message_sent` | S | – | a direct message was sent |
| `feature_used` | C | `feature` (screen route) | first visit to a catalog screen in a tab session |
| `feature_used` | C | `feature` = `share_job` | each "Send this job to a friend" share (network link, copy link or device share); anonymous beacon, no contact or recipient is recorded |
| `returning_session` | S | `days_since_signup` | first authenticated request of a later UTC day (`auth/dependencies.py`) |
| `upgrade_prompt_shown` | C | `source` | an allowance ran out / upgrade prompt shown |
| `upgrade_clicked` | C | `source`, `plan` | upgrade CTA clicked |
| `checkout_started` | C | `source`, `plan` | checkout opened |
| `subscription_started` | S | `plan`, `status` | subscription row created (Stripe webhook); **only while `BILLING_ENABLED`** |
| `subscription_converted` | S | `plan` | subscription became `active` from new/trialing/incomplete; only while billing is on |
| `subscription_cancelled` | S | `plan` | subscription became `canceled`; only while billing is on |
| `support_requested` | S | `category`, `severity` | a member opened a support ticket |
| `referral_attributed` | S | `channel` | an account was created through a member's invite link |
| `integration_used` | S/C | `integration`, `action` | GitHub connected, calendar feed created |
| `profile_completed` | S | – | legacy name of `onboarding_completed` (history only) |

### Definitions used on the Growth screen

- **Activation**: within 7 days of sign-up the member applied to a job, saved a job, or their
  organisation posted a job or created a project. Computed from the domain tables (so history before
  event tracking counts too); only sign-ups at least 7 days old are measured.
- **Returning member**: has a `returning_session` in the period.
- **Retention D1 / D7 / D30**: share of a weekly sign-up cohort with a `returning_session` on day 1,
  days 7–13, days 30–59 after sign-up; shown only once the window has ended for the whole cohort.
- **Visits**: `landing_viewed` count. Visits, not people (there is no visitor id by design).

## Volume and cost

PostHog's free tier covers 1 million events a month. Volume is kept low by design: one
`landing_viewed` per visit (not per page), one `feature_used` per screen per tab session, one
`returning_session` per member per day; state events are rare. Review usage on the PostHog billing page
monthly; if it ever nears the limit, stop forwarding `landing_viewed` first (the Growth screen still has
it from the product's own database).

## Adding an event

1. Add it to `EVENT_PROPERTIES` (and `CLIENT_EVENTS` + `analytics_taxonomy.ts` if the browser sends it).
2. Emit state changes server-side with `emit_analytics_event(db, "name", user_id, {...})` (never raises).
3. Add a row above and, if it belongs in a funnel, to [POSTHOG_SETUP.md](POSTHOG_SETUP.md).
4. Run `pytest tests/test_analytics_taxonomy.py` and the web `src/lib/analytics.test.ts`.
