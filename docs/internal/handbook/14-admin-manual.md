# Admin Manual

How to use the staff console (`apps/admin`, served at `admin.remoteaiplatform.com`). It is a separate
static app from the member web app. Every figure comes from the API, and the API checks the ADMIN role and
the staff role on every call.

## Getting in

Sign in with your work email and the code sent to it. Only existing accounts with the **ADMIN** role get
past the access check; the console never creates accounts. If you turned on two-step sign-in, the console
asks for that code next. An existing staff member makes someone staff from **User directory**; the first
staff account is promoted in the database.

The label in the top bar names the environment. If the console and the API report different environments,
it says **READ-ONLY** and every change is disabled.

## Finding your way

- **Top bar:** product mark, search (Ctrl K or Cmd K) across all screens, tabs for Dashboard, Users, Trust &
  Safety, Marketplace and Support, theme switch, and your account.
- **Left rail:** ten areas with their screens. Red counts show waiting work: active tickets, tickets assigned
  to you, open reports, pending identity checks and dead letters. A count that can't be read is left out.
- **Phones:** a bottom tab bar; **All screens** opens the rail. Tables become stacked cards, with the sort
  buttons above them. Dialogs and panels open from the bottom.

On every list, chips filter, column headings sort (third press returns to the API's order) and the **...**
button holds the row's actions. In lists with Previous / Next, sorting covers the page you are on.

Sensitive changes ask for a reason, which goes into the audit log. Suspending an account, making someone
staff, cancelling a project and deleting a job also ask you to type a confirmation. Job changes ask for a
note that is **not** stored: that endpoint does not accept a reason.

## Screens

| Area | Screens | What you do there |
| --- | --- | --- |
| Dashboard | Operations overview | Key figures, queues, failing jobs, recent activity, service health, 30-day funnel, containers |
| User Management | User directory, Staff & roles, Company directory, Identity verification | Suspend or reactivate, change role, sign out everywhere, set staff roles, decide checks |
| Trust & Safety | Review queue, Moderation history, Restricted accounts | Act on or dismiss reports; restore accounts |
| Marketplace | Job listings, Job sources, Background processing, Contracts | Hide, restore or delete jobs; watch imports; read contracts |
| Delivery Operations | Project portfolio, Platform operations | Change a project's status; see workload |
| Billing & Revenue | Revenue, Purchases & refunds, Subscriptions, Entitlements, Prices | Refund, mark fulfilled, revoke access, change or withdraw a price |
| Customer Support | Ticket queue, My assigned tickets, Resolved tickets | Open a ticket in the side panel; reply, add notes, assign, set status and severity |
| AI & Automation | AI usage & allowances, Assistant activity | Read usage and confirmed assistant actions |
| Platform Configuration | Feature flags, Integrations, Announcements, System status, Deploy & containers, Incidents, Operations inventory, Service catalogue, Backups, Usage & limits, Google search | Override flags, link Slack, publish banners, run incidents |
| Compliance & Audit | Audit log, Security events | Read who did what, and when |

## Background processing

The cards show whether workers and the scheduler are reporting, how many tasks failed every attempt (dead
letters) and how many events wait to be sent. Three tabs sit below:

- **Import sources:** schedule in plain words and as cron, last success, last error and failures in a row.
  Use *Failing*, *Turned off* and *Needs permission* to narrow the list. Row actions turn a source on or off,
  change its schedule, confirm or withdraw permission, validate company boards, or import now.
- **Dead letters:** retry a task that failed every attempt.
- **Recent runs:** the last 50 runs, by status.

**Job sources** is the history of import runs. More: [Background processing](07-background-processing.md).

## Limits

- No bulk actions, report builder or data export.
- Accounts are suspended here, not deleted.
- The dashboard's imports figure says "No imports ran" when nothing ran in 24 hours; that is not a success.
