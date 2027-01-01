# Product metrics

Phase 10 deliverable. Defines the KPIs, where each number comes from, and what is not measured yet.
Actual values are business data: they are read from production on request and are not written into
this public repository.

## Principles

- First-party only: events go to our own `analytics_events` table (`POST /analytics/events` from the
  browser, `emit_analytics_event` on the server). No third-party trackers, no cross-site identifiers.
- An event carries an event name, the member id when signed in, and at most a few short properties.
  Never message text, search text, file names or contact details.
- Server-side events for anything the server already knows (sign-up, profile, application, message);
  browser events only for what happens in the page (a call-to-action click, a search, an upgrade prompt).
- Recording an event can never break the action (each write is its own savepoint).
- People, not requests: the staff funnel shows **People** (distinct members, plus browsers without an
  account that ran our page script, keyed by the same salted daily hash content views use, so one
  browser counts once a day) next to **Events** (every time the step happened). Calls from known
  crawlers and clients with no user agent (`app/core/crawlers.py`) are not recorded; server-side
  request counts elsewhere in the console are labelled as requests.

## Funnel events

| Stage | Event | Recorded by |
|---|---|---|
| Visit → interest | `cta_clicked` (`source`, `cta`) | Browser: sign-up links on public job pages and job hubs, the upgrade page |
| Sign-up | `signup_completed` (`provider`) | Server: first sign-in creates the account (`auth/service.py`), both identity providers |
| Profile | `profile_completed` | Server: first professional profile only (`POST /engineers/me`) |
| Search | `search_performed` (`has_query`, `has_location`) | Browser: Jobs search submitted with a keyword or place |
| Match | `match_viewed` (`job_id`) | Server: a member opens their match for a job |
| Action | `application_submitted`, `project_created`, `message_sent` | Server |
| Revenue | `upgrade_prompt_shown`, `upgrade_clicked`, `checkout_started` | Browser (billing is off, D-28) |

`email_verified` is defined but not recorded: verification happens at the identity provider, and
the app sees only verified sign-ins. It stays in the allowed list for a future provider webhook.

Before 2026-12-13 only the three server "Action" events were recorded; the sign-up, profile, search
and match stages were defined but never sent, so earlier funnels start at the action stage.

## KPIs

| KPI | Definition | Source |
|---|---|---|
| New members | Accounts created per week | `users.created_at` (role ≠ ADMIN) |
| Professional activation | Share of new members who, within 7 days, have a profile with skills and either saved a job or applied (PRODUCT_STRATEGY funnel) | `engineer_profiles`, `saved_jobs`, `job_applications` |
| Company activation | Organisations that publish a page and post at least one direct job within 7 days | `company_profiles`, `job_posts` (`source = DIRECT`) |
| Matching engagement | Members who open at least one match per week | `match_viewed` |
| Match quality | Saved-or-applied and "not relevant" rates per score band | `GET /admin/matching/quality` (A-10) |
| Marketplace liquidity | Direct jobs with at least one application within 14 days; applications per direct job | `job_posts`, `job_applications` |
| Conversations | Members who send a message per week | `message_sent` |
| Delivery | Signed contracts, active projects | `contracts`, `projects` |
| Retention | Share of a week's new members active in week 4 (any server event or sign-in) | `analytics_events`, `user_identities.last_seen_at` |
| Revenue (when billing is on) | Paying members and organisations by plan, MRR, prompt → checkout conversion | `subscriptions`, upgrade events |

## Where staff see them

- Staff console › Overview › Funnel (30 days): totals per funnel event (`GET /analytics/events/summary`).
- Staff console › AI usage: AI calls, tokens, and match quality by score band.
- Staff console › Overview: members, jobs and applications (`GET /admin/stats`).

## Not measured yet

- Cohort retention is computed by query, not shown in the console.
- Acquisition source (which public page a sign-up came from) is recorded only for `cta_clicked`.
- No in-product feedback survey; "Not relevant" on matches is the only explicit feedback today.
