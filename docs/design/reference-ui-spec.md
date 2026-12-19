# Reference UI spec: blue/white social-professional redesign

Status: research input for the web app (`apps/web/src/figma`) and staff console (`apps/admin`) redesign.
Captured 2026-11-23 from live, signed-in sessions in Chrome (observe only: nothing was posted, changed or bought).
This file describes patterns, layout, density and behaviour only. It copies no logos, artwork or product copy
from other products. All colour values below are our own tokens. Where we measured a reference product, the
number is given as a calibration point for density and contrast. It is not a brand colour to copy.

Screenshots of our own app are kept outside the public repo (they show a signed-in account); file names (listed per issue below). Screenshots of third-party
sites were viewed during research and are not stored in the repo.

## 0. Coverage and gaps (read first)

| Reference | Status | Notes |
|---|---|---|
| Social feed product (FB-style) | Observed | Home feed, groups feed, mobile 390, tablet 820. Light and dark tokens sampled from computed CSS variables. Marketplace, events and the profile page were not captured separately, so their patterns below are partly from general product knowledge (marked *k*). |
| Professional network (LinkedIn-style) | Partly observed | Jobs search, split pane and the live filter panel were captured. The account now runs the AI-search jobs UI, which **drops several classic filters** (salary, industry, job function, title, benefits, commitments, fair-chance). Those are listed from the classic filter set (marked *k*). My Network, messaging, notifications and Premium placements were not opened in this pass. |
| Freelance marketplace (Upwork-style) | Observed | Find-work page (signed in). Contracts, milestones and proposal flow are not captured in detail (*k*). |
| Issue tracker (Jira-style) | **Blocked** | The Atlassian home loaded, but the Jira site redirected to the sign-in page. Skipped. Board/backlog patterns are *k*. |
| Team chat (Slack-style) | Observed | The workspace client is signed in: channel list, channel view and composer. Threads and huddles were not opened. |
| Video meetings (Zoom-style) | Observed (web portal) | Meetings list (Upcoming/Previous/Personal Room/Templates) and the left nav. The join and schedule forms were not opened. |
| Office suite (M365) | **Blocked** | Outlook redirected to Microsoft sign-in. Skipped. Editor-chrome patterns are *k*. |
| Brave new tab/settings | **Blocked** | Brave is a separate browser that the Chrome DevTools connection cannot reach. Patterns are *k*. |
| macOS Finder | **Blocked** | REA `observe_native_ui` needs a bound Mach-O target plus a pid/window id. Binding the Finder binary goes beyond "observe only", so this was skipped. Patterns are *k*. |
| Our web app | Observed | Signed in. 22 screens audited automatically in light and dark (contrast, empty states, overflow, "Member" fallback). Screenshots taken at 1440, 820 and 390. |
| Our staff console | Observed | Signed in. Every top section and its sub-screens were enumerated. |

## 1. Design tokens

### 1.1 Calibration: what the reference social product uses (measured)

Light: page wash `#F2F4F7`, surface/card `#FFFFFF`, primary text `#080809`, secondary text `#65686C`,
divider `#D0D3D7`, primary button `#0866FF`, link `#0064D1`, hover overlay `rgba(0,0,0,.05)`, comment bubble
`#F0F2F5`, secondary button `#E2E5E9`, soft-primary button bg `#DDEDFE` / text `#0064D1`, positive `#24832C`,
negative `#DD2334`, disabled text `#B0B3B8`.
Dark: wash `#1C1C1D`, surface `#252728`, primary text `#E2E5E9`, secondary `#B0B3B8`, divider `#65686C`,
link `#5AA7FF`, hover overlay `rgba(255,255,255,.1)`, comment bubble `#333334`, input `#242526`,
positive `#3FBB46`, negative `#FF7C74`, badge `#DD2334`.
Shape: card radius 12px, button radius 8px, top bar 56px. Type: system UI stack, body 15px (14px dominant in
dense UIs, 12px meta, 600 weight for names, 16/600 section titles, 24/700 page titles).
Key insight: **dark mode is never pure black**. The page wash sits darker than the card surface, and blue links
get lighter in dark mode (they are not the same blue).

### 1.2 Our tokens (proposed; replace `tools/brand/tokens.json` values)

Current state: `--rap-blue: #175cd3` (a deeper, greyer blue). The redesign moves to a `#1877F2`-family primary.

