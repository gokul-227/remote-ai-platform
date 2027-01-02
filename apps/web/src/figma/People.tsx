import { useEffect, useRef, useState, type ReactNode } from "react";
import { Art } from "@/components/Art";
import api, { extractErrorMessage } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { Av, Btn, Ic, Modal, Notice } from "./rap_kit";
import { displayName, goRoute, isMember, safeHref, useApi } from "./live";
import { FindGoogleContacts } from "./GoogleContacts";
import { InviteBanner, InviteLink } from "./NetworkColdStart";
import { useProfileDirectory } from "./ProfileDirectory";
import { EmptyState, ErrorState, LoadingState } from "./States";
import { ReferralCard } from "./ReferralCard";
import { AddToPool } from "./TalentPools";
import { NetworkCatchUp } from "./rap_social";

/** People: meet someone new, answer who asked, keep in touch. Three screens, one head, one card. */
export type MemberCard = {
  id: string;
  full_name: string;
  avatar_url?: string | null;
  joined_at: string;
  engineer_profile_id?: string | null;
  headline?: string | null;
  location?: string | null;
  skills?: string[];
  connection: "none" | "sent" | "received" | "declined" | "connected";
};
type Person = {
  id: string;
  full_name?: string | null;
  avatar_url?: string | null;
  engineer_profile_id?: string | null;
  headline?: string | null;
};
type ConnectionRow = {
  id: string;
  sender_id: string;
  receiver_id: string;
  status: string;
  created_at?: string;
  updated_at?: string;
  sender?: Person;
  receiver?: Person;
};
type Card = {
  userId: string;
  profileId?: string | null;
  name: string;
  headline?: string | null;
  facts: string[];
  skills: string[];
  photo?: string | null;
  open?: boolean;
  verified?: boolean;
};
type Link = "none" | "sent" | "received" | "connected";

const PAGE = 24;
const REGIONS = [
  ["", "Any time zone"],
  ["Europe", "Europe"],
  ["America", "Americas"],
  ["Asia", "Asia"],
  ["Africa", "Africa"],
  ["Australia", "Australia"],
  ["Pacific", "Pacific"],
  ["Atlantic", "Atlantic"],
  ["Indian", "Indian Ocean"],
  ["Antarctica", "Antarctica"],
  ["Arctic", "Arctic"],
  ["UTC", "UTC"],
];

/** Everyone has a page: the full profile when there is one, the member card otherwise. */
export const personRoute = (userId: string, profileId?: string | null) =>
  profileId ? `engineer/${encodeURIComponent(profileId)}` : `member/${encodeURIComponent(userId)}`;

export const joined = (iso: string) =>
  `Joined ${new Date(iso).toLocaleDateString(undefined, { month: "long", year: "numeric" })}`;

export const message = (id: string) => {
  sessionStorage.setItem("rap-contact-id", id);
  goRoute("messenger");
};

const day = (iso?: string) =>
  iso ? new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" }) : "";

/** A steady colour per person. */
const tone = (name: string) => [...name].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % 6;

export function useConnections() {
  const { user } = useAuth();
  const q = useApi<ConnectionRow[]>(user ? "/connections" : null, { limit: 200 });
  const all = Array.isArray(q.data) ? q.data : [];
  const other = (c: ConnectionRow) => (c.sender_id === user?.id ? c.receiver : c.sender);
  const accepted = all
    .filter((c) => c.status === "ACCEPTED" && other(c))
    .filter((c, i, list) => list.findIndex((d) => other(d)?.id === other(c)?.id) === i);
  const link = new Map<string, Link>();
  for (const c of all) {
    const mine = c.sender_id === user?.id;
    const id = mine ? c.receiver_id : c.sender_id;
    if (c.status === "ACCEPTED") link.set(id, "connected");
    else if (c.status === "PENDING" && link.get(id) !== "connected") link.set(id, mine ? "sent" : "received");
  }
  return {
    ...q,
    link,
    accepted: accepted.map((c) => ({ person: other(c)!, since: c.updated_at || c.created_at })),
    received: all.filter((c) => c.status === "PENDING" && c.receiver_id === user?.id),
    sent: all.filter((c) => c.status === "PENDING" && c.sender_id === user?.id),
    known: new Set(all.map((c) => (c.sender_id === user?.id ? c.receiver_id : c.sender_id))),
  };
}
type Connections = ReturnType<typeof useConnections>;

