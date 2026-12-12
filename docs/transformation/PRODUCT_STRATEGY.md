# Product strategy

Phase 1 deliverable, 2026-12-12. Builds on the owner-reviewed feature gap analysis
(`docs/product-audit/PRODUCT_GAP_ANALYSIS.md`, G1–G10) and on two owner decisions taken for this
phase (DECISIONS.md D-11, D-12). No feature is removed by anything in this document.

## Core identity (D-11)

**One account to find work, win it and deliver it.**

Remote AI Platform is where professionals and the companies that hire them meet, agree the work and
get it done, without switching between a job board, a freelance marketplace, a messenger and a
project tool. AI helps at each step and always shows its reasoning.

Why this identity: it is the one thing the product already does that single-purpose tools do not.
The codebase has one member account (`ENGINEER` and `COMPANY` pass the same gates), so the same
person can search jobs, hire, sign a contract and run the project board, a property most competitors
split into separate products or account types.

## Customers (D-12)

The product is two-sided. Both sides are first-class; the design and demo lead with the side that
creates the most activity today.

| Side | Who | What they come for | Primary surfaces |
|---|---|---|---|
| Professionals (primary for design and demo) | People in **any** profession looking for remote, hybrid or onsite work, including freelancers and contractors. Not only software roles. | Find relevant jobs, understand why they match, apply, win freelance work, get paid, build a reputation | Jobs, Work, Network, profile, assistant |
| Companies and clients (primary for revenue) | Organisations and individual clients hiring employees or freelancers | Post jobs, find and assess people, agree contracts, deliver projects with the people they hired | Hiring (Jobs section), Talent, Work, Workspace |

Implications for the redesign:

- Copy and examples must not assume a developer (the `claims.test.ts` rule "professional, never
  engineer" already enforces part of this). Example data in demos spans several professions.
- Workplace type (remote / hybrid / onsite) is a first-class filter and label, not a footnote. The
  brand keeps "Remote" in its name; positioning says "remote-first", not "remote-only".
- Every screen must make sense from both sides where both use it (contracts, messages, projects).

## Customer problems

1. **Fragmentation.** Finding work, agreeing it and delivering it happen in different tools, so
   context, reputation and history are lost between them.
2. **Opaque matching.** Professionals do not know why a job is recommended; hirers do not know why a
   candidate fits.
3. **Trust between strangers.** Clients and freelancers who have not worked together need signals
   (reviews, delivery history, verified organisations) before committing.
4. **Small teams lack hiring infrastructure.** Applicant tracking, contracts and onboarding tools are
   priced for large companies.

## Product promise

- *For professionals:* every job comes with the reasons it fits you, and the work you deliver here
  becomes reputation you keep.
- *For companies:* from a posted role to a delivered project with the same people, in one place.

Promises must stay within what the code does and what `claims.test.ts` allows: no escrow claims,
no "personal picks", no unverified numbers.

## Product architecture from the user's point of view

Five pillars organise the existing seven navigation sections. The pillars are a story and a
landing-page structure; the navigation sections stay as they are (no route is removed).

| Pillar | Promise | Existing sections and screens |
|---|---|---|
| **Discover** | Find the right opportunity or person | Jobs (search, saved, tracker), companies, people search, recommendations |
| **Connect** | Build the relationships work comes from | Network, Messages (chats, channels), groups, events, feed |
| **Work** | Agree and get paid for the work | Work (freelance, proposals, contracts, deliverables, payments, reviews), Hiring |
| **Collaborate** | Deliver it together | Workspace (boards, backlog, timeline, docs, sheets, slides, files, repositories, code review), meetings, calls |
| **Intelligence** | AI that explains itself, across all four | Matching with factors, resume parsing, assistant, quality review |

## Funnel

| Stage | Mechanism today | Strategy |
|---|---|---|
| Acquisition | Server-rendered public job pages and guides (SEO), shared job links | Keep SEO as the main channel; add public company and profile pages that are worth sharing |
| Activation | Sign-up → onboarding → profile (optionally from a resume) → first match | Define activation as **profile with skills + one saved job or application within 7 days** (professional) and **organisation page + one posted job** (company); instrument both (Phase 10) |
| Retention | Saved-search alerts, messages, network, contracts, Workspace | Make the delivery loop (contract → project → review) the retention engine: reviews and history only exist here |
| Revenue | Five plans decided (D-05), billing gated off | Companies pay for hiring capacity (Hire, Hire Pro); professionals pay for visibility and freelance tools (Plus, Freelancer). Free stays genuinely useful |
| Referral | Shared job links, document sharing, invitations | Invitations into a project or contract bring the other side onto the platform |

## Enterprise opportunities (not commitments)

Organisation seats and roles plus the Team activity log (D-06) are the base for team plans.
Paid SSO is excluded (D-02). Data export, account deletion and an audit trail already exist and are
worth stating in procurement conversations once Phase 4 re-verifies them.

## What this strategy changes in the next phases

- Phase 2: landing page and Home are structured around the five pillars and both customer sides;
  workplace type is visible everywhere jobs appear.
- Phase 6: match explanations are the AI headline; quality is measured before it is claimed.
- Phase 10: activation and retention metrics above are instrumented; demo data covers several
  professions and both sides.
