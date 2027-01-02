"use client";
// Host an event: what, when, where, who can come. One page, and the result opens at once.
import { useState, type FormEvent } from "react";
import api, { extractErrorMessage } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { Btn, Ic } from "../rap_kit";
import { EmptyState, ErrorState, LoadingState } from "../States";
import { goRoute, rememberReturnTo, useApi } from "../live";
import type { CommunityEvent } from "./Events";

type Draft = {
  title: string;
  description: string;
  starts_at: string;
  ends_at: string;
  place: "online" | "person" | "both";
  location: string;
  online_url: string;
  capacity: string;
  group_id: string;
};
type Group = { id: string; name: string; is_private: boolean };
const local = (d: Date) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
const LENGTHS = [
  [30, "30 min"],
  [60, "1 hour"],
  [90, "1½ hours"],
  [120, "2 hours"],
] as const;
const PLACES = [
  ["online", "video", "Online"],
  ["person", "pin", "In person"],
  ["both", "globe", "Both"],
] as const;
const groupFromAddress = () =>
  typeof window === "undefined" ? "" : (window.location.hash.match(/[?&]group=([a-f0-9-]{36})/i)?.[1] ?? "");

export function EventForm({ id }: { id?: string }) {
  const { user } = useAuth();
  const q = useApi<CommunityEvent>(id ? `/events/${encodeURIComponent(id)}` : null);
  if (!user)
    return (
      <EmptyState
        icon="calendar"
        title="Sign in to host an event"
        action={
          <Btn
            onClick={() => {
              rememberReturnTo("events/new");
              goRoute("login");
            }}
          >
            Sign in
          </Btn>
        }
      />
    );
  if (id && q.error) return <ErrorState title="We couldn’t load this event" onRetry={q.reload} />;
  if (id && !q.data) return <LoadingState text="Loading event…" />;
  if (q.data && q.data.organizer_id !== user.id)
    return (
      <EmptyState
        icon="calendar"
        title="Only the host can change this"
        action={<Btn onClick={() => goRoute(`events/${id}`)}>See the event</Btn>}
      />
    );
  return <Form key={q.data?.id ?? "new"} old={q.data ?? undefined} />;
}

