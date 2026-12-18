# Reference feature inventory and gap list

Companion to `reference-ui-spec.md`. Observed on 2026-11-23 in signed-in sessions, read-only: nothing was
posted, sent, applied for, created, deleted or changed. The one exception is three blank Office reference files, created
with the owner's approval (see §0, O). Reference products are labelled by category, not by
name. The notes describe patterns, not copied text or artwork. No account data is recorded here.

Reference labels:

| Label | Category |
|---|---|
| **P** | professional network |
| **S** | consumer social network |
| **F** | freelance marketplace |
| **I** | issue tracker |
| **C** | team chat |
| **V** | video meetings |
| **O** | office suite: documents, sheets, slides, mail, calendar, chat, cloud files |
| **B** | privacy browser (native macOS) |
| **M** | OS file manager (native macOS) |

Status in ours:

- **Y**: exists.
- **~**: partial.
- **N**: missing.

The "ours" routes are hash routes from `REG` in `apps/web/src/figma/App.tsx`. See §5.1 of the UI spec.

## 0. Coverage

| Ref | Pages and surfaces observed | Method | Blocked or not reached |
|---|---|---|---|
| P | 16 (incl. a newsletter page): feed, network, jobs home, job search, all-filters bar, job tracker, alert redirect, messaging, notifications, own profile, company page tabs, groups, events, settings, premium, learning entry, 390 px with dark scheme | Chrome a11y/DOM | Sales and recruiter entry points were seen only in the "For Business" menu.  |
| S | 12 (incl. Marketplace item detail): global menu (all tools), friend requests, groups feed, marketplace browse, events, saved, memories, reels player, profile tabs, settings index, messenger | Chrome | Sell form: not opened. Stories: inferred from the feed. Dark mode: listed under settings, not toggled. |
| F | 12 (incl. profile): best matches (top menus expanded), job detail, proposal form up to submit, proposals and offers, all contracts, propose-contract and milestone form, work diary (empty), finance overview, withdrawals, messages room, settings nav | Chrome | Connects history: only seen in a menu. |
| I | 8: spaces list, board, backlog with sprints, work-item detail, all-work list (filter mode) | Chrome | Space settings and dashboards rendered blank in the time allowed. The reports view is not enabled in that space, so it showed a not-found state. Timeline and releases are not enabled. |
| C | 6: workspace home and channel, activity, files (canvases and lists), agents and workflows, DMs, admin | Chrome | The huddle UI was not started, because starting it is an action. The preferences modal was not opened. |
| V | 4: meetings (upcoming, previous, personal room, templates), schedule form (all fields), settings tabs, recordings | Chrome | Webinars and whiteboards were seen in the navigation only, with no licence. Team chat and contacts: nav only. |
| O | 7 first pass (assistant home, document start page, mail, calendar, settings dialog, chat app rail), plus a third pass: every ribbon tab of a document, workbook and deck; file menus; comments panes; the share menu and dialog (opened and closed, nothing shared); version history; the autosave indicator; the dark-mode toggle; the cloud-files list view | Chrome a11y tree | With the owner's direct approval, three blank files named "RAP-reference" (.docx, .xlsx, .pptx) were created and left private in cloud storage. Nothing was typed into them, and no comment was posted: a draft comment box was opened and cancelled. Not reached: the details pane and tiles view in cloud files. A modal stacked on the files page left the a11y tree empty, so only the list view and its columns were seen. Presence avatars need a second signed-in editor, so they were not seen. |
| B | 2 full AX window trees (toolbar, omnibox, tab strip, bookmarks bar), re-observed in the third pass | REA `observe_native_ui`, Evidence `ev_963269…8581` and `ev_3713af8b…a675c` | Settings pages, the shields panel, history and downloads were not opened. The live window was showing one of the owner's signed-in account pages, and opening the panels means pressing controls in that window. Those rows stay (k). |
| M | Menu bar, View menu, toolbar (first pass) | System Events AX | **Still blocked under REA after the Finder restart.** `observe_native_ui` and `capture_native_ui_scenario` on the relaunched Finder (new PID, main window) both returned `capability_unavailable` / `process-identity-unavailable` ("does not expose a launch time"). So the restart did not fix it: Finder is launched by launchd and has no launch time. Rows marked (k) stay from public product knowledge. |

