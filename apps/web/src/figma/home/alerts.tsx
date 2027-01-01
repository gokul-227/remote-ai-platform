import { useState } from "react";
import api, { extractErrorMessage } from "@/lib/api";
import { goRoute, useApi } from "../live";
import { Btn, Card, Ic, Notice } from "../rap_kit";
import { MatchAlertControl } from "../MatchAlert";
import { Empty, LoadError, Loading, Page } from "./shared";

type Alert = { id: string; name: string; alerts?: boolean; params?: Record<string, unknown> };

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

/** Jobs › Job alerts: every saved search in one place, to open, pause or delete (flows.md broken #11). */
export function JobAlerts() {
  const list = useApi<Alert[]>("/jobs/saved-searches");
  const rows = Array.isArray(list.data) ? list.data : [];
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState("");
  const act = async (id: string, run: () => Promise<unknown>, done: string) => {
    setBusy(id);
    try {
      await run();
      setNotice(done);
      list.reload();
    } catch (e) {
      setNotice(extractErrorMessage(e, "That didn’t work. Please try again."));
    } finally {
      setBusy("");
    }
  };
  return (
    <Page
      art="alerts"
      title="Job alerts"
      sub="Searches you saved. An alert emails you new jobs that match; pause it to keep the search without emails."
      act={
        rows.length ? (
          <Btn v="gray" icon="search" onClick={() => goRoute("jobs")}>
            Search jobs
          </Btn>
        ) : undefined
      }
    >
      {list.loading && <Loading text="Loading your job alerts…" />}
      {!list.loading && !!list.error && <LoadError what="your job alerts" onRetry={list.reload} />}
      {!list.loading && !list.error && !rows.length && (
        <Empty
          icon="bell"
          text="No job alerts yet"
          body="Search for jobs and turn on Job alert to hear about new ones first."
          action="Search jobs"
        />
      )}
      {rows.length > 0 && (
        <Card c="rap-alerts">
          <ul className="rap-alerts-list" aria-label="Your job alerts">
            {rows.map((a) => (
              <li key={a.id} className="rap-alerts-row">
                <span className="rap-alerts-icon" aria-hidden="true">
                  <Ic n={a.alerts ? "bell" : "search"} s={20} />
                </span>
                <span className="rap-alerts-main">
                  <button className="rap-alerts-name" onClick={() => goRoute(alertLink(a.params))}>
                    {a.name || "Job search"}
                  </button>
                  <span className="rap-alerts-state">{a.alerts ? "Alert on" : "Alert paused"}</span>
                </span>
                <Btn
                  v="gray"
                  disabled={busy === a.id}
                  aria-label={`${a.alerts ? "Pause" : "Turn on"} alert for ${a.name}`}
                  onClick={() =>
                    act(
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
                  onClick={() => act(a.id, () => api.delete(`/jobs/saved-searches/${a.id}`), "Job alert deleted.")}
                >
                  Delete
                </Btn>
              </li>
            ))}
          </ul>
        </Card>
      )}
      <Card c="rap-alerts mt-3">
        <h2 className="rap-alerts-title">Jobs that match your profile</h2>
        <MatchAlertControl />
      </Card>
      <Notice text={notice} onDismiss={() => setNotice("")} />
    </Page>
  );
}
