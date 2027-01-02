"use client";

// Talent pools (RAP-F-056): the organisation's private lists of people to come back to, with tags.
// AddToPool sits on applicant and profile views; TalentPools is the screen that manages them.
import { useCallback, useEffect, useState } from "react";
import api, { extractErrorMessage } from "@/lib/api";
import { Av, Btn, Field, Ic, Modal, inputCls, TitleBand } from "./rap_kit";
import { displayName, goRoute } from "./live";
import { OrgSetup, needsOrganisation } from "./OrgSetup";
import { OrgSwitcher } from "./OrgSwitcher";
import { EmptyState, ErrorState, LoadingState } from "./States";

type Pool = { id: string; name: string; members: number };
type PersonPool = { pool_id: string; name: string; tags: string[] };
type Member = {
  user_id: string;
  full_name: string | null;
  headline: string | null;
  primary_role: string | null;
  skills: string[];
  tags: string[];
  added_at: string;
};

const BASE = "/companies/me/talent-pools";
const splitTags = (s: string) =>
  s
    .split(",")
    .map((t) => t.trim())
    .filter(Boolean)
    .slice(0, 10);

export function AddToPool({ userId, name }: { userId: string; name: string }) {
  const [pools, setPools] = useState<Pool[] | null>(null);
  const [mine, setMine] = useState<PersonPool[]>([]);
  const [pick, setPick] = useState("");
  const [tags, setTags] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [none, setNone] = useState(false);
  const [fresh, setFresh] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let live = true;
    Promise.all([api.get<Pool[]>(BASE), api.get<PersonPool[]>(`${BASE}/people/${encodeURIComponent(userId)}`)])
      .then(([p, m]) => {
        if (!live) return;
        setPools(Array.isArray(p.data) ? p.data.filter((x) => x?.id && x?.name) : []);
        setMine(Array.isArray(m.data) ? m.data.filter((x) => x?.pool_id) : []);
      })
      .catch(() => live && setNone(true)); // no organisation, or no hiring role in it
    return () => {
      live = false;
    };
  }, [userId]);
  if (none) return <p className="mt-3 text-sm text-slate-600">Talent pools belong to an organisation you hire for.</p>;
  if (!pools) return <p role="status">Loading your pools…</p>;
  const put = async (pool: string) => {
    const res = await api.put<PersonPool[]>(
      `${BASE}/${encodeURIComponent(pool)}/members/${encodeURIComponent(userId)}`,
      { tags: splitTags(tags) },
    );
    setMine(res.data);
    setPick("");
    setTags("");
  };
  const save = async () => {
    if (busy || (!pick && !fresh.trim())) return;
    setError(null);
    setBusy(true);
    try {
      let pool = pick;
      if (!pool) {
        const made = (await api.post<Pool>(BASE, { name: fresh.trim() })).data;
        setPools([...pools, made]);
        setFresh("");
        // Kept selected, so trying again after a failure does not make a second pool.
        setPick(made.id);
        pool = made.id;
      }
      await put(pool);
    } catch (e) {
      setError(extractErrorMessage(e, "We couldn’t add them to the pool."));
    } finally {
      setBusy(false);
    }
  };
  const inPool = (id: string) => mine.find((m) => m.pool_id === id);
  return (
    <div className="rap-pool-add" aria-label={`Talent pools for ${name}`} role="group">
      {pools.length > 0 && (
        <div className="rap-pool-list">
          {pools.map((p) => {
            const at = inPool(p.id);
            return (
              <button
                key={p.id}
                type="button"
                aria-pressed={pick === p.id}
                onClick={() => {
                  setPick(pick === p.id ? "" : p.id);
                  setTags(at?.tags?.join(", ") ?? "");
                }}
              >
                <Ic n={at ? "check" : "bookmark"} s={20} />
                <span>
                  {p.name}
                  {at && <small>{["Saved here", ...(at.tags ?? [])].join(" · ")}</small>}
                </span>
              </button>
            );
          })}
        </div>
      )}
      {!pick && (
        <label>
          {pools.length ? "Or start a new pool" : "Name your first pool"}
          <input
            value={fresh}
            maxLength={80}
            placeholder="For example: Writers"
            onChange={(e) => setFresh(e.target.value)}
          />
        </label>
      )}
      {(pick || fresh.trim()) && (
        <label>
          Tags, separated by commas (optional)
          <input value={tags} placeholder="Senior, B2B" onChange={(e) => setTags(e.target.value)} />
        </label>
      )}
      <Btn type="button" disabled={busy || (!pick && !fresh.trim())} onClick={save}>
        {pick && inPool(pick) ? "Save tags" : "Save to pool"}
      </Btn>
      {error && (
        <p role="alert" className="text-red-700">
          {error}
        </p>
      )}
      <small>Only your organisation sees this. {name} is not told.</small>
    </div>
  );
}