function Head({ at, conns }: { at: "suggestions" | "invitations" | "network"; conns: Connections }) {
  const { user } = useAuth();
  const tabs = [
    ["suggestions", "Discover", 0],
    ["invitations", "Invitations", conns.received.length],
    ["network", "Connections", conns.accepted.length],
  ] as const;
  return (
    <>
      <header
        className="rap-ac-hero rap-pp-hero"
        data-tone={at === "suggestions" ? undefined : at === "invitations" ? "pink" : "teal"}
      >
        <div>
          <h1>{at === "suggestions" ? "Discover people" : at === "invitations" ? "Invitations" : "Connections"}</h1>
        </div>
        <Art name={at === "invitations" ? "inbox" : at === "network" ? "network" : "people"} className="rap-ac-art" />
      </header>
      {user && (
        <nav className="rap-pp-tabs" aria-label="People">
          {tabs.map(([route, label, n]) => (
            <button
              key={route}
              type="button"
              aria-current={at === route ? "page" : undefined}
              onClick={() => goRoute(route)}
            >
              {label}
              {n > 0 && <b data-new={route === "invitations"}>{n}</b>}
            </button>
          ))}
        </nav>
      )}
    </>
  );
}

function PersonTile({ p, why, action, tools }: { p: Card; why?: string; action: ReactNode; tools?: ReactNode }) {
  const open = () => goRoute(personRoute(p.userId, p.profileId));
  return (
    <li className="rap-pp-card" data-tone={tone(p.name)}>
      <button type="button" className="rap-pp-open" onClick={open} aria-label={`Open ${p.name}'s profile`}>
        <Av name={p.name} s={92} src={safeHref(p.photo) ?? undefined} />
      </button>
      {tools && <div className="rap-pp-tools">{tools}</div>}
      <h3>
        <button type="button" onClick={open}>
          {p.name}
        </button>
        {p.verified && (
          <span className="rap-pp-ok">
            {" "}
            <Ic n="check" s={14} />
            <span className="sr-only">Verified</span>
          </span>
        )}
      </h3>
      <p>{p.headline || "New here"}</p>
      {p.facts.length > 0 && <small>{p.facts.join(" · ")}</small>}
      {p.open && <b className="rap-pp-free">Open to work</b>}
      {p.skills.length > 0 && (
        <div className="rap-tm-skills">
          {p.skills.slice(0, 3).map((s) => (
            <span key={s} className="no">
              {s}
            </span>
          ))}
        </div>
      )}
      <div className="rap-pp-act">
        {why && (
          <em>
            <Ic n="spark" s={14} /> {why}
          </em>
        )}
        {action}
      </div>
    </li>
  );
}

type Job = { id: string; title: string; is_active?: boolean };

