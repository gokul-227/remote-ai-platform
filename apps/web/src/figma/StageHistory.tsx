"use client";
import { useEffect, useState } from "react";
import api from "@/lib/api";

type Stage = { key: string; label: string };
type CardT = { application_id: string; full_name: string | null; status: string; stage: string };
/** One job's stages and who is in them (RAP-F-050). Professionals only ever see the coarse status. */
export type Pipeline = { job_id: string; stages: Stage[]; cards: CardT[]; closed: CardT[] };
type Event = {
  id: string;
  from_stage: string | null;
  to_stage: string;
  note: string | null;
  actor_name: string | null;
  created_at: string;
};

/** Every move of one application: who, when, from where to where, with the note. */
export function StageHistory({ id, labels }: { id: string; labels: Record<string, string> }) {
  const [rows, setRows] = useState<Event[] | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    api
      .get<Event[]>(`/applications/${encodeURIComponent(id)}/stage-history`)
      .then((r) => setRows(Array.isArray(r.data) ? r.data : []))
      .catch(() => setError(true));
  }, [id]);
  if (error) return <p className="text-xs text-red-700">We couldn’t load the history.</p>;
  if (!rows) return <p className="text-xs">Loading history…</p>;
  if (!rows.length) return <p className="text-xs text-slate-600">No moves yet.</p>;
  return (
    <ol className="mt-1 space-y-1 text-xs text-slate-600">
      {rows.map((e) => (
        <li key={e.id}>
          {new Date(e.created_at).toLocaleDateString()}: {e.from_stage ? (labels[e.from_stage] ?? e.from_stage) : "—"} →{" "}
          {labels[e.to_stage] ?? e.to_stage}
          {e.actor_name ? ` by ${e.actor_name}` : ""}
          {e.note ? ` · “${e.note}”` : ""}
        </li>
      ))}
    </ol>
  );
}
