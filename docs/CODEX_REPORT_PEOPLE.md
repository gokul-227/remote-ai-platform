# People, community and public pages

## Scope and status

Done means implemented and covered by the local checks below. Visual verification is still open across all pages.
The existing shell, SectionRail and protected components are unchanged. The new stylesheet follows section-rail.css.
Replaced directory, community, notifications, public and authentication rules were removed from the earlier stylesheets.
The shared shell and protected screens still have base styles.

| Page                                                                                                                          | Status      | Changes and limits                                                                                                                                                                                                                                |
| ----------------------------------------------------------------------------------------------------------------------------- | ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| #profile                                                                                                                      | partly      | Overview keeps the existing editor, résumé, AI review and cards. Added Projects and Activity tabs with account contact and member cards. Overview lives in protected rap_jobs.tsx and still treats a failed profile fetch like a missing profile. |
| #member/<id>                                                                                                                  | done        | Cover, overlapping avatar, headline, contact actions, tabs, profile projects, other members. Full profile opens the existing professional detail route instead of immediately redirecting away from the member page.                              |
| #engineer/<id>                                                                                                                | not touched | Reserved for parallel work.                                                                                                                                                                                                                       |
| #company/<id>                                                                                                                 | partly      | Scoped cover, actions, responsive facts and tabs on the existing screen. Protected rap_jobs.tsx owns the markup and does not distinguish failed job or company suggestion requests from empty results.                                            |
| #companies                                                                                                                    | done        | Search, filtering, card layout, error and empty handling. Role counts come from the loaded direct job results only.                                                                                                                               |
| #coprofile                                                                                                                    | done        | Live logo and details preview, optional size and save guard. Existing invitations and team management preserved.                                                                                                                                  |
| #groups                                                                                                                       | done        | Responsive directory with independent joined and discovery states.                                                                                                                                                                                |
| #group/<id>                                                                                                                   | done        | Banner fallback, membership actions, discussion composer, linked members, About and permission-gated Manage.                                                                                                                                      |
| #events                                                                                                                       | done        | Event cards, dates, search, filters, RSVP, create and edit.                                                                                                                                                                                       |
| #events/<id>                                                                                                                  | done        | Shareable detail, host, attendance counts and upcoming events with the same host or group. API has no attendee names.                                                                                                                             |
| #network                                                                                                                      | done        | Find people shortcut, invitation loading, connections and catch-up views.                                                                                                                                                                         |
| #suggestions                                                                                                                  | done        | Responsive member cards, search and sorting, paging and actions.                                                                                                                                                                                  |
| #invitations                                                                                                                  | done        | Shared card, tab and row layout for received and sent requests.                                                                                                                                                                                   |
| #notifications                                                                                                                | done        | Unread emphasis, icons, settings and mark-all actions, loading, filtered empty and error states.                                                                                                                                                  |
| /                                                                                                                             | partly      | Search, account actions, live figures and recent roles. Failed job requests now offer retry. Server-rendered page waits for data without a separate loading screen.                                                                               |
| #login                                                                                                                        | done        | Branded access card with email, provider loading and failure states.                                                                                                                                                                              |
| #register                                                                                                                     | done        | Shared access layout, email code registration and existing providers.                                                                                                                                                                             |
| #onboarding                                                                                                                   | done        | Restyled setup choices, progress and cards. Kept manual entry, import and existing save flow.                                                                                                                                                     |
| #help and /help                                                                                                               | done        | Search and shortcuts in the app, topic links and readable sections on the public page.                                                                                                                                                            |
| #support                                                                                                                      | partly      | Visitor sign-in and help actions, ticket layout and controls. Protected rap_collab.tsx shows the empty card while tickets load.                                                                                                                   |
| #terms, #privacy, #impressum                                                                                                  | done        | Policy navigation beside the article on desktop, stacked on phones.                                                                                                                                                                               |
| /legal, /terms, /privacy, /cookies, /community-guidelines, /impressum, /employer-terms, /copyright, /security, /accessibility | done        | Shared policy cards, section headings and contents links. Policy text unchanged.                                                                                                                                                                  |
| Unknown hash and public 404                                                                                                   | done        | Clear return actions and links to jobs, guides and help.                                                                                                                                                                                          |

## Data and follow-ups

- Activity filters the latest 20 feed entries visible to the reader by author and excludes company posts. It is not a full posting history. Member contact actions use connection state. No private directory email is exposed.
- Fixed invented directory industry and location defaults, a guessed company size, a followed-only filter that could not be cleared from the empty state, and failed group and landing requests showing empty states.
- No database or schema change is needed. A complete author history or named guest list would need permission-aware API support.
- Check responsive layouts at 1440 × 900, 1280, 768, 390 and 360 in light and dark themes. No browser binary was bundled under the workspace Playwright package. No browser run, pixel or contrast measurement, device keyboard, bottom bar or live focus checks were performed. Existing dialog behavior relies on the shared modal and its tests.
- No server, live API, authentication provider, database or deployment was used. No billing changes. No commit or push.
- The root AGENTS.md was absent. CLAUDE.md and apps/web/AGENTS.md were read, along with the installed Next.js CSS guide.

## Verification

Commands run from apps/web. The final formatting pass covered changed files only. Earlier passes also formatted individual changed files and the temporary community stylesheet before merging it.

```sh
npx prettier --write src/app/{PublicLegalPage,help/page,layout,legal/page,not-found,page}.tsx src/figma/{App,NetworkPeople,NetworkScreens,NetworkScreens.test,PeopleProfile,community_pages.test,public_access.test,rap_auth,rap_events,rap_home,rap_pages,rap_social}.tsx src/figma/index.css src/figma/styles/{network-people,people-pages,public-refresh,social-shell,v6-social}.css src/lib/landing.ts ../../docs/product/{account,community-content,help-and-support,network,notifications}.md
npx prettier --write src/figma/{App,NetworkScreens,NetworkScreens.test,PeopleProfile}.tsx src/figma/styles/people-pages.css
npx tsc --noEmit
npx eslint --quiet src/figma
npx vitest run
```

- Prettier passed. The first combined run passed typecheck and caught a sign-in home link lint error and one new test failure. The corrected link uses the landing page's existing #main route. No existing test was removed, weakened or changed to accept different copy.
- Subsequent company and legal passes passed typecheck, lint and all 617 and 618 tests respectively.
- Final pass passed typecheck and lint. All 619 tests in 119 files passed, including claims and CSS coverage. The whitespace check passed.
- Focused runs passed as well.

```sh
npx eslint --quiet src/figma src/app/page.tsx src/lib/landing.ts
npx vitest run src/figma/public_access.test.tsx src/figma/Onboarding.test.tsx src/figma/claims.test.ts
npx vitest run src/figma/{events,notification_icons,social_discovery,screen_states,communication_workflows}.test.tsx
npx vitest run src/figma/community_pages.test.tsx src/figma/css_coverage.test.ts
npx vitest run src/figma/NetworkScreens.test.tsx
npx prettier --write ../../docs/CODEX_REPORT_PEOPLE.md
git diff --check
```

Vitest reported the existing Vite config loader warning and jsdom's unimplemented window scrollTo. Focused additions cover unsafe project and event links, feed author filtering, related events, group errors and member navigation, and sign-in provider states. Product guides updated in account, network, community-content, notifications and help-and-support.
