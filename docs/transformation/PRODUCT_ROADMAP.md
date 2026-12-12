# Product roadmap

Phase 1 deliverable, 2026-12-12. Product outcomes in order; the engineering order of work is in
MASTER_ROADMAP.md. Nothing here removes a feature. Items are proposals until built and verified.

## Horizon 1 — Trustworthy and coherent (now → next releases)

| Outcome | Work | Evidence it is done |
|---|---|---|
| Production is safe | Deploy tested security fixes (A-01); local release gate (A-02, built) | Live SHA; gate record per release |
| The product reads as one product | Landing page and Home organised around the five pillars and both customer sides; workplace type (remote / hybrid / onsite) shown wherever jobs appear | Visual QA screenshots; journey tests |
| Owner-approved redesign is complete | Workspace launcher hub; LinkedIn-structured profile with cover image; Home/Feed second pass; five-plan billing catalogue behind the billing gate (A-05) | Per-page ledger entries with tests |
| Hiring without dead ends | Members without an organisation get a clear set-up path instead of empty states (A-08) | Journey test |

## Horizon 2 — The connected flow (the differentiator)

| Outcome | Work | Notes |
|---|---|---|
| Signing a contract always gives both sides a workspace | Signing already adds the professional and the contract milestones to a **linked** project (`apps/api/app/domains/contracts/engagement.py::activate_workspace`). Offer to create the project space, pre-filled from the contract, when a contract has none. | Extends existing behaviour; no payment handling |
| Reputation that comes from delivered work | Reviews and completion history shown on profiles with their source (reputation response already restricted, SEC-01) | Builds trust without payment protection (D-04) |
| Match explanations on both sides | Show the factors to hirers for candidates, not only to professionals for jobs | Measure quality (A-10) before any claim |
| Activation measured | Instrument the activation definitions in PRODUCT_STRATEGY.md, privacy-conscious | Phase 10 |

## Horizon 3 — Intelligence and scale

| Outcome | Work |
|---|---|
| AI that helps across the flow | Assistant actions with confirmation and visible history; summaries of projects and applications |
| Matching quality that can be stated | Evaluation set, feedback capture, a published method rather than a single accuracy number |
| Revenue | Activate the five plans once billing is verified end to end (owner approval needed for live charges) |
| Teams | Organisation seats and roles, plus templates for common hiring and delivery set-ups |

## Explicitly not planned

- Platform-handled client→freelancer payments (D-04).
- Paid SSO or any paid infrastructure (D-02).
- More locales for now (D-08).