| Token | Light | Dark | Use |
|---|---|---|---|
| `--bg-wash` | `#F0F2F5` | `#18191A` | page background behind cards |
| `--surface` | `#FFFFFF` | `#242526` | cards, top bar, rails, menus |
| `--surface-2` | `#F0F2F5` | `#3A3B3C` | inputs, comment bubbles, chips, segmented-control track |
| `--surface-hover` | `rgba(0,0,0,.05)` | `rgba(255,255,255,.10)` | row/nav hover overlay (overlay, never a new colour) |
| `--surface-pressed` | `rgba(0,0,0,.10)` | `rgba(255,255,255,.16)` | active press |
| `--border` | `#DADDE1` | `#3E4042` | card hairline (optional), dividers |
| `--divider` | `#CED0D4` | `#3E4042` | list separators |
| `--text-1` | `#050505` | `#E4E6EB` | primary text |
| `--text-2` | `#65676B` | `#B0B3B8` | meta, secondary |
| `--text-3` | `#8A8D91` | `#8A8D91` | placeholder, disabled (never used for body text) |
| `--primary` | `#1877F2` | `#2D88FF` | primary buttons, active tab underline, selected icons |
| `--primary-hover` | `#166FE5` | `#4599FF` | |
| `--primary-pressed` | `#1464D8` | `#1877F2` | |
| `--primary-soft-bg` | `#E7F3FF` | `#263951` | selected nav row, soft buttons, active chip |
| `--primary-soft-text` | `#1464D8` | `#4599FF` | text on soft-bg |
| `--link` | `#1464D8` | `#4599FF` | inline links (≥4.5:1 on surface in both modes) |
| `--on-primary` | `#FFFFFF` | `#FFFFFF` | |
| `--positive` | `#31A24C` | `#45BD62` | success, "available now", online dot |
| `--warning` | `#F7B928` | `#F7B928` | |
| `--negative` | `#E41E3F` | `#F02849` | errors, destructive, badges |
| `--badge` | `#E41E3F` | `#E41E3F` | notification counts |
| `--focus-ring` | `0 0 0 2px #FFFFFF, 0 0 0 4px #1877F2` | `0 0 0 2px #242526, 0 0 0 4px #4599FF` | keyboard focus |
| `--shadow-card` | `0 1px 2px rgba(0,0,0,.2)` | none (use surface step) | cards |
| `--shadow-menu` | `0 12px 28px rgba(0,0,0,.2), 0 2px 4px rgba(0,0,0,.1)` | `0 12px 28px rgba(0,0,0,.5)` | dropdowns, popovers |
| `--shadow-fab` | `0 4px 12px rgba(0,0,0,.15)` | `0 4px 12px rgba(0,0,0,.5)` | floating assistant button |

Radius: `--r-sm 6px` (chips, tags), `--r-md 8px` (buttons, inputs, nav rows), `--r-lg 12px` (cards, modals),
`--r-full 9999px` (avatars, pills, search). **Never** use an arbitrary large px radius for pills. Today the
app's computed radius is `1.67772e+07px`, from `rounded-full` on non-square elements. Use `9999px`.

Spacing: 4-pt scale (4, 8, 12, 16, 20, 24, 32, 40). Card padding is 16 (12 on mobile). The gap between feed
cards is 16. Section headings sit 20 above content.

Typography (Inter is fine; keep one family). Use this scale and nothing else:
`12/16 meta` · `13/18 small` · `15/20 body` · `15/20 600 name/label` · `17/22 600 card title` ·
`20/24 700 section title` · `24/28 700 page title` · `28/32 800 hero` (marketing only).
Today screens use 7 to 9 different font sizes each. The target is 4 or 5 per screen.

Icons: one outline set, 20px in nav rows, 24px in the top bar tabs, filled variant when active
(the reference switches outline to filled plus the primary colour for the active tab).

## 2. Layout grids

### 2.1 App shell (all member screens)

- **Top bar** 56px, `--surface`, bottom hairline. Left: logo mark (40) and a pill search (240 wide at ≥1280,
  icon-only below 1100). Centre: section tabs (icon-only with tooltip at ≥1100. Today we show icon and label,
  which is fine but must stay one line). Each tab is a 112×56 hit area with a 3px `--primary` bottom bar when
  active. Right: circular 40px buttons (grid menu, chats, notifications with badge, avatar with caret).
- **Three-column home** (≥1100): left rail 280–360 (sticky, scrolls independently, hidden scrollbar until
  hover), centre column max 680 (feed cards 500–680), right rail 280–360 (sticky: sponsored or "you may know",
  then contacts list). Rails collapse in this order: right rail below 1100, left rail below 900.
  Section pages (Jobs, Work, Network and Account; `SectionRail.tsx`) also carry a right column of
  real, signed-in cards: profile strength, proposal credits, job alerts, jobs for you, people you may
  know, upcoming events, account and help. It is hidden below 1200. On those pages an empty-state card
  keeps its tabs at the top and stretches its empty block to fill the screen, so no page ends in bare
  grey space.
  Measured on the reference at 1440: 348 | 744 (cards 680) | 348.
- **Section shell** (Network, Collaboration, Jobs, Freelancing, Projects, Settings): left section nav 280
  (title, grouped links, footer), content max 1100, centred. Two-pane tools (chats, mail, job search) fill the
  width.
- **Tablet (~820)**: no rails. Top bar keeps centre tabs (the reference keeps them at 820). Section nav becomes
  a horizontal scrollable chip row under the page title. Feed is full width with 16 gutters.
- **Mobile (~390)**: top bar is logo + search icon + 3 circular buttons. The bottom tab bar holds 5 items
  (Home, Network, Collaboration, Jobs, Menu), 56 high plus the safe-area inset. Cards go edge to edge with 0
  radius and an 8px wash gap between them. Story/carousel rows scroll horizontally.

### 2.2 Split panes

- **List/detail (jobs, chats, freelance projects)**: list 400–440, detail flexible, both scroll
  independently, and the selected row gets a 3px left bar plus `--primary-soft-bg`. Filters live in a
  **right-side drawer or modal** ("All filters"), with quick pills above the list. Do not use a third
  permanent column. At ≤1000 detail replaces list (with a back button).
- **Chat**: conversation list 360, thread flexible, optional details panel 320 (collapsible).
- **Board**: horizontal columns 272 wide, 8 gap, column header sticky, card radius 8.

## 3. Component inventory (with states)

Every interactive component needs: default, hover (overlay), pressed, focus-visible (ring), disabled
(`--text-3`, no overlay), loading (skeleton or spinner), and a dark variant via tokens only.

