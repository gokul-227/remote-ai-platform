/**
 * Groups and events for a visitor: what communities offer, the public groups and upcoming
 * events that already have public pages, and one way in. Real content before any sign-in.
 */
import { PageHero } from "@/components/PageHero";
import { Art, catFor } from "@/components/Art";
import { Btn, Ic } from "./rap_kit";
import { goRoute, useApi } from "./live";

type Community = {
  groups: { id: string; name: string; category: string; description?: string | null; member_count: number }[];
  events: { id: string; title: string; starts_at: string; ends_at?: string | null }[];
};

const OFFERS = [
  { icon: "users", cat: "rose", title: "Meet your people", text: "Join groups by skill, role or interest and talk with professionals doing the same work." },
  { icon: "calendar", cat: "violet", title: "Go to events", text: "Online meetups, talks and office hours, with a reminder in your calendar." },
  { icon: "briefcase", cat: "blue", title: "Hear about work first", text: "Members share roles, freelance work and advice inside their groups." },
] as const;

const when = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? ""
    : new Intl.DateTimeFormat("en-US", { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }).format(d);
};
const label = (c: string) => (c && c !== "general" ? c.replace(/[-_]+/g, " ").replace(/^./, (x) => x.toUpperCase()) : "Community");

export function GuestCommunity({ focus = "groups" }: { focus?: "groups" | "events" }) {
  const q = useApi<Community>("/public/community", { limit: 12 });
  const groups = q.data?.groups ?? [];
  const events = q.data?.events ?? [];
  const join = (
    <>
      <Btn onClick={() => goRoute("register")}>Create free account</Btn>
      <Btn v="gray" onClick={() => goRoute("login")}>Log in</Btn>
    </>
  );
  const groupList = (
    <section aria-labelledby="guest-groups" className="rap-guest-block">
      <h2 id="guest-groups">Public groups</h2>
      {q.loading ? (
        <ul className="rap-guest-grid" aria-label="Loading groups">
          {[0, 1, 2].map((i) => <li key={i} className="rap-guest-card rap-skeleton-card" aria-hidden="true" />)}
        </ul>
      ) : groups.length ? (
        <ul className="rap-guest-grid">
          {groups.map((g) => (
            <li key={g.id}>
              <a className="rap-guest-card rap-lift" href={`/groups/${g.id}`} data-cat={catFor(g.name)}>
                <span className="rap-initials" style={{ width: 44, height: 44, fontSize: 18 }} aria-hidden="true">
                  {g.name.trim().slice(0, 1).toUpperCase()}
                </span>
                <span className="min-w-0">
                  <b>{g.name}</b>
                  <small>
                    {label(g.category)} · {g.member_count.toLocaleString("en-US")} {g.member_count === 1 ? "member" : "members"}
                  </small>
                  {g.description ? <span className="rap-guest-desc">{g.description}</span> : null}
                </span>
              </a>
            </li>
          ))}
        </ul>
      ) : (
        <div className="rap-guest-empty">
          <Art name="groups" className="rap-guest-empty-art" />
          <p>No public groups yet. Members can start one in a minute after joining.</p>
        </div>
      )}
    </section>
  );
  const eventList = (
    <section aria-labelledby="guest-events" className="rap-guest-block">
      <h2 id="guest-events">Upcoming events</h2>
      {q.loading ? (
        <ul className="rap-guest-list" aria-label="Loading events">
          {[0, 1].map((i) => <li key={i} className="rap-guest-card rap-skeleton-card" aria-hidden="true" />)}
        </ul>
      ) : events.length ? (
        <ul className="rap-guest-list">
          {events.map((e) => (
            <li key={e.id}>
              <a className="rap-guest-card rap-lift" href={`/events/${e.id}`} data-cat="violet">
                <span className="rap-cat-tile" aria-hidden="true"><Ic n="calendar" s={20} /></span>
                <span className="min-w-0">
                  <b>{e.title}</b>
                  <small>{when(e.starts_at)}</small>
                </span>
              </a>
            </li>
          ))}
        </ul>
      ) : (
        <p className="rap-guest-note">No public events are scheduled right now. Members can create one from Events.</p>
      )}
    </section>
  );
  return (
    <div className="v2-page rap-community rap-guest-community">
      <PageHero
        art={focus === "events" ? "events" : "groups"}
        eyebrow={focus === "events" ? "Events" : "Groups"}
        title={focus === "events" ? "Events for remote professionals" : "Find your community"}
        sub={
          focus === "events"
            ? "Meetups, talks and office hours run by members. Browse what is coming up, then join free to attend."
            : "Groups where remote professionals share work, advice and events. Browse the public ones, then join free to take part."
        }
        actions={join}
      />
      <ul className="rap-guest-offers">
        {OFFERS.map((o) => (
          <li key={o.title} data-cat={o.cat}>
            <span className="rap-cat-tile" aria-hidden="true"><Ic n={o.icon} s={20} /></span>
            <div>
              <b>{o.title}</b>
              <p>{o.text}</p>
            </div>
          </li>
        ))}
      </ul>
      {q.error ? (
        <p role="alert" className="rap-guest-note">
          We couldn’t load communities right now.{" "}
          <button className="font-semibold text-link underline" onClick={q.reload}>Try again</button>
        </p>
      ) : focus === "events" ? (
        <>{eventList}{groupList}</>
      ) : (
        <>{groupList}{eventList}</>
      )}
    </div>
  );
}
