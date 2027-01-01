import { ReferralCard } from "./ReferralCard";
import { MemberDetails, OtherMembers, useMemberDetails } from "./PeopleProfile";
import { useEffect, useRef, useState } from "react";
import api, { extractErrorMessage } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { Av, Btn, Card, Ic, Notice, PageHeader, Tabs } from "./rap_kit";
import { displayName, goRoute, useApi, safeHref, statusOf } from "./live";
import { FindGoogleContacts } from "./GoogleContacts";
import { InviteBanner, InviteLink } from "./NetworkColdStart";
import { MemberListNotice } from "./MemberListing";
import { NetworkPeople, PersonCard } from "./NetworkPeople";
import { EmptyState, ErrorState, LoadingState } from "./States";
import { NetworkCatchUp } from "./rap_social";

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
  role?: string;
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

const PAGE = 24;

/** Everyone has a page: the full profile when there is one, the member card otherwise. */
export const personRoute = (userId: string, profileId?: string | null) =>
  profileId ? `engineer/${encodeURIComponent(profileId)}` : `member/${encodeURIComponent(userId)}`;

export const joined = (iso: string) =>
  `Joined ${new Date(iso).toLocaleDateString(undefined, { month: "long", year: "numeric" })}`;

const message = (id: string) => {
  sessionStorage.setItem("rap-contact-id", id);
  goRoute("messenger");
};

function useConnections() {
  const { user } = useAuth();
  const q = useApi<ConnectionRow[]>(user ? "/connections" : null, { limit: 200 });
  const all = Array.isArray(q.data) ? q.data : [];
  const other = (c: ConnectionRow) => (c.sender_id === user?.id ? c.receiver : c.sender);
  const accepted = all
    .filter((c) => c.status === "ACCEPTED" && other(c))
    .filter((c, i, list) => list.findIndex((d) => other(d)?.id === other(c)?.id) === i);
  return {
    ...q,
    accepted: accepted.map((c) => ({ person: other(c)!, since: c.updated_at || c.created_at })),
    received: all.filter((c) => c.status === "PENDING" && c.receiver_id === user?.id),
    sent: all.filter((c) => c.status === "PENDING" && c.sender_id === user?.id),
    known: new Set(all.map((c) => (c.sender_id === user?.id ? c.receiver_id : c.sender_id))),
  };
}

