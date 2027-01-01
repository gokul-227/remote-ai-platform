import { useEffect, useState } from "react";
import api from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { Av, Modal } from "../rap_kit";
import { Ic } from "../icons";
import { displayName, useApi } from "../live";

export type PickedPerson = { id: string; name: string; avatar_url?: string | null; headline?: string | null };
type Summary = { id: string; full_name?: string | null; display_name?: string; avatar_url?: string | null; headline?: string | null };

/**
 * Choose a person: your connections first, and anyone on the platform by name.
 * `connectedOnly` limits the list to connections (channels and meetings need that).
 */
export function PeoplePicker({
  title,
  action,
  connectedOnly = false,
  exclude = [],
  onPick,
  onClose,
}: {
  title: string;
  action: string;
  connectedOnly?: boolean;
  exclude?: string[];
  onPick: (p: PickedPerson) => void | Promise<void>;
  onClose: () => void;
}) {
  const { user } = useAuth();
  const conns = useApi<{ sender_id: string; sender?: Summary; receiver?: Summary }[]>("/connections", {
    status: "ACCEPTED",
    limit: 200,
  });
  const [term, setTerm] = useState("");
  const [hits, setHits] = useState<{ term: string; rows: PickedPerson[] } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const t = term.trim().toLowerCase();
  const mine: PickedPerson[] = (conns.data ?? [])
    .map((c) => (c.sender_id === user?.id ? c.receiver : c.sender))
    .filter((p): p is Summary => !!p)
    .map((p) => ({ id: p.id, name: displayName(p), avatar_url: p.avatar_url, headline: p.headline }));
  useEffect(() => {
    if (connectedOnly || t.length < 2) return;
    let live = true;
    const timer = setTimeout(() => {
      api
        .get<{ id: string; full_name: string; avatar_url?: string | null; headline?: string | null }[]>("/members", {
          params: { q: t, limit: 12, exclude_connected: false },
        })
        .then((r) =>
          live &&
          setHits({ term: t, rows: (r.data ?? []).map((m) => ({ id: m.id, name: displayName(m), avatar_url: m.avatar_url, headline: m.headline })) }),
        )
        .catch(() => live && setHits({ term: t, rows: [] }));
    }, 250);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [t, connectedOnly]);
  const found = !connectedOnly && t.length >= 2 && hits?.term === t ? hits.rows : null;
  const skip = new Set([...(exclude ?? []), user?.id ?? ""]);
  const yours = mine.filter((p) => !skip.has(p.id) && p.name.toLowerCase().includes(t));
  const others = (found ?? []).filter((p) => !skip.has(p.id) && !mine.some((m) => m.id === p.id));
  const row = (p: PickedPerson) => (
    <li key={p.id}>
      <button
        type="button"
        disabled={!!busy}
        onClick={async () => {
          setBusy(p.id);
          try {
            await onPick(p);
          } finally {
            setBusy(null);
          }
        }}
      >
        <Av name={p.name} src={p.avatar_url} s={44} />
        <span>
          <b>{p.name}</b>
          {p.headline && <small>{p.headline}</small>}
        </span>
        <em>{busy === p.id ? "…" : action}</em>
      </button>
    </li>
  );
  return (
    <Modal open onClose={onClose} title={title}>
      <div className="rap-pick">
        <label className="rap-pick-find">
          <Ic n="search" s={18} />
          <input
            autoFocus
            type="search"
            aria-label="Search people by name"
            placeholder={connectedOnly ? "Search your connections" : "Search by name"}
            value={term}
            onChange={(e) => setTerm(e.target.value)}
          />
        </label>
        {conns.loading && !conns.data && <p className="rap-pick-note">Loading your connections…</p>}
        {!!conns.error && (
          <p role="alert" className="rap-pick-note">
            Your connections could not be loaded. <button onClick={conns.reload}>Try again</button>
          </p>
        )}
        {yours.length > 0 && (
          <>
            <h3>Your connections</h3>
            <ul>{yours.map(row)}</ul>
          </>
        )}
        {others.length > 0 && (
          <>
            <h3>Other members</h3>
            <ul>{others.map(row)}</ul>
          </>
        )}
        {conns.data && !yours.length && !others.length && (
          <p className="rap-pick-note">
            {connectedOnly
              ? t
                ? "None of your connections match that name."
                : "You can add people you are connected with. Connect with people in People first."
              : t.length < 2
                ? mine.length
                  ? "No connections left to add. Type a name to find other members."
                  : "Type at least two letters of a name."
                : found === null
                  ? "Searching…"
                  : "Nobody matches that name."}
          </p>
        )}
      </div>
    </Modal>
  );
}
