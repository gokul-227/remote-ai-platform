# Features

One member account does everything; staff use a separate console ([staff console manual](../operations/staff-console.md)).
The navigation has five places: Home, Jobs, Work (projects, files, documents, tools and freelance work), People (connections, organisations, groups, events) and Inbox (notifications, messages, channels, meetings), plus the account menu.
Status reflects the code; "partial" items are labelled honestly in the product.

| Area | What members can do | Status |
| --- | --- | --- |
| Remote salaries | Compare posted pay by role, currency, pay period and experience at `/remote-salaries`. See employer medians and open jobs. Figures use at least 20 salaries from live jobs posted in the last 90 days. | Implemented |
| Public job discovery | Follow links from role and place pages to matching skills, locations and salaries. Sitemaps cover qualifying combinations and employers in slug order. | Implemented |
| Home overview | After sign-in: getting-started checklist, jobs for you, Tech news, messages, network, projects, files, meetings, the assistant and a directory of every area | Working |
| Sign-in | Passwordless email code, or Google / GitHub / Microsoft, via WorkOS (Supabase Auth during transition) | Working |
| Profile | Manual builder or AI import from a PDF/DOCX resume; completeness score and checklist | Working |
| Jobs | Search remote jobs imported from many boards ([job-ingestion.md](job-ingestion.md)) with filters; save; apply with a note; withdraw; track status | Working |
| Matching | Explainable match score per job (skills 40%, role 30%, experience 12%, timezone 6%, compensation 5%, remote preference 5%, availability 2%) with a rationale and a posting language adjustment. Ranked candidates for posters | Working |
| Hiring | Post and manage jobs, review applicants through a server-enforced pipeline, invite candidates | Working |
| Freelancing | Contracts with milestones (Offered → Signed → Active → Completed/Terminated), deliverables per milestone (commit SHA, document, demo link), accept or request changes | Working; no money moves through the platform |
| Network | Connections, member and organization directories, contacts import with signed invites | Working |
| Feed and groups | Posts, reactions, comments, shares; groups with roles, moderation and private requests | Working |
| Messaging | Direct messages (start one from Messages with a person picker; call or schedule from the chat); project and group channels with threads, mentions of any member, unread counts, mute, file attachments (upload from the device or pick from Files; sending gives the people in the chat view access in Files, which the sender can take back there), member list with add, remove and leave, pinned and saved messages | Working (polling) |
| Events | Host public or community events, RSVP, enforce capacity, edit and cancel | Working |
| Meetings | Meetings and Calls: happening-now first, then the agenda by day with each meeting's path (planned, live, ended) and who is going; schedule in one short form (time shortcuts, people chips, more options for template, daily/weekly recurrence, passcode, waiting room and own link); call a connection now with video or audio only (they get an "Incoming call" notification); channel audio huddles; add an audio/video recording to a meeting from its card | Working; uses Jitsi or an external meeting link, no automatic recording |
| Projects | Boards, sprints, work items (task/bug/story/epic), labels, watchers, dependencies, activity; sub-items, releases and observed sprint burndown; project workspace tabs. A first project is named in one field and opens on its board with the first task's box ready; the create form asks for a summary (Enter creates) with the rest under More details; the owner adds connections or contract parties and removes people (`POST/DELETE /projects/{id}/members`, the person is notified), a member can leave | Working |
| Files | My files, shared, recent, starred, trash (retention), versions, sharing with roles, Office/PDF previews, owner-private colour tags | Working |
| Documents | Docs, sheets, slides with comments, versions and sharing; DOCX/XLSX/PPTX import/export, document revision review, scoped share links (view/comment/edit, organization-only, expiry, revoke) and live collaborator cursors over the presence heartbeat, saved sheet tools and presentation motion | Working |
| Demos | Project demo registry, sandboxed viewer, review notes | Working |
| AI assistant | Answers about your jobs, tasks, contracts, meetings; drafts text; creates items only after you confirm; metered allowance | Working when a free AI provider is configured |
| Notifications | In-app, email digests (Brevo), browser push; per-category preferences | Working |
| Search | One search across jobs, people, organizations, projects, files, documents, filtered by access; before a query it lists the newest jobs and some companies | Working |
| Support | Tickets with a thread; safety reports prioritised | Working |
| Privacy | Data export, account deletion with retention rules ([privacy-and-data.md](privacy-and-data.md)) | Working |
| Paid plans | Pricing page, Stripe Checkout and Customer Portal, Settings > Billing; four plans (Free, Pro, Pro Max, Ultra; monthly only, no trials, D-37), with hiring from Pro Max and Urgent, featuring, talent search and a monthly social boost in Ultra; earlier one-off purchases are honoured but no longer sold; paid placements always labelled ([billing.md](../operations/billing.md)) | Built; off until `BILLING_ENABLED` |
| Payments between members | Escrow and payouts for contracts | Off by design (`MARKETPLACE_PAYMENTS_ENABLED`) |
| Trending skills | Widget shows "Coming soon" behind `FEATURE_TRENDING_SKILLS` | Not built |

Public, indexable pages: home, `/remote-jobs`, `/jobs/<id>` (with schema.org JobPosting where the source
allows), privacy and terms, sitemap. Everything else is behind sign-in.

See the [member guide](member-guide.md) for member instructions and feature limits.

Meeting links retain invite checks. Hosts can also share the backup room for unprotected joinable meetings. Concurrent first-time match calculations upsert on the engineer/job key so simultaneous recommendation requests create one match record.
