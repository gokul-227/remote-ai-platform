"use client";
// One group: talk, meet, see who is in it; and for its admins, requests, roles and settings.
import { useState, type FormEvent } from "react";
import api, { extractErrorMessage } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { MessageText } from "../Composer";
import { GroupModeration } from "../GroupModeration";
import { PrivateGroupAccess } from "../PrivateGroupAccess";
import { ShareButtons } from "../ShareButtons";
import { SwitchCard } from "../account/parts";
import { Av, Btn, Ic, Notice } from "../rap_kit";
import { EmptyState, ErrorState, LoadingState } from "../States";
import { displayName, goRoute, statusOf, timeAgo, useApi } from "../live";
import type { CommunityEvent } from "./Events";
import { DateBadge } from "./Events";
import { GroupPicture, members, type Group } from "./Groups";
import { InviteButton, Pills, Sure, toneOf } from "./parts";

type Person = { full_name?: string; avatar_url?: string | null; headline?: string | null };
type Post = { id: string; author_id: string; author?: Person; content: string; created_at: string };
type Member = { id: string; user_id: string; role: string; member?: Person };
type Run = (fn: () => Promise<unknown>, ok?: string) => Promise<boolean>;
const STARTERS = [
  ["Say hello", "Hi everyone, I’m "],
  ["Ask a question", "Does anyone know "],
  ["Share something useful", "This helped me: "],
] as const;

