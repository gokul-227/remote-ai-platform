"use client";

import { useState } from "react";
import { api } from "@/lib/client";
import { BarChart } from "./dashboard";
import { Ic } from "./icons";
import { Monogram } from "./illustrations";
import {
  At,
  Badge,
  Chips,
  FilterBar,
  NoMatches,
  ReasonDialog,
  RowMenu,
  Section,
  State,
  StatusDot,
  Tabs,
  errText,
  fmt,
  human,
  useFilter,
  useLoad,
  useSort,
  when,
} from "./kit";

/* Background processing: workers, scheduler, task runs, dead letters and import
   sources. Every number is read from PostgreSQL task history; nothing is
   estimated. Writes need a reason and are audited by the API. */

interface Overview {
  runs_by_status: Record<string, number>;
  dead_letters_open: number;
  undispatched_outbox: number;
  emails_pending?: number;
  emails_failed_7d?: number;
  liveness: Record<string, { count: number; fresh: number; newest_age_seconds: number | null }>;
  dispatch_disabled: boolean;
}

interface Source {
  name: string;
  enabled: boolean;
  cron: string;
  max_per_run: number;
  rate_limit_per_minute: number;
  permission_confirmed: boolean;
  last_enqueued_at: string | null;
  last_success_at: string | null;
  last_error: string | null;
  consecutive_failures: number;
  boards?: Record<string, number> | null;
}

interface Run {
  id: string;
  task_name: string;
  status: string;
  attempts: number;
  max_attempts: number;
  args: Record<string, unknown>;
  started_at: string | null;
  finished_at: string | null;
  next_retry_at: string | null;
  worker_id: string | null;
  error: string | null;
  created_at: string;
}

interface DeadLetter {
  id: string;
  task_name: string;
  args: Record<string, unknown>;
  error: string | null;
  created_at: string;
}

/** Plain words for the simple schedules the importer uses; anything else shows as written. */
export function cronWords(cron: string): string | null {
  const [m, h, ...rest] = cron.trim().split(/\s+/);
  if (!/^\d+$/.test(m ?? "") || rest.join(" ") !== "* * *") return null;
  const minute = m.padStart(2, "0");
  if (h === "*") return `Every hour at :${minute}`;
  const step = /^\*\/(\d+)$/.exec(h)?.[1];
  if (step) return step === "1" ? `Every hour at :${minute}` : `Every ${step} hours at :${minute}`;
  return /^\d+$/.test(h) ? `Daily at ${h.padStart(2, "0")}:${minute} UTC` : null;
}

const RUN_STATUSES = ["QUEUED", "STARTED", "RETRYING", "SUCCEEDED", "FAILED", "DEAD"];
type Pending = {
  title: string;
  danger?: boolean;
  field?: { label: string; initial: string; hint?: string };
  run: (reason: string, value: string) => Promise<void>;
};