| Component | Spec |
|---|---|
| Button | Heights 36 (default) and 32 (compact). Radius 8, 15/600. Variants: primary (`--primary`/white), secondary (`--surface-2`/`--text-1`), soft (`--primary-soft-bg`/`--primary-soft-text`), ghost (transparent with hover overlay), destructive. Icon-left 20. Loading: spinner replaces icon, width locked. |
| Icon button (circle) | 40 (top bar), 36 (card actions). `--surface-2` bg, hover overlay. Badge top-right: 18 min-width, `--badge`, 11/700, 2px surface ring. |
| Input / search | 40 high, `--surface-2`, no border, radius full for search and 8 for form fields. Focus: 2px `--primary` ring. Placeholder `--text-3`. **Native `<select>` must be styled** (see issue D2). |
| Segmented control / tabs | Pill track `--surface-2` with an active pill `--surface` and shadow, OR underline tabs (3px `--primary`). Choose one per context: underline for page-level, pill for in-card filters. |
| Chip / filter pill | 32 high, radius full, 1px `--border` default, active = `--primary-soft-bg` + `--primary-soft-text` + check icon. An "All filters" pill opens the drawer and shows a count badge when filters are active. |
| Card | `--surface`, radius 12, `--shadow-card`, padding 16. Header row: avatar 40, name 15/600, meta 13 `--text-2` (time · visibility icon), overflow menu (36 circle) top-right. |
| Post card | Header, text (15/20, "See more" after 5 lines), media full-bleed to card edges, reaction summary row (stacked reaction icons + count left, "N comments · N shares" right, 13 `--text-2`), divider, action bar (3 equal ghost buttons: react, comment, share; 36 high), comments (bubble `--surface-2` radius 18, name 13/600, actions row 12/600 `--text-2`: like · reply · time), comment composer (avatar 32 + pill input with emoji/attach icons). |
| Composer | Card: avatar 40 + pill "Share an update…" button (opens modal). Below a divider, 3 equal action buttons with coloured icons. **On mobile**: keep the 3 actions on one row, icon above label or icon only. They must never wrap (see issue M1). |
| Person card ("you may know") | Width 180–200, image/initials 1:1 top, name 15/600 (2-line clamp), headline/mutuals 13 `--text-2`, primary soft "Connect" full width, dismiss X top-right. Shown as a horizontal carousel in the feed and as a grid on the Network page. |
| Avatar | 24/32/40/60/168. Initials fallback uses a deterministic soft colour from the name hash. **Never a generic word**. Online dot 10 `--positive` with a surface ring. |
| List row (nav) | 44–52 high, radius 8, icon 20–36, label 15/500. Selected = `--primary-soft-bg` + `--primary-soft-text` + filled icon. |
| Dropdown / popover | `--surface`, radius 12, `--shadow-menu`, padding 8, rows 44. Notifications dropdown is 360 wide with All/Unread tabs and unread rows that have a `--primary-soft-bg` tint and a blue dot. |
| Modal | Max 500 (forms) / 700 (composer media). Header 60 centred title with a close circle. Footer primary full width. |
| Toast | Bottom-left, `--text-1` inverted surface, 8 radius, auto-dismiss 5s, action link. |
| Empty state | Icon 48 `--text-3` in a 96 circle, title 17/600, body 15 `--text-2` max 360 wide, **one** primary action and at most one secondary. Never 4 equal outlined buttons. |
| Skeleton | Shimmer blocks matching final layout (avatar circle + 2 lines + media box). Shown after 300ms, never a centred spinner for whole pages. |
| Badge / status pill | 20 high, radius full, 12/600 uppercase optional. Tones: neutral, info (primary-soft), success, warning, danger. Each tone has light and dark variants defined. |
| Table (console) | Header row 40, 12/600 uppercase `--text-2` on `--surface-2`. Rows 48, hairline dividers, row hover overlay, sticky header, right-aligned numbers with thousands separators. |
| Stat tile (console) | Label 13 `--text-2`, value 24/700 tabular-nums, optional delta. Long values (versions, hashes) go in a monospace 13 meta line. They never use the 24px value style. |
| FAB (assistant) | 56 circle, `--primary`, `--shadow-fab`, bottom-right 24 (above the mobile tab bar). Must not overlap card actions or the right-edge of the detail pane (see issue L4). |

## 4. Reference patterns per feature, mapped to our features

### 4.1 Feed (our `#feed`)
Observed reference: the left rail is a personal nav (self, then key destinations with full-colour 36 icons,
"See more", a divider, then "Your shortcuts" groups). The centre has the composer, a stories carousel (cards
112×200, radius 12, avatar ring top-left, name bottom), then posts. The right rail has birthdays/events, then
contacts with online dots. Posts load in infinite scroll with skeletons.
Ours: keep the profile summary card at the top of the left rail, but make "Quick access" the nav itself (no
second card). Centre: composer, an optional "people you may know" carousel, then posts. **Feed must never be
empty**. See issue F1.

