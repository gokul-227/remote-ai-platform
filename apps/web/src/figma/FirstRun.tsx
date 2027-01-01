import type { ReactNode } from "react";
import { useApi } from "./live";

/** New members without any activity see the job tasks first; the screen they asked for follows below. */
export function FirstRun({ children }: { children: ReactNode }) {
  const saved = useApi<unknown[]>("/saved-jobs", { limit: 1 });
  const applications = useApi<unknown[]>("/applications/me", { limit: 1 });
  const external = useApi<unknown[]>("/applications/external");
  const connections = useApi<unknown[]>("/connections", { limit: 1 });
  const projects = useApi<unknown[]>("/projects");
  const activity = [saved, applications, external, connections, projects];
  const active = activity.some(q => q.error || q.data?.length);
  const waiting = activity.some(q => q.loading && !q.data);
  // The children keep their place in the tree, so the screen is not reset when the panel comes or goes.
  return <>{active || waiting ? null : <section className="rap-panel mb-4 min-w-0 p-4" aria-labelledby="first-jobs">
    <h2 id="first-jobs" className="text-xl font-bold">Jobs for you</h2>
    <p className="my-3">Browse open roles or add your resume to get job matches.</p>
    <div className="flex flex-wrap gap-2">
      <a className="rap-pill-btn primary" href="#jobs">Browse jobs</a>
      <a className="rap-pill-btn" href="#jobs">Create a job alert</a>
      <a className="rap-pill-btn" href="#onboarding/resume">Upload your resume</a>
      <a className="rap-pill-btn" href="#applications">Job tracker</a>
    </div>
    <p className="mt-4">To set an alert, choose your filters in Jobs and turn on Job alert.</p>
  </section>}{children}</>;
}