export function Background({ writable }: { writable: boolean }) {
  const overview = useLoad<Overview>("/admin/background/overview");
  const sources = useLoad<Source[]>("/admin/background/sources");
  const [status, setStatus] = useState("");
  const runs = useLoad<Run[]>(`/admin/background/runs?limit=50${status ? `&status=${status}` : ""}`);
  const dead = useLoad<DeadLetter[]>("/admin/background/dead-letters");
  const [dialog, setDialog] = useState<Pending | null>(null);
  const [err, setErr] = useState("");

  const [tab, setTab] = useState<"sources" | "dead" | "runs">("sources");
  const [show, setShow] = useState<"all" | "failing" | "off" | "blocked">("all");
  const is = {
    failing: (s: Source) => s.consecutive_failures > 0,
    off: (s: Source) => !s.enabled,
    blocked: (s: Source) => !s.permission_confirmed,
  };
  const inView = show === "all" ? sources.data : sources.data?.filter(is[show]);
  const f = useFilter(inView, (s) => `${s.name} ${s.last_error ?? ""}`);
  const sourceSort = useSort(f.shown, {
    name: (s) => s.name,
    enabled: (s) => s.enabled,
    permission: (s) => s.permission_confirmed,
    cap: (s) => s.max_per_run,
    success: (s) => s.last_success_at,
    failures: (s) => s.consecutive_failures,
  });
  const deadSort = useSort(dead.data, { when: (d) => d.created_at, task: (d) => d.task_name, error: (d) => d.error });
  const runSort = useSort(runs.data, {
    created: (r) => r.created_at,
    task: (r) => r.task_name,
    status: (r) => r.status,
    attempts: (r) => r.attempts,
    finished: (r) => r.finished_at,
  });

  const act = (title: string, run: Pending["run"], extra: Partial<Pending> = {}) =>
    setDialog({
      ...extra,
      title,
      run: async (reason, value) => {
        setErr("");
        try {
          await run(reason, value);
          overview.reload();
          sources.reload();
          runs.reload();
          dead.reload();
        } catch (e) {
          setErr(errText(e));
          throw e;
        }
      },
    });

  const live = (kind: string) => {
    const l = overview.data?.liveness[kind];
    if (!l) return { tone: "off" as const, text: "No heartbeat yet", hint: "Nothing has reported in" };
    const ok = l.fresh > 0;
    return {
      tone: ok ? ("ok" as const) : ("warn" as const),
      text: ok ? "Healthy" : "Not reporting",
      hint: `${l.fresh} of ${l.count} reporting · last ${l.newest_age_seconds == null ? "—" : `${Math.round(l.newest_age_seconds)} s ago`}`,
    };
  };
  const health = (label: string, kind: string, icon: string) => {
    const s = live(kind);
    const accent = s.tone === "ok" ? "green" : s.tone === "warn" ? "amber" : "slate";
    return (
      <div className={`card kpi metric accent-${accent}`}>
        <span className="kpi-label">
          <Ic n={icon} s={16} />
          {label}
        </span>
        <strong className="metric-status">
          <StatusDot tone={s.tone}>{s.text}</StatusDot>
        </strong>
        <span className="kpi-hint">{s.hint}</span>
      </div>
    );
  };
  const byStatus = overview.data?.runs_by_status ?? {};
  const runChartRows = RUN_STATUSES.map((s) => ({
    name: human(s),
    value: byStatus[s] ?? 0,
    tone: s === "SUCCEEDED" ? "ok" : s === "FAILED" || s === "DEAD" ? "bad" : s === "RETRYING" ? "warn" : undefined,
  }));

  return (
    <Section title="Background processing">
      <State loading={overview.loading && !overview.data} error={overview.error} retry={overview.reload} />
      {overview.data && (
        <>
          {overview.data.dispatch_disabled && (
            <p role="alert" className="card status-banner warn">
              Background dispatch is turned off on this API: runs are recorded but never sent to the broker.{" "}
              <span className="setting-hint">Setting: TASKS_DISPATCH_DISABLED</span>
            </p>
          )}
          <div className="kpi-grid">
            {health("Workers", "worker", "zap")}
            {health("Scheduler", "scheduler", "clock")}
            <div className={`card kpi metric accent-${overview.data.dead_letters_open ? "red" : "green"}`}>
              <span className="kpi-label">
                <Ic n="alert" s={16} />
                Dead letters awaiting retry
              </span>
              <strong className={overview.data.dead_letters_open ? "error" : undefined}>
                {fmt(overview.data.dead_letters_open)}
              </strong>
              <span className="kpi-hint">Tasks that failed every attempt</span>
            </div>
            <div className={`card kpi metric accent-${overview.data.undispatched_outbox ? "amber" : "teal"}`}>
              <span className="kpi-label">
                <Ic n="layers" s={16} />
                Outbox events not yet dispatched
              </span>
              <strong>{fmt(overview.data.undispatched_outbox)}</strong>
              <span className="kpi-hint">Waiting to be sent to the queue</span>
            </div>
            <div className={`card kpi metric accent-${overview.data.emails_failed_7d ? "red" : "green"}`}>
              <span className="kpi-label">
                <Ic n="alert" s={16} />
                Emails given up (7 days)
              </span>
              <strong className={overview.data.emails_failed_7d ? "error" : undefined}>
                {fmt(overview.data.emails_failed_7d ?? 0)}
              </strong>
              <span className="kpi-hint">{fmt(overview.data.emails_pending ?? 0)} waiting to be sent</span>
            </div>
          </div>
          {runChartRows.some((r) => r.value > 0) && (
            <div className="card accent-teal card-accented">
              <div className="card-head">
                <div className="card-title-row">
                  <span className="nav-icon small accent-teal" aria-hidden>
                    <Ic n="chart" s={15} />
                  </span>
                  <h3>Task runs by status</h3>
                </div>
              </div>
              <BarChart label="Task runs by status" rows={runChartRows} />
            </div>
          )}
        </>
      )}
      {err && (
        <p role="alert" className="card error">
          {err}
        </p>
      )}
      <Tabs
        tabs={[
          ["sources", `Import sources${sources.data ? ` (${sources.data.length})` : ""}`],
          ["dead", `Dead letters${dead.data ? ` (${overview.data?.dead_letters_open ?? dead.data.length})` : ""}`],
          ["runs", "Recent runs"],
        ]}
        value={tab}
        onChange={setTab}
      />
      {tab === "sources" && (
        <>
          <State
            loading={sources.loading && !sources.data}
            error={sources.error}
            retry={sources.reload}
            empty={sources.data?.length === 0}
            emptyTitle="No import sources yet"
            emptyHint="Job sources the API knows about are listed here."
          />
          {!!sources.data?.length && (
            <FilterBar
              label="Filter sources"
              value={f.q}
              onChange={f.setQ}
              shown={f.shown.length}
              total={inView?.length ?? 0}
              lead={
                <Chips
                  label="Show sources"
                  value={show}
                  onChange={setShow}
                  options={[
                    ["all", "All", sources.data.length],
                    ["failing", "Failing", sources.data.filter(is.failing).length],
                    ["off", "Turned off", sources.data.filter(is.off).length],
                    ["blocked", "Needs permission", sources.data.filter(is.blocked).length],
                  ]}
                />
              }
            />
          )}
          {f.filtering && !f.shown.length && <NoMatches onClear={() => f.setQ("")} />}
          {!f.filtering && !!sources.data?.length && !f.shown.length && (
            <State
              empty
              emptyIcon="check"
              emptyTitle={show === "failing" ? "No failing sources" : "No sources in this view"}
              emptyHint="Pick All to see every source."
            />
          )}
          {!!f.shown.length && (
            <div className="card tight">
              <table>
                <thead>
                  <tr>
                    {sourceSort.th("name", "Source")}
                    {sourceSort.th("enabled", "Enabled")}
                    {sourceSort.th("permission", "Permission")}
                    <th>Schedule (UTC)</th>
                    {sourceSort.th("cap", "Cap / run", "num")}
                    <th>Company boards</th>
                    {sourceSort.th("success", "Last success")}
                    {sourceSort.th("failures", "Failures", "num")}
                    <th className="actions">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {sourceSort.sorted.map((s) => (
                    <tr key={s.name}>
                      <td>
                        <div className="person-cell">
                          <Monogram name={s.name} size={28} />
                          <b>{s.name}</b>
                        </div>
                      </td>
                      <td>
                        <span className={`pill ${s.enabled ? "green" : ""}`}>{s.enabled ? "On" : "Off"}</span>
                      </td>
                      <td>
                        <span className={`pill ${s.permission_confirmed ? "green" : "red"}`}>
                          {s.permission_confirmed ? "Confirmed" : "Blocked"}
                        </span>
                      </td>
                      <td>
                        {cronWords(s.cron) && <div className="nowrap">{cronWords(s.cron)}</div>}
                        <code>{s.cron}</code>
                      </td>
                      <td className="num">{s.max_per_run.toLocaleString()}</td>
                      <td className="muted">
                        {s.boards
                          ? Object.entries(s.boards)
                              .map(([k, v]) => `${human(k)} ${v.toLocaleString()}`)
                              .join(", ")
                          : "—"}
                      </td>
                      <td>
                        <At iso={s.last_success_at} />
                        {s.last_error && <div className="error cell-text">{s.last_error}</div>}
                      </td>
                      <td className={`num${s.consecutive_failures ? " error" : ""}`}>{s.consecutive_failures}</td>
                      <td className="actions">
                        <RowMenu label={`Actions for ${s.name}`}>
                          <button
                            className={`menu-item${s.enabled ? " danger" : ""}`}
                            disabled={!writable}
                            onClick={() =>
                              act(`${s.enabled ? "Disable" : "Enable"} ${s.name}`, async (reason) => {
                                await api(`/admin/background/sources/${s.name}`, {
                                  method: "PATCH",
                                  json: { reason, enabled: !s.enabled },
                                });
                              })
                            }
                          >
                            {s.enabled ? "Disable" : "Enable"}
                          </button>
                          <button
                            className="menu-item"
                            disabled={!writable}
                            onClick={() =>
                              act(
                                `Change schedule for ${s.name}`,
                                async (reason, cron) => {
                                  await api(`/admin/background/sources/${s.name}`, {
                                    method: "PATCH",
                                    json: { reason, cron },
                                  });
                                },
                                {
                                  field: {
                                    label: "Cron schedule (UTC)",
                                    initial: s.cron,
                                    hint: "minute hour day month weekday",
                                  },
                                },
                              )
                            }
                          >
                            Schedule
                          </button>
                          <button
                            className="menu-item"
                            disabled={!writable}
                            onClick={() =>
                              act(
                                `${s.permission_confirmed ? "Withdraw" : "Confirm"} permission for ${s.name}`,
                                async (reason) => {
                                  await api(`/admin/background/sources/${s.name}`, {
                                    method: "PATCH",
                                    json: { reason, permission_confirmed: !s.permission_confirmed },
                                  });
                                },
                              )
                            }
                          >
                            {s.permission_confirmed ? "Withdraw permission" : "Confirm permission"}
                          </button>
                          {s.boards && (
                            <button
                              className="menu-item"
                              disabled={!writable}
                              onClick={() =>
                                act(`Validate up to 100 ${s.name} boards (rate-limited)`, async (reason) => {
                                  await api(`/admin/background/sources/${s.name}/boards/validate`, {
                                    method: "POST",
                                    json: { reason, limit: 100 },
                                  });
                                })
                              }
                            >
                              Validate boards
                            </button>
                          )}
                          <button
                            className="menu-item"
                            disabled={!writable || !s.permission_confirmed}
                            onClick={() =>
                              act(`Import ${s.name} now`, async (reason) => {
                                await api(`/admin/background/sources/${s.name}/run`, {
                                  method: "POST",
                                  json: { reason },
                                });
                              })
                            }
                          >
                            Import now
                          </button>
                        </RowMenu>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
      {tab === "dead" && (
        <>
          <State
            loading={dead.loading && !dead.data}
            error={dead.error}
            empty={dead.data?.length === 0}
            emptyTitle="No dead letters"
            emptyHint="Tasks that fail every retry land here for a manual retry or discard."
            retry={dead.reload}
          />
          {!!dead.data?.length && (
            <div className="card">
              <table>
                <thead>
                  <tr>
                    {deadSort.th("when", "When")}
                    {deadSort.th("task", "Task")}
                    <th>Arguments</th>
                    {deadSort.th("error", "Error")}
                    <th className="actions">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {deadSort.sorted.map((d) => (
                    <tr key={d.id}>
                      <td className="time">
                        <At iso={d.created_at} />
                      </td>
                      <td>{d.task_name}</td>
                      <td>
                        <code className="args">{JSON.stringify(d.args)}</code>
                      </td>
                      <td className="error cell-text">{d.error}</td>
                      <td className="actions">
                        <RowMenu label={`Actions for ${d.task_name}`}>
                          <button
                            className="menu-item"
                            disabled={!writable}
                            onClick={() =>
                              act(`Retry ${d.task_name}`, async (reason) => {
                                await api(`/admin/background/dead-letters/${d.id}/retry`, {
                                  method: "POST",
                                  json: { reason },
                                });
                              })
                            }
                          >
                            Retry
                          </button>
                        </RowMenu>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
      {tab === "runs" && (
        <>
          <div className="toolbar">
            <Chips
              label="Run status"
              value={status}
              onChange={setStatus}
              options={[["", "All"], ...RUN_STATUSES.map((s): [string, string, number?] => [s, human(s), byStatus[s]])]}
            />
            <button className="btn toolbar-count" onClick={runs.reload}>
              Refresh
            </button>
          </div>
          <State
            loading={runs.loading && !runs.data}
            error={runs.error}
            empty={runs.data?.length === 0}
            emptyTitle={status ? `No ${human(status).toLowerCase()} runs` : "No runs recorded yet"}
            emptyHint="Each scheduled or manual background run is logged here."
            retry={runs.reload}
          />
          {!!runs.data?.length && (
            <div className="card">
              <table>
                <thead>
                  <tr>
                    {runSort.th("created", "Created")}
                    {runSort.th("task", "Task")}
                    {runSort.th("status", "Status")}
                    {runSort.th("attempts", "Attempts")}
                    <th>Arguments</th>
                    <th>Worker</th>
                    {runSort.th("finished", "Finished")}
                    <th>Error</th>
                  </tr>
                </thead>
                <tbody>
                  {runSort.sorted.map((r) => (
                    <tr key={r.id}>
                      <td className="time">
                        <At iso={r.created_at} />
                      </td>
                      <td>{r.task_name}</td>
                      <td>
                        <Badge status={r.status} />
                        {r.next_retry_at && <div className="muted">retry {when(r.next_retry_at)}</div>}
                      </td>
                      <td>
                        {r.attempts}/{r.max_attempts}
                      </td>
                      <td>
                        <code className="args">{JSON.stringify(r.args)}</code>
                      </td>
                      <td className="muted mono-id">{r.worker_id ?? "—"}</td>
                      <td className="time">
                        <At iso={r.finished_at} />
                      </td>
                      <td className="error cell-text">{r.error}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
      {dialog && (
        <ReasonDialog
          title={dialog.title}
          danger={dialog.danger}
          field={dialog.field}
          onCancel={() => setDialog(null)}
          onConfirm={async (reason, value) => {
            await dialog.run(reason, value);
            setDialog(null);
          }}
        />
      )}
    </Section>
  );
}
