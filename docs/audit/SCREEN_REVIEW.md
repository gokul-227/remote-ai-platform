# Member screen review

17 December 2026 · isolated Chromium captures

Reviewed 12 screenshots across 10 member routes. Mobile captures measure 390 × 1000 and desktop captures 1440 × 1000. These observations apply to the captured states. They do not establish that an interaction persists, that a hidden control is inaccessible, or that a route meets accessibility standards. No personal data or screenshots are included here.

## Directory fixes to prioritize

- **#engineers, light mobile and dark desktop.** The selected “Profile strength” sort cannot rank public results. The Engineers component in rap_home.tsx reads profile_score and treats missing scores as zero. EngineerPublicProfileResponse intentionally omits that field. Keep the score private. Offer a clearly named default using public data, and retain a meaningful strength-based option only if it can be derived from public profile attributes. Test ordering against tied records and two pages of results.
- **#engineers.** The keyword field shows a search icon without an explicit submit control. The form commits a server query only on submission. Typing can therefore filter loaded rows and miss a match beyond the current page. Provide a visible Search button, preserve Enter, and test a keyword that appears only on page two.
- **#engineers.** On mobile the first result starts about 820 pixels from the top. On desktop the count before local filtering is separated from the visible count by the entire list. Keep the keyword field and both counts together above results. Collapse secondary filters and the hiring tip on narrow screens. Test zero local matches with more public rows available.

## Other route findings

| Route and capture | Observation | Change and verification |
|---|---|---|
| #home · light mobile | Four empty statistic tiles take precedence over the first-use checklist. The checklist says steps unlock more features. | Show the next optional action first for new accounts. Retain all shortcuts and verify which steps actually gate a feature. |
| #feed · light desktop and dark mobile | Desktop repeats job recommendations in the center strip and right column. On mobile the strip displaces the composer and truncates titles. | Give the two surfaces distinct purposes. Keep discovery accessible, add obvious horizontal navigation and test full titles with keyboard focus. |
| #search · light mobile | The input hint and a category label are clipped. Other categories are outside the visible strip. | Shorten the hint and expose additional categories through wrapping or an explicit overflow control. Verify keyboard focus scrolls into view. |
| #jobs · dark mobile | A partial filter chip appears on the right. The assistant overlaps the edge of a result near the save controls. | Keep All filters visible and test every save target while scrolling. Reposition the assistant if it intercepts taps. |
| #onboarding · light mobile | Setup can be deferred, but progress starts at 20% before a choice. Jobs is highlighted in bottom navigation. | Preserve deferral. Explain progress as steps visited or show completed steps. Verify the highlighted destination matches the setup entry point. |
| #workspace · dark mobile | Creation tools and templates consume the first viewport even though the introduction mentions ongoing work. | Surface recent work first when available. Retain the launcher for empty accounts and test both states. |
| #settings · light mobile | The two visible appearance cards have similar borders. The active choice is difficult to identify. | Add a selected label or checkmark and verify the current choice is announced after refresh. |
| #messenger · dark mobile | The empty state gives a clear new-message action but no visible route to find a contact. | When the account has no contacts, include a network shortcut. Verify the compose action with and without connections. |
| #notifications · dark mobile | The empty state already links to settings. An icon in the header resembles a theme control. | Preserve the text link. Verify the header action has a matching tooltip and accessible name, then test the unread-only empty state. |

## Follow-up verification

Repeat at 320 and 768 pixels, with enlarged text and keyboard-only input. Check that the fixed navigation and floating assistant leave the final action reachable after scrolling. Exercise populated, loading, failure and retry states. The [route matrix](ROUTE_VERIFICATION_MATRIX.md) tracks the remaining screens.

## 18 December · Member navigation review

The isolated Chromium session opened All features and clicked each entry at 390 and 1440 pixels. All 58 destinations were distinct at each width. No horizontal page overflow was observed after these clicks. This verifies routing and layout. It does not exercise every control inside the destinations. Individual records, signing links and shared files need a specific object or token. Legal documents have public links. Staff functions remain separate.

