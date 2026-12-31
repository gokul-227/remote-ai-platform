"use client";

// Talent pools (RAP-F-056): the organisation's private lists of people to come back to, with tags.
// AddToPool sits on applicant and profile views; TalentPools is the screen that manages them.
import { useCallback, useEffect, useState } from "react";
import api, { extractErrorMessage } from "@/lib/api";
import { Btn, Card } from "./rap_kit";
import { displayName } from "./live";
import { OrgSwitcher } from "./OrgSwitcher";
import { Page } from "./home/shared";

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
  if (none) return <p className="mt-3 text-xs text-slate-600">Talent pools belong to an organisation you hire for.</p>;
  if (!pools) return null;
  const add = async () => {
    if (!pick) return;
    setError(null);
    try {
      const res = await api.put<PersonPool[]>(
        `${BASE}/${encodeURIComponent(pick)}/members/${encodeURIComponent(userId)}`,
        { tags: splitTags(tags) },
      );
      setMine(res.data);
      setPick("");
      setTags("");
    } catch (e) {
      setError(extractErrorMessage(e, "We couldn’t add them to the pool."));
    }
  };
  return (
    <div className="mt-3 text-sm" aria-label={`Talent pools for ${name}`} role="group">
      <p className="font-semibold">Talent pools</p>
      {mine.length > 0 ? (
        <ul className="mt-1 space-y-0.5">
          {mine.map((p) => (
            <li key={p.pool_id}>
              {p.name}
              {!!p.tags?.length && <span className="text-slate-500"> · {p.tags.join(", ")}</span>}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-slate-600">Not in any of your pools.</p>
      )}
      {pools.length === 0 ? (
        <p className="mt-1 text-xs text-slate-600">Create a pool under Hiring → Talent pools to keep people for later.</p>
      ) : (
        <div className="mt-1 flex flex-wrap items-end gap-2">
          <label className="text-xs">
            Pool
            <select className="block rounded border border-slate-300 p-1" value={pick} onChange={(e) => setPick(e.target.value)}>
              <option value="">Choose a pool…</option>
              {pools.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
          <label className="text-xs">
            Tags (comma separated)
            <input className="block rounded border border-slate-300 p-1" value={tags} onChange={(e) => setTags(e.target.value)} />
          </label>
          <Btn type="button" sm v="outline" disabled={!pick} onClick={add}>
            {mine.some((p) => p.pool_id === pick) ? "Update tags" : "Add to pool"}
          </Btn>
        </div>
      )}
      {error && (
        <p role="alert" className="text-red-700">
          {error}
        </p>
      )}
      <p className="mt-1 text-xs text-slate-500">Only your organisation sees its pools; people are not told.</p>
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
  const tags = Array.from(new Set((rows ?? []).flatMap((m) => m.tags))).sort();
  const shown = (rows ?? []).filter((m) => !tag || m.tags.includes(tag));
  return (
    <div className="mt-2">
      {error && (
        <p role="alert" className="text-sm text-red-700">
          {error}
        </p>
      )}
      {rows && rows.length === 0 && <p className="text-sm text-slate-600">Nobody here yet. Add people from Applicants or a profile.</p>}
      {tags.length > 0 && (
        <label className="text-sm">
          Tag{" "}
          <select className="rounded border border-slate-300 p-1" value={tag} onChange={(e) => setTag(e.target.value)}>
            <option value="">All</option>
            {tags.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </label>
      )}
      <ul className="mt-2 space-y-2">
        {shown.map((m) => (
          <li key={m.user_id} className="flex items-start justify-between gap-2 rounded border border-slate-200 p-2 text-sm">
            <span>
              <b>{displayName(m.full_name ?? "")}</b>
              <span className="block text-slate-600">{m.headline || m.primary_role || m.skills.slice(0, 4).join(", ")}</span>
              {m.tags.length > 0 && <span className="block text-xs text-slate-500">{m.tags.join(", ")}</span>}
            </span>
            <button type="button" className="text-xs font-semibold text-link" onClick={() => remove(m)}>
              Remove {displayName(m.full_name ?? "")}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function TalentPools() {
  const [pools, setPools] = useState<Pool[] | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(() => {
    api
      .get<Pool[]>(BASE)
      .then((r) => {
        setPools(Array.isArray(r.data) ? r.data : []);
        setError(null);
      })
      .catch((e) => setError(extractErrorMessage(e, "We couldn’t load your talent pools.")));
  }, []);
  useEffect(load, [load]);
  const create = async () => {
    if (!name.trim()) return;
    try {
      const res = await api.post<Pool>(BASE, { name: name.trim() });
      setName("");
      setOpen(res.data.id);
      load();
    } catch (e) {
      setError(extractErrorMessage(e, "We couldn’t create the pool."));
    }
  };
  const rename = async (p: Pool) => {
    const next = window.prompt("New name for the pool", p.name)?.trim();
    if (!next || next === p.name) return;
    try {
      await api.patch(`${BASE}/${encodeURIComponent(p.id)}`, { name: next });
      load();
    } catch (e) {
      setError(extractErrorMessage(e, "We couldn’t rename the pool."));
    }
  };
  const remove = async (p: Pool) => {
    if (!window.confirm(`Delete “${p.name}”? The people in it stay on the platform; only this list goes.`)) return;
    try {
      await api.delete(`${BASE}/${encodeURIComponent(p.id)}`);
      if (open === p.id) setOpen(null);
      load();
    } catch (e) {
      setError(extractErrorMessage(e, "We couldn’t delete the pool."));
    }
  };
  return (
    <Page title="Talent pools" sub="Keep people you'd like to hire later, with your team's tags">
      <OrgSwitcher />
      {error && (
        <p role="alert" className="mb-2 text-sm text-red-700">
          {error}
        </p>
      )}
      <Card c="mb-4" p="p-3">
        <label className="text-sm font-semibold" htmlFor="new-pool">
          New pool
        </label>
        <div className="mt-1 flex gap-2">
          <input
            id="new-pool"
            className="flex-1 rounded border border-slate-300 p-1 text-sm"
            maxLength={80}
            placeholder="For example: Strong writers"
            value={name}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && create()}
          />
          <Btn type="button" sm onClick={create}>
            Create pool
          </Btn>
        </div>
        <p className="mt-1 text-xs text-slate-500">Only your organisation sees its pools; people are not told.</p>
      </Card>
      {pools && pools.length === 0 && <p className="text-sm text-slate-600">No pools yet.</p>}
      <div className="space-y-3">
        {(pools ?? []).map((p) => (
          <Card key={p.id} p="p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                className="text-left font-semibold"
                aria-expanded={open === p.id}
                onClick={() => setOpen(open === p.id ? null : p.id)}
              >
                {p.name} <span className="font-normal text-slate-500">({p.members})</span>
              </button>
              <span className="flex gap-3 text-xs">
                <button type="button" className="text-link" onClick={() => rename(p)}>
                  Rename
                </button>
                <button type="button" className="text-link" onClick={() => remove(p)}>
                  Delete
                </button>
              </span>
            </div>
            {open === p.id && <PoolMembers pool={p} onChange={load} />}
          </Card>
        ))}
      </div>
    </Page>
  );
}
