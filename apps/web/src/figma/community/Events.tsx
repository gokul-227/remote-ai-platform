"use client";
// Events: find one, say you are coming, put it in your calendar, bring someone; or host your own.
import { useState } from "react";
import api, { extractErrorMessage } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { Photo, photoFor } from "@/components/Photo";
import { ShareButtons } from "../ShareButtons";
import { Av, Btn, Ic, Notice } from "../rap_kit";
import { EmptyState, ErrorState, LoadingState } from "../States";
import { displayName, goRoute, rememberReturnTo, safeHref, statusOf, useApi } from "../live";
import { countdown, saveToCalendar } from "./calendar";
import { EventForm } from "./EventForm";
import { CommunityHead, InviteButton, Pills, Sure, toneOf } from "./parts";

export type CommunityEvent = {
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

const dateLabel = (value: string) =>
  new Date(value).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
/** "Dec 29, 2026, 5:00 PM – 6:30 PM": the end shows its date only when it is another day. */
export const rangeLabel = (start: string, end: string | null) => {
  if (!end) return dateLabel(start);
  const sameDay = new Date(start).toDateString() === new Date(end).toDateString();
  return `${dateLabel(start)} – ${sameDay ? new Date(end).toLocaleTimeString(undefined, { timeStyle: "short" }) : dateLabel(end)}`;
};
const over = (e: CommunityEvent) => countdown(e) === "Finished";
const signUp = (route: string) => {
  rememberReturnTo(route);
  goRoute("register");
};

export function DateBadge({ at }: { at: string }) {
  const d = new Date(at);
  return (
    <span className="rap-cm-date" aria-hidden="true">
      <small>{d.toLocaleString(undefined, { month: "short" })}</small>
      <b>{d.getDate()}</b>
    </span>
  );
}

/** Saying yes or maybe, from a card or the event's own page. A second tap takes the answer back. */
function useAnswer(onDone: () => void, onNotice: (t: string) => void) {
  const { user } = useAuth();
  const [busy, setBusy] = useState("");
  const answer = async (e: CommunityEvent, status: "going" | "interested") => {
    if (!user) return signUp(`events/${encodeURIComponent(e.id)}`);
    setBusy(e.id);
    try {
      await api.put(`/events/${e.id}/rsvp`, { status: e.my_rsvp === status ? "none" : status });
      onDone();
    } catch (err) {
      onNotice(extractErrorMessage(err, "Couldn’t save your answer. Please try again."));
    } finally {
      setBusy("");
    }
  };
  return { busy, answer };
}

function Answer({
  event: e,
  busy,
  onAnswer,
}: {
  event: CommunityEvent;
  busy: boolean;
  onAnswer: (s: "going" | "interested") => void;
}) {
  if (e.is_cancelled) return <b className="rap-cm-off">Cancelled</b>;
  if (over(e)) return <span className="rap-cm-over">{e.my_rsvp === "going" ? "You were there" : "Finished"}</span>;
  const going = e.my_rsvp === "going";
  const maybe = e.my_rsvp === "interested";
  return (
    <div className="rap-cm-answer" role="group" aria-label={`Your answer to ${e.title}`}>
      <button
        type="button"
        data-yes=""
        aria-pressed={going}
        disabled={busy || (e.is_full && !going)}
        onClick={() => onAnswer("going")}
      >
        {going && <Ic n="check" s={18} />}
        {going ? "You’re going" : e.is_full ? "Full" : "I’m going"}
      </button>
      <button type="button" aria-pressed={maybe} disabled={busy} onClick={() => onAnswer("interested")}>
        {maybe && <Ic n="check" s={18} />}
        Maybe
      </button>
    </div>
  );
}

export function EventCard({
  event: e,
  big,
  busy,
  onAnswer,
}: {
  event: CommunityEvent;
  big?: boolean;
  busy: boolean;
  onAnswer: (s: "going" | "interested") => void;
}) {
  return (
    <li
      className="rap-cm-card"
      data-tone={toneOf(e.id)}
      data-big={big ? "" : undefined}
      data-off={e.is_cancelled ? "" : undefined}
    >
      <div className="rap-cm-pic">
        <Photo name={photoFor(e.title, e.id)} sizes={big ? "1180px" : undefined} />
        <DateBadge at={e.starts_at} />
        <em>{e.is_cancelled ? "Cancelled" : countdown(e)}</em>
      </div>
      <div className="rap-cm-body">
        <h2>
          <a href={`#events/${e.id}`}>{e.title}</a>
        </h2>
        <p>
          <Ic n="clock" s={18} /> {rangeLabel(e.starts_at, e.ends_at)}
        </p>
        <p>
          <Ic n={e.location ? "pin" : "video"} s={18} /> {e.location || "Online"}
        </p>
        <p>
          <Ic n="users" s={18} /> {e.going} going
        </p>
        <Answer event={e} busy={busy} onAnswer={onAnswer} />
      </div>
    </li>
  );
}

export function Events({ id }: { id?: string | null } = {}) {
  if (id === "new") return <EventForm />;
  const edit = id?.match(/^(.+)\/edit$/)?.[1];
  if (edit) return <EventForm id={edit} />;
  return id ? <EventPage key={id} id={id} /> : <EventList />;
}

function EventList() {
  const { user } = useAuth();
  const [when, setWhen] = useState("upcoming");
  const [query, setQuery] = useState("");
  const [notice, setNotice] = useState("");
  const list = useApi<CommunityEvent[]>("/events", { when, limit: 100 });
  const { busy, answer } = useAnswer(list.reload, setNotice);
  const q = query.trim().toLowerCase();
  const rows = (list.data ?? []).filter((e) =>
    `${e.title} ${e.organizer_name} ${e.location || "online"}`.toLowerCase().includes(q),
  );
  const host = () => (user ? goRoute("events/new") : signUp("events"));
  return (
    <div className="rap-gig rap-ac rap-cm">
      <CommunityHead
        tone="pink"
        title="Events"
        sub="Meet, learn, or host your own."
        art="events"
        search={{ label: "Search events", value: query, onChange: setQuery }}
        action={
          <Btn icon="plus" onClick={host}>
            {user ? "Create event" : "Sign up to host"}
          </Btn>
        }
      />
      <Pills
        label="Which events"
        items={[["upcoming", "Coming up"], ["past", "Past"], ...(user ? [["mine", "Mine"] as const] : [])]}
        value={when}
        onPick={setWhen}
      />
      {!!list.error && <ErrorState title="We couldn’t load events" onRetry={list.reload} />}
      {list.loading && !list.data && <LoadingState text="Loading events…" />}
      {list.data && !list.error && !rows.length && (
        <EmptyState
          icon="calendar"
          title={q ? "No event matches" : when === "mine" ? "Nothing in your diary yet" : "No events yet"}
          text={
            q
              ? "Try another word."
              : when === "mine"
                ? "Say yes to one, or host your own."
                : "Be the first to bring people together."
          }
          action={q ? <Btn onClick={() => setQuery("")}>Show all events</Btn> : <Btn onClick={host}>Host an event</Btn>}
          secondary={
            when === "mine" && !q ? (
              <Btn v="gray" onClick={() => setWhen("upcoming")}>
                See what’s on
              </Btn>
            ) : undefined
          }
        />
      )}
      {!!rows.length && (
        <ul className="rap-cm-grid">
          {rows.map((e, i) => (
            <EventCard
              key={e.id}
              event={e}
              big={i === 0 && when === "upcoming" && !q}
              busy={busy === e.id}
              onAnswer={(s) => void answer(e, s)}
            />
          ))}
        </ul>
      )}
      <Notice text={notice} onDismiss={() => setNotice("")} />
    </div>
  );
}

function EventPage({ id }: { id: string }) {
  const { user } = useAuth();
  const q = useApi<CommunityEvent>(`/events/${encodeURIComponent(id)}`);
  const e = q.error ? undefined : q.data;
  const guests = useApi<{ id: string; full_name: string; avatar_url?: string | null }[]>(
    user && e ? `/events/${encodeURIComponent(id)}/guests` : null,
  );
  const more = useApi<CommunityEvent[]>("/events", { when: "upcoming", limit: 100 });
  const [notice, setNotice] = useState("");
  const [sure, setSure] = useState(false);
  const [saving, setSaving] = useState(false);
  const { busy, answer } = useAnswer(() => {
    q.reload();
    guests.reload();
  }, setNotice);
  const back = (
    <a className="rap-ct-back" href="#events">
      <Ic n="back" s={20} /> All events
    </a>
  );
  if (!e)
    return (
      <div className="rap-gig rap-ac rap-cm">
        {back}
        {!q.error ? (
          <LoadingState text="Loading event…" />
        ) : statusOf(q.error) === 404 ? (
          <EmptyState
            icon="calendar"
            title="This event isn’t available"
            text="It was removed, or it belongs to a private group."
            action={<Btn onClick={() => goRoute("events")}>See all events</Btn>}
          />
        ) : (
          <ErrorState title="We couldn’t load this event" onRetry={q.reload} />
        )}
      </div>
    );
  const mine = user?.id === e.organizer_id;
  const href = safeHref(e.online_url);
  const open = !e.is_cancelled && !over(e);
  const related = (more.data ?? [])
    .filter((x) => x.id !== e.id && (x.organizer_id === e.organizer_id || (x.group_id && x.group_id === e.group_id)))
    .slice(0, 3);
  const cancel = async (next: boolean) => {
    setSaving(true);
    try {
      await api.patch(`/events/${e.id}`, { is_cancelled: next });
      setSure(false);
      q.reload();
      setNotice(next ? "Event cancelled. We told your guests." : "The event is back on. We told your guests.");
    } catch (err) {
      setNotice(extractErrorMessage(err, "Couldn’t update the event. Please try again."));
    } finally {
      setSaving(false);
    }
  };
  const link = typeof window === "undefined" ? "" : `${window.location.origin}/#events/${e.id}`;
  return (
    <div className="rap-gig rap-ac rap-cm">
      {back}
      <header className="rap-cm-hero" data-tone={toneOf(e.id)}>
        <Photo name={photoFor(e.title, e.id)} sizes="1180px" />
        <div>
          <em>{e.is_cancelled ? "Cancelled" : countdown(e)}</em>
          <h1>{e.title}</h1>
          <p>Hosted by {mine ? "you" : e.organizer_name}</p>
        </div>
      </header>

      <div className="rap-cm-facts">
        <div>
          <DateBadge at={e.starts_at} />
          <span>
            <b>{new Date(e.starts_at).toLocaleDateString(undefined, { weekday: "long" })}</b>
            {rangeLabel(e.starts_at, e.ends_at)}
          </span>
        </div>
        <div>
          <span className="rap-ac-ic" data-tone={2} aria-hidden="true">
            <Ic n={e.location ? "pin" : "video"} s={26} />
          </span>
          <span>
            <b>{e.location || "Online"}</b>
            {href && open ? (
              <a href={href} target="_blank" rel="noopener noreferrer">
                Open event link
              </a>
            ) : e.location ? (
              "In person"
            ) : (
              "The host adds the link"
            )}
          </span>
        </div>
      </div>

      {open && (
        <section className="rap-cm-ask" aria-labelledby="ev-ask" data-yes={e.my_rsvp === "going" ? "" : undefined}>
          <h2 id="ev-ask">
            {e.my_rsvp === "going" ? "See you there" : e.my_rsvp ? "Decide any time" : "Are you coming?"}
          </h2>
          <Answer event={e} busy={busy === e.id} onAnswer={(s) => void answer(e, s)} />
          {e.my_rsvp && (
            <div className="rap-gig-acts">
              <Btn v="gray" icon="calendar" onClick={() => saveToCalendar(e)}>
                Add to calendar
              </Btn>
              <InviteButton
                text={`Join me at “${e.title}”, ${rangeLabel(e.starts_at, e.ends_at)}: ${link}`}
                onNotice={setNotice}
              />
            </div>
          )}
        </section>
      )}

      <section aria-labelledby="ev-who">
        <h2 id="ev-who">Who’s coming</h2>
        <p className="rap-cm-count">
          {e.going} going · {e.interested} maybe
          {e.capacity ? ` · ${Math.max(0, e.capacity - e.going)} of ${e.capacity} places left` : ""}
        </p>
        {!!guests.data?.length && (
          <ul className="rap-cm-faces">
            {guests.data.map((g) => (
              <li key={g.id}>
                <a href={g.id === user?.id ? "#profile" : `#member/${g.id}`}>
                  <Av name={displayName(g)} src={g.avatar_url} s={64} />
                  <b>{g.id === user?.id ? "You" : displayName(g)}</b>
                </a>
              </li>
            ))}
          </ul>
        )}
        {!user && (
          <Btn v="gray" onClick={() => signUp(`events/${encodeURIComponent(e.id)}`)}>
            Join free to see who’s going
          </Btn>
        )}
      </section>

      {e.description && (
        <section aria-labelledby="ev-about">
          <h2 id="ev-about">About</h2>
          <p className="rap-ac-card rap-cm-text">{e.description}</p>
        </section>
      )}

      {mine && !over(e) && (
        <section aria-labelledby="ev-host">
          <h2 id="ev-host">You’re the host</h2>
          <div className="rap-gig-acts">
            {!e.is_cancelled && (
              <Btn v="gray" icon="edit" onClick={() => goRoute(`events/${e.id}/edit`)}>
                Edit event
              </Btn>
            )}
            {e.is_cancelled ? (
              <Btn disabled={saving} onClick={() => void cancel(false)}>
                Restore event
              </Btn>
            ) : (
              <Btn v="gray" icon="x" onClick={() => setSure(true)}>
                Cancel event
              </Btn>
            )}
          </div>
        </section>
      )}

      {e.public_page && typeof window !== "undefined" && (
        <section aria-labelledby="ev-share" className="rap-cm-share">
          <h2 id="ev-share">Tell others</h2>
          <ShareButtons url={`${window.location.origin}/events/${e.id}`} title={e.title} label="Share this event" />
        </section>
      )}

      {!!related.length && (
        <section aria-labelledby="ev-more">
          <h2 id="ev-more">More like this</h2>
          <ul className="rap-cm-links">
            {related.map((x) => (
              <li key={x.id}>
                <a href={`#events/${x.id}`}>
                  <DateBadge at={x.starts_at} />
                  <span>
                    <b>{x.title}</b>
                    {x.location || "Online"}
                  </span>
                </a>
              </li>
            ))}
          </ul>
        </section>
      )}
      {sure && (
        <Sure
          title="Cancel this event?"
          text="Everyone who answered gets a notice. You can restore the event later."
          yes="Cancel event"
          no="Keep it"
          busy={saving}
          onYes={() => void cancel(true)}
          onClose={() => setSure(false)}
        />
      )}
      <Notice text={notice} onDismiss={() => setNotice("")} />
    </div>
  );
}
