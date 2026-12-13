# Monetization strategy

Phase 10 deliverable. The commercial model is decided (D-20, D-24…D-26); going live is deferred by the
owner (D-28). Mechanics and operations: `docs/operations/billing.md`.

## Model

Freemium on both sides of the market, subscriptions only (no add-ons, D-20):

| Who pays | Plan | Monthly / yearly (EUR) | For |
|---|---|---|---|
| Professionals | Plus | 9 / 90 | More AI, unlimited applications, insights, badge |
| Freelancers | Freelancer | 12 / 120 | Plus, promoted profile, more proposals |
| Organisations | Hire | 99 / 990 | Posting and managing jobs, applicants, offers, featuring, team seats |
| Organisations | Hire Pro | 299 / 2,990 | Hire plus searching all candidates, more seats and outreach |

Free stays genuinely useful: finding and applying to jobs, freelancing, networking, messaging and the
Workspace. Organisations pay for hiring, as on LinkedIn (D-24); the team shares the owner's plan within
its seats (D-26).

## Why this model

- Companies have budget for hiring; professionals mostly do not. Hire and Hire Pro carry the revenue.
- Hiring is gated only once billing is on, and then fully (D-25): unpaid organisations' posts pause.
- No take rate on contracts: money between clients and freelancers moves directly between them
  (`MARKETPLACE_PAYMENTS_ENABLED` is off; no escrow claims).

## Readiness

| Item | State |
|---|---|
| Catalogue, checkout, portal, webhooks, entitlements | Built and tested; `BILLING_ENABLED=false` |
| Paid hiring (D-24…D-26) | Built behind `HIRING_PAYWALL_ENABLED`, active only with billing |
| Stripe account | Activated, public details complete (read 2026-12-13) |
| Stripe Customer Portal, receipt emails | Not configured; owner decides with go-live (D-28) |
| VAT | Pending the owner's tax adviser; prices are final amounts, `STRIPE_TAX_ENABLED=false` |
| Live prices | `stripe_sync` creates them only after the owner approves a dry run (D-27) |

## Before switching on

1. Activation first: paywalling hiring while few organisations post would stop the supply side. Revisit
   when company activation (PRODUCT_METRICS) shows organisations posting regularly.
2. Owner: VAT decision, Customer Portal and receipt emails in Stripe, approve `stripe_sync`.
3. Then one release: `BILLING_ENABLED=true` (paywall included), `billing_smoke`, a real-card test on
   Plus and its refund.

## Later options (not commitments)

Enterprise plans for staffing agencies (many seats, SSO), annual invoicing, and paid job distribution
to partner boards. None is built.