About 66 pages or surfaces were observed in total.

## 1. Feature inventory, mapped to our areas

### 1.1 Feed, communities, groups, events, pages

| Feature (ref) | Pattern | Ours |
|---|---|---|
| Home feed (P, S) | Three columns. Left: profile card with stats and shortcuts. Centre: composer plus a post stream with a "new posts" pill. Right: news and puzzles rail. Post card: avatar, header and overflow (hide, report), "…more" text clamp, media with an inline video player (captions, PiP, rate), and a reaction bar with a long-press reaction picker, comment, repost and share. | Y `#feed` |
| Ad/sponsored card with "why am I seeing this" (P, S) | Overflow menu, then a report flow | N (not needed) |
| Stories tray (S) | Horizontal cards at the top of the feed | N |
| Short video / reels (S) | Full-height vertical player. Right rail of actions: like count, comment, share, more. Previous/next arrows. Follow on the header. | N |
| Groups hub (P, S) | Tabs for your groups and requested. Left nav: your feed, discover, your groups, create. Each group shows a "last active" badge. | Y `#groups`, `#group` |
| Group page tabs (S) | Discussion, featured, members, events, media, files, plus admin tools | ~ (moderation exists, tabs fewer) |
| Events (P, S) | Your events, recommended, premium-only, and category chips. Create entry. Left nav: discover, your events, notifications, create. | N (no events surface) |
| Company/page (P) | Tabs: home, about, posts, jobs, life, people, insights. Post filter chips: all, images, videos, articles, documents. Sort control. Follow and subscribe. | ~ `#company`, `#coprofile` (no posts filter, life or insights) |
| Saved items with collections (S) | Collections grid with "create collection" | ~ `#saved` is jobs only |
| Memories / on this day (S) | Daily list, settings, "all caught up" empty state | N (low value) |
| Newsletters/articles (P) | Network page counts subscribed newsletters. Newsletter page: header with subscribe/unsubscribe and share, then an issue list with reaction and comment counts and "show more" paging. | ~ external reading cards |
| Marketplace item detail (S) | Photo carousel with previous/next. Title, price, "listed N days ago in <place>". Message seller (pre-filled message box), save, share, more. Details and condition section. Seller card. Map/location link. "Today's picks" below. | N (out of scope) |
| Marketplace (S) | Left nav: browse, notifications, inbox, buying, selling, create listing, 20+ categories. Grid of "today's picks". Location radius. | N (out of scope, payments off) |
| Global "menu" of all tools (S) | Searchable dialog with social, entertainment, shopping, personal, professional groups plus a create column | ~ (we have nav only; add an "All tools" launcher) |

### 1.2 Network

| Feature (ref) | Pattern | Ours |
|---|---|---|
| Grow / catch-up tabs (P) | Grow: invitations, then suggestion carousels grouped by reason, each card with invite and dismiss. Catch up: life events. | Y `#network`, `#suggestions`, `#invitations` (catch-up tab N) |
| Manage-network counters (P) | Connections, following/followers, groups, events, pages, newsletters | ~ |
| Friend requests / suggestions / all / birthdays / custom lists (S) | Left list. Selecting a person previews their profile in the right pane. | ~ (no birthdays or custom lists; we use the request preview pattern only partly) |
| Profile sections (P) | Intro with "open to" and "enhance" buttons, dashboard (private), about, featured carousel, activity, experience, education, skills, recommendations, language, public URL. Pencil per section opens an edit modal. | Y `#profile` (~ featured, activity tabs) |
| Profile tabs (S) | All, about, friends, photos, reels, more; list/grid toggle; manage posts | n/a |

### 1.3 Jobs and alerts