export function GroupPage({ id }: { id: string }) {
  const { user } = useAuth();
  const q = useApi<Group>(`/groups/${id}`);
  const g = q.error ? undefined : q.data;
  const [tab, setTab] = useState("Posts");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const run: Run = async (fn, ok) => {
    setBusy(true);
    try {
      await fn();
      if (ok) setNotice(ok);
      q.reload();
      return true;
    } catch (e) {
      setNotice(extractErrorMessage(e, "That didn’t work. Please try again."));
      return false;
    } finally {
      setBusy(false);
    }
  };
  const back = (
    <a className="rap-ct-back" href="#groups">
      <Ic n="back" s={20} /> All groups
    </a>
  );
  if (!g)
    return (
      <div className="rap-gig rap-ac rap-cm">
        {back}
        {statusOf(q.error) === 403 ? (
          <PrivateGroupAccess groupId={id} onApproved={q.reload} />
        ) : statusOf(q.error) === 404 ? (
          <EmptyState
            icon="users"
            title="This group isn’t available."
            action={<Btn onClick={() => goRoute("groups")}>See all groups</Btn>}
          />
        ) : q.error ? (
          <ErrorState title="We couldn’t load this group." onRetry={q.reload} />
        ) : (
          <LoadingState text="Loading group…" />
        )}
      </div>
    );
  const manage = ["owner", "admin"].includes((g.my_role || "").toLowerCase());
  const owner = g.owner_id === user?.id;
  return (
    <div className="rap-gig rap-ac rap-cm">
      {back}
      <header className="rap-cm-hero" data-tone={toneOf(g.id)}>
        <GroupPicture group={g} sizes="1180px" />
        <div>
          <h1>{g.name}</h1>
          <p>
            <Ic n={g.is_private ? "lock" : "users"} s={20} /> {members(g.member_count)} ·{" "}
            {g.is_private ? "Private" : "Public"}
          </p>
          <div className="rap-gig-acts">
            {g.is_member ? (
              <>
                <InviteButton
                  text={`Join me in the group “${g.name}”: ${typeof window === "undefined" ? "" : window.location.origin}/#group/${g.id}`}
                  onNotice={setNotice}
                />
                <Btn v="gray" icon="calendar" onClick={() => goRoute(`events/new?group=${g.id}`)}>
                  Plan an event
                </Btn>
                {!owner && (
                  <Btn v="gray" onClick={() => setLeaving(true)}>
                    Leave
                  </Btn>
                )}
              </>
            ) : (
              <Btn
                disabled={busy}
                onClick={() =>
                  void run(
                    () => api.post(`/groups/${g.id}/join`),
                    g.is_private ? "Request sent." : `Welcome to ${g.name}.`,
                  )
                }
              >
                {g.is_private ? "Ask to join" : "Join group"}
              </Btn>
            )}
          </div>
        </div>
      </header>
      <Pills
        label="Group pages"
        items={["Posts", "Events", "Members", "About", ...(manage ? ["Manage"] : [])].map((t) => [t, t] as const)}
        value={tab}
        onPick={setTab}
      />
      {tab === "Posts" ? (
        <Posts
          group={g}
          manage={manage}
          run={run}
          busy={busy}
          onJoin={() => void run(() => api.post(`/groups/${g.id}/join`))}
        />
      ) : tab === "Events" ? (
        <GroupEvents group={g} />
      ) : tab === "Members" ? (
        <Members group={g} />
      ) : tab === "About" ? (
        <section aria-labelledby="gr-about">
          <h2 id="gr-about">About</h2>
          <p className="rap-ac-card rap-cm-text">{g.description || "The admins haven’t added a description yet."}</p>
          {!!g.tags?.length && (
            <ul className="rap-cm-tags">
              {g.tags.map((t) => (
                <li key={t}>{t}</li>
              ))}
            </ul>
          )}
          <h2>House rules</h2>
          <ul className="rap-cm-rules">
            {(
              [
                ["heart", "Be kind"],
                ["spark", "Share useful things"],
                ["comment", "Give honest, helpful feedback"],
              ] as const
            ).map(([icon, t], i) => (
              <li key={t} data-tone={i}>
                <Ic n={icon} s={28} />
                <b>{t}</b>
              </li>
            ))}
          </ul>
          {g.public_page && typeof window !== "undefined" && (
            <div className="rap-cm-share">
              <h2>Tell others</h2>
              <a href={`/groups/${g.id}`}>View public page and share</a>
              <ShareButtons url={`${window.location.origin}/groups/${g.id}`} title={g.name} label="Share this group" />
            </div>
          )}
        </section>
      ) : (
        <Manage group={g} owner={owner} run={run} busy={busy} onChange={q.reload} />
      )}
      {leaving && (
        <Sure
          title={`Leave ${g.name}?`}
          text={g.is_private ? "To come back, you have to ask again." : "You can join again at any time."}
          yes="Leave group"
          no="Stay"
          busy={busy}
          onYes={() =>
            void run(() => api.post(`/groups/${g.id}/leave`), "You left the group.").then(
              (ok) => ok && setLeaving(false),
            )
          }
          onClose={() => setLeaving(false)}
        />
      )}
      <Notice text={notice} onDismiss={() => setNotice("")} />
    </div>
  );
}