function PoolMembers({ pool, onChange }: { pool: Pool; onChange: () => void }) {
  const [rows, setRows] = useState<Member[] | null>(null);
  const [tag, setTag] = useState("");
  const [error, setError] = useState<string | null>(null);
  const url = `${BASE}/${encodeURIComponent(pool.id)}/members`;
  const load = useCallback(() => {
    api
      .get<Member[]>(url)
      .then((r) => setRows(Array.isArray(r.data) ? r.data : []))
      .catch((e) => setError(extractErrorMessage(e, "We couldn’t load this pool.")));
  }, [url]);
  useEffect(load, [load]);
  const remove = async (m: Member) => {
    try {
      await api.delete(`${url}/${encodeURIComponent(m.user_id)}`);
      load();
      onChange();
    } catch (e) {
      setError(extractErrorMessage(e, "We couldn’t remove them."));
    }
  };
  const message = (m: Member) => {
    sessionStorage.setItem("rap-contact-id", m.user_id);
    goRoute("messenger");
  };
  const tags = Array.from(new Set((rows ?? []).flatMap((m) => m.tags))).sort();
  const shown = (rows ?? []).filter((m) => !tag || m.tags.includes(tag));
  if (error) return <ErrorState title={error} onRetry={() => (setError(null), load())} />;
  if (!rows) return <LoadingState text="Loading people…" />;
  return (
    <>
      {tags.length > 0 && (
        <div className="rap-gig-time" role="group" aria-label="Tags">
          {tags.map((t) => (
            <button key={t} type="button" aria-pressed={tag === t} onClick={() => setTag(tag === t ? "" : t)}>
              {t}
            </button>
          ))}
        </div>
      )}
      {rows.length === 0 ? (
        <EmptyState
          icon="pools"
          title="Nobody here yet"
          text="Open someone’s profile or an applicant and keep them in this pool."
          action={<Btn onClick={() => goRoute("talent")}>Find freelancers</Btn>}
        />
      ) : (
        <ul className="rap-gig-list">
          {shown.map((m) => {
            const name = displayName(m.full_name ?? "");
            return (
              <li key={m.user_id} className="rap-gig-item">
                <Av name={name} s={56} />
                <div>
                  <h2>
                    <a href={`#member/${encodeURIComponent(m.user_id)}`}>{name}</a>
                  </h2>
                  <p>{m.headline || m.primary_role || m.skills.slice(0, 4).join(", ")}</p>
                  {m.tags.length > 0 && <p>{m.tags.join(" · ")}</p>}
                </div>
                <div className="rap-gig-acts">
                  <Btn aria-label={`Message ${name}`} onClick={() => message(m)}>
                    Message
                  </Btn>
                  <Btn v="gray" aria-label={`Remove ${name}`} onClick={() => void remove(m)}>
                    Remove
                  </Btn>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}

export function TalentPools() {
  const [pools, setPools] = useState<Pool[] | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [editing, setEditing] = useState<{ pool: Pool; name: string } | null>(null);
  const [removing, setRemoving] = useState<Pool | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [noOrg, setNoOrg] = useState(false);
  const load = useCallback(() => {
    api
      .get<Pool[]>(BASE)
      .then((r) => {
        setPools(Array.isArray(r.data) ? r.data : []);
        setError(null);
      })
      .catch((e) => {
        if (needsOrganisation(e)) setNoOrg(true);
        else setError(extractErrorMessage(e, "We couldn’t load your talent pools."));
      });
  }, []);
  useEffect(load, [load]);
  const run = async (fn: () => Promise<unknown>, failed: string) => {
    try {
      await fn();
      setError(null);
      load();
      return true;
    } catch (e) {
      setError(extractErrorMessage(e, failed));
      return false;
    }
  };
  const create = () =>
    name.trim() &&
    run(async () => {
      const made = await api.post<Pool>(BASE, { name: name.trim() });
      setName("");
      setOpen(made.data.id);
    }, "We couldn’t create the pool.");
  const current = pools?.find((p) => p.id === open);
  if (noOrg) return <OrgSetup what="Talent pools" />;
  return (
    <div className="rap-ct rap-gig">
      {current ? (
        <>
          <button type="button" className="rap-ct-back" onClick={() => setOpen(null)}>
            <Ic n="back" s={18} />
            Talent pools
          </button>
          <header className="rap-ct-head">
            <h1>{current.name}</h1>
            <span className="rap-gig-acts">
              <Btn v="gray" onClick={() => setEditing({ pool: current, name: current.name })}>
                Rename
              </Btn>
              <Btn v="gray" onClick={() => setRemoving(current)}>
                Delete
              </Btn>
            </span>
          </header>
          <PoolMembers key={current.id} pool={current} onChange={load} />
        </>
      ) : (
        <>
          <TitleBand title="Talent pools" tone="pink" art="groups" />
          <OrgSwitcher />
          <form
            className="rap-gig-newpool"
            onSubmit={(e) => {
              e.preventDefault();
              void create();
            }}
          >
            <input
              aria-label="New pool"
              maxLength={80}
              placeholder="Name a new pool, like “Great writers”"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
            <Btn disabled={!name.trim()}>Create pool</Btn>
          </form>
          {!pools && !error && <LoadingState text="Loading your pools…" />}
          {pools && pools.length === 0 && (
            <EmptyState
              icon="pools"
              title="Keep good people close"
              text="Save people you’d like to hire later. Only your team sees it."
              action={<Btn onClick={() => goRoute("talent")}>Find freelancers</Btn>}
            />
          )}
          {pools && pools.length > 0 && (
            <ul className="rap-gig-pools">
              {pools.map((p, i) => (
                <li key={p.id} data-tone={i % 5}>
                  <button type="button" onClick={() => setOpen(p.id)}>
                    <Ic n="bookmark" s={28} />
                    <b>{p.name}</b>
                    <span>
                      {p.members} {p.members === 1 ? "person" : "people"}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
      {error && (
        <p role="alert" className="rap-gig-error">
          {error}
        </p>
      )}
      <Modal open={!!editing} onClose={() => setEditing(null)} title="Rename pool">
        {editing && (
          <form
            className="rap-gig-ask"
            onSubmit={(e) => {
              e.preventDefault();
              const next = editing.name.trim();
              if (!next) return;
              void run(
                () => api.patch(`${BASE}/${encodeURIComponent(editing.pool.id)}`, { name: next }),
                "We couldn’t rename the pool.",
              ).then((ok) => ok && setEditing(null));
            }}
          >
            <Field label="Name">
              <input
                className={inputCls}
                maxLength={80}
                value={editing.name}
                onChange={(e) => setEditing({ ...editing, name: e.target.value })}
              />
            </Field>
            <Btn disabled={!editing.name.trim()}>Save</Btn>
          </form>
        )}
      </Modal>
      <Modal open={!!removing} onClose={() => setRemoving(null)} title={`Delete “${removing?.name}”?`}>
        <p>The people stay on the platform. Only this list goes.</p>
        <div className="rap-gig-acts mt-4">
          <Btn
            onClick={() =>
              void run(
                () => api.delete(`${BASE}/${encodeURIComponent(removing!.id)}`),
                "We couldn’t delete the pool.",
              ).then((ok) => {
                setRemoving(null);
                if (ok) setOpen(null);
              })
            }
          >
            Delete pool
          </Btn>
          <Btn v="gray" onClick={() => setRemoving(null)}>
            Keep it
          </Btn>
        </div>
      </Modal>
    </div>
  );
}
