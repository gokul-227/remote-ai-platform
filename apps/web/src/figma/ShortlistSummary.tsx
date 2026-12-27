"use client";

// AI shortlist summary for one job (RAP-F-054): strengths and gaps per active applicant, each citing
// the facts it rests on. A starting point; the team decides.
import { useEffect, useState } from "react";
import api, { extractErrorMessage } from "@/lib/api";
import { Btn } from "./rap_kit";
import { displayName } from "./live";

type Point = { text: string; facts: string[] };
type Candidate = {
  label: string;
  application_id: string;
  full_name: string | null;
  facts: Record<string, string>;
  strengths: Point[];
  gaps: Point[];
};
export type Summary = { summary: string; candidates: Candidate[]; dropped: number; created_at: string | null };

function Points({ title, points, facts }: { title: string; points: Point[]; facts: Record<string, string> }) {
  if (!points.length) return null;
  return (
    <>
      <p className="mt-1 font-semibold">{title}</p>
      <ul className="ml-4 list-disc">
        {points.map((p, i) => (
          <li key={i}>
            {p.text}{" "}
            <span className="text-slate-500">(from: {p.facts.map((f) => facts[f]).filter(Boolean).join("; ")})</span>
          </li>
        ))}
      </ul>
    </>
  );
}

export function ShortlistSummary({ jobId }: { jobId: string }) {
  const url = `/applications/jobs/${encodeURIComponent(jobId)}/shortlist-summary`;
  const [data, setData] = useState<Summary | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    api
      .get<Summary>(url)
      .then((r) => live && setData(r.data))
      .catch(() => undefined); // none yet
    return () => {
      live = false;
    };
  }, [url]);

  const run = async () => {
    setBusy(true);
    setError(null);
    try {
      setData((await api.post<Summary>(url)).data);
    } catch (e) {
      setError(extractErrorMessage(e, "We couldn’t summarise the shortlist."));
    }
    setBusy(false);
  };

  return (
    <div className="mb-3 rounded-lg border border-slate-200 bg-white p-3 text-sm" data-testid="shortlist-summary">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-semibold">Shortlist summary</p>
        <Btn type="button" sm v="outline" disabled={busy} onClick={run}>
          {busy ? "Summarising…" : data ? "Summarise again" : "Summarise the shortlist"}
        </Btn>
      </div>
      <p className="text-xs text-slate-600">
        A starting point; your team decides. Uses one AI call. Only the facts shown are sent: no names, locations or
        anything applicants wrote, and points about personal characteristics are removed.
      </p>
      {error && (
        <p role="alert" className="mt-1 text-red-700">
          {error}
        </p>
      )}
      {data && (
        <div className="mt-2">
          {data.summary && <p>{data.summary}</p>}
          {data.candidates.map((c) => (
            <div key={c.label} className="mt-2">
              <p className="font-semibold">
                {c.label}: {c.full_name ? displayName(c.full_name) : "No longer applying"}
              </p>
              <Points title="Strengths" points={c.strengths} facts={c.facts} />
              <Points title="Gaps" points={c.gaps} facts={c.facts} />
            </div>
          ))}
          {data.dropped > 0 && (
            <p className="mt-2 text-xs text-slate-600">
              {data.dropped} {data.dropped === 1 ? "point was" : "points were"} left out because they didn’t rest on the
              listed facts.
            </p>
          )}
        </div>
      )}
    </div>
  );
}