| Visible label | Destination | Phone | Desktop |
|---|---|---|---|
| Overview | `#home` | Opened | Opened |
| Feed | `#feed` | Opened | Opened |
| AI assistant | `#assistant` | Opened | Opened |
| Search everything | `#search` | Opened | Opened |
| All notifications | `#notifications` | Opened | Opened |
| My network | `#network` | Opened | Opened |
| My profile | `#profile` | Opened | Opened |
| Invitations | `#invitations` | Opened | Opened |
| People you may know | `#suggestions` | Opened | Opened |
| People | `#engineers` | Opened | Opened |
| Company pages | `#companies` | Opened | Opened |
| My company page | `#coprofile` | Opened | Opened |
| Communities | `#groups` | Opened | Opened |
| Events | `#events` | Opened | Opened |
| Chats | `#messenger` | Opened | Opened |
| Channels | `#channels` | Opened | Opened |
| Meetings | `#meetings` | Opened | Opened |
| Calls | `#calls` | Opened | Opened |
| Job search | `#jobs` | Opened | Opened |
| Saved jobs | `#saved` | Opened | Opened |
| Job tracker | `#applications` | Opened | Opened |
| Job preferences | `#onboarding` | Opened | Opened |
| Career insights | `#dash` | Opened | Opened |
| Hiring dashboard | `#codash` | Opened | Opened |
| Manage postings | `#cojobs` | Opened | Opened |
| Applicants | `#candidates` | Opened | Opened |
| Talent matching | `#ride` | Opened | Opened |
| Post a job | `#postjob` | Opened | Opened |
| Find freelancers | `#talent` | Opened | Opened |
| AI-matched jobs | `#recs` | Opened | Opened |
| Browse projects | `#work` | Opened | Opened |
| Proposals & offers | `#taskmarket` | Opened | Opened |
| Contracts | `#contracts` | Opened | Opened |
| Deliverables | `#submissions` | Opened | Opened |
| Time & activity | `#worklog` | Opened | Opened |
| Payment records | `#earnings` | Opened | Opened |
| Reviews & ratings | `#reviews` | Opened | Opened |
| AI-matched work | `#freelancework` | Opened | Opened |
| Company payments | `#copayments` | Opened | Opened |
| Workspace | `#workspace` | Opened | Opened |
| Boards | `#projects` | Opened | Opened |
| Backlog & sprints | `#backlog` | Opened | Opened |
| Timeline | `#timeline` | Opened | Opened |
| Documents | `#docs` | Opened | Opened |
| Spreadsheets | `#sheets` | Opened | Opened |
| Presentations | `#slides` | Opened | Opened |
| Files | `#files` | Opened | Opened |
| Repositories | `#repos` | Opened | Opened |
| Code review | `#quality` | Opened | Opened |
| Web browser | `#browser` | Opened | Opened |
| Account settings | `#settings` | Opened | Opened |
| Billing & plans | `#billing` | Opened | Opened |
| Security & verification | `#security` | Opened | Opened |
| Notification settings | `#notifysettings` | Opened | Opened |
| Privacy & data | `#privacydata` | Opened | Opened |
| Connected apps | `#apps` | Opened | Opened |
| Help center | `#help` | Opened | Opened |
| Support tickets | `#support` | Opened | Opened |

### Findings addressed

- The people shortcut now opens the directory. Explicit keyword submission, server-side filters and Recent sorting use the full eligible result set. Profile strength stays private.
- A mobile category selector replaces the clipped search tabs. Settings marks the selected theme with a check. New message leads to the network.
- The initial contrast audit caught directory pagination and banner actions in dark mode. The buttons now use explicit foreground and background pairs.
- Enter could reopen the launcher after a successful match. The keyboard handler cancels the default activation and a browser test checks that the dialog closes.

## 18 December · Follow-up for 1c5cef87

The profile setup action now appears under Account as “Profile setup & job preferences”. Setup starts at 0% and reaches 100% only after saving. The manual path has four steps and omits the resume import screen. The browser test verifies Back, switching to the resume path and deferring setup. The home checklist precedes the summary tiles and explains that tasks are optional. Upcoming meetings counts the full returned list and previews two.

At 390 and 1440 pixels the isolated browser opened the feed job list, moved focus to the next card using the keyboard, closed the list, opened the people directory from Messenger and created meeting notes from a template. The same document appeared above the creation tools on return to the workspace and reopened successfully. The notification settings button now has a tooltip. The screen audit covers both color themes. Manual assistive-technology review remains open.