| Feature (ref) | Pattern | Ours |
|---|---|---|
| Jobs home (P) | Rows: "based on your preferences" (editable), "top applicant", recent searches, more jobs. Dismiss (x) per card. Left: preferences, job tracker, career insights, post a job. | Y `#jobs`, `#recs` |
| Search results (P) | List/detail split. Filter bar of pills: date posted, easy apply, workplace type, experience, employment type, company, under-10-applicants, in-my-network, verified, plus keyword-suggestion chips and "All filters". Pagination. "Results helpful?" feedback. Back to list on narrow screens. | Y `JobFilters.tsx` (~ applicant-count, network and verified pills) |
| Job alert toggle (P) | "Get job alerts for this search" switch on results. The alerts URL redirects to search. | Y (alerts exist) |
| Job tracker (P) | Status pills with counts: saved, in progress, applied, interview, archived. Row actions: unsave, archive, delete. Empty state: "no jobs here" with a CTA. | ~ `#saved` and `#applications` are two screens; merge into a single tracker with pills |
| Premium insights (P) | Applicant comparison and upsell blocks | N (could be paid tier) |
| Freelance job feed (F) | Tabs: best matches, most recent, saved, invites. Skill chips link to search. Per card: save, feedback (thumbs down) and apply. Filters drawer. | Y `#freelancework`, `#taskmarket` |

### 1.4 Freelancing: proposals, contracts, milestones, payments

| Feature (ref) | Pattern | Ours |
|---|---|---|
| Top menus (F) | Find work. Opportunities: proposals and offers, saved, services, open-for-work toggle, boost toggle, credit balance. Contracts: active, all, work diary, direct. Finances: overview, transactions, withdraw, billings and earnings, reports, taxes. | ~ |
| Freelancer profile (F) | Promo banners. Connects balance. Licence. Title and hourly rate. Portfolio, work history (tabs), skills, project catalogue, certifications list, employment history, other experiences. Each section has an edit pencil. | Y `#profile` (~ portfolio, catalogue) |
| Job detail (F) | Summary, skills, activity on job, client card with recent history, apply, save, flag, copy link | Y `#jobdetail` |
| Proposal form (F) | Terms: rate, fee breakdown and "you'll receive", scheduled rate increase. Cover letter. Screening questions. Attachments. Boost (optional bid). Send button that shows the credit cost. Cancel. | ~ (no fee breakdown, screening questions or boost) |
| Proposals and offers (F) | Tabs: active, referrals, archived. Sections: offers, invites, active, submitted, each with a count. | Y |
| Contracts list (F) | Filters, sort, CSV export, per-row menu | Y `#contracts` (~ CSV) |
| Propose contract / milestones (F) | Title and description. Payment type: by milestone or by project. Milestone rows: description, due date, amount. Fee preview. Documents. | Y `#contractsign` (milestones exist) |
| Work diary (F) | Day picker, time-zone toggle, screenshots grid; empty state | ~ `#worklog` |
| Finance overview (F) | Work in progress, in review, pending, available, each with an empty message | ~ `#earnings` |
| Withdrawals (F) | Balance, withdraw now, schedule, history, methods (add, edit, remove) | N (marketplace payments off; keep hidden) |
| Settings nav (F) | Billing and payments, membership, contact info, profile settings, referrals, withdrawals, teams, connected services, security, ID verification, notifications | ~ |

### 1.5 Messaging, channels, huddles

| Feature (ref) | Pattern | Ours |
|---|---|---|
| Inbox (P, S, F) | List with search and filter pills (all, unread, groups, communities); star; thread pane. F adds schedule-meeting, room options panel and a meeting-recaps card. | Y `#messenger` |
| Composer (C, F) | Bold, italic, underline, strike, link, lists, quote, code, code block, attach, emoji, "show formatting" toggle | ~ (check rich-text toolbar) |
| Message actions (F, C) | Reply in thread, save, mark unread, edit, react | ~ |
| Workspace rail (C) | Home, DMs, activity, files, agents and tools, admin. Workspace switcher. | ~ |
| Sidebar tree (C) | Huddles, directories, starred, channels, DMs, apps, "add channels", "invite people" | Y `#channels` |
| Channel header (C) | Details, members, huddle button, notifications, search in channel, tabs (messages, canvas, +) | ~ (no tabs or canvas) |
| Activity (C) | Tabs: all, mentions, threads | ~ `#notifications` |
| Files (C) | All files, canvases, lists, deleted, starred | ~ `#files` |
| Agents and workflows (C) | All agents, workflows, apps, directory | ~ `#apps` |
| Huddle (C) | Audio-first room started from a channel | N |
| Admin (C) | Subscription, workspace settings, members, security advisor | Y (staff console) |
| E2E PIN restore (S) | Dialog on first open of encrypted chat | n/a |