/** One grid for both sources: connect, answer, write, or (when hiring) invite to a job. */
function PeopleGrid({
  people,
  conns,
  onNotice,
  onConnected,
}: {
  people: Card[];
  conns: Connections;
  onNotice: (m: string) => void;
  onConnected?: () => void;
}) {
  const { user } = useAuth();
  const jobs = useApi<Job[]>(isMember(user) ? "/jobs/company" : null, { limit: 100 });
  const hiring = (Array.isArray(jobs.data) ? jobs.data : []).filter((j) => j.is_active);
  const near = useApi<{ id: string; reasons?: string[] }[]>(user ? "/connections/suggestions" : null, { limit: 30 });
  // Only what you have in common; the card already shows the place and the joining date.
  const why = new Map(
    (Array.isArray(near.data) ? near.data : []).map((s) => [
      s.id,
      s.reasons?.find((r) => !/^(New to|Based in)/.test(r)),
    ]),
  );
  const [sent, setSent] = useState<Record<string, boolean>>({});
  const [inviting, setInviting] = useState<Card | null>(null);
  const [saving, setSaving] = useState<Card | null>(null);
  const [busy, setBusy] = useState("");

  const connect = async (p: Card) => {
    if (!user) return goRoute("login");
    if (busy) return;
    setBusy(p.userId);
    try {
      await api.post("/connections", { receiver_id: p.userId });
      setSent((s) => ({ ...s, [p.userId]: true }));
      onConnected?.();
      onNotice(`Connection request sent to ${p.name}`);
    } catch (e) {
      onNotice(extractErrorMessage(e, "Couldn't send that request."));
    } finally {
      setBusy("");
    }
  };
  const invite = async (j: Job) => {
    if (!inviting || busy) return;
    setBusy(j.id);
    try {
      await api.post(`/applications/jobs/${j.id}/invite/${inviting.profileId}`);
      onNotice(`${inviting.name} was invited to apply for ${j.title}`);
      setInviting(null);
    } catch (e) {
      onNotice(extractErrorMessage(e, "Couldn't send that invitation."));
    } finally {
      setBusy("");
    }
  };
  const action = (p: Card) => {
    const state: Link = sent[p.userId] ? "sent" : (conns.link.get(p.userId) ?? "none");
    if (state === "connected")
      return (
        <Btn full v="soft" icon="chat" aria-label={`Message ${p.name}`} onClick={() => message(p.userId)}>
          Message
        </Btn>
      );
    if (state === "received")
      return (
        <Btn full aria-label={`Answer ${p.name}`} onClick={() => goRoute("invitations")}>
          Answer invitation
        </Btn>
      );
    return (
      <Btn
        full
        v={state === "sent" ? "gray" : "primary"}
        icon={state === "sent" ? "check" : "plus"}
        disabled={state === "sent" || busy === p.userId}
        aria-label={state === "sent" ? `Request sent to ${p.name}` : `Connect with ${p.name}`}
        onClick={() => void connect(p)}
      >
        {state === "sent" ? "Request sent" : "Connect"}
      </Btn>
    );
  };
  return (
    <>
      <ul className="rap-pp-grid">
        {people.map((p) => (
          <PersonTile
            key={p.userId}
            p={p}
            why={why.get(p.userId)}
            action={action(p)}
            tools={
              hiring.length > 0 && p.profileId ? (
                <>
                  <button type="button" aria-label={`Invite ${p.name} to a job`} onClick={() => setInviting(p)}>
                    <Ic n="briefcase" s={19} />
                  </button>
                  <button type="button" aria-label={`Save ${p.name} to a talent pool`} onClick={() => setSaving(p)}>
                    <Ic n="bookmark" s={19} />
                  </button>
                </>
              ) : undefined
            }
          />
        ))}
      </ul>
      <Modal open={!!inviting} onClose={() => setInviting(null)} title={`Invite ${inviting?.name ?? ""} to apply`}>
        <div className="rap-pp-jobs">
          {hiring.map((j) => (
            <button key={j.id} type="button" disabled={busy === j.id} onClick={() => void invite(j)}>
              {j.title}
              <Ic n="send" s={18} />
            </button>
          ))}
        </div>
      </Modal>
      <Modal open={!!saving} onClose={() => setSaving(null)} title={`Save ${saving?.name ?? ""}`}>
        {saving && <AddToPool userId={saving.userId} name={saving.name} />}
      </Modal>
    </>
  );
}

type ListProps = { term: string; conns: Connections; clear: () => void; onNotice: (m: string) => void };