function Form({ old }: { old?: CommunityEvent }) {
  const [d, setD] = useState<Draft>(() => ({
    title: old?.title ?? "",
    description: old?.description ?? "",
    starts_at: old ? local(new Date(old.starts_at)) : "",
    ends_at: old?.ends_at ? local(new Date(old.ends_at)) : "",
    place: old?.location && old.online_url ? "both" : old?.location ? "person" : "online",
    location: old?.location ?? "",
    online_url: old?.online_url ?? "",
    capacity: old?.capacity?.toString() ?? "",
    group_id: groupFromAddress(),
  }));
  const set = (part: Partial<Draft>) => setD((now) => ({ ...now, ...part }));
  const [find, setFind] = useState("");
  const groups = useApi<{ groups: Group[]; total?: number }>(old ? null : "/groups/me/joined", {
    page_size: 100,
    search: find.trim() || undefined,
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  const back = old ? `events/${old.id}` : "events";
  const minutes = d.starts_at && d.ends_at ? (+new Date(d.ends_at) - +new Date(d.starts_at)) / 60000 : 0;
  const person = d.place !== "online";
  const online = d.place !== "person";
  const save = async (e: FormEvent) => {
    e.preventDefault();
    const location = person ? d.location.trim() : "";
    const url = online ? d.online_url.trim() : "";
    if (d.title.trim().length < 3) return setError("Give your event a name.");
    if (!d.starts_at) return setError("Choose when it starts.");
    if (!old && new Date(d.starts_at) < new Date()) return setError("That time has passed. Choose a later one.");
    if (d.ends_at && new Date(d.ends_at) <= new Date(d.starts_at))
      return setError("The event must end after it starts.");
    if (person && !location) return setError("Add the place.");
    // A new online event without an own link gets a video room from the platform.
    const room = !old && online && !url && !location;
    if (!location && !url && !room) return setError("Add the link people use to join.");
    setBusy(true);
    setError("");
    const data = {
      title: d.title.trim(),
      description: d.description.trim() || null,
      starts_at: new Date(d.starts_at).toISOString(),
      ends_at: d.ends_at ? new Date(d.ends_at).toISOString() : null,
      location: location || null,
      online_url: url || null,
      capacity: d.capacity ? Number(d.capacity) : null,
    };
    try {
      const r = old
        ? await api.patch<{ id: string }>(`/events/${old.id}`, data)
        : await api.post<{ id: string }>("/events", {
            ...data,
            timezone: zone,
            group_id: d.group_id || null,
            video_room: room,
          });
      goRoute(`events/${r.data.id}`);
    } catch (err) {
      setError(extractErrorMessage(err, "Couldn’t save the event. Please try again."));
      setBusy(false);
    }
  };
  return (
    <div className="rap-gig rap-ac rap-cm rap-cm-form">
      <a className="rap-ct-back" href={`#${back}`}>
        <Ic n="back" s={20} /> {old ? "Back to the event" : "All events"}
      </a>
      <h1>{old ? "Edit event" : "Host an event"}</h1>
      <form onSubmit={(e) => void save(e)} noValidate>
        <fieldset className="rap-ac-card">
          <legend>What is it?</legend>
          <label>
            Event title
            <input
              autoFocus={!old}
              maxLength={200}
              placeholder="Remote Python meetup"
              value={d.title}
              onChange={(e) => set({ title: e.target.value })}
            />
          </label>
          <label>
            What will people do there? (optional)
            <textarea
              rows={3}
              maxLength={10000}
              value={d.description}
              onChange={(e) => set({ description: e.target.value })}
            />
          </label>
        </fieldset>
        <fieldset className="rap-ac-card">
          <legend>When?</legend>
          <div className="rap-cm-two">
            <label>
              Starts
              <input
                type="datetime-local"
                value={d.starts_at}
                onChange={(e) => {
                  const at = e.target.value;
                  // The length stays as chosen when the start moves.
                  const keep = at && minutes > 0 ? local(new Date(+new Date(at) + minutes * 60000)) : d.ends_at;
                  set({ starts_at: at, ends_at: keep });
                }}
              />
            </label>
            <label>
              Ends (optional)
              <input
                type="datetime-local"
                value={d.ends_at}
                min={d.starts_at}
                onChange={(e) => set({ ends_at: e.target.value })}
              />
            </label>
          </div>
          <div className="rap-cm-chips" role="group" aria-label="How long">
            {LENGTHS.map(([m, name]) => (
              <button
                key={m}
                type="button"
                disabled={!d.starts_at}
                aria-pressed={minutes === m}
                onClick={() => set({ ends_at: local(new Date(+new Date(d.starts_at) + m * 60000)) })}
              >
                {name}
              </button>
            ))}
          </div>
          <small>Your time zone: {zone.replace(/_/g, " ")}. Everyone sees their own.</small>
        </fieldset>
        <fieldset className="rap-ac-card">
          <legend>Where?</legend>
          <div className="rap-cm-places" role="group" aria-label="Kind of place">
            {PLACES.map(([k, icon, name], i) => (
              <button
                key={k}
                type="button"
                data-tone={i}
                aria-pressed={d.place === k}
                onClick={() => set({ place: k })}
              >
                <Ic n={icon} s={30} />
                {name}
              </button>
            ))}
          </div>
          {person && (
            <label>
              Place
              <input
                maxLength={300}
                placeholder="City and venue"
                value={d.location}
                onChange={(e) => set({ location: e.target.value })}
              />
            </label>
          )}
          {online && (
            <label>
              {old ? "Online link" : "Your own link (optional)"}
              <input
                type="url"
                maxLength={1000}
                placeholder={old ? "https://" : "Leave empty: we make a video room"}
                value={d.online_url}
                onChange={(e) => set({ online_url: e.target.value })}
              />
            </label>
          )}
        </fieldset>
        <fieldset className="rap-ac-card">
          <legend>Who can come?</legend>
          {!old && (find || (groups.data?.total ?? 0) > 100) && (
            <label>
              Find a community
              <input
                type="search"
                value={find}
                onChange={(e) => {
                  setFind(e.target.value);
                  set({ group_id: "" });
                }}
              />
            </label>
          )}
          {!old && !!groups.error && (
            <p role="alert">
              We couldn’t load your groups.{" "}
              <button type="button" className="underline" onClick={groups.reload}>
                Try again
              </button>
            </p>
          )}
          {!old && !!groups.data?.groups?.length && (
            <label>
              For
              <select aria-label="For" value={d.group_id} onChange={(e) => set({ group_id: e.target.value })}>
                <option value="">Everyone</option>
                {groups.data.groups.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name}
                    {g.is_private ? " (members only)" : ""}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label>
            Places (leave empty for no limit)
            <input
              type="number"
              inputMode="numeric"
              min={1}
              max={100000}
              value={d.capacity}
              onChange={(e) => set({ capacity: e.target.value })}
            />
          </label>
        </fieldset>
        {error && (
          <p role="alert" className="rap-gig-error">
            {error}
          </p>
        )}
        <div className="rap-gig-acts">
          <Btn disabled={busy || (!old && !!find && !d.group_id)}>
            {busy ? "Saving…" : old ? "Save changes" : "Create event"}
          </Btn>
          <Btn type="button" v="gray" onClick={() => goRoute(back)}>
            {old ? "Discard changes" : "Not now"}
          </Btn>
        </div>
      </form>
    </div>
  );
}
