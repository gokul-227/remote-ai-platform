"use client";

// Recruitment analytics (RAP-F-055): the organisation's own pipeline in aggregate — funnel by stage,
// time to each stage, where applicants came from, and how each job is doing. No names, only counts.
import { useEffect, useState } from "react";
import api, { extractErrorMessage } from "@/lib/api";
import { Card } from "./rap_kit";

type Totals = { applications: number; active: number; hired: number; rejected: number; closed: number };
export type HiringAnalyticsData = {
  days: number;
  totals: Totals;
  funnel: { key: string; label: string; current: number; reached: number }[];
  time_to_stage: { key: string; label: string; median_days: number | null; count: number }[];
  sources: { key: string; label: string; count: number }[];
  jobs: { job_id: string; title: string; is_active: boolean; totals: Totals; median_days_to_hire: number | null }[];
  truncated: boolean;
};

const WINDOWS = [30, 90, 365];
const days = (n: number | null) => (n == null ? "—" : `${n} ${n === 1 ? "day" : "days"}`);

export function HiringAnalytics() {
  const [span, setSpan] = useState(90);
  const [result, setResult] = useState<{ days: number; data?: HiringAnalyticsData; error?: string; none?: boolean } | null>(null);
  useEffect(() => {
    let live = true;
    api
      .get<HiringAnalyticsData>("/companies/me/hiring-analytics", { params: { days: span } })
      .then((r) => live && setResult({ days: span, data: r.data }))
      .catch((e) => {
        if (!live) return;
        if (e?.response?.status === 404) setResult({ days: span, none: true });
        else setResult({ days: span, error: extractErrorMessage(e, "We couldn’t load the hiring analytics.") });
      });
    return () => {
      live = false;
    };
  }, [span]);

  const current = result?.days === span ? result : null;
  if (current?.none) return null;
  const d = current?.data;
  const top = Math.max(1, ...(d?.funnel.map((f) => f.reached) ?? [1]));
  return (
    <Card c="mb-4" p="p-4">
      <section aria-labelledby="hiring-analytics-title">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="hiring-analytics-title">Hiring analytics</h2>
          <label className="text-sm">
            Applications from the last{" "}
            <select className="rounded border border-slate-300 p-1" value={span} onChange={(e) => setSpan(Number(e.target.value))}>
              {WINDOWS.map((n) => (
                <option key={n} value={n}>
                  {n} days
                </option>
              ))}
            </select>
          </label>
        </div>
        {current?.error && (
          <p role="alert" className="mt-2 text-sm text-red-700">
            {current.error}
          </p>
        )}
        {!current && <p className="mt-2 text-sm">Loading…</p>}
        {d && d.totals.applications === 0 && (
          <p className="mt-2 text-sm text-slate-600">No applications in this period yet.</p>
        )}
        {d && d.totals.applications > 0 && (
          <>
            <p className="mt-2 text-sm">
              {d.totals.applications} applications · {d.totals.active} in progress · {d.totals.hired} hired ·{" "}
              {d.totals.rejected} not selected · {d.totals.closed} withdrawn or cancelled
            </p>
            {d.truncated && <p className="text-xs text-slate-600">Counted from the most recent 20,000 applications.</p>}
            <h3 className="mt-4 text-sm font-semibold">Funnel</h3>
            <ol className="mt-1 space-y-1 text-sm" aria-label="Applications that reached each stage">
              {d.funnel.map((f) => (
                <li key={f.key} className="grid grid-cols-[8rem_1fr_auto] items-center gap-2">
                  <span>{f.label}</span>
                  <span className="h-2 rounded bg-slate-100" aria-hidden>
                    <span className="block h-2 rounded bg-brand" style={{ width: `${(f.reached / top) * 100}%` }} />
                  </span>
                  <span>
                    {f.reached} reached · {f.current} now
                  </span>
                </li>
              ))}
            </ol>
            <div className="mt-4 grid gap-4 md:grid-cols-2">
              <div>
                <h3 className="text-sm font-semibold">Median time from applying</h3>
                <ul className="mt-1 text-sm">
                  {d.time_to_stage.map((t) => (
                    <li key={t.key}>
                      {t.label}: {days(t.median_days)}
                      {t.count > 0 && <span className="text-slate-500"> ({t.count})</span>}
                    </li>
                  ))}
                </ul>
              </div>
              <div>
                <h3 className="text-sm font-semibold">Where applicants came from</h3>
                <ul className="mt-1 text-sm">
                  {d.sources.map((s) => (
                    <li key={s.key}>
                      {s.label}: {s.count}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
            <h3 className="mt-4 text-sm font-semibold">By job</h3>
            <div className="overflow-x-auto">
              <table className="mt-1 w-full text-sm">
                <thead>
                  <tr className="text-left">
                    <th scope="col">Job</th>
                    <th scope="col">Applications</th>
                    <th scope="col">In progress</th>
                    <th scope="col">Hired</th>
                    <th scope="col">Median time to hire</th>
                  </tr>
                </thead>
                <tbody>
                  {d.jobs.map((j) => (
                    <tr key={j.job_id}>
                      <th scope="row" className="text-left font-normal">
                        {j.title}
                        {!j.is_active && <span className="text-slate-500"> (closed)</span>}
                      </th>
                      <td>{j.totals.applications}</td>
                      <td>{j.totals.active}</td>
                      <td>{j.totals.hired}</td>
                      <td>{days(j.median_days_to_hire)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>
    </Card>
  );
}
