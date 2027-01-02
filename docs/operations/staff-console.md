# Staff console manual

The staff console is `apps/admin`, served at the `admin.` hostname and marked `noindex`.

## Access

- **Staff sign in** with a work email and the code sent to it. Only existing accounts with role `ADMIN`
  get in; every staff endpoint checks this on the server.
- The first admin is bootstrapped from the `ADMIN_EMAILS` setting. Afterwards, change a member's role in
  **User directory**.
- Staff roles refine what an admin may do. An admin with no role yet has full access.

| Role | Can do |
| --- | --- |
| Super admin | Everything, including staff roles |
| Ops admin | Everything except staff roles |
| Support | Support desk; users; company directory |
| Moderator | Moderation and verification |
| Engineering operator | Health, jobs, incidents, imports, usage |
| Auditor | Read-only everywhere |

- The menu, the search box and the dashboard show only what your staff roles may read. The API checks every
  request itself; opening a screen your role does not cover says so.
- Outside the console (members' projects, documents, files, jobs, applications, contracts and private
  profile details), only super admins, ops admins and admins with no role yet act as administrators.
  Support, moderator, engineering operator and auditor accounts get the same access as any member there.
  Every time staff open a member's project, private profile or application attachment only because they
  are staff, the audit log records `staff.member_content_access`.
- Changes to accounts, content, money, jobs, incidents and settings ask for a **reason** and are written to the
  audit log (publishing an announcement or a ticket reply does not ask for one). Privileged changes also post to
  Slack `#security`.
- If the console is pointed at an API of a different environment, it shows "Environment mismatch" and
  refuses all changes.
- Light or dark theme is chosen in the header. On phones, a section's screens fold behind a toggle.

## Modules

### Dashboard

| Screen | What it does |
| --- | --- |
| Operations overview | **Next for you** first: the one item to act on now (an overdue ticket, else the oldest open report, else the next ticket, else waiting checks) with a button to its queue, or "All queues are clear"; then queues (open tickets, overdue first responses, open reports, verifications waiting); daily sign-ups, jobs, posts and AI calls for 14 days; 30-day funnel; failing jobs; recent activity; service health and deploy status. Support and moderator roles see their next tickets and reports instead of platform figures |

### Growth

| Screen | What it does |
| --- | --- |
| Growth | Founder view of the business from the platform's own database (`GET /admin/growth`, 30/90/180 days): sign-ups per week, activation rate (applied, saved, posted a job or created a project within 7 days), returning members, visit → sign-up → activated → returning funnel, weekly retention cohorts (day 1, days 7–13, days 30–59), features used, key actions, sign-up campaign sources, referred sign-ups, visits by referrer, support requests by category. “–” means the data cannot answer yet; staff accounts are excluded. Definitions: [analytics/EVENTS.md](../analytics/EVENTS.md). Staff area `growth` (super_admin, ops_admin; auditors read) |

### User Management

| Screen | What it does |
| --- | --- |
| User directory | Search by email or name; open details (projects, contracts, posts, tickets, reports and AI calls as counts, never content); suspend or reactivate; change role (member or staff admin); sign a person out of every session |
| Staff & roles | Super admins only: view and set staff roles. You cannot remove your own super admin role |
| Company directory | Search organisations by name, industry, location or owner email; owner, live jobs, projects and followers |
| Identity verification | Verify or reject members' verification requests; requests without a decision come first, past outcomes show who decided |

### Trust & Safety

