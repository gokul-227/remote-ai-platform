"use client";
// Groups: find one and join in one tap, or start your own.
import { useState, type FormEvent } from "react";
import api, { extractErrorMessage } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { Photo, photoFor } from "@/components/Photo";
import { GuestCommunity } from "../GuestCommunity";
import { Btn, Ic, Modal, Notice } from "../rap_kit";
import { EmptyState, ErrorState, LoadingState } from "../States";
import { goRoute, safeHref, useApi } from "../live";
import { SwitchCard } from "../account/parts";
import { CommunityHead, Pills, toneOf } from "./parts";
import { GroupPage } from "./GroupPage";

export type Group = {
  id: string;
  name: string;
  description?: string | null;
  tags?: string[];
  is_private: boolean;
  is_member?: boolean;
  my_role?: string | null;
  member_count: number;
  owner_id: string;
  banner_url?: string | null;
  public_page?: boolean;
};
type Page = { groups: Group[]; total?: number };
const SIZE = 50;

export const members = (n: number) => `${n} member${n === 1 ? "" : "s"}`;

/** The group's own picture when it has one, otherwise a fitting stock photo. */
export function GroupPicture({ group, sizes }: { group: Group; sizes?: string }) {
  const url = safeHref(group.banner_url ?? undefined);
  const [failed, setFailed] = useState("");
  return url && failed !== url ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      className="rap-pic-photo"
      src={url}
      alt=""
      loading="lazy"
      referrerPolicy="no-referrer"
      onError={() => setFailed(url)}
    />
  ) : (
    <Photo name={photoFor(`${group.name} group`, group.id)} sizes={sizes} />
  );
}

