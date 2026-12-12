# Master roadmap

Order of work for the end-to-end transformation, derived from MASTER_AUDIT.md. Each batch is
small, tested and committed on its own. Production releases need owner approval (D-10).

## Now (unblocks everything else)

1. **A-01** Owner approves deploying the tested security fixes already on `prod`.
2. **A-04 / SEC-01** Restrict reputation response fields + regression test.
3. **A-02** Local release gate (`make release-gate`) and runbook requirement, replacing the
   missing CI gate without re-enabling Actions.

## Next: Phase 1 → Phase 2 (product and frontend)

4. Strategy set (PRODUCT_STRATEGY, POSITIONING, ROADMAP, COMPETITIVE_ANALYSIS) built on the
   owner-reviewed G1–G10 gap analysis; no unsupported market claims.
5. Design system consolidation: `States.tsx`, foundation tokens and `Btn` already exist on the
   integration branch; document them in DESIGN_SYSTEM.md and close the gaps (ARIA tabs A-12,
   modal drawer A-11, dialogs/focus).
6. Re-implement lost owner-approved work (A-05) one unit at a time: Workspace launcher hub →
   LinkedIn-structured profile with cover upload (new migration, with downgrade) → Home/Feed
   second pass → five-plan billing catalogue behind the billing gate.
7. Page-by-page redesign through the 73 hash routes using `docs/product-audit/PAGE_REDESIGN_PROGRESS.md`
   as the ledger, splitting large modules as each page is touched (A-09).

## Then: Phases 3–6 (engineering)

8. Backend: response-model coverage for endpoints that return ORM rows; pagination consistency;
   resume parsing on the worker (A-07); expected-404 contract (A-13).
9. Security: domain-by-domain object-level access review of the 350 member endpoints; AI tool
   permission and confirmation review; privacy review of export/deletion.
10. Infrastructure: verify backup restore evidence, alert delivery, scaling notes for 1k–1M users
    without new paid infrastructure (D-02).
11. AI: matching evaluation set and feedback (A-10); assistant reliability and action history.

## Finally: Phases 7–11

12. Feature-by-feature pass, admin console analytics, E2E backlog (A-06), visual QA,
    growth/monetisation/demo readiness documents, final regression and release plan.