| Screen | What it does |
| --- | --- |
| Review queue | Open reports. **Act** applies the decision for the target (hide a job, suspend a user, remove a post); **Dismiss** closes it with no action. Acting on an item also closes every other open report about the same item. The author is told what happened and how to appeal; every reporter is told the outcome (never who else reported, nor the moderator's note). If a colleague already decided it, the page says so and refreshes |
| Review queue › Risk flags | Signals raised every hour by rules (worker task `moderation.risk_flags`): one member sending many connection requests (`RISK_CONNECTIONS_PER_DAY`, 50) or writing in many conversations (`RISK_DM_CONVERSATIONS_PER_DAY`, 30) in 24 hours, an item reported by several members in 7 days (`RISK_REPORTERS`, 3), a new account sharing links (`RISK_NEW_ACCOUNT_LINKS`), a new public post using a scam phrase (`RISK_BLOCKED_TERMS`). Each flag says why. A flag never acts on its own: decide with the usual tools, then **Mark reviewed** or **Dismiss** (audit row `admin.risk_flag.decision`). A dismissed flag is not raised again for 30 days. Message text is never shown or stored; message rules only count |
| Review queue › Risk flags › job scam (RAP-F-046) | Every imported job and every job a member posts or edits gets a scam score (`app/domains/jobs/scam.py`): upfront fee or deposit asks, pay in crypto/gift cards/money transfer, contact on a messaging app, a free personal mailbox, an apply link off the organisation's domain, pay far above the market. At `RISK_JOB_FLAG_SCORE` (30) a `job_scam` flag lists the reasons; at `RISK_JOB_HOLD_SCORE` (60) the job is also hidden (`risk_status=HELD`) and its owner sees "Under review" and cannot publish it. **Not a scam: show job** (Dismiss) clears and shows it; **Confirmed: keep hidden** (Mark reviewed) sets `REMOVED`. Phrases negated in the same clause ("we never charge a fee") do not count. `JOB_SCAM_SCREENING=false` turns scoring off |
| Moderation history | Past decisions with who decided, when and the note |
| Restricted accounts | Suspended accounts, with the same actions as User directory |

### Marketplace

| Screen | What it does |
| --- | --- |
| Job listings | Search jobs; hide or restore; delete permanently. The reason is kept in the audit log |
| Job sources | Recent import runs per source: fetched, new, updated, duration, errors |
| Background processing | Worker and scheduler heartbeats, dead letters (retry), undispatched outbox events, recent runs (a failed Beat housekeeping task appears as a FAILED run), emails given up in the last 7 days and emails waiting to be sent. Per import source: enable or disable, change the cron schedule (UTC), confirm or withdraw permission, validate company boards, import now |
| Contracts | Filter and inspect contracts (client, professional, rate, status) for support cases |

### Delivery Operations

| Screen | What it does |
| --- | --- |
| Project portfolio | Search projects; change a project's status |
| Platform operations | Open and overdue work items, upcoming meetings, workspace document counts, support and email queues |

### Billing & Revenue

See [billing](billing.md).

| Screen | What it does |
| --- | --- |
| Revenue | Active subscriptions, trials, churn, one-off, invoice and sponsored-job revenue from recorded Stripe webhooks. Says when billing is off |
| Purchases & refunds | All purchases; mark a purchase fulfilled (for example a social boost); refund through Stripe |
| Subscriptions | Member subscriptions with status and period end |
| Entitlements | List entitlements; revoke one |
| Prices | Change a price (EUR, including VAT) or withdraw/offer a product |

### Customer Support

| Screen | What it does |
| --- | --- |
| Ticket queue | Filter (active, overdue first response, assigned to me, unassigned, resolved, closed); a path (new, in progress, waiting on member, resolved) shows where it stands; **Assign to me** is one tap (recorded in the audit log as picked up from the queue); reply, add internal notes, **Mark resolved**, set status and severity, assign to a colleague by name |
| My assigned tickets | Tickets assigned to you |
| Resolved tickets | Resolved tickets |

### AI & Automation

| Screen | What it does |
| --- | --- |
| AI usage & allowances | Calls, tokens and list-price equivalent by model and by feature; today's tokens (UTC) against the daily platform cap; the free weekly allowance |
| Assistant activity | Assistant tool calls by member, tool, summary and status |

### Platform Configuration

| Screen | What it does |
| --- | --- |
| Feature flags | Effective value, default and override. Ops or super admins can turn a flag on or off or return it to default |
| Integrations | External services with purpose, owner and runbook; link your Slack account for the `/rap` command |
| Announcements | Create site-wide notices (information, warning, critical) with an optional start and end; turn them on or off. A row says Live, Scheduled, Ended or Off |
| System status | Health and latency per service |
| Deploy & containers | Container status and Git SHA |
| Incidents | Create incidents, filter by status and severity, assign them by name, update and resolve them |
| Operations inventory | Mounted API domains and routes, with backup evidence |
| Service catalogue | Components, where they run, dependencies, runbooks and backups |
| Backups | Recent backups and restore checks (ok means a backup within 26 hours and a verified restore within 35 days) |
| Usage & limits | Database size, users, emails, live jobs, posts, AI calls and import runs against free-tier limits ([free-tier limits](free-tier-limits.md)) |
| Google search | Search Console impressions, clicks, position, pages in the sitemap (the indexed count is in Search Console → Pages), top searches and pages (needs `GOOGLE_INDEXING_CREDENTIALS_B64`) |

### Compliance & Audit

| Screen | What it does |
| --- | --- |
| Audit log | Who did what, when and why. Search a person, action or target, or pick an area; each entry opens to its raw record |
| Security events | Failed sign-ins (wrong or expired email code, unfinished Google/GitHub/Microsoft sign-in, wrong two-step code or lockout: `auth.sign_in_failed`, grouped per client per minute), staff sign-ins (`auth.staff_sign_in`, once per sign-in session), denied staff access (`auth.staff_access_denied`: a member on a staff endpoint, or a staff role outside its area; grouped per 10 minutes), user-administration and bootstrap events. No email addresses or codes are stored |

## Rules

- Least data access; no impersonation.
- Prefer suspension to deletion. Members with signed contracts cannot delete themselves.
- Never reveal a reporter's identity. The review queue shows it to staff only.

## Not in the console

Granting an entitlement and moderation appeals exist only in the API or by email; there is no screen for
them yet.