/** Every member who can be shown, loaded as the reader scrolls. */
export function Members({ term, sort, conns, clear, onNotice }: ListProps & { sort: string }) {
  const [list, setList] = useState<{ rows: MemberCard[]; next: number; total: number | null; status: string }>({
    rows: [],
    next: 0,
    total: null,
    status: "loading",
  });
  // New members keep joining: a fixed moment keeps pages from shifting under the reader.
  const [before] = useState(() => new Date().toISOString());
  const { rows, next, total, status } = list;

  // "loading" is the only state that fetches, so one page is ever in flight.
  useEffect(() => {
    if (status !== "loading") return;
    let live = true;
    api
      .get<MemberCard[]>("/members", {
        params: {
          // Browsing shows who is new to you; a search finds everyone, also people you know.
          exclude_connected: !term,
          joined_before: before,
          limit: PAGE,
          skip: next,
          sort,
          ...(term ? { q: term } : {}),
        },
      })
      .then((r) => {
        if (!live) return;
        const page = Array.isArray(r.data) ? r.data : [];
        setList((old) => {
          const seen = new Set(old.rows.map((p) => p.id));
          return {
            rows: [...old.rows, ...page.filter((p) => !seen.has(p.id))],
            next: next + page.length,
            total: Number(r.headers?.["x-total-count"] ?? next + page.length),
            status: page.length ? "ready" : "end",
          };
        });
      })
      .catch(() => live && setList((old) => ({ ...old, status: "error" })));
    return () => {
      live = false;
    };
  }, [status, next, before, sort, term]);

  const more = status === "ready" && total !== null && next < total;
  const load = () => setList((old) => ({ ...old, status: "loading" }));
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!more || !end.current || typeof IntersectionObserver === "undefined") return;
    const seen = new IntersectionObserver((e) => e.some((x) => x.isIntersecting) && load(), { rootMargin: "600px" });
    seen.observe(end.current);
    return () => seen.disconnect();
  }, [more, next]);

  return (
    <>
      <p className="rap-pp-count" role="status">
        {total === null ? "" : `${total.toLocaleString()} ${total === 1 ? "person" : "people"}`}
      </p>
      <PeopleGrid
        people={rows.map((p) => ({
          userId: p.id,
          profileId: p.engineer_profile_id,
          name: p.full_name,
          headline: p.headline,
          facts: [p.location || joined(p.joined_at)],
          skills: p.skills ?? [],
          photo: p.avatar_url,
        }))}
        conns={conns}
        onNotice={onNotice}
        // Someone you asked leaves the "new to you" list, so the next page starts one earlier.
        onConnected={() => !term && setList((old) => ({ ...old, next: Math.max(0, old.next - 1) }))}
      />
      {status === "loading" && <LoadingState text="Loading people…" />}
      {status === "error" && <ErrorState title="We couldn’t load more people." onRetry={load} />}
      {["ready", "end"].includes(status) && !rows.length && !more && (
        <EmptyState
          icon="users"
          title={term ? "Nobody matches that search" : "You’ve met everyone for now"}
          text={term ? "Try a shorter name, another role or a skill." : "Bring someone you like working with."}
          action={
            term ? (
              <Btn onClick={clear}>Show everyone</Btn>
            ) : (
              <Btn onClick={() => goRoute("network")}>Invite someone</Btn>
            )
          }
        />
      )}
      <div ref={end} />
      {more && (
        <Btn v="gray" full onClick={load}>
          Show more people
        </Btn>
      )}
    </>
  );
}

/** Public professional profiles: what visitors see, and what the filters search. */
function Professionals({
  term,
  filters,
  conns,
  clear,
  onNotice,
}: ListProps & { filters: Record<string, string | number | boolean> }) {
  const { user } = useAuth();
  const d = useProfileDirectory(term, undefined, filters);
  const people = (d.data as Record<string, any>[])
    .filter((e) => e.user_id !== user?.id)
    .map((e): Card => ({
      userId: e.user_id,
      profileId: e.id,
      name: displayName(e),
      headline: e.headline || e.primary_role || "Professional",
      facts: [
        e.location,
        e.years_of_experience ? `${e.years_of_experience} yrs` : "",
        e.hourly_rate ? `$${e.hourly_rate}/hr` : "",
      ].filter(Boolean),
      skills: e.skills ?? [],
      photo: e.profile_image_url,
      open: e.is_open_to_work,
      verified: e.is_verified,
    }));
  const failed = !!d.error && !d.loading;
  return (
    <>
      <p className="rap-pp-count" role="status">
        {d.loading || failed || !people.length
          ? ""
          : `${people.length.toLocaleString()}${d.more ? "+" : ""} ${people.length === 1 && !d.more ? "person" : "people"}`}
      </p>
      <PeopleGrid people={people} conns={conns} onNotice={onNotice} />
      {d.loading && <LoadingState text="Loading people…" />}
      {failed && <ErrorState title="We couldn’t load people." onRetry={d.reload} />}
      {!d.loading && !d.error && !people.length && !d.more && (
        <EmptyState
          icon="users"
          title="Nobody matches these filters"
          text="Try a broader search or take a filter away."
          action={<Btn onClick={clear}>Show everyone</Btn>}
        />
      )}
      {!d.loading && !d.error && d.more && (
        <Btn v="gray" full onClick={d.next}>
          Show more people
        </Btn>
      )}
    </>
  );
}