### 1.6 Meetings

| Feature (ref) | Pattern | Ours |
|---|---|---|
| Meetings list (V) | Tabs: upcoming, previous, attachments, personal room, templates, agendas | ~ `#meetings` |
| Schedule form (V) | Topic, description, date and time, duration, time zone, recurrence, invitees, ID (auto or personal), template, attach whiteboard and docs, security (passcode, waiting room, auth required), encryption choice | ~ (add recurrence, template, waiting room) |
| Recordings (V) | Cloud, notes recordings, shared with me, local, trash | N |
| Settings (V) | Tabs: AI, general, meeting, recording, mail and calendar, scheduler, audio, apps, whiteboard, notes, docs, tasks, clips | ~ |
| Side nav (V) | Home, AI, meetings, recordings, summaries, hub, whiteboards, notes, clips, docs, tasks, scheduler; then profile, settings, devices, contacts, data and privacy, plan, billing, users, reports | ~ |
| Admission / waiting room | | Y `MeetingAdmission.tsx` |

### 1.7 Project boards

| Feature (ref) | Pattern | Ours |
|---|---|---|
| Spaces list (I) | Table: name, key, type, lead, URL; templates; pagination | Y `#projects` |
| Global sidebar (I) | For you, recent, starred, apps, plans, spaces, filters, dashboards, teams, goals, "customize sidebar" | ~ |
| View tabs (I) | Summary, backlog, board, docs, development, plus an add-view menu (timeline, list, calendar, reports) | Y, as a project menu: Planning (summary, timeline, backlog, board, calendar, list, reports, releases), Development (code, code review) and Project (team and resources) |
| Board (I) | Filter, group-by, sprint selector, sprint insights, view settings, editable and collapsible columns, full screen | Y |
| Backlog (I) | Sprint containers with dates, start and complete sprint, create sprint, insights, child progress | Y (~ sprint insights) |
| Work-item detail (I) | Breadcrumb (epic and story), editable summary, description, attachment, subtask, linked items, child list with sortable columns. Activity tabs: all, comments, work log. Watch. Right fields: assignee, parent, sprint, priority, labels, due, team, start, estimate, reporter, development. | ~ |
| List / filters (I) | Sortable table with configurable columns and saved default filters (my open, reported by me, open, done, recently viewed, created, resolved, updated) | ~ |
| Dashboards, reports, releases, components (I) | Gadget dashboards, burndown and velocity, release versions. Not rendered in this space. | N |
| Project settings (I) | Details, access, notifications, work types, fields, automation | ~ |

### 1.8 Documents, sheets, slides, mail, calendar

