"use client";

// Candidate comparison (RAP-F-053): two to four applicants side by side, with the same data as the
// single view (match breakdown, skills, rate, screening answers) plus the team's scorecards.
import { type ReactNode, useEffect, useState } from "react";
import api, { extractErrorMessage } from "@/lib/api";
import { displayName } from "./live";
import { RECOMMENDATIONS } from "./Scorecards";

export const MAX_COMPARE = 4;

type Question = { id: string; question: string; type?: string };
type Row = {
  application: { id: string; answers?: { question_id: string; answer: string }[] };
  job: { title: string; screening_questions?: Question[] | null };
  stage: string | null;
  candidate: {
    full_name: string | null;
    headline: string | null;
    skills: string[];
    years_of_experience: number;
    location: string | null;
    hourly_rate: number | null;
  };
  match: {
    overall_score: number;
    skill_score: number;
    experience_score: number;
    timezone_score: number;
    availability_score: number;
    matching_skills: string[];
    missing_skills: string[];
  } | null;
  averages: { criterion: string; average: number; count: number }[];
  recommendations: Record<string, number>;
};

const pct = (n: number | undefined) => (n == null ? "—" : `${Math.round(n)}%`);

export function CompareCandidates({ ids, onClose }: { ids: string[]; onClose: () => void }) {
  const key = ids.join(",");
  // Results are kept with the ids they answer, so a new selection shows "Loading…" instead of old rows.
  const [result, setResult] = useState<{ key: string; rows?: Row[]; error?: string } | null>(null);
  useEffect(() => {
    let live = true;
    api
      .get<Row[]>("/applications/compare", { params: { ids: key } })
      .then((r) => live && setResult({ key, rows: Array.isArray(r.data) ? r.data : [] }))
      .catch((e) => live && setResult({ key, error: extractErrorMessage(e, "We couldn’t compare these candidates.") }));
    return () => {
      live = false;
    };
  }, [key]);
  const current = result?.key === key ? result : null;
  const rows = current?.rows ?? null;
  const error = current?.error ?? null;

  const questions = new Map<string, string>();
  for (const r of rows ?? [])
    for (const q of r.job.screening_questions ?? []) if (q.type !== "file") questions.set(q.id, q.question);
  const criteria = new Map<string, string>();
  for (const r of rows ?? []) for (const a of r.averages) if (!criteria.has(a.criterion.toLowerCase())) criteria.set(a.criterion.toLowerCase(), a.criterion);
  // A row that is empty for everyone says nothing, so it is left out.
  const line = (label: string, cell: (r: Row) => ReactNode) =>
    (rows ?? []).every((r) => [null, undefined, "", "—"].includes(cell(r) as string | null)) ? null : (
    <tr>
      <th scope="row" className="p-2 text-left align-top font-semibold">
        {label}
      </th>
      {(rows ?? []).map((r) => (
        <td key={r.application.id} className="p-2 align-top">
          {cell(r)}
        </td>
      ))}
    </tr>
  );

  return (
    <section className="rap-emp-card rap-emp-comparebox" aria-labelledby="compare-title">
      <div className="flex items-center justify-between">
        <h2 id="compare-title" className="text-lg font-bold">
          Compare candidates
        </h2>
        <button type="button" className="text-sm font-semibold text-link" onClick={onClose}>
          Close comparison
        </button>
      </div>
      {error && (
        <p role="alert" className="text-sm text-red-700">
          {error}
        </p>
      )}
      {!rows && !error && <p className="text-sm">Loading…</p>}
      {rows && (
        <div className="overflow-x-auto">
          <table className="mt-2 w-full text-sm">
            <thead>
              <tr>
                <th scope="col" className="p-2 text-left">
                  <span className="sr-only">Detail</span>
                </th>
                {rows.map((r) => (
                  <th key={r.application.id} scope="col" className="p-2 text-left">
                    {displayName(r.candidate.full_name ?? "")}
                    <span className="block font-normal text-slate-500">{r.candidate.headline || r.job.title}</span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {line("Job", (r) => r.job.title)}
              {line("Match", (r) => pct(r.match?.overall_score))}
              {line("Skills match", (r) => pct(r.match?.skill_score))}
              {line("Experience match", (r) => pct(r.match?.experience_score))}
              {line("Time zone match", (r) => pct(r.match?.timezone_score))}
              {line("Availability match", (r) => pct(r.match?.availability_score))}
              {line("Skills", (r) => r.candidate.skills.join(", ") || "—")}
              {line("Missing skills", (r) => r.match?.missing_skills.join(", ") || "—")}
              {line("Experience", (r) => (r.candidate.years_of_experience ? `${r.candidate.years_of_experience} yrs` : "—"))}
              {line("Location", (r) => r.candidate.location || "—")}
              {line("Rate", (r) => (r.candidate.hourly_rate != null ? `USD ${r.candidate.hourly_rate}/hr` : "—"))}
              {Array.from(questions).map(([id, q]) =>
                line(q, (r) => r.application.answers?.find((a) => a.question_id === id)?.answer || "—"),
              )}
              {Array.from(criteria).map(([k, c]) =>
                line(`Scorecards: ${c}`, (r) => {
                  const a = r.averages.find((x) => x.criterion.toLowerCase() === k);
                  return a ? `${a.average}/5 (${a.count})` : "—";
                }),
              )}
              {line("Recommendations", (r) =>
                Object.entries(r.recommendations)
                  .map(([k, n]) => `${RECOMMENDATIONS[k] ?? k} ${n}`)
                  .join(", ") || "—",
              )}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
