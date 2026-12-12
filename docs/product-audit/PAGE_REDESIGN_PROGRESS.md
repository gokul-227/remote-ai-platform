# Page redesign progress — 2026-12-12

Generated route rows from `apps/web/src/figma/App.tsx` (`REG`). Presence in the product or a passing smoke test is not a completed redesign. Each remaining page needs its own workflow/state/permission review and visual acceptance.

This continuation preserves the blue/white design and existing routes. The browser release gate covers regressions; scoped changes do not imply that every page has been refined.

| Route | Review state | Current evidence / next work |
|---|---|---|
| `#submissions` | Pending page-specific review | Preserve existing features and routes; review states, permissions, responsive layout, keyboard access and regression evidence. |
| `#reviews` | Pending page-specific review | Preserve existing features and routes; review states, permissions, responsive layout, keyboard access and regression evidence. |
| `#worklog` | Pending page-specific review | Preserve existing features and routes; review states, permissions, responsive layout, keyboard access and regression evidence. |
| `#help` | Pending page-specific review | Preserve existing features and routes; review states, permissions, responsive layout, keyboard access and regression evidence. |
| `#meetings` | Pending page-specific review | Preserve existing features and routes; review states, permissions, responsive layout, keyboard access and regression evidence. |
| `#support` | Pending page-specific review | Preserve existing features and routes; review states, permissions, responsive layout, keyboard access and regression evidence. |
| `#assistant` | Pending page-specific review | Preserve existing features and routes; review states, permissions, responsive layout, keyboard access and regression evidence. |
| `#channels` | Pending page-specific review | Preserve existing features and routes; review states, permissions, responsive layout, keyboard access and regression evidence. |
| `#files` | Header refinement only | Shared header/heading from earlier unit; screen-specific state/workflow refinement remains. |
| `#sharedfile` | Pending page-specific review | Preserve existing features and routes; review states, permissions, responsive layout, keyboard access and regression evidence. |
| `#freelancework` | Filters refined | Freelance keyword/location and shared filters from earlier unit; proposals/payment lifecycle and screen-specific review remain. |
| `#docs` | Pending page-specific review | Preserve existing features and routes; review states, permissions, responsive layout, keyboard access and regression evidence. |
| `#sheets` | Pending page-specific review | Preserve existing features and routes; review states, permissions, responsive layout, keyboard access and regression evidence. |
| `#slides` | Pending page-specific review | Preserve existing features and routes; review states, permissions, responsive layout, keyboard access and regression evidence. |
| `#invitations` | Header refinement only | Shared header/heading from earlier unit; screen-specific state/workflow refinement remains. |
| `#suggestions` | Pending page-specific review | Preserve existing features and routes; review states, permissions, responsive layout, keyboard access and regression evidence. |
| `#calls` | Pending page-specific review | Preserve existing features and routes; review states, permissions, responsive layout, keyboard access and regression evidence. |
| `#backlog` | Pending page-specific review | Preserve existing features and routes; review states, permissions, responsive layout, keyboard access and regression evidence. |
| `#timeline` | Pending page-specific review | Preserve existing features and routes; review states, permissions, responsive layout, keyboard access and regression evidence. |
| `#repos` | Pending page-specific review | Preserve existing features and routes; review states, permissions, responsive layout, keyboard access and regression evidence. |
| `#home` | Second pass done (2026-12-13) | Earlier unit (loading/errors/retries, checklist, meetings) plus: Hiring tile for both customer sides from `GET /companies/me/hiring-summary` (always 200, so no expected-404 noise); photos in the Messages tile; readable meeting times. Unit + API tests. Phone/desktop screenshots remain. |
| `#notifysettings` | Pending page-specific review | Preserve existing features and routes; review states, permissions, responsive layout, keyboard access and regression evidence. |
| `#privacydata` | Pending page-specific review | Preserve existing features and routes; review states, permissions, responsive layout, keyboard access and regression evidence. |
| `#billing` | Pending page-specific review | Preserve existing features and routes; review states, permissions, responsive layout, keyboard access and regression evidence. |
| `#apps` | Pending page-specific review | Preserve existing features and routes; review states, permissions, responsive layout, keyboard access and regression evidence. |
| `#browser` | Pending page-specific review | Preserve existing features and routes; review states, permissions, responsive layout, keyboard access and regression evidence. |
| `#engineer` | Pending page-specific review | Preserve existing features and routes; review states, permissions, responsive layout, keyboard access and regression evidence. |
| `#jobdetail` | Pending page-specific review | Preserve existing features and routes; review states, permissions, responsive layout, keyboard access and regression evidence. |
| `#contractsign` | Pending page-specific review | Preserve existing features and routes; review states, permissions, responsive layout, keyboard access and regression evidence. |
| `#workspace` | Header refinement only | Shared header/heading from earlier unit; screen-specific state/workflow refinement remains. |
| `#project` | Pending page-specific review | Preserve existing features and routes; review states, permissions, responsive layout, keyboard access and regression evidence. |
| `#quality` | Header refinement only | Shared header/heading from earlier unit; screen-specific state/workflow refinement remains. |
| `#security` | Security feature verified | Optional MFA flow and security regressions verified; complete screen visual/device acceptance remains. |
| `#search` | Pending page-specific review | Preserve existing features and routes; review states, permissions, responsive layout, keyboard access and regression evidence. |
| `#coprofile` | Partially refined | Shared header and private Team activity history; API isolation tests and phone/browser journey. Whole company page review remains. |
| `#copayments` | Pending page-specific review | Preserve existing features and routes; review states, permissions, responsive layout, keyboard access and regression evidence. |
| `#taskmarket` | Pending page-specific review | Preserve existing features and routes; review states, permissions, responsive layout, keyboard access and regression evidence. |
| `#terms` | Pending page-specific review | Preserve existing features and routes; review states, permissions, responsive layout, keyboard access and regression evidence. |
| `#privacy` | Pending page-specific review | Preserve existing features and routes; review states, permissions, responsive layout, keyboard access and regression evidence. |
| `#impressum` | Pending page-specific review | Preserve existing features and routes; review states, permissions, responsive layout, keyboard access and regression evidence. |
| `#group` | Pending page-specific review | Preserve existing features and routes; review states, permissions, responsive layout, keyboard access and regression evidence. |
| `#dash` | Pending page-specific review | Preserve existing features and routes; review states, permissions, responsive layout, keyboard access and regression evidence. |
| `#recs` | Pending page-specific review | Preserve existing features and routes; review states, permissions, responsive layout, keyboard access and regression evidence. |
| `#applications` | Pending page-specific review | Preserve existing features and routes; review states, permissions, responsive layout, keyboard access and regression evidence. |
| `#saved` | Pending page-specific review | Preserve existing features and routes; review states, permissions, responsive layout, keyboard access and regression evidence. |
| `#engineers` | Pending page-specific review | Preserve existing features and routes; review states, permissions, responsive layout, keyboard access and regression evidence. |
| `#companies` | Pending page-specific review | Preserve existing features and routes; review states, permissions, responsive layout, keyboard access and regression evidence. |
| `#settings` | Second pass done (2026-12-13) | Privacy: a failed profile load shows a retry (it used to claim there was no profile and left Save on "Loading…"); Delete account: the confirm button is disabled until DELETE is typed, and refusals (e.g. signed contracts) show inside the dialog instead of behind it. Unit tests; existing E2E delete journeys unchanged. Phone/desktop screenshots remain. |
| `#onboarding` | Pending page-specific review | Preserve existing features and routes; review states, permissions, responsive layout, keyboard access and regression evidence. |
| `#codash` | Pending page-specific review | Preserve existing features and routes; review states, permissions, responsive layout, keyboard access and regression evidence. |
| `#postjob` | Pending page-specific review | Preserve existing features and routes; review states, permissions, responsive layout, keyboard access and regression evidence. |
| `#candidates` | Pending page-specific review | Preserve existing features and routes; review states, permissions, responsive layout, keyboard access and regression evidence. |
| `#cojobs` | Pending page-specific review | Preserve existing features and routes; review states, permissions, responsive layout, keyboard access and regression evidence. |
| `#admin` | Pending page-specific review | Preserve existing features and routes; review states, permissions, responsive layout, keyboard access and regression evidence. |
| `#projects` | Pending page-specific review | Preserve existing features and routes; review states, permissions, responsive layout, keyboard access and regression evidence. |
| `#ride` | Pending page-specific review | Preserve existing features and routes; review states, permissions, responsive layout, keyboard access and regression evidence. |
| `#jobs` | Refinement unit verified | Keyword/location filters, hash resets, detail/return focus, result semantics, retry state; unit + full Chromium gate and four-mode screenshots. |
| `#profile` | Pending page-specific review | Preserve existing features and routes; review states, permissions, responsive layout, keyboard access and regression evidence. |
| `#network` | Header refinement only | Shared header/heading from earlier unit; screen-specific state/workflow refinement remains. |
| `#company` | Pending page-specific review | Preserve existing features and routes; review states, permissions, responsive layout, keyboard access and regression evidence. |
| `#work` | Filters refined | Freelance keyword/location and shared filters from earlier unit; proposals/payment lifecycle and screen-specific review remain. |
| `#talent` | Pending page-specific review | Preserve existing features and routes; review states, permissions, responsive layout, keyboard access and regression evidence. |
| `#contracts` | Pending page-specific review | Preserve existing features and routes; review states, permissions, responsive layout, keyboard access and regression evidence. |
| `#earnings` | Pending page-specific review | Preserve existing features and routes; review states, permissions, responsive layout, keyboard access and regression evidence. |
| `#feed` | Second pass done (2026-12-13) | Search/sort/audience controls (earlier); author photos on posts and comments; comments show loading and a retry on failure (were silently empty); deleting a post asks for confirmation first. Component tests. Phone/desktop screenshots remain. |
| `#groups` | Pending page-specific review | Preserve existing features and routes; review states, permissions, responsive layout, keyboard access and regression evidence. |
| `#events` | Pending page-specific review | Preserve existing features and routes; review states, permissions, responsive layout, keyboard access and regression evidence. |
| `#messenger` | Second pass done (2026-12-13) | Failed message loads show a retry (no endless spinner); profile photos in list, header and bubbles; polling pauses in hidden tabs; failed conversation start is reported. Component test. Phone/desktop screenshots remain. |
| `#notifications` | Second pass done (2026-12-13) | Every API notification kind opens its own screen (meetings, channels, documents, invitations, task offers, submissions, milestones…; unknown kinds open the feed); Today / This week / Earlier groups; settings shortcut; a failed "Mark all as read" keeps items unread and says so. Unit + component tests. Phone/desktop screenshots remain. |

## Additional surfaces

- Public Next.js pages: preserve SEO URLs/metadata; individual page refinement is still pending.
- Staff console: 37 screens in the earlier inventory; smoke/responsive checks exist, individual enterprise-refinement acceptance remains pending.
- Authentication: optional MFA regression fixes verified; real-device passkey enrollment/sign-in is still required.

## Per-page exit requirements

Understand its full workflow and backend contracts; record functional and visual issues; preserve every capability; implement loading/empty/error/success states; verify keyboard/focus and phone/tablet/desktop behavior; validate permissions and a meaningful critical journey; capture before/after evidence and update this ledger.