| Feature (ref) | Pattern | Ours |
|---|---|---|
| Start page (O) | Greeting, template carousel (resumes, invoices, reports, flyers, meeting notes, letters), my documents: recent, favourites, shared with me | ~ `#docs` |
| App chrome, all three apps (O) | App launcher, an inline-renamable file title, a cloud "saved" status button ("last saved: just now", file location), tool and help search (⌥Q), comments, catch-up, an editing/viewing mode menu and a split share button. A ribbon-display menu switches between classic (with group labels) and single-line ribbons. Every command has a `Ctrl+.` key-tip sequence. | ~ (toolbar; no mode menu, no key tips) |
| Doc ribbon (O) | The personal-account doc has **no Draw or Design tab**. Home: undo/redo; clipboard (paste, cut, copy, format painter); font (font, size, grow/shrink, clear, B/I/U/S, sub/superscript, change case, highlight, colour); paragraph (bullets, numbering, multilevel, checklist, indent, text direction, show ¶, align, line spacing, special indent, borders, shading); styles gallery; editing (find, replace, select); voice (dictate); proofing (editor); add-ins. Insert: pages (page break), tables, illustrations (picture, drawing), links, table of contents, bookmarks, media (online video), comments, header & footer and page numbers, symbols (equation, symbol), emoji. Layout: page setup (margins, orientation, size, columns, breaks, line numbers), indent, spacing, paragraph, page background (borders, colour). References: TOC (insert, update, remove), footnotes (footnote, endnote, show), citation & bibliography. Review: proofing (spelling, word count), accessibility, translate, comments (new, prev/next, delete, show, filter), markup view, track changes, changes (accept, reject, prev/next), mark all read. View: document views (separate pages, reading view, immersive reader), zoom, show (ruler, navigation pane, header/footer, footnotes, endnotes), dark mode. Help: help, support, feedback, shortcuts, what's new. Status bar: page n of n, word count, language, editor suggestions, layout toggle, zoom slider, fit, light/dark page toggle. | ~ `#docs` (toolbar; no references, track changes, TOC, footnotes, page setup or reading view) |
| Sheet ribbon (O) | Tabs: home, insert, **share**, page layout, formulas, data, review, view, help, **draw**. Single-line ribbon by default (no group labels). Home: undo, clipboard, format painter, font, borders, fill, colour, align, wrap, merge, number format, accounting, decimals, conditional formatting, cell styles, format as table, insert/delete/format cells, autosum, clear, sort & filter, find & select, add-ins. Insert: PivotTable, table, forms, pictures, shapes, checkbox, seven chart types plus "insert chart", slicer, link, comment, text box. Share: share, copy link, link to this sheet. Page layout: page setup, print area, breaks, right-to-left sheet. Formulas: insert function, autosum, function libraries (financial, logical, text, date & time, lookup, math & trig, more), name manager, show formulas, calculation options, calculate workbook/sheet. Data: refresh all, queries & connections, workbook links, sort asc/desc/custom, filter, data validation, text to columns, flash fill, remove duplicates, group. Review: comment, changes and history, spelling and statistics, accessibility, protection, notes. View: zoom, new window, freeze panes, full screen, navigation, focus cell, headings, gridlines, formula bar, data-type icons, sheet views (new, exit, options), immersive reader. Draw: select, eraser, pens, highlighter, draw with touch. Chrome: name box, formula bar, sheet tabs with "+", and a status bar (workbook statistics, zoom). | ~ `#sheets` (grid and formulas; no pivot, charts gallery, validation, freeze panes, sheet views or protection) |
| Slides ribbon (O) | Tabs: home, insert, draw, design, transitions, animations, slide show, review, view, help, plus a **Present** split button. Home: clipboard, delete, new slide, layout, hide slide, font, lists, alignment, shapes, fill and outline, arrange, find, dictate, add-ins, design suggestions. Insert: new slide, text box, table, pictures, camera cameo, video, audio, shapes, stock images, icons, SmartArt, chart, link, comment, footer, symbol. Draw: select, touch, lasso, eraser, pens, highlighter, ruler. Design: theme gallery and variants, slide size, background, Designer. Transitions: preview, gallery (none, morph, cut, fade, push, wipe, more), effect options, apply to all. Animations: preview, gallery (appear, fade, fly in…), options, start, duration and delay, move earlier/later, animation pane. Slide show: from beginning or current, presenter view, custom show, rehearse with coach. Review: proofing, accessibility, show changes, comments. View: notes, ruler, slide sorter, normal, immersive reader, zoom, fit. Chrome: a thumbnail rail, a notes pane, and a status bar (normal, sorter, reading, zoom). | ~ `#slides` (no transitions, animations, presenter view or designer) |
| File menu (O) | "Autosaved online to <folder>" header, then new, open, share, create a copy, export, print, rename, move (disabled for personal), version history, delete (doc only), info, options (sheet). | ~ |
| Comments pane (O) | Side panel: close, "new comment", item count, filter (disabled while empty), "no comments" empty state. A draft thread holds the author avatar, an "@mention or comment" box (⌘↩ posts), cancel and a disabled comment button. | ~ (comments exist; no @mention or filter) |
| Share (O) | Split button menu: share, copy link, copy link to this sheet (sheet only), manage access. The modal dialog holds a "sharing settings" gear, a people/email combobox with a role picker (can edit or can view), a message box, a link-scope button ("anyone with the link can edit"), a manage-access state ("not shared yet"), copy link and send. | ~ (link share; no role picker or manage access) |
| Version history (O) | Full-width mode with a "back to document" button and a version list pane with a "show edits" switch | ~ |
| Autosave (O) | No save button. A cloud icon beside the title shows saving and saved state, last-saved time and file location. | ~ |
| Dark mode (O) | View → dark mode, plus a status-bar "switch background" toggle that renders the page white inside dark chrome | Y (app theme; no page/canvas split) |
| Presence (O) | Not observable with one editor. Co-author avatars would sit by the share button (k). | N |
| Cloud files list (O) | Nav: home, my files, shared, recycle bin, browse by people. Header: "create or upload", a filter button, quick type filters (doc, sheet, slides, PDF), view options and a details-pane toggle. Grid columns: type icon, name (a "new" badge on recent items), modified (relative time, absolute on hover), size (or item count for folders), sharing ("Private"). Hovering a row shows the select circle, overflow (…) and share. A storage meter sits at the foot of the nav. Tiles view and the details pane: (k). | ~ `#files` (no sharing column, type filters or storage meter) |
| Mail (O) | Ribbon (home, view, help). Focused/other tabs. Commands: new, delete, archive, junk, phishing, flag, snooze, layout. App rail: mail, calendar, people, tasks, doc apps. | N |
| Calendar (O) | New event; day, work week, week and month views; split view; filter; share; print; today and previous/next | ~ (meetings only) |
| Settings dialog (O) | Account, general (language and time, appearance, notifications, accessibility, privacy, search, ads), mail, calendar, people | Y `#settings` |
| Chat app (O) | Rail: chat, meet, people, assistant, communities, calendar, activity | Y |
| Assistant home (O) | Chat with library, notebooks, chat history | Y `#assistant` |

