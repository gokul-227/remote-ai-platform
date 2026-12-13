# Growth strategy

Phase 10 deliverable. Builds on PRODUCT_STRATEGY.md (identity D-11, customers D-12) and the funnel in
PRODUCT_METRICS.md. No customer, testimonial or traction claim here or in the product may be invented.

## Where growth stands

- **Acquisition happens without spend.** Most members joined in the last month with no paid channel;
  the public job pages, hubs and guides are the likely source, but the source of a sign-up is not
  recorded yet (only `cta_clicked` carries one).
- **Activation is the constraint.** Most new members do not finish a professional profile, very few
  organisations post a job, and applications and messages on the platform are still rare. Until a
  member has a profile, matching, the main differentiator, cannot show anything.
- **Two-sided liquidity is thin.** Imported jobs fill search, but Easy Apply, applicants, contracts and
  the Workspace need direct jobs from organisations.

So the next growth work is activation and liquidity, not more traffic.

## Professional activation

1. **Profile in two minutes.** The resume upload already fills the profile; make it the first step
   after sign-up and show the first matches immediately after.
2. **Match before profile.** Show a preview ("12 jobs match your title") from the sign-up form's role
   field to give a reason to finish.
3. **Saved search on first search.** Offer alerts at the first search (`search_performed`), the
   retention loop that already exists.
4. **Measure:** professional activation (PRODUCT_METRICS) weekly; target an improvement each release,
   not a fixed number until there is a baseline.

## Company activation and liquidity

1. **First job free and fast.** Posting stays free while billing is off; the paid-hiring paywall waits
   for billing (D-25, D-28). A three-field quick post with AI-written description.
2. **Bring the other side.** Contract and project invitations already bring the counterparty in;
   make "invite your client" visible to freelancers on their first proposal.
3. **Direct outreach** to small remote-first companies in the job sources we import, inviting them to
   post directly for applicants matched by skills (a manual channel the owner runs, not automated email).

## Channels

| Channel | Mechanism | Owner action |
|---|---|---|
| Search (SEO) | Public job, hub, guide pages; sitemaps; structured data | Keep publishing guides; watch Search Console |
| Shared links | Job and profile pages with social previews | None |
| Invitations | Contract, project, organisation and document invites | None |
| Communities | Remote-work communities and newsletters | Owner posts; never automated |
| Paid | None until activation improves | Decide later |

## Guardrails

- No purchased lists, no automated cold email, no dark patterns in sign-up or cancellation.
- Product copy may not claim escrow, personal picks or unverified numbers (`claims.test.ts`).
- Public pages show real counts only where they come from live data.
