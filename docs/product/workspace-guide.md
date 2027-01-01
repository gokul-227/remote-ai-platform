# Workspace guide

[Member guide](member-guide.md) › Workspace

Workspace covers project boards, documents, spreadsheets, presentations, files, repositories and the
in-app browser. Availability of storage and some services depends on the deployment's configuration.
Events, channels, meetings and huddles are described in [Messages](messages.md).

## Apps

**Workspace › Apps** is the Workspace home. It shows every app (Boards, Files, Docs, Sheets, Slides,
Browser, GitHub and Code review) with how many boards, documents, spreadsheets and presentations you
have; your recent files as page previews; buttons to create a document, spreadsheet, presentation,
board or meeting; templates shown as previews; files shared with you; and all tools. The side column
shows your open tasks, active contracts, projects, upcoming deadlines and a **time tracker**: choose a
task, start the timer, pause or resume, and the time is logged to the task.

## Project boards

### How to create a project

Open **Workspace › Boards**. If you need an organization page, the app explains that setup publishes
a public company page and returns you to Boards afterward. Select **Create project** and enter its
name and description. Projects you are added to, or whose tasks you accept, also appear here.

Authorized owners can confirm **Delete project** or **Delete task**. Deleted items disappear from
active boards and reports. Deleted task numbers stay reserved.

### Board

- Columns: To do, In progress, In review, Done. Drag or move tasks between them.
- **Create task**: title, type (task, bug, story, epic), labels, estimate in hours, due date, sprint,
  assignee, priority and milestone or epic.
- Open a task for its description, comments, history, labels and watchers (**watch** to be notified).
- **Sub-items**: break a task into steps. Finish them before completing the parent.
- Copy the board link to share it with people who have access.

Conflicting edits are rejected rather than overwriting another change. Refresh the item and try again.

### Backlog, sprints and burndown

- **Backlog & sprints** keeps a prioritised backlog. Create a sprint, move tasks into it, start it and
  complete it.
- **Reports** shows status overview, team workload, sprint velocity (estimated hours completed per
  sprint) and tasks completed per week.
- **Sprint burndown** plots remaining tasks and hours from recorded observations. It begins when
  observations exist; no earlier progress is inferred. Unestimated work is shown separately.

### Releases

**Releases** groups project tasks with notes and a planned or released status. A release label is a
planning record, not proof of deployment.

### Timeline

**Workspace › Timeline** shows milestones and delivery dates. Add milestones in the project workspace.

### Project workspace

Open a project for its tabs: overview, activity, work, milestones, demos (a sandboxed demo registry with
review notes), members, resources (project files and documents), discussions, linked contracts and
deliverables, linked meetings and settings (status). **Analyse risks** asks the AI to review delivery
risk across tasks and milestones (uses one AI call).

## Docs, Sheets and Slides

Open **Workspace › Documents**, **Spreadsheets** or **Presentations**, then **Create new** or open a
recent file.

### Common to all three

- Every save is a version. Saving requires the version you edited; if someone saved first, your draft is
  kept so you can download it before reopening.
- **Version history**: restore an earlier version.
- **Share**: give a connection view, comment or edit access.
- **Comments**: comment on a cell, slide or phrase.
- Presence polls every three seconds and expires after 45 seconds. Docs shows remote carets and selections; Sheets shows active cells. These are approximate positions, not simultaneous content synchronization. Reopen to load a newer saved revision.
- Owners can create signed-in member links with view, comment or edit scope, optionally restricted to an organization, with expiry and revocation. Tokens are shown once; only hashes are stored in the database and presence cache.

### Docs

Rich text with formatting, code, quotes, code blocks and dividers. **Import .docx** and **Export
.docx**. **Track changes** turns your edits into a proposed revision: add a review note and submit it;
a reviewer accepts or rejects it. This is revision review, not simultaneous character-level editing.

### Sheets

- **Tabs**: add, rename (double-click), reorder and delete sheets. Each tab keeps its own cells, charts,
  PivotTables and tools.
- **Formulas**: for example `=SUM(A1:A5)`; refer to another tab with `=Sheet2!A1` or
  `='My data'!A1:B5`. Renaming a tab updates formulas that name it; deleting it turns them into `#REF!`.
  Spreadsheets saved before tabs existed open as "Sheet1".