### 1.9 Files

| Feature (ref) | Pattern | Ours |
|---|---|---|
| Views (M) | Icons, list, columns, gallery; group by; sort; clean up | ~ `#files` (list/grid only) |
| Toolbar (M) | Back/forward, view switcher, group, share, add tags, action menu, search | ~ |
| Sidebar, path bar, status bar, tabs (M) | Show/hide each; favourites, locations, tags | ~ |
| Preview / Quick Look / info (M, k) | Space-bar preview; preview pane; get-info panel | ~ `#sharedfile` |
| Tags with colours (M, k) | | N |
| Search with filter tokens (M, k) | Kind, date, and "+" criteria rows | ~ |
| Context menu (M, k) | Open with, rename, compress, duplicate, tags, share, quick actions | ~ |

### 1.10 In-app browser

| Feature (ref) | Pattern (observed AX tree) | Ours |
|---|---|---|
| Toolbar (B) | Back, forward, reload, bookmark star, site-info popup, omnibox, shields popup, rewards popup, sidebar toggle, wallet, AI assistant, VPN, app menu | ~ `#browser` |
| Bookmarks bar (B) | Saved tab groups, an empty-state hint and an import link | N |
| Tab strip (B) | Tab search, tabs shown as radio buttons (title plus memory usage), close, new tab. Vertical tabs (k). | ~ |
| Settings, history, downloads, private window (B, k) | Settings sections: get started, appearance, content, shields, privacy, web3, AI, search, extensions, autofill, languages, downloads, system, reset | N |

### 1.11 Assistant, notifications, settings, billing, staff console

| Feature (ref) | Pattern | Ours |
|---|---|---|
| Notifications page (P) | Filter pills (all, my posts, mentions), "manage notifications" link, per-item overflow. Dropdown variant (S): all/unread with mark-as-read and options. | Y `#notifications`, `#notifysettings` |
| Settings IA (P) | Account preferences, sign-in and security, visibility, data privacy, advertising data, services, notifications | Y |
| Settings IA (S) | Search box, then groups: tools, preferences (reactions, notifications, accessibility, language, media, dark mode), audience and visibility (profile lock, details, find and contact, posts, stories, followers, tagging, blocking), payments, activity and permissions, legal | ~ (add settings search) |
| Plan switcher and upsell (P, F) | Membership page; upgrade CTAs in rails | Y `#billing` |
| Dark mode | P follows the OS. S has an explicit toggle. Ours uses `data-theme`. | Y |
| Narrow (390 px) | P collapses top nav into a bottom bar plus "More". Rails stack under main. | ~ |

## 2. Prioritised gap list

