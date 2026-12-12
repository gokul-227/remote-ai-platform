"use client";

import { useEffect } from "react";
import api from "@/lib/api";
import { useApi } from "./live";
import { Card, Ic } from "./rap_kit";

type Kind = "profile" | "job" | "post";
const sent = new Set<string>();

/**
 * Count one view of a profile, job or post (once per page load and item). Fire and forget:
 * analytics must never slow down or break the page. The server dedupes per viewer and day,
 * ignores owners and private content, and never reveals who viewed.
 */
export function useTrackView(kind: Kind, id: string | null | undefined) {
  useEffect(() => {
    if (!id) return;
    const key = `${kind}:${id}`;
    if (sent.has(key)) return;
    sent.add(key);
    api.post("/analytics/views", { kind, target_id: id }).catch(() => {});
  }, [kind, id]);
}

/** For server-rendered public pages (e.g. a shared post). */
export function ViewBeacon({ kind, id }: { kind: Kind; id: string }) {
  useTrackView(kind, id);
  return null;
}

type Windowed = { last_7_days: number; last_30_days: number; last_90_days: number };
type Mine = {
  profile_views: Windowed;
  post_views: Windowed;
  jobs: { job_id: string; title: string; views_30_days: number; applicants: number }[];
  top_posts: { post_id: string; excerpt: string; views_30_days: number }[];
};

/** Counts of views of the member's own profile, posts and job postings. */
export function MyAnalyticsCard({ focus = "profile" }: { focus?: "profile" | "jobs" }) {
  const q = useApi<Mine>("/analytics/me");
  const d = q.data;
  if (!d) return null;
  const stat = (label: string, w: Windowed) => (
    <div className="rap-stat" key={label}>
      <span className="text-xs text-slate-500">{label}</span>
      <b className="text-xl">{w.last_30_days.toLocaleString()}</b>
      <span className="text-xs text-slate-500">
        {w.last_7_days.toLocaleString()} this week · {w.last_90_days.toLocaleString()} in 90 days
      </span>
    </div>
  );
  return (
    <Card c="rap-analytics-card">
      <div className="mb-3 flex items-center gap-2">
        <Ic n="chart" s={18} />
        <h2 className="text-base font-semibold">Your analytics</h2>
        <span className="ml-auto text-xs text-slate-500">Last 30 days · only you can see this</span>
      </div>
      {focus === "profile" && (
        <div className="rap-analytics-stats">
          {stat("Profile views", d.profile_views)}
          {stat("Post views", d.post_views)}
        </div>
      )}
      {focus === "jobs" &&
        (d.jobs.length ? (
          <table className="rap-analytics-table">
            <thead>
              <tr>
                <th>Job posting</th>
                <th>Views</th>
                <th>Applicants</th>
              </tr>
            </thead>
            <tbody>
              {d.jobs.map((j) => (
                <tr key={j.job_id}>
                  <td>{j.title}</td>
                  <td>{j.views_30_days.toLocaleString()}</td>
                  <td>{j.applicants.toLocaleString()}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="text-sm text-slate-500">Views and applicants for your job postings will appear here.</p>
        ))}
    </Card>
  );
}
