"use client";

// Recruitment analytics (RAP-F-055): the organisation's own pipeline in aggregate — funnel by stage,
// time to each stage, where applicants came from, and how each job is doing. No names, only counts.
import { useEffect, useState, type CSSProperties } from "react";
import api, { extractErrorMessage } from "@/lib/api";
import { LoadingState } from "./States";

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

const WINDOWS = [
  [30, "Month"],
  [90, "3 months"],
  [365, "Year"],
] as const;
const days = (n: number | null) => (n == null ? "—" : n < 1 ? "same day" : `${n} ${n === 1 ? "day" : "days"}`);

export function HiringAnalytics() {
  const [span, setSpan] = useState<number>(90);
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
  const came = Math.max(1, d?.sources.reduce((n, x) => n + x.count, 0) ?? 1);
  return (
    <section className="rap-ha" aria-labelledby="hiring-analytics-title">
      <div className="rap-ha-top">
        <h2 id="hiring-analytics-title">Your numbers</h2>
        <div role="group" aria-label="Period">
          {WINDOWS.map(([n, label]) => (
            <button key={n} type="button" aria-pressed={span === n} onClick={() => setSpan(n)}>
              {label}
            </button>
          ))}
        </div>
      </div>
      {current?.error && <p role="alert">{current.error}</p>}
      {!current && <LoadingState text="Counting…" />}
      {d && d.totals.applications === 0 && <p>No applications in this period yet.</p>}
      {d && d.totals.applications > 0 && (
        <>
          <ol className="rap-ha-path" aria-label="Applications that reached each stage">
            {d.funnel.map((f, i) => {
              const took = d.time_to_stage.find((t) => t.key === f.key && t.median_days != null);
              return (
                <li key={f.key} style={{ "--part": f.reached / top, "--i": i } as CSSProperties}>
                  <b>{f.reached}</b>
                  <span>{f.label}</span>
                  {took && <small>{days(took.median_days)}</small>}
                  <i aria-hidden="true" />
                </li>
              );
            })}
          </ol>
          <p>
            {d.totals.active} in progress · {d.totals.rejected} not selected · {d.totals.closed} withdrawn.
            {d.time_to_stage.some((t) => t.median_days != null) && " Days are the usual time from applying."}
            {d.truncated && " Counted from the most recent 20,000 applications."}
          </p>
          <div className="rap-ha-two">
            <div>
              <h3>Where they came from</h3>
              <ul className="rap-ha-from">
                {d.sources.map((s) => (
                  <li key={s.key} style={{ "--part": s.count / came } as CSSProperties}>
                    <span>{s.label}</span>
                    <b>{s.count}</b>
                    <i aria-hidden="true" />
                  </li>
                ))}
              </ul>
            </div>
            <div>
              <h3>By job</h3>
              <ul className="rap-ha-jobs">
                {d.jobs.map((j) => (
                  <li key={j.job_id}>
                    <a href={`#candidates?job=${encodeURIComponent(j.job_id)}`}>
                      <b>{j.title}</b>
                      <span>
                        {j.totals.applications} applied · {j.totals.hired} hired
                        {j.median_days_to_hire != null && ` (${days(j.median_days_to_hire)})`}
                        {!j.is_active && " · closed"}
                      </span>
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </>
      )}
    </section>
  );
}