| # | Gap | Why | Size |
|---|---|---|---|
| 1 | **Unified job tracker** (saved, in progress, applied, interview, archived pills with counts) replacing separate saved and applications screens | Core job-seeker loop; P pattern is clear | S |
| 2 | **Proposal form parity**: fee breakdown and "you'll receive", screening questions, attachments, credit cost on the submit button | Directly affects freelance conversion | M |
| 3 | **Work-item detail parity**: right-hand field panel, child items table, activity tabs (all, comments, work log), watch | Boards are used daily | M |
| 4 | **Rich composer** (format toolbar, code block, attach, emoji) shared by channels, DMs and comments | One component, three surfaces | M |
| 5 | **Channel tabs plus canvas**: messages tab, canvas tab, "+" tab | Docs-in-channel is a key team-chat pattern; reuse `#docs` editor | M |
| 6 | **Meeting schedule form**: recurrence, template, waiting room, passcode, attach doc | Common need | S |
| 7 | **Events** surface: discover, your events, create, RSVP, attach to groups | Missing; groups feel thin without it | L |
| 8 | **Files**: column and gallery views, colour tags, preview pane, filter tokens | Our files screen is basic next to M and the O file app | M |
| 9 | **Board views**: summary, reports (burndown, velocity), releases | Planning visibility | L |
| 10 | **Recordings** library for meetings (cloud, shared, trash) | Follows meetings | M |
| 11 | **Huddle** (audio room from a channel) | Reuses the meetings stack | M |
| 12 | **Doc ribbon tabs**: insert, layout, references (TOC, footnotes), review (track changes, accept/reject, markup view), view (reading view, navigation pane), version history with "show edits", presence avatars | Office parity, now observed live (§1.8) | L |
| 13 | **Settings search** plus grouped IA (S pattern) | Findability | S |
| 14 | **"All tools" launcher** (S menu pattern) for 60+ routes | Navigation at our breadth | S |
| 15 | **Browser**: bookmarks bar, history, downloads pages, vertical tabs option | In-app browser completeness | M |
| 16 | **Company page tabs**: posts filter chips, life, insights | Employer branding | M |
| 17 | **Network catch-up tab** and birthday reminders | Engagement | S |
| 18 | Mail client | Large; integrate rather than build | XL, defer |
| 19 | Stories, reels, memories, marketplace, withdrawals | Out of scope or payments off | — |
| 20 | **Sheet power features**: freeze panes, data validation, remove duplicates, text to columns, sheet views, protection, a chart-type gallery, PivotTable | Observed sheet ribbon (§1.8) | L |
| 21 | **Slides motion**: transitions gallery, animation pane, presenter view, rehearse | Observed slides ribbon | L |
| 22 | **Share dialog parity**: people picker with a role, link scope, manage access, and a "copy link to this sheet" deep link | Observed in all three apps | M |
| 23 | **Comments pane parity**: @mention, filter, count, ⌘↩ post, draft cancel | Observed | S |
| 24 | **Editor chrome**: inline rename title, cloud save-status button, editing/viewing mode menu, ⌥Q command search, ribbon-display (classic/simplified) toggle, key tips | Shared by all three editors | M |
| 25 | **Files list columns**: sharing column, type quick-filters, "new" badge, relative-time modified column, storage meter | Observed in the cloud files list | S |

## 3. Follow-ups needed to close the blocked rows

Second pass (same day): the newsletter, Marketplace item and freelancer profile are now observed. The
dashboards page was retried with a 15 s wait, and only the sidebar rendered again, so that row stays blocked.

Third pass (same day, with the owner's direct approval to create the three Office files and to restart
Finder): the O ribbon, comments, share, version history, autosave and dark-mode rows were observed live,
and the (k) markers were removed from §1.8. The three "RAP-reference" files stay private in cloud storage.

Still blocked:

- M under REA: the restart did not help. Relaunched Finder still has no launch time, so both
  `observe_native_ui` and `capture_native_ui_scenario` refuse it with `process-identity-unavailable`. The
  remaining Finder rows (views, path bar, Quick Look, tags, search filters, Get Info, context menus) need
  either REA support for launchd-spawned system processes or a System Events AX pass.
- O presence: this needs a second editor signed in on the same file.
- O cloud files tiles view and details pane: a stacked promo modal blanked the a11y tree. Retry after
  dismissing the promos.
- B settings, shields, history and downloads: these need presses in the owner's live window, which was on
  a signed-in account page. Retry with a neutral tab in front.
- I dashboards, reports and releases: enable the views in a test space, or use a space that has them.