- **Insert › Chart**: column, bar, line, area, pie or scatter chart from a range.
- **Insert › PivotTable**: choose a rows field and a values field from the source's header row. The table
  goes on a new tab (Pivot1, Pivot2 …) or at a target cell and refreshes as the source changes.
- **Sheet tools**: freeze the first row or column, value validation (number or list), remove duplicates
  and text to columns. Select a bounded range. Duplicate removal and splitting reject formulas and do
  not overwrite occupied cells. Keep a version before a bulk change.
- **Import .xlsx** and **Export .xlsx** cover every worksheet; exported charts are native Excel charts.

### Slides

Layouts (title and bullets, title and text), transitions (none, fade, slide in) with duration, text
animation (show all, or one line per advance), speaker notes, **Present** (presentation mode with
presenter view showing notes and the next slide) and **Export .pptx**. Effects from external Office
files are not all supported.

## Files

### Views

My files, Shared with me, Recent, Starred, by type (documents, spreadsheets, presentations, images,
videos), Docs/Sheets/Slides, project files, organization files and Trash. Show them as a list, icons,
columns or gallery. Changing the view never changes sharing.

### How to manage files

- **Upload files** or create a folder. Rename, star, download or move to trash.
- Trash keeps items for 30 days. Owners can restore uploads, Docs, Sheets and Slides here.
  Permanent deletion from Trash is available for uploads.
- The built-in PDF viewer runs outside the frame sandbox only for PDF responses from the configured
  storage origin. Other framed previews stay sandboxed.
- Details: version history (upload a new version, restore an old one as a new version), preview (Office,
  PDF, images; text shows the first 200 KB), comments and **review and approval** (ask a member to
  approve or request changes on a version).

### How to share a file

In Details › Sharing, enter the email of an existing member and choose Viewer, Commenter or Editor.
Access on a folder applies to everything inside it. You can also create a view-only link that expires
in 30 days.

### Tags

Owners can add, rename, recolour or remove tags and filter files by tag. Tags are private to you: people
you share with cannot see or edit them. Trashing a file keeps its tags and restoring brings them back.
Your data export includes tags on files you own.

## GitHub and code review

**Workspace › GitHub** reads repositories the way github.com shows them: search all of GitHub or type
`owner/name`, then open the code (branches, folders, files with syntax colours, the README), commits with
their changes, pull requests and issues with their conversations. The home page starts with one search box,
then the repositories you opened recently (or, when connected, your own), the most starred repositories updated
this year, your GitHub account and a shortcut to Code review.

- Public repositories are read by your own browser from GitHub's public API, which allows 60 reads an hour
  for each internet address. When the limit is reached the screen says when to try again.
- **Connect GitHub** (when the server has a GitHub sign-in app) lists your own repositories, opens private
  ones if you allow it, and raises the limit. Reads then go through the API's relay with your token, which
  only allows reading repositories, your repository list and repository search (`GET /github/relay`).

**Workspace › Code review** has two modes, switched in the page head:

- **Pull request**: paste a pull request address (or type a repository and tap one of its open pull requests).
  A path above the changes shows the steps: open changes, comment on lines, AI review, approve on GitHub.
  You see every changed file as a diff. Comment on any line: comments are saved in Remote AI, not posted to
  GitHub. On public repositories every member who opens the pull request sees them; on other repositories
  only you do. **Review with AI** checks the changed code of a file (one AI call per file; **Review changes
  with AI** does up to five files) and shows its findings on the lines they are about.
- **Paste code**: describe what the code should do and paste it, for a score, findings, security flags and
  suggestions (one AI call).

## Web browser

**Workspace › Browser** opens public HTTPS pages in a sandboxed frame with tabs (optionally vertical). A new tab shows
the time (type in the address bar above it: there is one box), top sites, your reading list, recent history and the protections in force. Words
that are not an address search the web in a new browser tab, because search pages refuse to be shown inside another site.

- Only public HTTPS sites; local and private addresses and addresses with credentials are refused.
  Pages have no access to your account or cookies and no referrer is sent. Sites that block embedding,
  or need sign-in, must be opened in a new tab.
- **Bookmarks**: star a page; manage bookmarks by name, address and folder; show the bookmarks bar.
- **Read later**: saves the open page in a bookmark folder named Reading list, shown on every new tab.
- **History**: only you can see it. Search, remove entries or clear it all.
- **Downloads**: save a file you downloaded into Files; the list keeps the page it came from.