function Posts({
  group: g,
  manage,
  run,
  busy,
  onJoin,
}: {
  group: Group;
  manage: boolean;
  run: Run;
  busy: boolean;
  onJoin: () => void;
}) {
  const { user } = useAuth();
  const [page, setPage] = useState(1);
  const [text, setText] = useState("");
  const [gone, setGone] = useState<Post | null>(null);
  const q = useApi<{ posts: Post[]; total?: number }>(`/groups/${g.id}/posts`, { page_size: 50, page });
  const posts = q.data?.posts ?? [];
  const send = async (e: FormEvent) => {
    e.preventDefault();
    if (!text.trim() || busy) return;
    if (await run(() => api.post(`/groups/${g.id}/posts`, { content: text.trim() }))) {
      setText("");
      setPage(1);
      q.reload();
    }
  };
  return (
    <section aria-label="Posts">
      {g.is_member ? (
        <form className="rap-cm-write" onSubmit={(e) => void send(e)}>
          <Av name={user?.full_name || "You"} src={user?.avatar_url} s={52} />
          <textarea
            id="group-post"
            rows={text ? 3 : 1}
            aria-label="Group post"
            placeholder="Write something…"
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
          <div className="rap-cm-chips">
            {!text &&
              STARTERS.map(([label, start]) => (
                <button
                  key={label}
                  type="button"
                  onClick={() => {
                    setText(start);
                    document.getElementById("group-post")?.focus();
                  }}
                >
                  {label}
                </button>
              ))}
            {!!text && <Btn disabled={busy || !text.trim()}>{busy ? "Posting…" : "Post"}</Btn>}
          </div>
        </form>
      ) : (
        <div className="rap-cm-ask">
          <h2>Join to take part</h2>
          <Btn disabled={busy} onClick={onJoin}>
            Join group
          </Btn>
        </div>
      )}
      {!!q.error && <ErrorState title="Couldn’t load the discussion." onRetry={q.reload} />}
      {q.loading && !q.data && <LoadingState text="Loading discussion…" />}
      {q.data && !q.error && !posts.length && (
        <EmptyState
          icon="comment"
          title={`Welcome to ${g.name}`}
          text={g.is_member ? "Say hello and get it started." : "No posts yet."}
        />
      )}
      <ul className="rap-cm-posts">
        {posts.map((p) => (
          <li key={p.id} className="rap-ac-card">
            <header>
              <Av name={displayName(p.author ?? "")} s={48} src={p.author?.avatar_url} />
              <span>
                <a href={`#member/${p.author_id}`}>{displayName(p.author ?? "")}</a>
                {timeAgo(p.created_at)}
              </span>
              {(p.author_id === user?.id || manage) && (
                <button
                  type="button"
                  aria-label={`Delete post by ${displayName(p.author ?? "")}`}
                  onClick={() => setGone(p)}
                >
                  <Ic n="trash" s={20} />
                </button>
              )}
            </header>
            <MessageText text={p.content} />
          </li>
        ))}
      </ul>
      {(page > 1 || page * 50 < (q.data?.total ?? 0)) && (
        <nav aria-label="Post pages" className="rap-gig-acts">
          {page > 1 && (
            <Btn v="gray" onClick={() => setPage(page - 1)}>
              Newer posts
            </Btn>
          )}
          {page * 50 < (q.data?.total ?? 0) && <Btn onClick={() => setPage(page + 1)}>Older posts</Btn>}
        </nav>
      )}
      {gone && (
        <Sure
          title="Delete this post?"
          text="It disappears for everyone."
          yes="Delete post"
          busy={busy}
          onYes={() =>
            void run(() => api.delete(`/groups/${g.id}/posts/${gone.id}`), "Post deleted.").then((ok) => {
              if (!ok) return;
              setGone(null);
              q.reload();
            })
          }
          onClose={() => setGone(null)}
        />
      )}
    </section>
  );
}