export function Groups({ initial }: { initial?: string | null } = {}) {
  const { user } = useAuth();
  const id =
    initial || (typeof window !== "undefined" ? window.location.hash.match(/^#groups\/([a-f0-9-]{36})$/i)?.[1] : null);
  if (!user) return <GuestCommunity />;
  return id ? <GroupPage key={id} id={id} /> : <GroupList />;
}

function GroupList() {
  const [tab, setTab] = useState("find");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const [create, setCreate] = useState(false);
  const [busy, setBusy] = useState("");
  const [notice, setNotice] = useState("");
  const list = useApi<Page>(tab === "mine" ? "/groups/me/joined" : "/groups", {
    search: q.trim() || undefined,
    page,
    page_size: SIZE,
  });
  const rows = list.data?.groups ?? [];
  const more = page * SIZE < (list.data?.total ?? 0);
  const join = async (g: Group) => {
    setBusy(g.id);
    try {
      await api.post(`/groups/${g.id}/join`);
      goRoute(`group/${g.id}`);
    } catch (e) {
      setNotice(extractErrorMessage(e, "Couldn’t join the group. Please try again."));
    } finally {
      setBusy("");
    }
  };
  return (
    <div className="rap-gig rap-ac rap-cm">
      <CommunityHead
        tone="violet"
        title="Groups"
        sub="Talk with people who do what you do."
        art="groups"
        search={{
          label: "Search groups",
          value: q,
          onChange: (v) => {
            setQ(v);
            setPage(1);
          },
        }}
        action={
          <Btn icon="plus" onClick={() => setCreate(true)}>
            Create group
          </Btn>
        }
      />
      <Pills
        label="Which groups"
        items={[
          ["find", "Discover"],
          ["mine", "Your groups"],
        ]}
        value={tab}
        onPick={(v) => {
          setTab(v);
          setPage(1);
        }}
      />
      {!!list.error && <ErrorState title="We couldn’t load groups" onRetry={list.reload} />}
      {list.loading && !list.data && <LoadingState text="Loading groups…" />}
      {list.data && !list.error && !rows.length && (
        <EmptyState
          icon="users"
          title={q ? "No group matches" : tab === "mine" ? "You haven’t joined a group yet" : "No groups yet"}
          text={
            q
              ? "Try another word, or start it yourself."
              : tab === "mine"
                ? "Find your people, or start your own."
                : "Start the first one."
          }
          action={
            tab === "mine" && !q ? (
              <Btn onClick={() => setTab("find")}>Discover groups</Btn>
            ) : (
              <Btn onClick={() => setCreate(true)}>Create a group</Btn>
            )
          }
          secondary={
            q ? (
              <Btn v="gray" onClick={() => setQ("")}>
                Clear search
              </Btn>
            ) : undefined
          }
        />
      )}
      {!!rows.length && (
        <ul className="rap-cm-grid">
          {rows.map((g) => (
            <li key={g.id} className="rap-cm-card" data-tone={toneOf(g.id)}>
              <div className="rap-cm-pic">
                <GroupPicture group={g} />
                {g.is_member && (
                  <em>
                    <Ic n="check" s={16} /> Joined
                  </em>
                )}
              </div>
              <div className="rap-cm-body">
                <h2>
                  <a href={`#group/${g.id}`}>{g.name}</a>
                </h2>
                {g.description && <p className="rap-cm-clip">{g.description}</p>}
                <p>
                  <Ic n={g.is_private ? "lock" : "users"} s={18} /> {members(g.member_count)}
                  {g.is_private ? " · Private" : ""}
                </p>
                <div className="rap-cm-answer">
                  {g.is_member || tab === "mine" ? (
                    <a href={`#group/${g.id}`}>Open</a>
                  ) : (
                    <button
                      type="button"
                      data-yes=""
                      aria-label={`Join ${g.name}`}
                      disabled={!!busy}
                      onClick={() => void join(g)}
                    >
                      {busy === g.id ? "Joining…" : "Join"}
                    </button>
                  )}
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
      {(page > 1 || more) && (
        <nav aria-label="Group pages" className="rap-gig-acts">
          {page > 1 && (
            <Btn v="gray" onClick={() => setPage(page - 1)}>
              Previous groups
            </Btn>
          )}
          {more && <Btn onClick={() => setPage(page + 1)}>More groups</Btn>}
        </nav>
      )}
      {create && <CreateGroup onClose={() => setCreate(false)} />}
      <Notice text={notice} onDismiss={() => setNotice("")} />
    </div>
  );
}

function CreateGroup({ onClose }: { onClose: () => void }) {
  const [name, setName] = useState("");
  const [about, setAbout] = useState("");
  const [closed, setClosed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (name.trim().length < 2) return setError("Give your group a name.");
    setBusy(true);
    setError("");
    const from = window.location.hash;
    try {
      const r = await api.post<{ id: string }>("/groups", {
        name: name.trim(),
        description: about.trim() || undefined,
        is_private: closed,
      });
      // Someone who has already moved to another page stays there.
      if (window.location.hash === from) goRoute(`group/${r.data.id}`);
    } catch (err) {
      setError(extractErrorMessage(err, "Couldn’t create the group. Please try again."));
      setBusy(false);
    }
  };
  return (
    <Modal open onClose={() => !busy && onClose()} title="Create a group">
      <form className="rap-cm-new" noValidate onSubmit={(e) => void save(e)}>
        <label>
          Group name
          <input
            autoFocus
            maxLength={120}
            placeholder="Remote designers in Europe"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </label>
        <label>
          What is it about?
          <textarea rows={3} value={about} onChange={(e) => setAbout(e.target.value)} />
        </label>
        <SwitchCard
          icon="lock"
          tone={2}
          title="Private group"
          text="You say yes to each new member."
          on={closed}
          onChange={setClosed}
        />
        {error && (
          <p role="alert" className="rap-gig-error">
            {error}
          </p>
        )}
        <Btn full disabled={busy}>
          {busy ? "Creating…" : "Create group"}
        </Btn>
      </form>
    </Modal>
  );
}
