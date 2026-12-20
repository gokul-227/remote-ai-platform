import { useState, type FormEvent } from "react";
import api, { extractErrorMessage } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { Btn, Ic, Modal, Notice, Tag } from "./rap_kit";
import { goRoute, rememberReturnTo, safeHref, useApi } from "./live";
import { FriendlyEmpty } from "./FriendlyEmpty";

type Event = {
  id: string;
  title: string;
  description: string | null;
  starts_at: string;
  ends_at: string | null;
  timezone: string;
  location: string | null;
  online_url: string | null;
  capacity: number | null;
  is_cancelled: boolean;
  public_page?: boolean;
  group_id: string | null;
  organizer_id: string;
  organizer_name: string;
  going: number;
  interested: number;
  my_rsvp: "going" | "interested" | null;
  is_full: boolean;
};
type Draft = {
  title: string;
  description: string;
  starts_at: string;
  ends_at: string;
  location: string;
  online_url: string;
  capacity: string;
  group_id: string;
};
type Group = { id: string; name: string; is_private: boolean };
const localDate = (value: string) => {
  const date = new Date(value);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
};
const blank = (): Draft => ({
  title: "",
  description: "",
  starts_at: "",
  ends_at: "",
  location: "",
  online_url: "",
  capacity: "",
  group_id: "",
});
const dateLabel = (value: string) =>
  new Date(value).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
/** "Dec 29, 2026, 5:00 PM – 6:30 PM": the end shows its date only when it is another day. */
export const rangeLabel = (start: string, end: string | null) => {
  if (!end) return dateLabel(start);
  const sameDay = new Date(start).toDateString() === new Date(end).toDateString();
  return `${dateLabel(start)} – ${sameDay ? new Date(end).toLocaleTimeString(undefined, { timeStyle: "short" }) : dateLabel(end)}`;
};

