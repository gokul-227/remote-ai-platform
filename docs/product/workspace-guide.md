# Workspace guide

This guide describes the implemented member workspace. Availability of paid features,
sign-in providers, storage and meeting services depends on the deployment's configuration.
Use the **All features** button in the header and **Find a tool** to find a screen.
On a phone, use **Menu** to reach every workspace section.

## Find work and keep track

Search Jobs and open a listing to read the complete description. Public job descriptions
remain available without an account; an account is required to apply. Check the source,
location restrictions and employment terms before applying. The job tracker brings saved
jobs and applications together. Application status reflects recorded platform activity;
external applications may require updates from you or the employer.

## Events

Open **Messages → Events**. Browse upcoming or past events, or choose **My events**.
**Create event** requires a title, start time and either a place or an online link.
Times use your device timezone. You can optionally set an end time, capacity and community.
Private community events follow community access rules.

The host is placed on the guest list. Choose **Going** or **Interested** to RSVP; choose
your current response again to remove it. A full event still accepts interest, but cannot
accept another going response. The host can edit or cancel an event. Cancellation keeps
existing RSVPs and moves the event to My events. Restore it there if needed.

## Channels, meetings and recordings

Channels support messages, threads, attachments and a linked document canvas. The owner
manages the canvas; opening it requires both channel and document access. Group membership
changes update access granted through the canvas. Project canvases follow project access.

Start a channel huddle to join an audio-first meeting. Huddles use the existing meeting
service and current channel access; this is not a separate recording service. The meeting
form supports bounded daily or weekly recurrence with a timezone. Each occurrence remains
a meeting with its own attendance. Review the scope offered before changing a series.

The recordings library contains audio or video files attached by a meeting organiser.
Upload the recording through Files first. Attendees need both meeting and file access to
open it; attaching a file does not grant file access. The platform does not automatically
record a meeting or create provider recordings.

## Plan delivery

Open a project to use its board, backlog and planning views. Task sub-items persist with
the task; finish them before completing the parent. Conflicting edits are rejected rather
than silently overwriting another change. Refresh the item before trying again.

Releases collect project tasks and track planned or released status. Sprint reports use
recorded task counts and estimated hours. Burndown begins when observations are available;
it is not a reconstruction of work performed before tracking started. Unestimated work
is shown separately. A release label is a planning record, not proof of deployment.

## Organise files

Switch between the available file views without changing sharing. Owners can add, rename,
recolour or remove tags and filter their files by a tag. Tags are private owner metadata:
sharing the file does not expose the tags or let another editor change them. Trashing a
file keeps its tags; restoring it restores the same metadata. Account export includes
tags on files you own.

## Write, calculate and present

Docs, Sheets and Slides save to versioned documents. Saving requires the version you
edited; a conflict means another change was saved first. Review current content instead
of overwriting it. Share roles control whether someone can view, comment or edit.

Document review proposes a complete document revision. Submit the proposal for review;
accepting or rejecting it is separate from ordinary editing. This is revision review,
not character-level simultaneous editing. Presence uses heartbeats and requires the
presence service; it does not provide live cursors.

Sheets has Excel-style sheet tabs: add, rename (double-click), reorder and delete them; each
tab keeps its own cells, charts, PivotTables and tools, and formulas can refer to another tab
(`=Sheet2!A1`, `='My data'!A1:B5`). Renaming a tab updates formulas that name it; deleting one
turns them into `#REF!`. Spreadsheets saved before tabs existed open as "Sheet1". Insert > Chart
adds a chart; Insert > PivotTable picks its fields from the source's header row and places the
table on a new tab (Pivot1, Pivot2, ...) or at a target cell, refreshing as the source changes.
.xlsx import and export cover every worksheet; exported charts are native Excel charts. Sheets
also supports saved freeze settings, value validation, duplicate removal and text-to-columns.
Select an ordered, bounded cell range. Duplicate removal and
splitting operate on values, reject formulas and protect occupied destinations. Keep a
version before a bulk operation. Saved sheet tools remain part of the document.

Slides supports saved transitions, text animation, presentation mode and presenter notes.
Presenter view shows notes and the next topic. Import and export retain the supported
document content; do not assume every effect from an external Office file is supported.

## Account and support

Guests use the light appearance. Members can choose light, dark or device appearance
through the account menu. Settings contains account preferences, security and billing.
Paid product availability follows server configuration. Contract amounts and milestone
records do not establish that money moved between members.

Use Help and Support for a problem, or the report action for unsafe content. Account
export and deletion follow the documented [privacy rules](privacy-and-data.md).