export function Discover() {
  const { user } = useAuth();
  const conns = useConnections();
  const [notice, setNotice] = useState("");
  const [text, setText] = useState("");
  const [term, setTerm] = useState("");
  const [sort, setSort] = useState(user ? "suggested" : "recent");
  const [avail, setAvail] = useState(false);
  const [zone, setZone] = useState("");
  const [rate, setRate] = useState("");
  const [more, setMore] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setTerm(text.trim()), 300);
    return () => clearTimeout(t);
  }, [text]);
  const max = Math.max(0, Number(rate) || 0);
  const filters = {
    ...(avail ? { available_now: true } : {}),
    ...(zone ? { timezone_region: zone } : {}),
    ...(max > 0 ? { max_rate: max } : {}),
    ...(["rate", "experience"].includes(sort) ? { sort } : {}),
  };
  const on = Number(avail) + Number(!!zone) + Number(max > 0);
  const clear = () => {
    setText("");
    setTerm("");
    setAvail(false);
    setZone("");
    setRate("");
    setSort(user ? "suggested" : "recent");
  };
  const members = !!user && !Object.keys(filters).length;
  const common = { term, conns, clear, onNotice: setNotice };
  return (
    <div className="rap-pp">
      <Head at="suggestions" conns={conns} />
      <InviteBanner onNotice={setNotice} />
      {conns.received.length > 0 && (
        <section className="rap-pp-wait" aria-label="Waiting for your answer">
          <h2>
            {conns.received.length === 1
              ? "1 person wants to connect"
              : `${conns.received.length} people want to connect`}
          </h2>
          <Received conns={conns} limit={3} onNotice={setNotice} />
          {conns.received.length > 3 && (
            <Btn v="gray" onClick={() => goRoute("invitations")}>
              See all {conns.received.length}
            </Btn>
          )}
        </section>
      )}
      <form
        className="rap-pp-find"
        role="search"
        aria-label="People"
        onSubmit={(e) => {
          e.preventDefault();
          setTerm(text.trim());
        }}
      >
        <label>
          <Ic n="search" s={22} />
          <input
            type="search"
            aria-label="Search people"
            placeholder="Name, role, skill or place"
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
        </label>
        <button type="button" aria-expanded={more} aria-controls="people-filters" onClick={() => setMore(!more)}>
          <Ic n="filter" s={19} /> Filters {on > 0 && <b>{on}</b>}
        </button>
      </form>
      {more && (
        <div className="rap-pp-filters" id="people-filters">
          <label className="rap-pp-tick">
            <input type="checkbox" checked={avail} onChange={(e) => setAvail(e.target.checked)} />
            Available now
          </label>
          <label>
            Time zone
            <select value={zone} onChange={(e) => setZone(e.target.value)}>
              {REGIONS.map(([v, l]) => (
                <option key={l} value={v}>
                  {l}
                </option>
              ))}
            </select>
          </label>
          <label>
            Highest hourly rate (USD)
            <input
              type="number"
              inputMode="decimal"
              min={0}
              step="any"
              placeholder="No limit"
              value={rate}
              onChange={(e) => setRate(e.target.value)}
            />
          </label>
          <label>
            Sort by
            <select value={sort} onChange={(e) => setSort(e.target.value)}>
              {user ? (
                <>
                  <option value="suggested">Suggested</option>
                  <option value="newest">Newest members</option>
                </>
              ) : (
                <option value="recent">Recently updated</option>
              )}
              <option value="experience">Most experience</option>
              <option value="rate">Lowest rate</option>
            </select>
          </label>
          {(on > 0 || Object.keys(filters).length > 0) && (
            <Btn v="ghost" onClick={clear}>
              Clear all
            </Btn>
          )}
        </div>
      )}
      {members ? (
        <Members key={`${sort}/${term}`} sort={sort} {...common} />
      ) : (
        <Professionals filters={filters} {...common} />
      )}
      <Notice text={notice} onDismiss={() => setNotice("")} />
    </div>
  );
}