function GroupEvents({ group: g }: { group: Group }) {
  const q = useApi<CommunityEvent[]>("/events", { when: "upcoming", group_id: g.id, limit: 100 });
  const plan = <Btn onClick={() => goRoute(`events/new?group=${g.id}`)}>Plan an event</Btn>;
  return (
    <section aria-label="Group events">
      {!!q.error && <ErrorState title="We couldn’t load events" onRetry={q.reload} />}
      {q.loading && !q.data && <LoadingState text="Loading events…" />}
      {q.data && !q.data.length && (
        <EmptyState
          icon="calendar"
          title="Nothing planned yet"
          text="Meet online or in person."
          action={g.is_member ? plan : undefined}
        />
      )}
      {!!q.data?.length && (
        <ul className="rap-cm-links">
          {q.data.map((e) => (
            <li key={e.id}>
              <a href={`#events/${e.id}`}>
                <DateBadge at={e.starts_at} />
                <span>
                  <b>{e.title}</b>
                  {new Date(e.starts_at).toLocaleTimeString(undefined, { timeStyle: "short" })} ·{" "}
                  {e.location || "Online"} · {e.going} going
                </span>
              </a>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function Members({ group: g }: { group: Group }) {
  const [page, setPage] = useState(1);
  const q = useApi<Member[]>(`/groups/${g.id}/members`, { page_size: 100, page });
  const rows = Array.isArray(q.data) ? q.data : [];
  if (statusOf(q.error) === 403)
    return <EmptyState icon="users" title="Join to see who’s here" text="Members are shown to members only." />;
  return (
    <section aria-label="Members">
      {!!q.error && <ErrorState title="Couldn’t load members." onRetry={q.reload} />}
      {q.loading && !q.data && <LoadingState text="Loading members…" />}
      <ul className="rap-cm-people">
        {rows.map((m) => (
          <li key={m.id}>
            <a href={`#member/${m.user_id}`}>
              <Av name={displayName(m.member ?? "")} src={m.member?.avatar_url} s={72} />
              <b>{displayName(m.member ?? "")}</b>
              {m.member?.headline && <span>{m.member.headline}</span>}
              {m.role && m.role !== "member" && (
                <em>{m.user_id === g.owner_id ? "Owner" : m.role === "admin" ? "Admin" : "Moderator"}</em>
              )}
            </a>
          </li>
        ))}
      </ul>
      {(page > 1 || (rows.length === 100 && page * 100 < g.member_count)) && (
        <nav aria-label="Member pages" className="rap-gig-acts">
          {page > 1 && (
            <Btn v="gray" onClick={() => setPage(page - 1)}>
              Previous members
            </Btn>
          )}
          {rows.length === 100 && page * 100 < g.member_count && (
            <Btn onClick={() => setPage(page + 1)}>More members</Btn>
          )}
        </nav>
      )}
    </section>
  );
}

function Manage({
  group: g,
  owner,
  run,
  busy,
  onChange,
}: {
  group: Group;
  owner: boolean;
  run: Run;
  busy: boolean;
  onChange: () => void;
}) {
  const [name, setName] = useState(g.name);
  const [about, setAbout] = useState(g.description ?? "");
  const [sure, setSure] = useState(false);
  const changed = (name.trim().length >= 2 && name.trim() !== g.name) || about !== (g.description ?? "");
  return (
    <>
      <GroupModeration groupId={g.id} ownerId={g.owner_id} onChange={onChange} />
      <section aria-labelledby="gr-set">
        <h2 id="gr-set">Group settings</h2>
        <form
          className="rap-ac-card rap-cm-new"
          onSubmit={(e) => {
            e.preventDefault();
            if (changed)
              void run(() => api.patch(`/groups/${g.id}`, { name: name.trim(), description: about }), "Group updated.");
          }}
        >
          <label>
            Name
            <input minLength={2} maxLength={120} value={name} onChange={(e) => setName(e.target.value)} />
          </label>
          <label>
            What is it about?
            <textarea rows={3} value={about} onChange={(e) => setAbout(e.target.value)} />
          </label>
          {changed && <Btn disabled={busy}>Save changes</Btn>}
        </form>
        <SwitchCard
          icon="lock"
          tone={2}
          title="Private group"
          text="You say yes to each new member. Posts stay inside the group."
          on={g.is_private}
          busy={busy}
          onChange={(on) =>
            void run(
              () => api.patch(`/groups/${g.id}`, { is_private: on }),
              on ? "The group is private now." : "The group is public now.",
            )
          }
        />
        {owner && (
          <button type="button" className="rap-ct-end" onClick={() => setSure(true)}>
            Delete this group
          </button>
        )}
      </section>
      {sure && (
        <Sure
          title={`Delete ${g.name}?`}
          text="Its posts, members and events go away for everyone. This can’t be undone."
          yes="Delete group"
          no="Keep it"
          busy={busy}
          onYes={() =>
            void api
              .delete(`/groups/${g.id}`)
              .then(() => goRoute("groups"))
              .catch((e) => void run(() => Promise.reject(e)))
          }
          onClose={() => setSure(false)}
        />
      )}
    </>
  );
}
