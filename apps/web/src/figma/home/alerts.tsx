import { useState } from "react";
import api, { extractErrorMessage } from "@/lib/api";
import { goRoute, useApi } from "../live";
import { Btn, Ic, Notice } from "../rap_kit";
import { MatchAlertControl } from "../MatchAlert";
import { ErrorState, LoadingState } from "../States";

type Often = "daily" | "weekly";
type Alert = { id: string; name: string; alerts?: boolean; frequency?: Often; params?: Record<string, unknown> };

/** The #jobs link for a saved search: the same filter names the screen uses (is_remote is implied). */
export function alertLink(params: Record<string, unknown> = {}) {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (k === "is_remote" || v === null || v === undefined) continue;
    for (const one of Array.isArray(v) ? v : [v]) q.append(k, String(one));
  }
  const s = q.toString();
  return "jobs" + (s ? "?" + s : "");
}

/** What a saved search looks for, in a few words (the keyword and place are usually already its name). */
function looksFor(params: Record<string, unknown> = {}) {
  return Object.entries(params)
    .filter(([k, v]) => !["is_remote", "sort"].includes(k) && v != null && v !== false)
    .flatMap(([k, v]) => (v === true ? [k.replaceAll("_", " ")] : ([] as unknown[]).concat(v).map(String)))
    .slice(0, 5);
}

/** Jobs › Job alerts: create one here, and every saved search to open, pause or delete (flows.md broken #11). */
export function JobAlerts() {
  const list = useApi<Alert[]>("/jobs/saved-searches");
  const rows = Array.isArray(list.data) ? list.data : [];
  const [what, setWhat] = useState("");
  const [where, setWhere] = useState("");
  const [often, setOften] = useState<Often>("daily");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState("");
  const act = async (id: string, run: () => Promise<unknown>, done: string) => {
    setBusy(id);
    try {
      await run();
      setNotice(done);
      list.reload();
      return true;
    } catch (e) {
      setNotice(extractErrorMessage(e, "That didn’t work. Please try again."));
      return false;
    } finally {
      setBusy("");
    }
  };
  const create = async () => {
    const query = what.trim();
    const location = where.trim();
    if (!query && !location) return;
    const ok = await act(
      "new",
      () =>
        api.post("/jobs/saved-searches", {
          name: [query || "Any job", location].filter(Boolean).join(" in ").slice(0, 120),
          params: { ...(query && { query }), ...(location && { location }), is_remote: null },
          alerts: true,
          frequency: often,
        }),
      "Alert is on. New jobs come to you.",
    );
    if (ok) {
      setWhat("");
      setWhere("");
    }
  };
  return (
    <div className="rap-gig">
      <header className="rap-al-hero">
        <h1>Job alerts</h1>
        <p>New jobs come to you.</p>
        <form
          aria-label="New job alert"
          onSubmit={(e) => {
            e.preventDefault();
            void create();
          }}
        >
          <div className="rap-jobs-search-row">
            <div className="rap-search-field">
              <Ic n="search" s={18} />
              <input
                aria-label="Which job?"
                maxLength={80}
                placeholder="Which job?"
                value={what}
                onChange={(e) => setWhat(e.target.value)}
              />
            </div>
            <div className="rap-search-field rap-search-where">
              <Ic n="pin" s={18} />
              <input
                aria-label="Where?"
                maxLength={80}
                placeholder="Anywhere"
                value={where}
                onChange={(e) => setWhere(e.target.value)}
              />
            </div>
            <button className="rap-pill-btn primary" disabled={busy === "new" || (!what.trim() && !where.trim())}>
              Create alert
            </button>
          </div>
          <div className="rap-gig-skills" role="group" aria-label="How often for this alert">
            {(["daily", "weekly"] as const).map((f) => (
              <button key={f} type="button" aria-pressed={often === f} onClick={() => setOften(f)}>
                {f === "daily" ? "Every day" : "Every week"}
              </button>
            ))}
          </div>
        </form>
      </header>
      {list.loading && !list.data && <LoadingState text="Loading your job alerts…" />}
      {!list.loading && !!list.error && <ErrorState title="We couldn’t load your job alerts" onRetry={list.reload} />}
      {!list.loading && !list.error && !rows.length && (
        <section className="rap-al-none">
          <h2>No job alerts yet</h2>
          <p>Type a job above, or search first and keep the search.</p>
          <Btn v="gray" onClick={() => goRoute("jobs")}>
            Search jobs
          </Btn>
        </section>
      )}
      {rows.length > 0 && (
        <ul className="rap-al-list" aria-label="Your job alerts">
          {rows.map((a) => (
            <li key={a.id} data-on={a.alerts ? "" : undefined}>
              <span className="rap-al-bell" aria-hidden="true">
                <Ic n={a.alerts ? "bell" : "search"} s={26} />
              </span>
              <div>
                <h2>
                  <button type="button" onClick={() => goRoute(alertLink(a.params))}>
                    {a.name || "Job search"}
                  </button>
                </h2>
                <p>
                  {a.alerts ? "Alert on" : "Alert paused"}
                  {a.alerts && a.frequency && (a.frequency === "weekly" ? ", every week" : ", every day")}
                </p>
                <ul aria-label="Filters">
                  {looksFor(a.params).map((t, i) => (
                    <li key={i}>{t}</li>
                  ))}
                </ul>
              </div>
              <div className="rap-gig-acts">
                <Btn
                  v={a.alerts ? "gray" : "primary"}
                  disabled={busy === a.id}
                  aria-label={`${a.alerts ? "Pause" : "Turn on"} alert for ${a.name}`}
                  onClick={() =>
                    void act(
                      a.id,
                      () => api.patch(`/jobs/saved-searches/${a.id}`, { alerts: !a.alerts }),
                      a.alerts ? "Alert paused." : "Alert turned on.",
                    )
                  }
                >
                  {a.alerts ? "Pause" : "Turn on"}
                </Btn>
                <Btn
                  v="gray"
                  disabled={busy === a.id}
                  aria-label={`Delete ${a.name}`}
                  onClick={() => void act(a.id, () => api.delete(`/jobs/saved-searches/${a.id}`), "Job alert deleted.")}
                >
                  Delete
                </Btn>
              </div>
            </li>
          ))}
        </ul>
      )}
      <section className="rap-al-match" aria-labelledby="al-match">
        <Ic n="spark" s={34} />
        <h2 id="al-match">Jobs that fit your profile</h2>
        <MatchAlertControl />
      </section>
      <Notice text={notice} onDismiss={() => setNotice("")} />
    </div>
  );
}