export function Events({ id }: { id?: string | null } = {}) {
  const detail = useApi<Event>(id ? `/events/${encodeURIComponent(id)}` : null);
  const { user } = useAuth();
  const [when, setWhen] = useState("upcoming");
  const [query, setQuery] = useState("");
  const list = useApi<Event[]>("/events", { when, limit: 100 });
  const [groupSearch, setGroupSearch] = useState("");
  const groups = useApi<{ groups: Group[]; total?: number }>(user ? "/groups/me/joined" : null, {
    page_size: 100,
    search: groupSearch.trim() || undefined,
  });
  const [editing, setEditing] = useState<Event | null>(null);
  const [draft, setDraft] = useState<Draft>(blank);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const deviceZone = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  const signIn = () => {
    rememberReturnTo(id ? `events/${encodeURIComponent(id)}` : "events");
    goRoute("register");
  };
  const create = () => {
    if (!user) {
      signIn();
      return;
    }
    setEditing(null);
    setDraft(blank());
    setGroupSearch("");
    setError("");
    setOpen(true);
  };
  const edit = (event: Event) => {
    setEditing(event);
    setError("");
    setOpen(true);
    setDraft({
      title: event.title,
      description: event.description || "",
      starts_at: localDate(event.starts_at),
      ends_at: event.ends_at ? localDate(event.ends_at) : "",
      location: event.location || "",
      online_url: event.online_url || "",
      capacity: event.capacity?.toString() || "",
      group_id: event.group_id || "",
    });
  };
  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!draft.location.trim() && !draft.online_url.trim()) {
      setError("Add a place or an online link.");
      return;
    }
    if (draft.ends_at && new Date(draft.ends_at) <= new Date(draft.starts_at)) {
      setError("The event must end after it starts.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const data = {
        title: draft.title.trim(),
        description: draft.description.trim() || null,
        starts_at: new Date(draft.starts_at).toISOString(),
        ends_at: draft.ends_at ? new Date(draft.ends_at).toISOString() : null,
        location: draft.location.trim() || null,
        online_url: draft.online_url.trim() || null,
        capacity: draft.capacity ? Number(draft.capacity) : null,
      };
      if (editing) await api.patch(`/events/${editing.id}`, data);
      else await api.post("/events", { ...data, timezone: deviceZone, group_id: draft.group_id || null });
      setOpen(false);
      setNotice(editing ? "Event updated." : "Event created. You are on the guest list.");
      list.reload();
      if (id) detail.reload();
    } catch (e) {
      setError(extractErrorMessage(e, "Couldn't save the event."));
    } finally {
      setBusy(false);
    }
  };
  const rsvp = async (event: Event, status: "going" | "interested") => {
    if (!user) {
      signIn();
      return;
    }
    try {
      await api.put(`/events/${event.id}/rsvp`, { status: event.my_rsvp === status ? "none" : status });
      list.reload();
      if (id) detail.reload();
    } catch (e) {
      setNotice(extractErrorMessage(e, "Couldn't update your RSVP."));
    }
  };
  const cancel = async (event: Event) => {
    try {
      await api.patch(`/events/${event.id}`, { is_cancelled: !event.is_cancelled });
      if (!id) setWhen("mine");
      list.reload();
      if (id) detail.reload();
      setNotice(event.is_cancelled ? "Event restored." : "Event cancelled. Existing RSVPs are retained.");
    } catch (e) {
      setNotice(extractErrorMessage(e, "Couldn't update the event."));
    }
  };
  const related = (list.data ?? [])
    .filter(
      (e) =>
        e.id !== id &&
        (e.organizer_id === detail.data?.organizer_id || (e.group_id && e.group_id === detail.data?.group_id)),
    )
    .slice(0, 4);
  const rows = id
    ? detail.data && !detail.error
      ? [detail.data]
      : []
    : (list.data || []).filter((event) =>
        `${event.title} ${event.organizer_name} ${event.location || ""}`.toLowerCase().includes(query.toLowerCase()),
      );
  return (
    <div className="v2-page rap-community">
      {!id ? (
        <>
          <header className="rap-discovery-hero">
            <div className="rap-discovery-copy">
              <span className="rap-discovery-kicker">
                <Ic n="calendar" s={15} /> Learn and connect
              </span>
              <h1>Events</h1>
              <p>Meet your community, learn together and host your next session.</p>
              <div className="rap-discovery-stats">
                <span>
                  <b>{rows.length}</b> {when === "past" ? "past events" : "upcoming events"}
                </span>
                <span>
                  <b>{rows.reduce((n, event) => n + (event.going || 0), 0)}</b> going
                </span>
              </div>
            </div>
            <div className="rap-discovery-art" aria-hidden="true">
              <svg viewBox="0 0 220 160" role="img">
                <defs>
                  <linearGradient id="event-globe" x1="0" x2="1">
                    <stop stopColor="#00a3a3" />
                    <stop offset="1" stopColor="#31a24c" />
                  </linearGradient>
                </defs>
                <circle cx="116" cy="78" r="58" fill="url(#event-globe)" />
                <path
                  d="M61 79h110M116 21c-22 19-30 75 0 114m0-114c22 19 30 75 0 114M71 48c26 15 64 15 90 0m-90 60c26-15 64-15 90 0"
                  fill="none"
                  stroke="white"
                  strokeWidth="3"
                  opacity=".8"
                />
                <rect x="18" y="96" width="42" height="42" rx="13" fill="#f02849" />
                <path d="M18 108h42" stroke="white" strokeWidth="4" />
                <circle cx="39" cy="122" r="8" fill="white" />
                <circle cx="178" cy="28" r="12" fill="#f7b928" />
                <circle cx="186" cy="130" r="8" fill="#8b5cf6" />
              </svg>
            </div>
            <Btn icon="plus" onClick={create}>
              {user ? "Create event" : "Sign up to host"}
            </Btn>
          </header>

          <div className="rap-panel mb-4 flex flex-wrap items-center gap-3 p-4">
            <div className="flex flex-1 flex-wrap gap-2" role="group" aria-label="Event views">
              {[["upcoming", "Upcoming"], ["past", "Past"], ...(user ? [["mine", "My events"]] : [])].map(
                ([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    aria-pressed={when === value}
                    onClick={() => setWhen(value)}
                    className="rap-community-tab"
                  >
                    {label}
                  </button>
                ),
              )}
            </div>
            <input
              aria-label="Search events"
              placeholder="Search events"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              className="min-w-0 rounded-full border border-slate-200 bg-slate-50 px-4 py-2 text-sm"
            />
          </div>
          <section className="rap-discovery-tools" aria-label="Event highlights">
            <div className="rap-discovery-widget">
              <span className="rap-widget-icon" data-tone="blue">
                <Ic n="calendar" s={18} />
              </span>
              <div>
                <b>{rows.length ? rows[0].title : "Make a plan together"}</b>
                <small>
                  {rows.length
                    ? `${dateLabel(rows[0].starts_at)} · ${rows[0].location || "Online event"}`
                    : "Create an event for your group or community."}
                </small>
              </div>
              {rows[0] && <a href={`#events/${rows[0].id}`}>View</a>}
            </div>
            <div className="rap-discovery-widget">
              <span className="rap-widget-icon" data-tone="green">
                <Ic n="users" s={18} />
              </span>
              <div>
                <b>{rows.reduce((n, event) => n + (event.going || 0), 0)} going</b>
                <small>People who said yes to these events.</small>
              </div>
            </div>
            <div className="rap-discovery-widget">
              <span className="rap-widget-icon" data-tone="purple">
                <Ic n="video" s={18} />
              </span>
              <div>
                <b>{rows.filter((event) => !event.location && event.online_url).length} online sessions</b>
                <small>Join from wherever you work.</small>
              </div>
            </div>
          </section>
          {!!list.error && (
            <div role="alert" className="rap-panel p-5">
              Couldn&apos;t load events.{" "}
              <button className="font-semibold text-link" onClick={list.reload}>
                Retry
              </button>
            </div>
          )}
          {list.loading && !list.data && (
            <p role="status" className="rap-panel p-6">
              Loading events…
            </p>
          )}
          {!list.loading && !list.error && !rows.length && (
            <FriendlyEmpty
              tone="green"
              icon="calendar"
              title={
                query
                  ? "No matching events"
                  : when === "mine"
                    ? "Your next event starts here"
                    : "Bring your community together"
              }
              body={
                query
                  ? "Try another title, host or location."
                  : "Host a meetup or an online session. Community events will appear here."
              }
              action={<Btn onClick={create}>{user ? "Create an event" : "Join the community"}</Btn>}
            />
          )}
        </>
      ) : (
        <>
          <a className="text-link font-semibold inline-flex items-center min-h-11" href="#events">
            ← All events
          </a>
          {detail.loading && !detail.data && (
            <p className="rap-panel p-4" role="status">
              Loading event…
            </p>
          )}
          {!!detail.error && (
            <div role="alert" className="rap-panel p-4">
              This event could not be loaded. <Btn onClick={detail.reload}>Retry</Btn>
            </div>
          )}
        </>
      )}
      {notice && <Notice text={notice} onDismiss={() => setNotice("")} />}
      <div className={id ? "rap-community-columns rap-event-detail" : "rap-event-grid"}>
        {rows.map((event) => {
          const date = new Date(event.starts_at);
          const owner = user?.id === event.organizer_id;
          const href = safeHref(event.online_url);
          return (
            <article
              key={event.id}
              className={`rap-panel rap-event-card${event.is_cancelled ? " rap-event-cancelled" : ""}`}
            >
              <div
                className="rap-event-cover"
                data-tone={[...String(event.id)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 3) % 4}
                aria-hidden="true"
              >
                <Ic n="calendar" s={id ? 64 : 44} />
              </div>
              <div className="flex gap-4 border-b border-slate-200 p-5">
                <div aria-hidden="true" className="rap-event-date">
                  <span className="text-xs font-bold uppercase">
                    {date.toLocaleString(undefined, { month: "short" })}
                  </span>
                  <b className="text-2xl">{date.getDate()}</b>
                </div>
                <div className="min-w-0">
                  <div className="mb-1 flex flex-wrap gap-2">
                    {event.is_cancelled && <Tag v="red">Cancelled</Tag>}
                    {event.is_full && !event.is_cancelled && <Tag v="gray">Full</Tag>}
                    {event.group_id && <Tag v="gray">Community event</Tag>}
                  </div>
                  {id ? (
                    <h1>{event.title}</h1>
                  ) : (
                    <h2 className="text-lg font-bold">
                      <a className="hover:underline" href={`#events/${event.id}`}>
                        {event.title}
                      </a>
                    </h2>
                  )}
                  <p className="mt-1 text-sm text-slate-500">Hosted by {event.organizer_name}</p>
                </div>
              </div>
              <div className="rap-event-body">
                <p className="rap-event-meta font-semibold">
                  <Ic n="clock" s={16} />
                  <span>{rangeLabel(event.starts_at, event.ends_at)}</span>
                </p>
                <p className="rap-event-meta text-slate-500">
                  <Ic n={event.location ? "pin" : "video"} s={16} />
                  <span>{event.location || "Online event"}</span>
                </p>
                {id && event.public_page && (
                  <a className="text-link" href={"/events/" + event.id}>
                    View public page and share
                  </a>
                )}
                {id && <h2>About this event</h2>}
                {(event.description || id) && (
                  <p className="rap-event-desc">{event.description || "No description yet."}</p>
                )}
                {id && <h2>Attendees</h2>}
                <p className="rap-event-meta text-xs text-slate-500">
                  <Ic n="users" s={14} />
                  {event.going} going · {event.interested} interested
                  {event.capacity ? ` · ${event.capacity} places` : ""}
                </p>
                {href && !event.is_cancelled && (
                  <a
                    href={href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-block text-sm font-semibold text-link"
                  >
                    Open event link ↗
                  </a>
                )}
              </div>
              <footer className="rap-event-foot">
                <Btn
                  sm
                  v={event.my_rsvp === "going" ? "primary" : "outline"}
                  disabled={event.is_cancelled || (event.is_full && event.my_rsvp !== "going")}
                  onClick={() => rsvp(event, "going")}
                >
                  {event.my_rsvp === "going" ? "Going ✓" : "Going"}
                </Btn>
                <Btn
                  sm
                  v={event.my_rsvp === "interested" ? "soft" : "gray"}
                  disabled={event.is_cancelled}
                  onClick={() => rsvp(event, "interested")}
                >
                  {event.my_rsvp === "interested" ? "Interested ✓" : "Interested"}
                </Btn>
                {owner && (
                  <>
                    <Btn sm v="ghost" onClick={() => edit(event)}>
                      Edit event
                    </Btn>
                    <Btn sm v="ghost" onClick={() => cancel(event)}>
                      {event.is_cancelled ? "Restore event" : "Cancel event"}
                    </Btn>
                  </>
                )}
              </footer>
            </article>
          );
        })}
        {id && detail.data && !detail.error && (
          <aside className="rap-panel p-4">
            <h2>Related events</h2>
            {list.error ? (
              <div role="alert">
                Couldn’t load related events. <Btn onClick={list.reload}>Retry</Btn>
              </div>
            ) : list.loading && !list.data ? (
              <p role="status">Loading events…</p>
            ) : related.length ? (
              related.map((event) => (
                <a className="block py-3 hover:underline" key={event.id} href={`#events/${event.id}`}>
                  <b>{event.title}</b>
                  <span className="block text-sm text-slate-500">
                    {dateLabel(event.starts_at)} · {event.organizer_name}
                  </span>
                </a>
              ))
            ) : (
              <p>No related events in the upcoming list.</p>
            )}
          </aside>
        )}
      </div>
      <Modal open={open} title={editing ? "Edit event" : "Create event"} onClose={() => !busy && setOpen(false)}>
        <form onSubmit={save} className="space-y-4">
          {error && (
            <p role="alert" className="text-sm text-red-700">
              {error}
            </p>
          )}
          <label className="v2-field">
            Event title
            <input
              required
              minLength={3}
              maxLength={200}
              value={draft.title}
              onChange={(e) => setDraft({ ...draft, title: e.target.value })}
            />
          </label>
          <label className="v2-field">
            Description
            <textarea
              maxLength={10000}
              rows={3}
              value={draft.description}
              onChange={(e) => setDraft({ ...draft, description: e.target.value })}
            />
          </label>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="v2-field">
              Starts
              <input
                required
                type="datetime-local"
                value={draft.starts_at}
                onChange={(e) => setDraft({ ...draft, starts_at: e.target.value })}
              />
            </label>
            <label className="v2-field">
              Ends (optional)
              <input
                type="datetime-local"
                value={draft.ends_at}
                onChange={(e) => setDraft({ ...draft, ends_at: e.target.value })}
              />
            </label>
          </div>
          <p className="text-xs text-slate-500">Times are shown in your device timezone: {deviceZone}.</p>
          <label className="v2-field">
            Place
            <input
              maxLength={300}
              placeholder="City or venue"
              value={draft.location}
              onChange={(e) => setDraft({ ...draft, location: e.target.value })}
            />
          </label>
          <label className="v2-field">
            Online link
            <input
              type="url"
              placeholder="https://"
              value={draft.online_url}
              onChange={(e) => setDraft({ ...draft, online_url: e.target.value })}
            />
          </label>
          <label className="v2-field">
            Capacity (optional)
            <input
              type="number"
              min={1}
              max={100000}
              value={draft.capacity}
              onChange={(e) => setDraft({ ...draft, capacity: e.target.value })}
            />
          </label>
          {!editing && user && (groupSearch || (groups.data?.total ?? 0) > 100) && (
            <label className="v2-field">
              Find a community
              <input
                value={groupSearch}
                onChange={(e) => {
                  setGroupSearch(e.target.value);
                  setDraft({ ...draft, group_id: "" });
                }}
              />
            </label>
          )}
          {!editing &&
            user &&
            (groups.error ? (
              <div role="alert">
                Couldn’t load your groups.{" "}
                <button type="button" className="text-link" onClick={groups.reload}>
                  Retry
                </button>
              </div>
            ) : groups.loading ? (
              <p role="status">Loading groups…</p>
            ) : !groups.data?.groups?.length ? (
              <p>
                {groupSearch
                  ? "No matching communities. Try a different name."
                  : "You haven’t joined any groups. This event will be public."}
              </p>
            ) : null)}
          {!editing && !!groups.data?.groups?.length && (
            <label className="v2-field">
              Community
              <select value={draft.group_id} onChange={(e) => setDraft({ ...draft, group_id: e.target.value })}>
                <option value="">Public event</option>
                {groups.data.groups.map((group) => (
                  <option key={group.id} value={group.id}>
                    {group.name}
                    {group.is_private ? " (members only)" : ""}
                  </option>
                ))}
              </select>
            </label>
          )}
          <button
            type="submit"
            disabled={busy || (!editing && !!groupSearch && !draft.group_id)}
            className="w-full rounded-md bg-brand px-5 py-3 font-semibold text-white disabled:opacity-50"
          >
            {busy ? "Saving…" : editing ? "Save event" : "Create event"}
          </button>
        </form>
      </Modal>
    </div>
  );
}