### 4.2 Network (our `#network`, `#suggestions`, `#invitations`, `#profile`, companies)
Pattern: the left nav has Manage (connections, following, groups, events, pages), and the main area has
invitation cards (accept/ignore) and then grids of person cards grouped by reason ("from your company", "same
skills"). Profile page: cover 16:5 radius-bottom 12, avatar 168 overlapping the cover, name 28/700, headline,
location, connections count. Actions: primary, secondary, overflow. Under that sit tab-like sections (About,
Experience, Skills, Activity) as cards. The right rail holds "people also viewed".

### 4.3 Jobs (our `#jobs`, `#jobdetail`, `#saved`, `#applications`, job alerts, `#postjob`, `#candidates`)
Observed: search bar + location, a quick-filter pill row ([Date posted ▾] [Workplace type ▾] [Experience ▾]
[Employment type ▾] [Company ▾], toggles for Easy Apply, Under-10 applicants, In my network, Verified, then
"All filters"). The list (400) and detail are split. Each list row has a logo 56, title link 600, company,
location (workplace), green meta ("actively reviewing", "x alumni work here"), and state text (Viewed / Saved /
Promoted / Easy Apply) with dismiss X. The detail has a sticky header (title, company, meta, primary Apply plus
Save), "about the job", match insights, "about the company". Job-alert toggle sits at the end of the list. All
filters is a right-side drawer with sections and "Reset" / "Show N results" at the bottom.

**Complete filter set (build all of these; options listed exactly):**

| Filter | Type | Options |
|---|---|---|
| Sort by | radio | Most relevant · Most recent |
| Date posted | radio | Any time · Past month · Past week · Past 24 hours |
| Experience level | multi | Internship · Entry level · Associate · Mid-Senior level · Director · Executive (the live AI-search UI shows: Entry-level · Senior · Manager · Director · Executive) |
| Company | multi + "Add a company" typeahead | top companies in results |
| Job type / Employment type | multi | Full-time · Part-time · Contract · Temporary · Volunteer · Internship · Other |
| Workplace type | multi | On-site · Remote · Hybrid |
| Location | multi + typeahead | top locations in results |
| Salary | radio | thresholds, e.g. 40k+ · 60k+ · 80k+ · 100k+ · 120k+ · 140k+ · 160k+ · 180k+ · 200k+ (our version: currency-aware, from parsed salary) *k* |
| Easy Apply | toggle | on/off (ours: "Apply in-app") |
| Under 10 applicants | toggle | on/off |
| In your network | toggle | on/off |
| Fair chance employer | toggle | on/off *k* |
| Verified | toggle | on/off (ours: verified company/source) |
| Industry | multi + typeahead | top industries *k* |
| Job function | multi + typeahead | e.g. Engineering · IT · Sales · Marketing · Finance … *k* |
| Title | multi + typeahead | top titles *k* |
| Benefits | multi | Medical insurance · Vision insurance · Dental insurance · 401(k) · Pension plan · Paid maternity leave · Paid paternity leave · Commuter benefits · Student loan assistance · Tuition assistance · Disability insurance *k* |
| Commitments | multi | Career growth and learning · Diversity, equity and inclusion · Environmental sustainability · Social impact · Work-life balance *k* |
| Suggested (AI) | multi | keyword chips derived from the query (live UI showed 5 skill chips) |

Ours additionally keeps: Visa sponsorship, Has salary, Timezone overlap, AI-matched sort.
Saved jobs: list with "Saved / In progress / Applied / Archived" tabs. Job alerts: a card list with
frequency (daily/weekly) and channel (email/in-app) and a toggle per alert.

### 4.4 Freelancing (our `#work`, `#freelancework`, proposals, `#contracts`, deliverables, `#earnings`)
Observed reference: a left **icon rail 72px** (Search, Home, Messages, Opportunities, Contracts, Finances,
Assistant; notifications/help at the bottom). The main column has dismissible banners, then a search, then tabs
(Best matches · Most recent · Saved jobs · Invites) with a filter icon button. Each job card has "Posted x ago ·
Proposals: 50+", a 20/500 title, budget line (Hourly $x–$y · level · est. time · hrs/week), a 3-line description
with "more", skill chips with a horizontal scroller, and a client trust row (payment verified ✓ · star rating ·
spend · country). Dislike and save icons sit top-right. The right aside (282) has a profile summary
(visibility, completeness bar), availability toggles (each with an Off pill and edit), a **credits balance card
("Connects: N", view details · buy)**, then collapsible Preferences/Proposals/Catalog.
Ours: same card anatomy. Show the credits/allowance card in the right rail. Proposal flow: a sticky summary of
the job on the right and a form on the left (rate/fixed, milestones repeater, cover letter, attachments, credits
cost shown before submit). Contracts: a list with status pills. Contract detail has tabs (Overview, Milestones,
Messages, Files, Feedback), and milestones are a vertical stepper with amount/status/due date and actions
(submit work, request changes, approve). All money actions stay disabled while `MARKETPLACE_PAYMENTS_ENABLED` is
off and the UI says so.

### 4.5 Messaging (our `#messenger`, `#calls`)
Pattern: list 360 (search, filter chips All/Unread/Groups, rows with avatar 56, name 15/600, last message
13 `--text-2` with time, unread = bold + blue dot). The thread has a header (avatar, name, online status, call
and video icons, info toggle), bubbles (own = `--primary` white text, radius 18 with grouping, others =
`--surface-2`), date separators, and read receipts. Composer: pill input + attach/emoji/GIF icons + send. A
floating mini-chat dock bottom-right on desktop is optional (both references use it).

### 4.6 Channels (our `#channels`)
Observed (team-chat reference): a far-left workspace rail 70 (Home, DMs, Activity with count, Files, Tools,
Admin; create + profile at the bottom), a sidebar 320 (workspace name menu, search, Huddles, Directories,
Starred drop zone, Channels list with `#` prefix where bold = unread, Direct messages, Apps), and a channel view
(header: star, name, member/huddle/notification/search/overflow; tabs Messages · Canvas · +; a messages list
with date pill separators; a rich composer with a formatting toolbar row, input, and a bottom row of plus,
text-style, emoji, mention, video, audio, slash command, then send with a schedule caret). Thread = right panel
400. Huddle = a headphone toggle in the header. When active it becomes a floating bar with participants and
mute/screen/leave.

### 4.7 Meetings (our `#meetings`)
Observed (video reference portal): the left nav lists products, and meetings has tabs Upcoming · Previous ·
Attachments · Personal Room · Meeting Templates · Agendas. The empty state has a welcome title, a learn-more
link and a primary "Schedule a Meeting". Ours: an agenda list grouped by day with a time column, title,
participants avatars and a "Join" button that turns primary 10 minutes before start. The schedule modal has
title, date/time/duration, timezone, recurrence, invitees typeahead, waiting room/admission, and an agenda. The
pre-join screen has a camera preview, mic/cam toggles, device pickers and the name field. In-call: a dark stage,
bottom control bar (mic, cam, share, participants, chat, reactions, leave in `--negative`).

### 4.8 Projects and boards (our `#projects`, `#backlog`, `#timeline`, `#project`)
Pattern *k*: a project header (key/avatar, name, star, members, share), then view tabs Summary · Board ·
Backlog · Timeline · Files. A filter bar has a search, avatar stack filter, Type/Label/Epic dropdowns, and
"Clear filters". The board has columns with a count, cards (title, key, type icon, priority icon, assignee 24,
labels), and drag between columns. The backlog has collapsible sprints with issue rows (type, key, title,
status lozenge, estimate, assignee) and "Create issue" inline at the bottom. The issue detail is a right
panel or modal: the left column has title (inline edit), description (rich text), sub-tasks, activity
(comments/history tabs); the right column has status dropdown (button-style), assignee, reporter, labels,
sprint, estimate, dates.

As built (December 2026): the views sit in a left project menu on desktop and in a tab strip on phones. Keys
come from the project name and the order items were created (`BAR-8`); they are not stored. Estimates are in
hours. Story points and column work limits are not shown because the API has no fields for them. The reporter
and the last change come from the project activity log.

### 4.9 Documents, sheets, slides (our `#docs`, `#sheets`, `#slides`)
Pattern *k*: a file home with "Create new" tiles (Blank doc / sheet / deck) and a recent files table (name with
type icon, owner, modified, shared indicator, overflow), plus a grid/list toggle. Editor chrome: 48 header
(app icon, inline-editable title, saved state, share primary, avatars of collaborators), a simplified ribbon
(one row of grouped icon buttons with an overflow, and the full ribbon toggle), the canvas centred on
`--bg-wash` (doc page 816 wide), and a comments side panel. Sheets: formula bar, column/row headers
`--surface-2`, sheet tabs bottom. Slides: a thumbnail rail of 200 left, stage centre, notes bottom.

As built (2026-12-19): the start page has a templates gallery with real previews ("All templates" shows every
one) above recent files, which filter by owner and sort by last modified or name. Editors fill the window under
the 56px top bar; the round grid button in the title bar shows or hides the Workspace app bar. Every editor has
a Review tab (comments, version history). Docs switch between print and web layout from the status bar. Sheets
have a Layout tab (fit or reset column width, add rows) and show average, count and sum of the selection.
Slides keep labelled speaker notes, and zoom changes thumbnail size in the slide sorter. On phones the ribbon
scrolls sideways and the bottom tab bar steps aside while a file is open.

### 4.10 Files (our `#files`)
Pattern (Finder-like, *k*): a sidebar with Favourites / Locations / Tags, a toolbar with back/forward, view
switch (icons, list, columns, gallery), group-by, share, search. In list view, columns are Name, Date
modified, Size, Kind, sortable. Selection highlight is `--primary-soft-bg`. A preview panel sits on the right.
Breadcrumb path bar at the bottom or top. Empty folder: a centred drop-zone with an upload button.

As built (2026-12-19): the sidebar order is Locations, Favourites, Kind, Tags. Every column in list view sorts
both ways, Kind included. Rename happens in place (F2 or the menu). "Select multiple items" picks several files
without modifier keys. Quick Look (Space) also previews Docs, Sheets and Slides. With nothing selected, the
info panel and column view show the open location and its item count. Styles: `styles/files-office-suite.css`.

### 4.11 GitHub (our `#repos`)
A repo list (name, visibility pill, language dot, updated) with connect state, then a repo view with tabs
(Code, Issues, PRs) reusing the table and list-row components. "Connect GitHub" is an empty-state primary.

### 4.12 Browser (our `#browser`)
Pattern (Brave/Chrome-like, *k*): tab strip (36 high tabs, favicon, close on hover, + button), toolbar
(back/forward/reload, pill omnibox with a lock icon, bookmark star, overflow). The new-tab page has a centred
search, a grid of top sites (8, 64 tiles radius 12) and an optional stats/cards row. Settings: left category
nav plus content cards with toggle rows (label, description, switch on the right).

### 4.13 Assistant (our `#assistant` + FAB)
A FAB opens a right-side sheet 400 (desktop) or a full-screen sheet (mobile). The sheet has a header with
title, new chat and close, a message list, suggested prompt chips, and a composer. The full page `#assistant`
is the same component with a history list on the left. When it suggests "open screen" actions, render them as
soft buttons.

### 4.14 Settings (our `#settings`, `#notifysettings`, `#privacydata`, `#apps`)
Left category nav (Account, Security, Notifications, Privacy & data, Appearance, Connected accounts, Billing),
content as cards of setting rows (label 15/500 + description 13 `--text-2` + control right). Appearance has
Light/Dark/System as three preview tiles. Destructive actions sit in a separate red-bordered card at the
bottom.

### 4.15 Billing (our `#billing`)
Current plan card (plan name, price, renewal date, manage button), a usage meters card (AI allowance with bar
and reset date), a payment method card, and an invoices table (date, amount, status pill, download). Upgrade
placements follow the professional-network pattern: one subtle soft-card in the right rail and an inline
lock icon next to a gated feature. **No full-screen nags.**

### 4.16 Staff console (`apps/admin`)
Use the same tokens and shell but denser: top bar 56 with environment pill (PRODUCTION red, PREVIEW amber),
theme toggle, avatar. Sections: Dashboard, Users, Safety, Marketplace, Delivery, Billing, Support, AI, Platform,
Compliance. Ten tabs do not fit as centred icon+label at ≤1280, so use a **left nav 240 with grouped
sections** instead of top tabs, collapsible to a 64 icon rail. Tables use the table component. Stat tiles use
tabular numbers with separators.

## 5. Audit of our product

Method: signed-in session, Chrome at 1440×900 (light and dark), 820 and 390. A script visited 22 routes and
counted text with contrast < 3:1, empty states, horizontal overflow and the literal "Member" name fallback.
Dark mode was previewed by toggling `data-theme` in the page DOM only. The owner's saved theme setting was not
changed.

### 5.1 Screen list

Member app (hash routes from `REG` in `apps/web/src/figma/App.tsx`): feed, home, network, suggestions,
invitations, profile, engineer, coprofile, company, companies, engineers, talent, groups, group, messenger,
calls, channels, meetings, notifications, jobs, jobdetail, recs, saved, applications, postjob, cojobs,
candidates, codash, dash, work, freelancework, taskmarket, submissions, reviews, worklog, contracts,
contractsign, earnings, copayments, projects, project, workspace, backlog, timeline, docs, sheets, slides,
files, sharedfile, repos, browser, assistant, search, settings, notifysettings, privacydata, billing, apps,
onboarding, help, support, quality, security, terms, privacy, impressum, admin, ride.

Staff console: Dashboard (Operations overview) · Users (User directory, Staff & roles, Company directory,
Identity verification) · Safety (Review queue, Moderation history, Restricted accounts) · Marketplace (Job
listings, Job sources, Background processing, Contracts) · Delivery (Project portfolio, Platform operations)
· Billing (Revenue, Purchases & refunds, Subscriptions, Entitlements, Prices) · Support (Ticket queue, My
assigned, Resolved) · AI (Usage & allowances, Assistant activity) · Platform (Feature flags, Integrations,
Announcements, System status, Incidents, Operations inventory, Service catalogue, Backups, Usage & limits,
Google search) · Compliance (Audit log, Security events).

### 5.2 Issues and fixes

| # | Screen | Issue | Screenshot | Fix |
|---|---|---|---|---|
| F1 | Feed | Empty feed for a new member ("feed is quiet") with 4 competing outlined/grey buttons. No content until the member connects. | `screens/app-home-feed-1440-light.png` | Never ship an empty feed. Fall back in order: own posts → connections → public member posts → "from around the web" items, so the default tab is never empty. Insert a "people you may know" carousel and a "join a community" card in the stream. The empty state keeps one primary CTA. |
| F2 | Feed | The feed controls ("Your community", "My connections ▾", "Latest ▾", a separate "Search post content" input and a "Search posts" button) sit between the composer and the posts, making a cluttered toolbar. | same | Move search into the global search. Replace the dropdowns with a single compact "Sort: Latest ▾" control in the feed header and segmented tabs (For you / Connections / Web). |
| F3 | Feed | The right rail shows only "Contacts – connect with people to see them here". It is wasted space and its text is not aligned to the header. | same | The right rail shows "People you may know" (3 person rows with Connect) and upcoming meetings when contacts are empty. Align its padding to 16. |
| L1 | Shell (all) | Home uses a profile-card left rail. Every other section uses a section-nav left rail with a different width and style, so the product feels like two apps. | `screens/app-home-feed-1440-light.png` vs `screens/app-jobs-1440-light.png` | One shell: the section nav component everywhere. Home's "section" is the personal nav (§4.1). |
| L2 | Feed (desktop) | A visible grey scrollbar runs down the left rail between the rail and the feed. | `screens/app-home-feed-1440-light.png` | Hide the rail scrollbar until hover (`scrollbar-width: thin` + transparent thumb), or make the rail non-scrolling. |
| L3 | Jobs (1440) | A permanent three-column layout (filters 290 | list 400 | detail 345) cramps the detail pane: the title wraps, the apply button wraps to two lines, and the description runs to a narrow column. | `screens/app-jobs-1440-light.png` | Two-pane list/detail. Filters live in the quick pill row plus an "All filters" drawer (the 820 layout already does this. Use it at all widths). |
| L4 | All | The assistant FAB overlaps content (job detail text, the "USD 20/hr" price on Network cards). | `screens/app-jobs-1440-light.png` | Reserve a 88px bottom-right safe zone in scroll containers (padding-bottom), or dock the FAB inside the top bar on desktop. |
| D1 | Freelancing (dark) | Low-contrast text: the current breadcrumb item is near-invisible, the "AI-matched for you" tab is dim, and the product wordmark in the section footer is unreadable. 89 low-contrast text nodes on this screen and 63 on Jobs in dark. | `screens/app-freelancing-1440-dark.png` | Replace hard-coded greys (`#526579`, `#1f2937`, `#175cd3` on dark) with `--text-1/2/3` and `--link` tokens. Ship a dark-mode logo variant. Add an automated contrast check in Playwright for both themes. |
| D2 | Feed and forms (dark) | Native `<select>`s render as grey OS boxes ("My connections", "Latest"). The search input shows an inner grey rectangle. | `screens/app-home-feed-1440-dark.png`, `screens/app-freelancing-1440-dark.png` | Set `color-scheme` per theme, style selects with `appearance:none` and the input tokens, and remove the nested input background. |
| D3 | Feed (dark vs light) | The "From around the web" tab is a pill in dark but plain text in light. Inconsistent component states. | both feed screenshots | Single segmented-control component with token-driven states. |
| D4 | Theme | The app ignores the OS dark preference when the saved preference is "light". Expected, but the switch is hidden in Settings. | n/a | Add an Appearance quick-toggle in the avatar menu (Light / Dark / System). |
| M1 | Feed (390) | The composer action row wraps: "Find a group" breaks onto two lines and the icons butt against the previous label. | `screens/app-home-feed-390-light.png` | Icon-above-label or icon-only actions on <480. Use equal `flex:1` columns with `white-space:nowrap`. |
| M2 | Feed (390) | The feed toolbar wraps awkwardly ("Latest" falls onto its own line, misaligned). | same | See F2: a single sort control. |
| M3 | Jobs (820) | The document is 814 wide in an 820 viewport, from a scrollbar-width overflow, which nudges the layout. | `screens/app-jobs-820-light.png` | Use `scrollbar-gutter: stable` on the root and avoid `100vw` widths. |
| N1 | Network → People you may know, directories (`#suggestions`, `#engineers`, `#talent`) | Professionals without a `full_name` are shown with the literal name **"Member"** (2 cards on suggestions, 2 on engineers, 1 on talent). The same fallback exists for post authors, comments, group members and chat participants in `rap_social.tsx` (and in rap_jobs, rap_office, rap_collab, rap_start, ChannelSearch, GroupModeration, MeetingAdmission, rap_shell). | Not committed: the screen shows other members' data. Reproduce at `#suggestions`. | (1) API: return a `display_name` on every user/author schema, resolved as profile name → identity-provider name → first part of the email local part, title-cased. Never null. (2) Onboarding requires a name. Backfill existing users from the identity provider. (3) Web: one `displayName(user)` helper replaces all `|| "Member"` fallbacks, and a lint/test forbids the literal. |
| N2 | Freelancing | The heading says "Jobs you might like" on the freelance projects page. It mixes nouns with Jobs. | `screens/app-freelancing-1440-dark.png` | "Projects for you". Keep "jobs" for employment and "projects" for freelance. |
| J1 | Jobs | Filter counts don't add up: header "40,848 results" but Workplace type facets show On-site 232,523 / Remote 38,346. The console reports 277,025 active jobs. | `screens/app-jobs-1440-light.png` | Facet counts must be computed on the same filtered query as the result count (or labelled "all listings"). Reconcile the definition of "active" between the console and the app. |
| J2 | Jobs | Company logos are 2-letter initials on pale squares for every row, so they're hard to scan. | same | Fetch the favicon/logo when available and use a deterministic coloured initial tile otherwise (same as the avatar rule). |
| E1 | Chats, Channels, Meetings, Projects, Files, Sheets, Slides, Billing, Earnings | Empty states are a single grey sentence floating in a large blank pane (Chats: "No conversations yet…" in the list plus "Select a conversation…" centred in a 790 wide blank). | `screens/app-chats-1440-light.png` | Use the standard empty-state component with an icon, a title, one primary action ("New message", "Create channel", "Schedule meeting", "New project", "Upload file"), and suggested people/templates beneath. |
| S1 | Settings → Account, Billing (dark) | The selected section heading text measures ~1:1 contrast against its background. | n/a | Same token fix as D1. Add both-theme contrast tests. |
| A1 | Console dashboard | "Operations overview" appears 3 times (sidebar item, breadcrumb, h1). The Dashboard sidebar has a single item. | `screens/admin-dashboard-1440.png` | Drop the one-item sidebar for Dashboard. Breadcrumb + h1 only. |
| A2 | Console dashboard | Stat tiles: "277025" has no thousands separator. The "API version 0.1.0 · da360a3" tile wraps onto 3 lines at 24px. | same | `Intl.NumberFormat`, tabular-nums. Versions/hashes go in a monospace meta line in the footer, not in a stat tile. |
| A3 | Console dashboard | Service health shows "Object Storage (R2)" and a "Free-tier hosting: the API can sleep" note, but production is one VM with Oracle Object Storage. "Supabase Auth: DOWN" makes the overall status DEGRADED even though auth is moving to WorkOS. | same | Update the labels from config. Treat a deliberately disabled provider as "Disabled" (neutral), not DOWN, and exclude it from the overall status. Remove the stale free-tier copy. |
| A4 | Console top bar | The logo is a tiny white tile with unreadable art in dark mode. The avatar is clipped at the right edge at 1440. Ten centred tabs crowd the bar. | same | Use the dark logo variant and fix the right padding (16). Move sections to a grouped left nav (§4.16). |
| A5 | Console | The console defaults to dark while the app defaults to light. Different neutrals (`rgb(24,25,26)`) from the app's dark palette. | same | Share the token package between `apps/web` and `apps/admin`, with the same theme switcher semantics. |
| T1 | All | Inconsistent radii (0, 4, 8, 18, 50%, and a 1.6e7px "full"). Screens use 7 to 9 font sizes each. | — | Adopt §1.2 radius and type scales. Add a stylelint rule forbidding raw px radii/font sizes outside tokens. |
| T2 | Brand | The current primary `#175cd3` is darker and greyer than the target. | — | Move to the `#1877F2` family (§1.2). Regenerate `brand-tokens.css` from `tools/brand/tokens.json`. |

## 6. Prioritized redesign checklist

**P0 — trust and correctness (ship first)**
1. N1: no "Member" placeholders. Add `display_name` in the API, require a name in onboarding, backfill, add a shared web helper, and a test that forbids the literal.
2. F1: the feed is never empty (layered fallback plus suggestions carousel).
3. J1: facet counts match result counts. Reconcile "active jobs" between the app and the console.
4. D1/S1/D2: dark-mode contrast. Tokens only, styled selects, dark logo, and a Playwright contrast check in both themes on the 22 audited routes.
5. A3: console health labels and status semantics reflect the real stack.

**P1 — the system**
6. Token package (§1.2) shared by web and admin, regenerated from `tools/brand/tokens.json`. Primary moves to the `#1877F2` family.
7. Type and radius scales (T1), with a stylelint guard.
8. Component library pass (§3): button, icon button, input/select, segmented control, chip, card, post card, person card, avatar with deterministic initials, list row, dropdown, modal, toast, empty state, skeleton, badge, table, stat tile, FAB.
9. One app shell (L1) with the breakpoint behaviour in §2.1. Hidden rail scrollbars (L2). FAB safe zone (L4). `scrollbar-gutter: stable` (M3).

**P2 — feature screens**
10. Feed: composer modal, post card with reactions/comments, PYMK carousel, right rail (F2, F3, M1, M2).
11. Jobs: two-pane layout plus the all-filters drawer with the complete §4.3 filter set, saved jobs tabs, and job alerts (L3, J2).
12. Freelancing: card anatomy, credits/allowance card, proposal form, contract milestones stepper (N2).
13. Messaging and channels: list/thread/details panes, thread panel, huddle bar, rich composer (E1).
14. Meetings: agenda list, schedule modal, pre-join, in-call bar.
15. Projects: board, backlog, issue panel, filter bar.
16. Docs/Sheets/Slides: file home plus editor chrome. Files: Finder-like list/grid with a preview.
17. Settings (Appearance quick toggle D4), Billing (plan, usage, invoices), Assistant sheet.

**P3 — console**
18. Grouped left nav, dense tables, stat tiles with separators, environment pill, dark-logo fix (A1, A2, A4, A5).

**P4 — follow-up research (blocked this pass)**
19. Re-run with Jira, Microsoft 365 signed in. Capture Brave settings and Finder by hand or with a native-UI
    tool the owner approves. Capture the professional network's My Network, messaging, notifications and
    Premium placements, and the social product's marketplace/events/profile pages.

## Measured reference (2026-11-23, live Facebook and LinkedIn home, 1440 px, observe-only)

| | Facebook | LinkedIn | Applied here |
|---|---|---|---|
| Top bar | 56 px, icon-only tabs ~130 px wide, blue underline | 52 px, icon + label tabs | 56 px, icon + label |
| Body font | system-ui 15 px | system-ui 14 px | system-ui 15 px |
| Main column | 680 px feed, centred between edge rails | 1128 px container: 225 / 555 / 300 | 680 px feed; 1128 px content pages |
| Left column | flat rows on canvas, 36 px icons, no section header | cards (profile, stats) | flat rows, 36 px chips, no header on desktop |
| Composer | avatar + 40 px pill (radius 20) + action icons | avatar + pill "Start a post" + Video/Photo/Article | avatar + pill + Write/Share/Find |
| Cards | 8 px radius, soft shadow, no border | 8 px radius | 8 px radius, shadow, no border |
| Buttons | filled blue | outlined pills ("+ Follow") | pill buttons |
| Placeholders | neutral grey avatars | neutral initials, bordered company tiles | flat tinted initials, bordered tiles |

### Per-page patterns (observed 2026-11-23)

- **LinkedIn My Network**: 1128 px container, 312 px "Manage my network" card (rows with icon, label, count) + 792 px main; underline tabs (Grow / Catch up); person cards 4-up: cover band, 104 px round photo, name, two-line headline, full-width outlined pill (Message/Connect). → our Network suggestions grid.
- **LinkedIn Jobs search**: full-width pill filter row under the top bar (active = filled); "99+ results · location"; list (≈520 px) and detail joined in one card; compact rows (56 px square logo, blue title, company, location, one meta line); detail: logo + company, 24 px title, grey meta line, outlined check chips, filled Apply pill + outlined Save pill, AI match card.
- **LinkedIn Profile**: cover image, 152 px avatar overlapping it, name 24 px + pronouns, headline, location · Contact info, followers · connections (link blue), pill row (primary "Open to" + outlined others), "Open to work" card; right rail: Profile language, Public profile & URL. → our empty profile.
- **Facebook Friends**: rail is a surface panel titled "Friends" (24 px bold) with a settings button and rows ending in chevrons; main is a 6-up grid of square-photo cards with full-width Confirm (filled) / Remove (grey) 6 px-radius buttons.
- **Facebook Groups**: rail panel: title + settings, search pill, nav rows, full-width soft-blue primary "+ Create new group", "Groups you've joined" list with 56 px thumbnails and "Last active …"; main column is the posts feed.
- Section pages (Friends, Groups, Marketplace) put the rail on the surface colour with a right border; Home keeps it on the canvas.
- **LinkedIn Notifications**: left profile card + "Manage notifications" card; filter-pill card (All / Jobs / My posts / Mentions); list card rows: 56 px avatar, bold names inline, time + "…" on the right, inline outlined CTA pill. → our Notifications.
- **LinkedIn Manage job posts**: title header card, Open/Drafts count pills, centred empty state with a primary pill; right cards "Hiring for another role?" (outlined "Post a free job") and "Need help?".
- **Facebook Marketplace**: rail = title + settings, search pill, rows (Browse all, Notifications, Buying >, Selling >), full-width "+ Create new listing", Location, Categories with round icons; main = 5-up photo grid (bold price, title, location).
- **Facebook Settings**: rail = title, search pill, grouped sections with headings + one-line descriptions; main = "Find the setting you need" search card + "Most visited settings" tile grid.
- Rail primary action (all Facebook section pages) → `RAIL_ACTION` in rap_shell.tsx.