/** Every member who can be shown, loaded as the reader scrolls. */
export function MemberGrid({ onNotice }: { onNotice: (m: string) => void }) {
  const [text, setText] = useState("");
  const [term, setTerm] = useState("");
  const [sort, setSort] = useState<"suggested" | "newest">("suggested");
  useEffect(() => {
    const t = setTimeout(() => setTerm(text.trim()), 300);
    return () => clearTimeout(t);
  }, [text]);
  return (
    <section className="rap-netsec" aria-label="All members">
      <div className="rap-member-tools">
        <label className="rap-member-search">
          <Ic n="search" s={18} />
          <input
            type="search"
            aria-label="Search members"
            placeholder="Search by name, role or location"
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
        </label>
        <div className="flex gap-2" role="group" aria-label="Sort members">
          {(
            [
              ["suggested", "Suggested"],
              ["newest", "Newest members"],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              className={sort === key ? "rap-pill-tab is-on" : "rap-pill-tab"}
              aria-pressed={sort === key}
              onClick={() => setSort(key)}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      <MemberPages key={`${sort}/${term}`} sort={sort} term={term} clear={() => setText("")} onNotice={onNotice} />
    </section>
  );
}

function MemberPages({
  sort,
  term,
  clear,
  onNotice,
}: {
  sort: string;
  term: string;
  clear: () => void;
  onNotice: (m: string) => void;
}) {
  const [list, setList] = useState<{ rows: MemberCard[]; next: number; total: number | null; status: string }>({
    rows: [],
    next: 0,
    total: null,
    status: "loading",
  });
  const [sent, setSent] = useState<Record<string, boolean>>({});
  const [gone, setGone] = useState<Record<string, boolean>>({});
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
          exclude_connected: true,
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

  const connect = async (p: MemberCard) => {
    try {
      await api.post("/connections", { receiver_id: p.id });
      setSent((s) => ({ ...s, [p.id]: true }));
      // The member leaves the "not connected" list, so the next page starts one earlier.
      setList((old) => ({ ...old, next: Math.max(0, old.next - 1), total: old.total === null ? null : old.total - 1 }));
      onNotice(`Connection request sent to ${p.full_name}`);
    } catch (e) {
      onNotice(extractErrorMessage(e, "Couldn't send that request."));
    }
  };
  const shown = rows.filter((p) => !gone[p.id]);
  return (
    <>
      <p className="rap-member-count" role="status">
        {total === null ? "" : `${total.toLocaleString()} ${total === 1 ? "person" : "people"} you can connect with`}
      </p>
      <div className="rap-netgrid">
        {shown.map((p) => (
          <PersonCard
            key={p.id}
            p={{
              userId: p.id,
              profileId: p.engineer_profile_id,
              name: p.full_name,
              headline: p.headline || "Remote AI Platform member",
              reason: p.skills?.length ? p.skills.slice(0, 3).join(", ") : joined(p.joined_at),
              location: p.location,
              photo: p.avatar_url,
            }}
            sent={!!sent[p.id]}
            onConnect={() => connect(p)}
            onDismiss={() => setGone((g) => ({ ...g, [p.id]: true }))}
          />
        ))}
      </div>
      {status === "loading" && <LoadingState text="Loading people…" />}
      {status === "error" && <ErrorState title="We couldn’t load more people." onRetry={load} />}
      {["ready", "end"].includes(status) && !shown.length && !more && (
        <EmptyState
          icon="users"
          title={term ? "Nobody matches that search" : "You’ve seen everyone for now"}
          text={term ? "Try a shorter name or another role." : "New members appear here as they join."}
          action={term ? <Btn onClick={clear}>Clear search</Btn> : undefined}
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

function PersonRow({ person, sub, children }: { person?: Person; sub?: string | null; children?: React.ReactNode }) {
  const open = () => person && goRoute(personRoute(person.id, person.engineer_profile_id));
  return (
    <div className="rap-person-row">
      <button type="button" onClick={open} aria-label={`Open ${displayName(person)}'s profile`}>
        <Av name={displayName(person)} s={60} src={person?.avatar_url} />
      </button>
      <div className="min-w-0 flex-1">
        <button type="button" className="rap-person-name" onClick={open}>
          {displayName(person)}
        </button>
        <p>{person?.headline || "Remote AI Platform member"}</p>
        {sub && <small>{sub}</small>}
      </div>
      <div className="rap-person-actions">{children}</div>
    </div>
  );
}

const ago = (iso?: string) =>
  iso ? new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" }) : "";

function Received({
  conns,
  limit,
  onNotice,
}: {
  conns: ReturnType<typeof useConnections>;
  limit?: number;
  onNotice: (m: string) => void;
}) {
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
    <>
      {conns.received.slice(0, limit).map((c) => (
        <PersonRow key={c.id} person={c.sender} sub={c.created_at ? `Sent ${ago(c.created_at)}` : null}>
          <Btn
            v="gray"
            disabled={busy === c.id}
            aria-label={`Ignore invitation from ${displayName(c.sender)}`}
            onClick={() => respond(c, "REJECTED")}
          >
            Ignore
          </Btn>
          <Btn
            disabled={busy === c.id}
            aria-label={`Accept invitation from ${displayName(c.sender)}`}
            onClick={() => respond(c, "ACCEPTED")}
          >
            Accept
          </Btn>
        </PersonRow>
      ))}
    </>
  );
}

function GuestNetwork() {
  return (
    <EmptyState
      icon="users"
      title="Build your professional network"
      text="Sign in to see people you may know, answer invitations and stay in touch."
      action={<Btn onClick={() => goRoute("login")}>Sign in</Btn>}
    />
  );
}

/** My network: invitations first, then people to meet, what changed and your connections. */
export function MyNetwork() {
  const { user } = useAuth();
  const conns = useConnections();
  const [tab, setTab] = useState("Grow");
  const [notice, setNotice] = useState("");
  const [find, setFind] = useState("");
  const list = conns.accepted.filter((c) => displayName(c.person).toLowerCase().includes(find.trim().toLowerCase()));
  return (
    <div className="rap-network">
      <PageHeader
        art="network"
        actions={
          <Btn icon="users" onClick={() => goRoute("suggestions")}>
            Find people
          </Btn>
        }
        title="My network"
        sub="Your connections, invitations and the people you may know"
      />
      <MemberListNotice />
      <InviteBanner onNotice={setNotice} />
      {!user ? (
        <GuestNetwork />
      ) : (
        <>
          <Tabs items={["Grow", "Catch up", "Connections"]} v={tab} set={setTab} label="Network views" />
          {!!conns.error && !conns.data && <ErrorState title="We couldn’t load your network." onRetry={conns.reload} />}
          {tab === "Grow" && (
            <>
              <section className="rap-netsec" aria-label="Invitations">
                <div className="rap-netsec-head">
                  <h2>
                    {!conns.data
                      ? "Invitations"
                      : conns.received.length
                        ? `Invitations (${conns.received.length})`
                        : "No pending invitations"}
                  </h2>
                  <button type="button" className="rap-netsec-all" onClick={() => goRoute("invitations")}>
                    Manage
                  </button>
                </div>
                {conns.loading && !conns.data && <LoadingState text="Loading invitations…" />}
                <Received conns={conns} limit={3} onNotice={setNotice} />
              </section>
              <NetworkPeople
                exclude={conns.known}
                pendingOut={new Set(conns.sent.map((c) => c.receiver_id))}
                onSent={conns.reload}
                onNotice={setNotice}
              />
              <Card c="overflow-hidden" p={false}>
                <InviteLink onNotice={setNotice} />
                <FindGoogleContacts onNotice={setNotice} />
              </Card>
            </>
          )}
          {tab === "Grow" && <ReferralCard list />}
          {tab === "Catch up" && <NetworkCatchUp />}
          {tab === "Connections" && (
            <section className="rap-netsec" aria-label="Your connections">
              <div className="rap-netsec-head">
                <h2>
                  {conns.accepted.length} {conns.accepted.length === 1 ? "connection" : "connections"}
                </h2>
              </div>
              {conns.accepted.length > 5 && (
                <label className="rap-member-search mb-2">
                  <Ic n="search" s={18} />
                  <input
                    type="search"
                    aria-label="Search your connections"
                    placeholder="Search by name"
                    value={find}
                    onChange={(e) => setFind(e.target.value)}
                  />
                </label>
              )}
              {conns.loading && !conns.data && <LoadingState text="Loading your connections…" />}
              {list.map((c) => (
                <PersonRow key={c.person.id} person={c.person} sub={c.since ? `Connected on ${ago(c.since)}` : null}>
                  <Btn
                    v="soft"
                    icon="chat"
                    aria-label={`Message ${displayName(c.person)}`}
                    onClick={() => message(c.person.id)}
                  >
                    Message
                  </Btn>
                </PersonRow>
              ))}
              {!!conns.data && !list.length && (
                <EmptyState
                  icon="users"
                  title={find ? "No connection has that name" : "No connections yet"}
                  text="Connect with people you work with or would like to meet."
                  action={<Btn onClick={() => goRoute("suggestions")}>People you may know</Btn>}
                />
              )}
            </section>
          )}
        </>
      )}
      <Notice text={notice} onDismiss={() => setNotice("")} />
    </div>
  );
}

export function PeopleYouMayKnowScreen() {
  const { user } = useAuth();
  const [notice, setNotice] = useState("");
  return (
    <div className="rap-network">
      <PageHeader
        art="network"
        title="People you may know"
        sub="Find members by name, role or location"
        actions={
          <Btn v="gray" icon="filter" onClick={() => goRoute("engineers")}>
            Filter by skill or rate
          </Btn>
        }
      />
      <MemberListNotice />
      {user ? <MemberGrid onNotice={setNotice} /> : <GuestNetwork />}
      <Notice text={notice} onDismiss={() => setNotice("")} />
    </div>
  );
}

export function InvitationsScreen() {
  const { user } = useAuth();
  const conns = useConnections();
  const [tab, setTab] = useState("Received");
  const [notice, setNotice] = useState("");
  return (
    <div className="rap-network">
      <PageHeader
        art="network"
        title="Invitations"
        sub="Connection requests you have received and sent"
        actions={
          <Btn v="gray" onClick={() => goRoute("network")}>
            My network
          </Btn>
        }
      />
      <InviteBanner onNotice={setNotice} />
      {!user ? (
        <GuestNetwork />
      ) : (
        <>
          <Tabs items={["Received", "Sent"]} v={tab} set={setTab} label="Invitations" />
          <section className="rap-netsec" aria-label={`${tab} invitations`}>
            {!!conns.error && !conns.data && (
              <ErrorState title="We couldn’t load your invitations." onRetry={conns.reload} />
            )}
            {conns.loading && !conns.data && <LoadingState text="Loading invitations…" />}
            {tab === "Received" ? (
              <Received conns={conns} onNotice={setNotice} />
            ) : (
              conns.sent.map((c) => (
                <PersonRow key={c.id} person={c.receiver} sub={c.created_at ? `Sent ${ago(c.created_at)}` : null}>
                  <span className="rap-person-state">Pending</span>
                </PersonRow>
              ))
            )}
            {!!conns.data && !(tab === "Received" ? conns.received : conns.sent).length && (
              <EmptyState
                icon="users"
                title={tab === "Received" ? "You’re all caught up" : "No sent invitations"}
                text={
                  tab === "Received"
                    ? "New invitations appear here."
                    : "Requests you send stay here until they are answered."
                }
              />
            )}
          </section>
          <NetworkPeople
            exclude={conns.known}
            pendingOut={new Set(conns.sent.map((c) => c.receiver_id))}
            onSent={conns.reload}
            onNotice={setNotice}
          />
        </>
      )}
      <Notice text={notice} onDismiss={() => setNotice("")} />
    </div>
  );
}

/** Keep the directory identity visible and link to the full professional profile. */
export function MemberScreen({ id }: { id: string | null }) {
  const { user } = useAuth();
  const conns = useConnections();
  const q = useApi<MemberCard>(user && id ? `/members/${encodeURIComponent(id)}` : null);
  const [sent, setSent] = useState(false);
  const [notice, setNotice] = useState("");
  const m = q.data;
  const details = useMemberDetails(m?.engineer_profile_id);
  const cover = safeHref(details.data?.cover_url);
  const [failedCover, setFailedCover] = useState<string>();
  const [sending, setSending] = useState(false);

  if (!user) return <GuestNetwork />;
  if (q.loading && !m) return <LoadingState text="Loading member…" />;
  if (q.error && statusOf(q.error) !== 404) return <ErrorState title="Couldn’t load this member" onRetry={q.reload} />;
  if (!m || q.error)
    return (
      <EmptyState
        icon="users"
        title="This member isn’t available"
        text="They may have left, or chosen not to be listed."
        action={<Btn onClick={() => goRoute("suggestions")}>People you may know</Btn>}
      />
    );
  const connect = async () => {
    setSending(true);
    try {
      await api.post("/connections", { receiver_id: m.id });
      setSent(true);
      setNotice(`Connection request sent to ${m.full_name}`);
    } catch (e) {
      setNotice(extractErrorMessage(e, "Couldn't send that request."));
    } finally {
      setSending(false);
    }
  };
  const state = sent ? "sent" : m.connection;
  return (
    <div className="rap-network">
      <section className="rap-member-head" aria-label={m.full_name}>
        <div className="rap-member-cover">
          {cover && cover !== failedCover && (
            <img
              src={cover}
              alt=""
              className="relative h-full w-full object-cover"
              onError={() => setFailedCover(cover)}
            />
          )}
        </div>
        <div className="rap-member-who">
          <Av name={m.full_name} s={132} src={m.avatar_url} />
          <div className="min-w-0 flex-1">
            <h1>{m.full_name}</h1>
            <p>{m.headline || "Remote AI Platform member"}</p>
          </div>
          {m.engineer_profile_id && (
            <Btn v="soft" onClick={() => goRoute(personRoute(m.id, m.engineer_profile_id))}>
              Full profile
            </Btn>
          )}
        </div>
      </section>
      <div className="people-columns">
        <MemberDetails
          id={m.id}
          q={details}
          location={m.location}
          skills={details.data?.skills ?? m.skills}
          joined={joined(m.joined_at)}
        />
        <aside className="space-y-3">
          <Card>
            <h2>Contact</h2>
            <div className="mt-3">
              {state === "declined" && <p>No active connection</p>}
              {state === "none" && (
                <Btn icon="plus" disabled={sending} onClick={connect}>
                  Connect
                </Btn>
              )}
              {state === "sent" && <span className="rap-person-state">Request pending</span>}
              {state === "received" && <Btn onClick={() => goRoute("invitations")}>Answer invitation</Btn>}
              {state === "connected" && (
                <Btn icon="chat" onClick={() => message(m.id)}>
                  Message
                </Btn>
              )}
            </div>
          </Card>
          <OtherMembers id={m.id} />
        </aside>
      </div>
      <NetworkPeople
        exclude={new Set([...conns.known, m.id])}
        pendingOut={new Set(conns.sent.map((c) => c.receiver_id))}
        onSent={conns.reload}
        onNotice={setNotice}
      />
      <Notice text={notice} onDismiss={() => setNotice("")} />
    </div>
  );
}