function PersonRow({ person, sub, children }: { person?: Person; sub?: string | null; children?: ReactNode }) {
  const open = () => person && goRoute(personRoute(person.id, person.engineer_profile_id));
  const name = displayName(person);
  return (
    <li className="rap-pp-row">
      <button type="button" onClick={open} aria-label={`Open ${name}'s profile`}>
        <Av name={name} s={64} src={person?.avatar_url} />
      </button>
      <div>
        <button type="button" onClick={open}>
          {name}
        </button>
        {person?.headline && <p>{person.headline}</p>}
        {sub && <small>{sub}</small>}
      </div>
      <div className="rap-pp-row-act">{children}</div>
    </li>
  );
}

/** Who asked to connect, with the answer next to the name. */
function Received({ conns, limit, onNotice }: { conns: Connections; limit?: number; onNotice: (m: string) => void }) {
  const [busy, setBusy] = useState<string | null>(null);
  const respond = async (c: ConnectionRow, status: "ACCEPTED" | "REJECTED") => {
    if (busy) return;
    setBusy(c.id);
    try {
      await api.patch(`/connections/${c.id}`, { status });
      conns.reload();
      if (status === "ACCEPTED") onNotice(`You and ${displayName(c.sender)} are now connected`);
    } catch (e) {
      onNotice(extractErrorMessage(e, "Couldn't update that invitation."));
    } finally {
      setBusy(null);
    }
  };
  return (
    <ul className="rap-pp-rows">
      {conns.received.slice(0, limit).map((c) => (
        <PersonRow key={c.id} person={c.sender} sub={c.created_at ? `Asked on ${day(c.created_at)}` : null}>
          <Btn
            disabled={busy === c.id}
            aria-label={`Accept invitation from ${displayName(c.sender)}`}
            onClick={() => respond(c, "ACCEPTED")}
          >
            Accept
          </Btn>
          <Btn
            v="gray"
            disabled={busy === c.id}
            aria-label={`Ignore invitation from ${displayName(c.sender)}`}
            onClick={() => respond(c, "REJECTED")}
          >
            Ignore
          </Btn>
        </PersonRow>
      ))}
    </ul>
  );
}

export function GuestNetwork() {
  return (
    <EmptyState
      icon="users"
      title="Build your professional network"
      text="Sign in to meet people, answer invitations and stay in touch."
      action={<Btn onClick={() => goRoute("login")}>Sign in</Btn>}
    />
  );
}

export function InvitationsScreen() {
  const { user } = useAuth();
  const conns = useConnections();
  const [notice, setNotice] = useState("");
  return (
    <div className="rap-pp">
      <Head at="invitations" conns={conns} />
      <InviteBanner onNotice={setNotice} />
      {!user && <GuestNetwork />}
      {!!conns.error && !conns.data && <ErrorState title="We couldn’t load your invitations." onRetry={conns.reload} />}
      {conns.loading && !conns.data && <LoadingState text="Loading invitations…" />}
      {!!conns.data && (
        <>
          <section className="rap-pp-box" aria-label="Received invitations">
            {conns.received.length ? (
              <>
                <h2>Waiting for your answer</h2>
                <Received conns={conns} onNotice={setNotice} />
              </>
            ) : (
              <EmptyState
                icon="invites"
                title="Nobody is waiting"
                text="When someone asks to connect, you answer here."
                action={<Btn onClick={() => goRoute("suggestions")}>Discover people</Btn>}
              />
            )}
          </section>
          {conns.sent.length > 0 && (
            <section className="rap-pp-box" aria-label="Sent invitations">
              <h2>You asked</h2>
              <ul className="rap-pp-rows">
                {conns.sent.map((c) => (
                  <PersonRow key={c.id} person={c.receiver} sub={c.created_at ? `Asked on ${day(c.created_at)}` : null}>
                    <span className="rap-pp-state">No answer yet</span>
                  </PersonRow>
                ))}
              </ul>
            </section>
          )}
        </>
      )}
      <Notice text={notice} onDismiss={() => setNotice("")} />
    </div>
  );
}

