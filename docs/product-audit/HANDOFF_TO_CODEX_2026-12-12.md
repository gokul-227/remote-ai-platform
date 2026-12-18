# Handoff to Codex — UI/UX redesign, 2026-12-12

Picks up after `CONTINUATION_2026-12-12.md` (your earlier checkpoint). Read both.

## Where things are

- **Production:** `f228c42` deployed and healthy (search+typeahead, member analytics, optional 2FA,
  passkeys, Sentry→Slack webhook, TURN relay). Your commits `5ddab22…c63dc2a` are on `origin/prod`
  but **not deployed yet**.
- **Integration branch:** `integrate/polish-20261212` (pushed to origin). It is `origin/prod`
  (`c63dc2a`) + everything below. **Nothing on it is deployed.** The owner wants to review it
  **locally first and approve before any deploy**.
- `prod` branch protection was restored identically (backup:
  `~/Developer/GitHub/.protection-backup/protection-prod-2026-12-12.json`). For a release the owner
  authorises: remove it, push, deploy with `ops/deploy/manual-deploy.sh`, restore it, then verify
  the restored protection equals the backup.

## On the integration branch (all tests green at each merge)

1. Polish passes merged: Network+Messages, Work+Workspace (ISS-05 headings), Jobs states,
   Home+Account, staff console shared polish.
2. `7667dd2` UI foundation (owner-approved Facebook style): `States.tsx` is the ONLY
   loading/error/empty set (old per-area components delegate to it); Btn = 8px radius, 36/32px,
   soft-blue (`outline`/`soft`) and grey (`gray`/`line`) secondaries; themed selects; brand cover
   gradient (`--rap-cover`); focus ring; `styles/foundation.css`; console `globals.css` (one file since D-38).
   Fixes: Network selected-row contrast, `TableScroll` is `relative` (sr-only text widened phones),
   own profile no longer suggested to yourself.
3. `fcecf94` Network tab lands on a people grid (`NetworkPeople.tsx`).
5. Staff console per-screen pass (descriptions on all 37 screens, shared Badge/relative time/number format, local filters, overall health ignores disabled providers). Not yet checked: e2e staff-console/operations-console specs for the new plain-word status labels.
4. `7c079cd` LinkedIn-structured Jobs, Freelance (#work list+detail in one card, no drawer) and Job
   tracker pills (`styles/jobs-linkedin.css`).
- Style rule: every `styles/*.css` must be `@import`ed at the TOP of `index.css` (after brand
  tokens); an `@import` after rules is ignored.
- Last full gate before items 3–4: API 1477, web 436, admin 87, E2E 97 passed. Two regressions it
  found are fixed in (2). After 3–4: web 442 unit tests pass. **Full E2E not yet re-run.**

## Still running when this was written (Claude sub-agents in worktrees)

Branches `worktree-agent-<id>` in this repo (merge each into the integration branch when done;
they were told to commit WIP):
- Profile photo + cover upload (migration **097_profile_cover**) and LinkedIn-style profile.
- Workspace section redesign (launcher hub, every tool visible, templates in empty states).
- Home/Feed/Notifications/Messages/Account second pass.
- Billing → 5 plans (migration **098** if needed).
If a branch has only WIP, finish it rather than restarting.

## Owner decisions (binding)

- Look: **Facebook look and feel** everywhere; Profile, Jobs, Freelance pages follow **LinkedIn
  structure** in the Facebook theme; Workspace redesigned so features are visible; Network lands on
  a people grid. Refine every page of the member app and staff console; keep other layouts.
- **Billing: exactly 5 plans, no add-ons:** Free · Plus €9/mo · Freelancer €12/mo · Hire €99/mo ·
  Hire Pro €299/mo; yearly = 10× monthly. All 26 old items fold into plans. 0 active subs.
  Never change live Stripe objects; list Prices the owner must create.
- **Payments:** the platform must NOT handle client→freelancer money (they pay each other
  directly). Do not wire your Standard Connect adapter; keep `MARKETPLACE_PAYMENTS_ENABLED` off.
- G8 = seats + your Team activity log; no SSO (paid). Open question for owner: also log company
  page edits, job posts/closes and contract offers? (code for this exists on branch
  `worktree-agent-a41470b43600465c4`, commit `8c41e37`, but uses a clashing table/migration 096 —
  port only the call sites into your `record_audit_event`/`TEAM_ACTIONS` style if approved.)
- Nothing may cost money. Ask the owner (pop-up style questions) for every decision/blocker.

## Open questions for the owner (from agents)

- Jobs: show applicant counts ("Over 10 applicants") on platform-posted roles? Confirm the
  "Actively recruiting" rule (direct post, < 14 days, not expired).
- Work: keep "Payments" as the heading of #earnings/#copayments (matches nav)?
- Shared `Tabs` kit component still behaves as toggle buttons (proper ARIA tabs would touch many
  tests).

## Next steps

1. Merge the remaining agent branches; resolve `index.css` import conflicts by keeping all imports
   at the top; run the full gate (API, web, admin, Chromium E2E incl. `E2E_ADMIN_BASE_URL`).
2. Rebuild the local stack, capture before/after with
   `SHOWCASE_OUT=<dir> E2E_ADMIN_BASE_URL=http://localhost:13001 npx playwright test zz-showcase`
   (before set: `/private/tmp/claude-501/s/678778369361/scratchpad/before`), show the owner
   locally (http://localhost:13000, sign-in code `123456`; console http://localhost:13001).
3. Only after the owner approves: release as above, verify live SHAs and health, restore
   protection.
