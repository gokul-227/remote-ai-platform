# Phase 2: product strategy and feature gap analysis (2026-12-07)

## 1. The November reference gap list is closed

`docs/design/reference-feature-inventory.md` (23 Nov) listed 25 gaps against reference products. Checked
against source on 7 Dec, 23 are implemented, 1 is deferred by design and 1 is out of scope:

| # | Gap (Nov) | Evidence now |
|---|---|---|
| 1 | Unified job tracker | `rap_home.tsx` Applications: Saved / In progress / Applied / Interview / Archived |
| 2 | Proposal fee breakdown, screening questions, attachments | `rap_work.tsx`, `rap_jobs.tsx` apply flow |
| 3 | Work-item detail (child items, work log) | `rap_enterprise.tsx` |
| 4 | Rich composer | `Composer.tsx` (format bar, code, emoji, attach) |
| 5 | Channel canvas tab | `rap_collab.tsx` |
| 6 | Meeting recurrence, passcode, waiting room | `rap_collab.tsx`, `MeetingAdmission.tsx` |
| 7 | Events | `rap_events.tsx` |
| 8, 25 | Files columns/gallery, colour tags, storage meter | `rap_files.tsx` |
| 9 | Burndown, velocity | `rap_projects.tsx` |
| 10, 11 | Recordings, huddles | `rap_collab.tsx` (`ChannelHuddle`) |
| 12, 20, 21, 22, 23, 24 | Office parity: track changes, freeze/pivot, transitions, share roles, @mentions, save status | `rap_office.tsx`, `sheet_*` |
| 13, 14 | Settings search, All-features launcher | `rap_home.tsx`, `rap_shell.tsx` |
| 15 | Browser bookmarks/history | `BrowserLibrary.tsx` |
| 16, 17 | Company page tabs, network catch-up | `rap_jobs.tsx`, `rap_social.tsx` |
| 18 | Mail client | Deferred by design (integrate, don't build) |
| 19 | Stories, reels, marketplace, withdrawals | Out of scope / payments gated |

## 2. Remaining gaps (platform level)

| ID | Gap | Users affected | Size | Risk | Dependency |
|---|---|---|---|---|---|
| G1 | **Call relay (TURN)**: calls use public STUN only and fail on strict/corporate NAT (ISS-01) | Anyone calling from offices | M | Low | A TURN server (self-host coturn on the VM, free) |
| G2 | **Global search depth**: one endpoint; no posts, groups, docs or files results, no typeahead | Everyone | M | Low | none |
| G3 | **Job alerts by email** for saved searches (verify delivery end to end; Brevo) | Job seekers | S | Low | Brevo (configured) |
| G4 | **Localisation** (UI is English only) | Non-English members | XL | Med | Translation source |
| G5 | **Marketplace payments** (gated off: `MARKETPLACE_PAYMENTS_ENABLED`) | Freelancers, hirers | XL | High | Legal/payments decision (Stripe Connect) |
| G6 | **Native mobile apps / installable PWA polish** (offline, push on iOS) | Phone users | L | Low | none for PWA |
| G7 | **Two-factor sign-in / passkeys** for members | Everyone | M | Med (auth change) | WorkOS settings |
| G8 | **Org admin: SSO, seats, audit log for companies** | Companies | L | Med (authz) | WorkOS orgs |
| G9 | **Analytics for posts, job postings and profile views** | Hirers, creators | M | Low | none |
| G10 | **Accessibility statement + WCAG 2.2 AA audit of all flows** (Phase 9) | Everyone | M | Low | none |

## 3. Recommendation

Do the low-risk, high-reach items inside the redesign phases: G2 (search) with the shell, G9 (analytics)
with the Jobs/Network pages, G3 (alerts) verification, G10 in Phase 9, and G1 (TURN on the VM) as an infra unit.
G5, G7 and G8 change payments/authentication/authorisation and need explicit owner approval (Rule 8).
G4 and G6 are large programmes of their own.