/** Your connections: find one, write to them, bring in more people you work with. */
export function MyNetwork() {
  const { user } = useAuth();
  const conns = useConnections();
  const [notice, setNotice] = useState("");
  const [find, setFind] = useState("");
  const [news, setNews] = useState(false);
  const [ways, setWays] = useState(false);
  const wanted = find.trim().toLowerCase();
  const list = conns.accepted.filter((c) =>
    `${displayName(c.person)} ${c.person.headline ?? ""}`.toLowerCase().includes(wanted),
  );
  return (
    <div className="rap-pp">
      <Head at="network" conns={conns} />
      <InviteBanner onNotice={setNotice} />
      {!user ? (
        <GuestNetwork />
      ) : (
        <>
          {!!conns.error && !conns.data && (
            <ErrorState title="We couldn’t load your connections." onRetry={conns.reload} />
          )}
          {conns.loading && !conns.data && <LoadingState text="Loading your connections…" />}
          {conns.accepted.length > 5 && (
            <div className="rap-pp-find">
              <label>
                <Ic n="search" s={22} />
                <input
                  type="search"
                  aria-label="Search your connections"
                  placeholder="Name or role"
                  value={find}
                  onChange={(e) => setFind(e.target.value)}
                />
              </label>
            </div>
          )}
          {!!conns.data && (
            <section aria-label="Your connections">
              {list.length ? (
                <ul className="rap-pp-grid">
                  {list.map(({ person, since }) => (
                    <PersonTile
                      key={person.id}
                      p={{
                        userId: person.id,
                        profileId: person.engineer_profile_id,
                        name: displayName(person),
                        headline: person.headline || "Remote AI Platform member",
                        facts: since ? [`Connected ${day(since)}`] : [],
                        skills: [],
                        photo: person.avatar_url,
                      }}
                      action={
                        <Btn
                          full
                          icon="chat"
                          aria-label={`Message ${displayName(person)}`}
                          onClick={() => message(person.id)}
                        >
                          Message
                        </Btn>
                      }
                    />
                  ))}
                  {!find && (
                    <li className="rap-pp-more">
                      <button type="button" onClick={() => goRoute("suggestions")}>
                        <Ic n="users" s={34} />
                        Meet more people
                      </button>
                    </li>
                  )}
                </ul>
              ) : (
                <EmptyState
                  icon="users"
                  title={find ? "No connection has that name" : "Your first connection starts here"}
                  text={find ? "Try a shorter name." : "Meet someone in your field, or bring a colleague."}
                  action={
                    find ? (
                      <Btn onClick={() => setFind("")}>Show all</Btn>
                    ) : (
                      <Btn onClick={() => goRoute("suggestions")}>Discover people</Btn>
                    )
                  }
                />
              )}
            </section>
          )}
          <div className="rap-pp-folds">
            <ReferralCard list />
            <button type="button" aria-expanded={ways} onClick={() => setWays(!ways)}>
              <Ic n="send" s={20} /> More ways to invite <Ic n="down" s={18} />
            </button>
            {ways && (
              <div>
                <InviteLink onNotice={setNotice} />
                <FindGoogleContacts onNotice={setNotice} />
              </div>
            )}
            <button type="button" aria-expanded={news} onClick={() => setNews(!news)}>
              <Ic n="bell" s={20} /> Recent activity <Ic n="down" s={18} />
            </button>
            {news && <NetworkCatchUp />}
          </div>
        </>
      )}
      <Notice text={notice} onDismiss={() => setNotice("")} />
    </div>
  );
}
