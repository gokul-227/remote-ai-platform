# Messages

[Member guide](member-guide.md) › Messages

## Chats

1. Open **Messages › Chats** and select **New message**, or message someone from their profile.
2. Search conversations or messages; filter **All** or **Unread**.
3. Attach files from Files if needed.

Messaging your connections is free. A first message to someone you are not connected with can use a
messaging credit; it comes back if they do not reply within 14 days.

## Channels

### How to create a channel

Open **Messages › Channels** and create one:

- **Group**: people you choose (you can add your connections).
- **Project**: everyone on a project.

Add a name and an optional topic.

Channel owners can choose **Delete channel** and confirm to archive the channel.

### Using a channel

- The list on the left has **Threads** and **Mentions** for the open channel, your channels, and your direct
  messages. Bold names with a number have unread messages. On a phone the list opens first; use the back
  arrow to return to it.
- Messages are grouped by day and sender. Point at a message (or select **More** on a phone) to react, reply
  in a thread, edit or delete it. A thread opens beside the channel.
- The tabs show **Messages**, **Threads**, **Mentions**, **Pinned**, **Files** and **Canvas**. Mentions and Files list what
  is in the messages loaded so far; use **Load earlier messages** to go further back.
- Attach files from Files, format text and mention recent authors from the message box.
- Select the search icon to search the channel's history.
- Select the people button to see who is in the channel: a group's members, or everyone on the project.
- **Pin to channel** (in a message's More actions) pins it for everyone; the **Pinned** tab lists the
  pinned messages, up to 100 per channel. Any member can pin or unpin.
- **Save for later** keeps a message in **Saved** at the top of the list. Only you see what you saved,
  and a saved message disappears if it is deleted or you leave the channel.
- While someone writes, the others see **"Ada is typing…"** under the messages. The hint lasts a few
  seconds, ends when the message is sent and is never stored.
- Select the bell to **Mute**, or choose to be notified about all new posts, just mentions or nothing.
- **Canvas**: link a document to the channel. The owner manages it; opening it needs both channel and
  document access.
- **Huddle**: start or join an audio-first call for the channel. It needs a browser with microphone and
  WebRTC support and uses the same meeting service and channel access.

## Communities

1. Open **Messages › Communities** (also called groups). Search, then **Join group**.
2. Private groups need a join request approved by the owner.
3. Inside a group: discussion posts, members, about and community guidelines.
4. **Create a group** to start your own. Owners change privacy, settings and roles, approve requests and
   ban or restore members.

## Events

1. Open **Messages › Events**. Browse **Upcoming**, **Past** or **My events**.
2. **Create event** needs a title, a start time and a place, or Online. An online event without your own
   link gets a video room, as meetings do. Optionally add an end time, capacity and community. Times use your device timezone.
3. RSVP **Going** or **Interested**; select it again to remove it. A full event still accepts interest.
4. The host can edit or cancel the event. Cancelling keeps RSVPs; restore it from My events.

Private community events follow community access rules.

## Meetings

The Meetings page has four buttons: **New meeting** starts one now, **Join** lists meetings you can enter
now, **Schedule** plans one, and **Recordings** opens the library. Your agenda is below them.

### How to schedule a meeting

1. Open **Messages › Meetings** and select **Schedule**.
2. Enter a title, start time (your local time) and length. You can schedule alone or invite
   connections or contract partners. The template and agenda are optional.
3. Optionally repeat it daily or weekly (2 to 12 occurrences), set a passcode (at least 6 characters)
   and a waiting room, or give your own meeting link. Without a link you get a free Jitsi Meet room.

**Copy meeting link** shares the meeting page with invitees. Access checks still apply.
Once the meeting is joinable, hosts of meetings without a passcode or waiting room can also
**Copy room link**. Use **Backup room** to meet people following that link.

Invitees accept or decline. Organisers can reschedule only one occurrence or this and following ones,
cancel, and remove participants. With a waiting room, the host admits or denies each person.

### Calendar feed

**Calendar feed** on the Meetings page gives you one private link (`/api/v1/calendar/{token}.ics`) to subscribe to
from any calendar app. It lists meetings you organise or were invited to and have not declined (interviews
included) and community events you are going to, from 30 days ago to a year ahead (at most 500 entries), with
times, titles, agendas and a link back to the app. It never contains the room link, participant names or email
addresses, and private-group events drop out when you leave the group. The link is shown only when you make it
(only a hash of it is stored); **Make a new link** stops the old one at once and **Turn off** removes the feed.
API: `GET/POST/DELETE /api/v1/calendar/feed`. The data export lists the feed (when made, last read), never the link.

### Recordings

The **Recordings library** lists audio or video files an organiser attached to a meeting. Upload the
file to Files first, then add it. Attendees need both meeting and file access. The platform does not
record meetings itself.

## Calls

**Messages › Calls** starts an audio or video call immediately, alone or with connections. **Recent** lists calls that have
started, newest first; a call that is still open can be rejoined. Planned calls are under **Upcoming**.

In a call, choose **Gallery** (everyone the same size) or **Speaker** (one person large). The bar at the bottom
has mute, video, share screen, participants, chat, reactions and **Leave call**. The host can admit people
from **Participants**. Chat and reactions go directly to the people connected at that moment; they are not
saved and clear when you leave. If your networks cannot connect, use **Backup room**.
