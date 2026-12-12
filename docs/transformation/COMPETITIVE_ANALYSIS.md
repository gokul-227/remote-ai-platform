# Competitive analysis

Phase 1 deliverable, 2026-12-12.

**Scope and honesty rules.** This is a category-level comparison written for product decisions.
It makes no claims about competitors' market size, revenue, prices, user numbers or internal
behaviour. Competitor examples are well-known public products named only to illustrate a category;
before any of this is used in investor or marketing material, each statement about a named product
must be checked against that product's current public pages and dated.

## Categories the product overlaps

| Category | Typical examples | What users get there | Where Remote AI Platform differs |
|---|---|---|---|
| Professional networks | LinkedIn | Profiles, connections, feed, job listings, recruiting tools | Work does not stop at the hire: contracts, milestones and a project workspace continue with the same people. Match factors are shown to the professional. |
| General and remote job boards | Indeed; remote-focused boards such as We Work Remotely, Remote OK | Large job catalogues and search | Profile-based, explainable matching and an application tracker; jobs connect to the rest of the work lifecycle. The catalogue is aggregated from external boards and smaller than the largest boards. |
| Freelance marketplaces | Upwork, Fiverr | Find clients/freelancers, proposals, contracts, platform-handled payments | Payments between client and freelancer are not handled by the platform (D-04); the differentiator is delivery tooling (boards, docs, files, meetings) inside the same account, not payment protection. |
| Startup and tech hiring | Wellfound | Startup jobs and candidate profiles | Not limited to startups or tech roles (D-12). |
| Work management and docs | Trello, Asana, Notion, Google Workspace | Boards, docs, spreadsheets, presentations | Narrower than dedicated suites; the value is that the workspace is created from a contract or hire, with the right people already in it. |

## Honest assessment

**Strengths that are real today**

- One account covers finding work, hiring, contracting and delivery (architectural fact).
- Match explanations exist in the product rather than an opaque score.
- Broad built-in workspace (boards, timeline, docs, sheets, slides, files, repositories, meetings).
- Privacy basics in the product: data export, account deletion with retention rules, an audit trail.

**Weaknesses to plan around**

- Network effects: the dedicated platforms above have far larger audiences. Breadth alone does not
  win; the product must be clearly better at the *hand-off* from match to delivery.
- Breadth risks shallowness: each individual tool is less deep than a dedicated product. The
  redesign must make the connected flow obvious, not compete feature-for-feature.
- No platform-handled payments, which freelance marketplaces use as a trust mechanism. Trust must
  come from reviews, delivery history and verified organisations instead.
- Match quality is not yet measured (A-10), so it cannot be a public claim yet.

## Where to compete

1. **The hand-off.** Accepting an offer or signing a contract should produce a ready project space
   with both parties in it. This is the demo moment no single-category tool shows.
2. **Explainability.** Show why a job or person fits, on both sides of the market.
3. **Small companies and independent clients**, for whom enterprise recruiting suites are too heavy
   and marketplaces too transactional.

## Where not to compete

- Catalogue size against the largest job boards.
- Payment protection against freelance marketplaces (owner decision D-04).
- Depth of individual office tools against dedicated suites.

## Research still needed

- Interview a handful of current users on each side (permission-based, no personal data in the repo)
  about which tools they use today and where the hand-off hurts.
- Check named competitors' current public feature pages before external use, and date the check.
