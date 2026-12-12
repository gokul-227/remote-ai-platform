# Product positioning

Phase 1 deliverable, 2026-12-12. Follows PRODUCT_STRATEGY.md (D-11, D-12). Every line meant for
public copy must also pass `apps/web/src/claims.test.ts` (no escrow claims, no "personal picks",
no unverified numbers, "professional" rather than "engineer").

## Positioning statement

For **professionals in any field** looking for remote, hybrid or onsite work, and for the
**companies and clients** who hire them, Remote AI Platform is the **one account where work is
found, agreed and delivered**. Unlike job boards, freelance marketplaces and project tools used
separately, it keeps the match, the contract, the project and the reputation in one place, with AI
that explains why something fits.

## Messaging hierarchy

| Level | Message |
|---|---|
| Tagline (existing, kept) | Connect. Find work. Get work done. |
| Headline | Find work, win it and deliver it, in one place. |
| Sub-headline | Jobs, freelance work, hiring and a full project workspace, with AI that shows its reasoning. Free to join. |
| Proof points (true today) | Explainable match factors on jobs · one account for working and hiring · contracts with milestones · boards, docs, sheets and slides built in · data export and account deletion in settings |
| Professional CTA | Find work |
| Company CTA | Hire someone |

The two calls to action sit side by side wherever the visitor's side is unknown (landing page,
public job pages). After sign-up there is one account; the UI adapts to what the member does,
not to a role chosen at sign-up.

## Pillar copy (for the landing page and demo)

| Pillar | Headline | One-line explanation |
|---|---|---|
| Discover | Opportunities that fit, with reasons | Remote, hybrid and onsite jobs and freelance work, each with the factors behind the match. |
| Connect | The people work comes from | Profiles, messages, groups and events with the professionals and companies you work with. |
| Work | Agree the work, clearly | Proposals, contracts and milestones that both sides can see. |
| Collaborate | Deliver in the same place | Boards, timelines, documents, spreadsheets, slides, files and meetings for the team you hired or joined. |
| Intelligence | AI that explains itself | Resume-assisted profiles, explainable matching and an assistant that asks before it acts. |

"Asks before it acts" is a requirement for Phase 6, not a description of today's behaviour; it
must be verified before it appears in public copy.

## Words to use and avoid

| Use | Avoid | Why |
|---|---|---|
| professional, member | engineer, candidate (for members in general) | Any profession; enforced by tests |
| remote-first; remote, hybrid and onsite | remote-only | Jobs include hybrid and onsite (D-12) |
| match factors, why this fits | perfect match, accuracy figures | Match quality is not yet measured (A-10) |
| contracts and milestones | escrow, guaranteed payment | Money movement is off (D-04); enforced by tests |
| free to join | free forever, unlimited | Paid plans are planned (D-05) |

## Proof we can show in a demo

All of these exist in the product today and are covered by tests (see FEATURE_INVENTORY.md):
job search with filters and saved-search alerts; explainable match factors; one account that both
applies and posts jobs; contracts and milestones; project boards, docs, sheets and slides; data
export and account deletion; staff console with role-scoped access and an audit trail.
