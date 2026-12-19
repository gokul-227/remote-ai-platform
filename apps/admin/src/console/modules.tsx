"use client";

import { useMemo, useState } from "react";
import { api } from "@/lib/client";
import {
  DetailHeader,
  Drawer,
  Facts,
  Pager,
  ReasonDialog,
  RowMenu,
  Section,
  State,
  StatusDot,
  Tabs,
  errText,
  relTime,
  human,
  useLoad,
  when,
  useFilter,
  FilterBar,
  NoMatches,
  At,
  toneOf,
  Badge,
  Chips,
  useSort,
} from "./kit";
import { SlackLink } from "./slack";
import { ActivityChart, BarChart, DeployStatus, KpiCards, type Kpis } from "./dashboard";
import { Ic } from "./icons";
import { DashboardHeroArt, Monogram } from "./illustrations";

/* ---------------- Overview ---------------- */

interface Health {
  overall_status: string;
  services: { service: string; status: string; latency_ms: number | null; details: string | null }[];
}

const healthTone = (s: string) =>
  s === "OPERATIONAL" ? "ok" : s === "DEGRADED" ? "warn" : s === "DISABLED" ? "off" : "bad";

/** Overall status from the services that are switched on: a provider disabled by configuration
    (for example the old auth provider after a migration) is neutral and never degrades the total. */
export function overallOf(h: Health) {
  const live = h.services.filter((s) => s.status !== "DISABLED");
  if (live.length && live.every((s) => s.status === "OPERATIONAL")) return "OPERATIONAL";
  return h.overall_status === "OPERATIONAL" && live.some((s) => s.status !== "OPERATIONAL")
    ? "DEGRADED"
    : h.overall_status;
}

function Overall({ h }: { h: Health }) {
  const off = h.services.filter((s) => s.status === "DISABLED").length;
  return (
    <p>
      Overall: <Badge status={overallOf(h)} />
      {off > 0 && <span className="muted"> · {off} disabled by configuration, not counted</span>}
    </p>
  );
}

export function Overview() {
  const stats = useLoad<Record<string, number | string>>("/admin/stats");
  const health = useLoad<Health>("/admin/health/details");
  const active = useLoad<unknown[]>("/admin/support/tickets?status=active&limit=1");
  const overdue = useLoad<unknown[]>("/admin/support/tickets?overdue=true&limit=1");
  const reports = useLoad<{ status: string }[]>("/moderation/reports");
  const kpis = useLoad<Kpis>("/admin/kpis");
  const queue = (label: string, value: number | null | undefined, icon: string, href: string, accent = "blue") => (
    <a className={`card queue accent-${accent}`} key={label} href={`#${href}`}>
      <span className="nav-icon" aria-hidden>
        <Ic n={icon} s={18} />
      </span>
      <div>
        <span>{label}</span>
        <strong>{typeof value === "number" ? value.toLocaleString() : "—"}</strong>
      </div>
    </a>
  );
  return (
    <Section title="Operations overview">
      <div className="dashboard-welcome">
        <div className="welcome-copy">
          <span className="welcome-eyebrow">REMOTE AI PLATFORM</span>
          <h2>Good to see you</h2>
          <p>Here is the latest view of your platform operations.</p>
          <div className="welcome-actions">
            <a className="welcome-chip" href="#users">
              <Ic n="users" s={15} /> Users
            </a>
            <a className="welcome-chip" href="#tickets">
              <Ic n="inbox" s={15} /> Support
            </a>
            <a className="welcome-chip" href="#reports">
              <Ic n="shield" s={15} /> Trust &amp; Safety
            </a>
            <a className="welcome-chip" href="#status">
              <Ic n="zap" s={15} /> System status
            </a>
          </div>
        </div>
        <DashboardHeroArt />
      </div>
      <KpiCards q={kpis} />
      <h3 className="section-label">Queues</h3>
      <div className="queue-grid">
        {queue("Open support tickets", active.total, "inbox", "tickets", "orange")}
        {queue("Overdue first responses", overdue.total, "clock", "tickets", "amber")}
        {queue(
          "Open content reports",
          reports.data?.filter((r) => r.status === "OPEN").length,
          "flag",
          "reports",
          "red",
        )}
        {queue("Matches computed", stats.data?.total_matches as number | undefined, "spark", "ai", "pink")}
      </div>
      <div className="dash-cols">
        <FailingJobs />
        <RecentActivity />
        <div className="card accent-green card-accented">
          <div className="card-head">
            <div className="card-title-row">
              <span className="nav-icon small accent-green" aria-hidden>
                <Ic n="zap" s={15} />
              </span>
              <h3>Service health</h3>
            </div>
            <a href="#status">Details</a>
          </div>
          <State loading={health.loading && !health.data} error={health.error} retry={health.reload} />
          {health.data && (
            <>
              <Overall h={health.data} />
              <ul className="status-list" aria-label="Services">
                {health.data.services.map((s) => (
                  <li key={s.service}>
                    <StatusDot tone={healthTone(s.status)}>{s.service}</StatusDot>
                    <span className="muted num">
                      {human(s.status)}
                      {s.latency_ms != null ? ` · ${Math.round(s.latency_ms)} ms` : ""}
                    </span>
                    {s.details && <small>{s.details}</small>}
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
        <div className="card accent-blue card-accented">
          <div className="card-head">
            <div className="card-title-row">
              <span className="nav-icon small accent-blue" aria-hidden>
                <Ic n="chart" s={15} />
              </span>
              <h3>Activity (24 h)</h3>
            </div>
            <a href="#users">Users</a>
          </div>
          {kpis.data ? <ActivityChart k={kpis.data} /> : <p className="muted">No figures yet.</p>}
        </div>
      </div>
      <Funnel />
      <h3 className="section-label">Deploy &amp; containers</h3>
      <DeployStatus compact />
    </Section>
  );
}

interface FailedTask {
  id: string;
  task_name: string;
  error: string | null;
  created_at: string;
}

/** Jobs that need a look: tasks that failed every attempt, then sources whose last imports failed. */
export function FailingJobs() {
  const dead = useLoad<FailedTask[]>("/admin/background/dead-letters?limit=5");
  const sources =
    useLoad<{ name: string; consecutive_failures: number; last_error: string | null }[]>("/admin/background/sources");
  const failing = (Array.isArray(sources.data) ? sources.data : [])
    .filter((s) => s.consecutive_failures > 0)
    .sort((a, b) => b.consecutive_failures - a.consecutive_failures)
    .slice(0, 5);
  const tasks = Array.isArray(dead.data) ? dead.data.slice(0, 5) : [];
  const error = dead.error || sources.error;
  const ready = !!dead.data && !!sources.data;
  return (
    <div className="card accent-red card-accented">
      <div className="card-head">
        <div className="card-title-row">
          <span className="nav-icon small accent-red" aria-hidden>
            <Ic n="alert" s={15} />
          </span>
          <h3>Failing jobs</h3>
        </div>
        <a href="#background">See all</a>
      </div>
      <State
        loading={!ready && !error}
        error={error}
        retry={() => {
          dead.reload();
          sources.reload();
        }}
      />
      {ready && !error && !tasks.length && !failing.length && (
        <div className="inline-empty">
          <span className="empty-icon good" aria-hidden>
            <Ic n="check" s={24} />
          </span>
          <b>No failing jobs</b>
          <span className="muted">Nothing is waiting for a retry and no import source is failing.</span>
        </div>
      )}
      {(!!tasks.length || !!failing.length) && (
        <ul className="activity-list" aria-label="Failing jobs">
          {tasks.map((t) => (
            <li key={t.id}>
              <span className="nav-icon bad" aria-hidden>
                <Ic n="alert" s={18} />
              </span>
              <div>
                <b>{human(t.task_name)}</b>
                <span className="muted clip">{t.error ?? "No error text recorded"}</span>
              </div>
              <time className="muted" dateTime={t.created_at} title={when(t.created_at)}>
                {relTime(t.created_at)}
              </time>
            </li>
          ))}
          {failing.map((s) => (
            <li key={s.name}>
              <span className="nav-icon bad" aria-hidden>
                <Ic n="globe" s={18} />
              </span>
              <div>
                <b>{s.name} import</b>
                <span className="muted clip">{s.last_error ?? "No error text recorded"}</span>
              </div>
              <span className="muted">{s.consecutive_failures} in a row</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** The latest entries of the audit log. */
export function RecentActivity() {
  const q = useLoad<AuditRow[]>("/admin/audit-events?limit=8");
  const rows = Array.isArray(q.data) ? q.data.slice(0, 8) : [];
  return (
    <div className="card accent-violet card-accented">
      <div className="card-head">
        <div className="card-title-row">
          <span className="nav-icon small accent-violet" aria-hidden>
            <Ic n="list" s={15} />
          </span>
          <h3>Recent activity</h3>
        </div>
        <a href="#audit">See all</a>
      </div>
      <State loading={q.loading && !q.data} error={q.error} retry={q.reload} />
      {q.data && !q.error && !rows.length && <p className="muted">No staff or system actions recorded yet.</p>}
      {!!rows.length && (
        <ul className="activity-list" aria-label="Recent activity">
          {rows.map((e) => (
            <li key={e.id}>
              <span className={`nav-icon accent-${e.actor_role ? "indigo" : "amber"}`} aria-hidden>
                <Ic n={e.actor_role ? "user" : "zap"} s={18} />
              </span>
              <div>
                <b>{human(e.action)}</b>
                <span className="muted clip">
                  {e.actor_role ? roleWord(e.actor_role) : "System"} · {human(e.resource_type)}
                </span>
              </div>
              <time className="muted" dateTime={e.created_at} title={when(e.created_at)}>
                {relTime(e.created_at)}
              </time>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

const FUNNEL: [string, string][] = [
  ["cta_clicked", "Sign-up link clicked"],
  ["signup_completed", "Signed up"],
  ["profile_completed", "Profile created"],
  ["search_performed", "Searched jobs"],
  ["match_viewed", "Opened a match"],
  ["application_submitted", "Applied"],
  ["project_created", "Started a project"],
  ["message_sent", "Sent a message"],
];

/** Phase 10: funnel event totals over the last 30 days (first-party events, PRODUCT_METRICS.md). */
const FUNNEL_COLORS = [
  "var(--accent-blue)",
  "var(--accent-indigo)",
  "var(--accent-violet)",
  "var(--accent-teal)",
  "var(--accent-green)",
  "var(--accent-orange)",
  "var(--accent-pink)",
  "var(--accent-amber)",
];

export function Funnel() {
  const q = useLoad<{ rows: { event_name: string; day: string; count: number }[] }>("/analytics/events/summary");
  const since = new Date(Date.now() - 30 * 86_400_000).toISOString().slice(0, 10);
  const total = (name: string) =>
    (q.data?.rows ?? []).filter((r) => r.event_name === name && r.day >= since).reduce((n, r) => n + r.count, 0);
  const counts = FUNNEL.map(([name]) => total(name));
  const max = Math.max(1, ...counts);
  return (
    <div className="card accent-teal card-accented">
      <div className="card-head">
        <div className="card-title-row">
          <span className="nav-icon small accent-teal" aria-hidden>
            <Ic n="chart" s={15} />
          </span>
          <h3>Funnel (30 days)</h3>
        </div>
      </div>
      <State loading={q.loading && !q.data} error={q.error} retry={q.reload} />
      {q.data && (
        <table>
          <tbody>
            {FUNNEL.map(([name, label], i) => {
              const v = counts[i];
              return (
                <tr key={name}>
                  <td style={{ whiteSpace: "nowrap" }}>{label}</td>
                  <td className="funnel-bar-cell" aria-hidden="true">
                    <span className="bar-track">
                      <span
                        className="bar-fill"
                        style={{
                          width: `${v === 0 ? 0 : Math.max(2, (v / max) * 100)}%`,
                          background: FUNNEL_COLORS[i % FUNNEL_COLORS.length],
                        }}
                      />
                    </span>
                  </td>
                  <td className="num">
                    <strong>{v.toLocaleString()}</strong>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
      <p className="muted">Events, not people. Sign-up, profile, search and match are recorded from 13 Dec 2026.</p>
    </div>
  );
}

/* ---------------- Support ---------------- */

interface Ticket {
  id: string;
  subject: string;
  category: string;
  severity: string;
  status: string;
  assignee_id: string | null;
  version: number;
  overdue: boolean;
  requester_email: string | null;
  sla_due_at: string;
  created_at: string;
}
interface TicketDetail {
  ticket: Ticket;
  messages: {
    id: string;
    author_id: string | null;
    body: string;
    internal: boolean;
    from_staff: boolean;
    created_at: string;
  }[];
}

export function Support({
  writable,
  meId,
  initial = "status=active",
  title = "Ticket queue",
}: {
  writable: boolean;
  meId: string;
  initial?: string;
  title?: string;
}) {
  const [filter, setFilter] = useState(initial);
  const q = useLoad<Ticket[]>(`/admin/support/tickets?${filter}&limit=100`);
  const f = useFilter(q.data, (t) => `${t.subject} ${t.category} ${t.requester_email ?? ""} ${t.severity} ${t.status}`);
  const [sel, setSel] = useState<string | null>(null);
  const sort = useSort(f.shown, {
    subject: (t) => t.subject,
    requester: (t) => t.requester_email,
    severity: (t) => ["LOW", "NORMAL", "HIGH", "URGENT"].indexOf(t.severity),
    status: (t) => t.status,
    due: (t) => t.sla_due_at,
  });
  return (
    <Section title={title}>
      <FilterBar
        label="Filter tickets by text"
        value={f.q}
        onChange={f.setQ}
        shown={f.shown.length}
        total={q.total ?? q.data?.length ?? 0}
        noInput={!q.data || q.data.length <= 10}
        lead={
          <Chips
            label="Filter tickets"
            value={filter}
            onChange={setFilter}
            options={[
              ["status=active", "Active"],
              ["overdue=true", "Overdue"],
              ["assignee=me", "Assigned to me"],
              ["assignee=none&status=active", "Unassigned"],
              ["status=RESOLVED", "Resolved"],
              ["status=CLOSED", "Closed"],
            ]}
          />
        }
      />
      <State
        loading={q.loading && !q.data}
        error={q.error}
        empty={q.data?.length === 0}
        retry={q.reload}
        emptyTitle="No tickets in this view"
        emptyHint="Pick another filter above, or check Resolved tickets for recently closed requests."
        emptyIcon="inbox"
      />
      {f.filtering && !f.shown.length && <NoMatches onClear={() => f.setQ("")} />}
      {!!f.shown.length && (
        <div className="card">
          <table>
            <thead>
              <tr>
                {sort.th("subject", "Subject")}
                {sort.th("requester", "Requester")}
                {sort.th("severity", "Severity")}
                {sort.th("status", "Status")}
                {sort.th("due", "First response due")}
              </tr>
            </thead>
            <tbody>
              {sort.sorted.map((t) => (
                <tr key={t.id} onClick={() => setSel(t.id)} className={sel === t.id ? "row-selected" : "row-click"}>
                  <td>
                    <div className="person-cell">
                      <span className="nav-icon small accent-orange" aria-hidden>
                        <Ic n="inbox" s={15} />
                      </span>
                      <div>
                        <button className="linkish" onClick={() => setSel(t.id)}>
                          {t.subject}
                        </button>
                        <div className="muted">{t.category.toLowerCase()}</div>
                      </div>
                    </div>
                  </td>
                  <td>
                    <div className="person-cell">
                      <Monogram name={t.requester_email ?? "?"} size={26} />
                      <span>{t.requester_email ?? "—"}</span>
                    </div>
                  </td>
                  <td>
                    <Badge status={t.severity} />
                  </td>
                  <td>
                    <Badge status={t.status} />
                  </td>
                  <td className={t.overdue ? "error" : ""}>
                    <At iso={t.sla_due_at} />
                    {t.overdue && <div className="field-error">Overdue</div>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {sel && (
        <Drawer title="Support ticket" onClose={() => setSel(null)}>
          <TicketPanel key={sel} id={sel} writable={writable} meId={meId} onChanged={q.reload} />
        </Drawer>
      )}
    </Section>
  );
}

function TicketPanel({
  id,
  writable,
  meId,
  onChanged,
}: {
  id: string;
  writable: boolean;
  meId: string;
  onChanged: () => void;
}) {
  const q = useLoad<TicketDetail>(`/admin/support/tickets/${id}`);
  const [body, setBody] = useState("");
  const [internal, setInternal] = useState(false);
  const [change, setChange] = useState<Record<string, unknown> | null>(null);
  const [err, setErr] = useState("");
  const [tab, setTab] = useState<"thread" | "details">("thread");
  if (!q.data) return <State loading={q.loading} error={q.error} retry={q.reload} />;
  const t = q.data.ticket;
  const reply = async () => {
    try {
      await api(`/admin/support/tickets/${id}/messages`, { method: "POST", json: { body, internal } });
      setBody("");
      q.reload();
      onChanged();
    } catch (e) {
      setErr(errText(e));
    }
  };
  return (
    <div className="ticket-panel">
      <DetailHeader
        title={t.subject}
        subtitle={`${t.requester_email ?? "Unknown requester"} · ${t.category.toLowerCase()} · v${t.version}`}
        status={<Badge status={t.status} />}
      />
      <Tabs
        tabs={[
          ["thread", "Conversation"],
          ["details", "Details"],
        ]}
        value={tab}
        onChange={setTab}
      />
      <div className="row ticket-actions">
        <select
          className="input"
          disabled={!writable}
          value=""
          onChange={(e) => e.target.value && setChange({ status: e.target.value })}
          aria-label="Set status"
        >
          <option value="">Set status…</option>
          {["OPEN", "IN_PROGRESS", "WAITING_ON_USER", "RESOLVED", "CLOSED"].map((s) => (
            <option key={s} value={s}>
              {s.replace(/_/g, " ").toLowerCase()}
            </option>
          ))}
        </select>
        <select
          className="input"
          disabled={!writable}
          value=""
          onChange={(e) => e.target.value && setChange({ severity: e.target.value })}
          aria-label="Set severity"
        >
          <option value="">Set severity…</option>
          {["LOW", "NORMAL", "HIGH", "URGENT"].map((s) => (
            <option key={s} value={s}>
              {s.toLowerCase()}
            </option>
          ))}
        </select>
        <button
          className="btn"
          disabled={!writable || t.assignee_id === meId}
          onClick={() => setChange({ assignee_id: meId })}
        >
          Assign to me
        </button>
        {t.assignee_id && (
          <button className="btn" disabled={!writable} onClick={() => setChange({ unassign: true })}>
            Unassign
          </button>
        )}
      </div>
      {tab === "details" && (
        <Facts
          items={[
            ["Severity", t.severity.toLowerCase()],
            ["Status", t.status.replace(/_/g, " ").toLowerCase()],
            ["Assignee", t.assignee_id ? (t.assignee_id === meId ? "You" : t.assignee_id) : "Unassigned"],
            ["First response due", when(t.sla_due_at)],
            ["Created", when(t.created_at)],
          ]}
        />
      )}
      <ul className="thread" hidden={tab !== "thread"}>
        {q.data.messages.map((m) => (
          <li key={m.id} className={m.internal ? "internal" : m.from_staff ? "staff" : ""}>
            <div className="muted" style={{ fontSize: 12 }}>
              {m.internal ? "Internal note" : m.from_staff ? "Staff" : "Requester"} · {when(m.created_at)}
            </div>
            <pre>{m.body}</pre>
          </li>
        ))}
      </ul>
      <textarea
        className="input"
        style={{ width: "100%", height: 80 }}
        value={body}
        onChange={(e) => setBody(e.target.value)}
        aria-label="Reply"
      />
      <div className="row" style={{ justifyContent: "space-between", marginTop: 6 }}>
        <label>
          <input type="checkbox" checked={internal} onChange={(e) => setInternal(e.target.checked)} /> Internal note
          (requester never sees it)
        </label>
        <button className="btn primary" disabled={!writable || !body.trim()} onClick={reply}>
          {internal ? "Add note" : "Send reply"}
        </button>
      </div>
      {err && <p className="error">{err}</p>}
      {change && (
        <ReasonDialog
          title="Update ticket"
          onCancel={() => setChange(null)}
          onConfirm={async (reason) => {
            await api(`/admin/support/tickets/${id}`, {
              method: "PATCH",
              json: { ...change, reason, expected_version: t.version },
            });
            setChange(null);
            q.reload();
            onChanged();
          }}
        />
      )}
    </div>
  );
}

/* ---------------- User directory ---------------- */

interface UserRow {
  id: string;
  email: string;
  full_name: string | null;
  role: string;
  is_active: boolean;
  created_at: string;
}

export function People({
  writable,
  meId,
  preset = "",
  title = "User directory",
}: {
  writable: boolean;
  meId: string;
  preset?: string;
  title?: string;
}) {
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(0);
  const [detail, setDetail] = useState<UserRow | null>(null);
  // Chips filter on the server (role / is_active); a preset screen (Restricted accounts) keeps its own.
  const [view, setView] = useState("");
  const q = useLoad<UserRow[]>(
    `/admin/users?limit=50&skip=${page * 50}${preset || view}${query ? `&q=${encodeURIComponent(query)}` : ""}`,
  );
  const sort = useSort(q.data, {
    person: (u) => (u.full_name || u.email).toLowerCase(),
    role: (u) => u.role,
    status: (u) => u.is_active,
    joined: (u) => u.created_at,
  });
  const [pending, setPending] = useState<{
    user: UserRow;
    kind: "suspend" | "reactivate" | "role" | "revoke";
    role?: string;
  } | null>(null);
  const run = async (reason: string) => {
    if (!pending) return;
    const { user, kind } = pending;
    if (kind === "suspend" || kind === "reactivate")
      await api(`/admin/users/${user.id}/status`, {
        method: "PATCH",
        json: { is_active: kind === "reactivate", reason },
      });
    if (kind === "role")
      await api(`/admin/users/${user.id}/role`, { method: "PATCH", json: { role: pending.role, reason } });
    if (kind === "revoke") await api(`/admin/users/${user.id}/revoke-sessions`, { method: "POST", json: { reason } });
    setPending(null);
    q.reload();
  };
  return (
    <Section title={title}>
      <form
        className="toolbar"
        onSubmit={(e) => {
          e.preventDefault();
          setPage(0);
          setQuery(search.trim());
        }}
      >
        {!preset && (
          <Chips
            label="Show accounts"
            value={view}
            onChange={(v) => {
              setPage(0);
              setView(v);
            }}
            options={[
              ["", "All"],
              ["&is_active=true", "Active"],
              ["&is_active=false", "Suspended"],
              ["&role=ADMIN", "Staff"],
            ]}
          />
        )}
        <input
          className="input"
          type="search"
          placeholder="Search email or name"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          aria-label="Search people"
        />
        <button className="btn">Search</button>
      </form>
      <State
        loading={q.loading && !q.data}
        error={q.error}
        empty={q.data?.length === 0}
        retry={q.reload}
        emptyTitle="No users match"
        emptyHint="Try a different name or email address."
      />
      {!!q.data?.length && (
        <div className="card">
          <table>
            <thead>
              <tr>
                {sort.th("person", "Person")}
                {sort.th("role", "Role")}
                {sort.th("status", "Status")}
                {sort.th("joined", "Joined")}
                <th className="actions">
                  <span className="muted">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {sort.sorted.map((u) => (
                <tr key={u.id}>
                  <td>
                    <div className="person-cell">
                      <span
                        className="person-avatar"
                        data-tone={(u.email.charCodeAt(0) + u.email.length) % 6}
                        aria-hidden
                      >
                        {(u.full_name || u.email).trim().slice(0, 1).toUpperCase()}
                      </span>
                      <div style={{ minWidth: 0 }}>
                        <button className="linkish" onClick={() => setDetail(u)} aria-label={`Details for ${u.email}`}>
                          {u.full_name || "—"}
                        </button>
                        <div className="muted">{u.email}</div>
                      </div>
                    </div>
                  </td>
                  <td>
                    <select
                      className="input input-compact"
                      disabled={!writable || u.id === meId}
                      value={u.role === "ADMIN" ? "ADMIN" : "ENGINEER"}
                      aria-label={`Role for ${u.email}`}
                      onChange={(e) => setPending({ user: u, kind: "role", role: e.target.value })}
                    >
                      <option value="ENGINEER">Member</option>
                      <option value="ADMIN">Staff (admin)</option>
                    </select>
                  </td>
                  <td>
                    <span className={`pill ${u.is_active ? "green" : "red"}`}>
                      {u.is_active ? "Active" : "Suspended"}
                    </span>
                  </td>
                  <td className="time">
                    <At iso={u.created_at} />
                  </td>
                  <td className="actions">
                    <RowMenu label={`Actions for ${u.email}`}>
                      <button className="menu-item" onClick={() => setDetail(u)}>
                        View details
                      </button>
                      <button
                        className={`menu-item${u.is_active ? " danger" : ""}`}
                        disabled={!writable || u.id === meId}
                        onClick={() => setPending({ user: u, kind: u.is_active ? "suspend" : "reactivate" })}
                      >
                        {u.is_active ? "Suspend" : "Reactivate"}
                      </button>
                      <button
                        className="menu-item"
                        disabled={!writable}
                        onClick={() => setPending({ user: u, kind: "revoke" })}
                      >
                        Sign out everywhere
                      </button>
                    </RowMenu>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {q.data && <Pager page={page} size={50} count={q.data.length} total={q.total} onPage={setPage} />}
      {detail && (
        <Drawer title={detail.full_name || detail.email} onClose={() => setDetail(null)}>
          <DetailHeader
            title={detail.email}
            subtitle={`Joined ${when(detail.created_at)}`}
            status={
              <span className={`pill ${detail.is_active ? "green" : "red"}`}>
                {detail.is_active ? "Active" : "Suspended"}
              </span>
            }
            actions={
              <button
                className={`btn ${detail.is_active ? "danger" : "primary"}`}
                disabled={!writable || detail.id === meId}
                onClick={() => setPending({ user: detail, kind: detail.is_active ? "suspend" : "reactivate" })}
              >
                {detail.is_active ? "Suspend" : "Reactivate"}
              </button>
            }
          />
          <Facts
            items={(Object.entries(detail) as [string, unknown][]).map(([k, v]) => [
              human(k),
              v == null
                ? "—"
                : k === "role"
                  ? roleWord(v)
                  : typeof v === "boolean"
                    ? v
                      ? "Yes"
                      : "No"
                    : k.endsWith("_at")
                      ? when(String(v))
                      : String(v),
            ])}
          />
          <p className="muted">Every action asks for a reason, which is recorded in the audit log.</p>
        </Drawer>
      )}
      {pending && (
        <ReasonDialog
          title={
            pending.kind === "role"
              ? `Change ${pending.user.email} to ${pending.role}`
              : pending.kind === "revoke"
                ? `Sign ${pending.user.email} out of every session`
                : `${pending.kind === "suspend" ? "Suspend" : "Reactivate"} ${pending.user.email}`
          }
          danger={pending.kind === "suspend" || pending.role === "ADMIN"}
          confirmWord={pending.kind === "suspend" || pending.role === "ADMIN" ? pending.user.email : undefined}
          onCancel={() => setPending(null)}
          onConfirm={run}
        />
      )}
    </Section>
  );
}

/* ---------------- Moderation ---------------- */

interface Report {
  id: string;
  target_type: string;
  target_id: string;
  reason: string;
  status: string;
  decision: string | null;
  created_at: string;
}

const DECISION_FOR: Record<string, string> = { JOB: "HIDE_JOB", USER: "SUSPEND_USER", POST: "REMOVE_POST" };

export function Moderation({ writable, history = false }: { writable: boolean; history?: boolean }) {
  const q = useLoad<Report[]>("/moderation/reports");
  const [show, setShow] = useState<"open" | "decided" | "all">(history ? "decided" : "open");
  const [pending, setPending] = useState<{ r: Report; action: boolean } | null>(null);
  const all = q.data ?? [];
  const rows = all.filter((r) => (show === "all" ? true : show === "open" ? r.status === "OPEN" : r.status !== "OPEN"));
  const sort = useSort(rows, {
    target: (r) => r.target_type,
    reason: (r) => r.reason,
    status: (r) => r.status,
    reported: (r) => r.created_at,
  });
  const openCount = all.filter((r) => r.status === "OPEN").length;
  return (
    <Section title={history ? "Moderation history" : "Review queue"}>
      <div className="toolbar">
        <Chips
          label="Show reports"
          value={show}
          onChange={setShow}
          options={[
            ["open", "Open", q.data ? openCount : null],
            ["decided", "Decided", q.data ? all.length - openCount : null],
            ["all", "All", q.data ? all.length : null],
          ]}
        />
        <span className="muted toolbar-count" aria-live="polite">
          {rows.length.toLocaleString()} shown
        </span>
      </div>
      <State
        loading={q.loading && !q.data}
        error={q.error}
        empty={!q.loading && !q.error && rows.length === 0}
        retry={q.reload}
        emptyTitle={
          show === "open"
            ? "The review queue is clear"
            : show === "decided"
              ? "No decided reports yet"
              : "No reports yet"
        }
        emptyHint={
          show === "open"
            ? "New member reports land here. Pick Decided to look back at earlier decisions."
            : "Decisions appear here once a report is actioned or dismissed in the review queue."
        }
        emptyIcon="flag"
      />
      {!!rows.length && (
        <div className="card">
          <table>
            <thead>
              <tr>
                {sort.th("target", "Reported item")}
                {sort.th("reason", "Reason")}
                {sort.th("status", "Status")}
                {sort.th("reported", "Reported")}
                <th className="actions">Decision</th>
              </tr>
            </thead>
            <tbody>
              {sort.sorted.map((r) => (
                <tr key={r.id}>
                  <td>
                    <div className="person-cell">
                      <span
                        className={`nav-icon small accent-${r.target_type === "JOB" ? "teal" : r.target_type === "USER" ? "indigo" : "violet"}`}
                        aria-hidden
                      >
                        <Ic n={r.target_type === "JOB" ? "briefcase" : r.target_type === "USER" ? "user" : "chat"} s={15} />
                      </span>
                      <div>
                        <strong>{human(r.target_type)}</strong>
                        <div className="muted mono-id">{r.target_id}</div>
                      </div>
                    </div>
                  </td>
                  <td className="cell-text">{r.reason}</td>
                  <td>
                    <Badge status={r.status} />
                    {r.decision && <div className="muted">{human(r.decision)}</div>}
                  </td>
                  <td className="time">
                    <At iso={r.created_at} />
                  </td>
                  <td className="actions">
                    {r.status === "OPEN" ? (
                      <div className="row">
                        <button
                          className="btn danger"
                          disabled={!writable}
                          onClick={() => setPending({ r, action: true })}
                        >
                          {human(DECISION_FOR[r.target_type])}
                        </button>
                        <button className="btn" disabled={!writable} onClick={() => setPending({ r, action: false })}>
                          Dismiss
                        </button>
                      </div>
                    ) : (
                      <span className="muted">Decided</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {pending && (
        <ReasonDialog
          title={pending.action ? `Act on ${pending.r.target_type.toLowerCase()} report` : "Dismiss report"}
          danger={pending.action}
          onCancel={() => setPending(null)}
          onConfirm={async (note) => {
            await api(`/moderation/reports/${pending.r.id}`, {
              method: "PATCH",
              json: pending.action
                ? { status: "RESOLVED", decision: DECISION_FOR[pending.r.target_type], note }
                : { status: "DISMISSED", decision: "NO_ACTION", note },
            });
            setPending(null);
            q.reload();
          }}
        />
      )}
    </Section>
  );
}

/* ---------------- Audit ---------------- */

interface AuditRow {
  id: string;
  actor_id: string | null;
  actor_role: string | null;
  action: string;
  resource_type: string;
  resource_id: string | null;
  payload: Record<string, unknown>;
  created_at: string;
}

/** Account role in plain words: ENGINEER and COMPANY are both a member account, ADMIN is staff. */
const roleWord = (r: unknown) =>
  r === "ADMIN" ? "Staff" : r === "ENGINEER" || r === "COMPANY" ? "Member" : human(String(r));

/** Audit payload: a plain-words summary of role changes, with the raw JSON one click away. */
export function AuditPayload({ payload }: { payload: Record<string, unknown> }) {
  const raw = JSON.stringify(payload);
  const { old_role: from, new_role: to } = payload ?? {};
  if (from == null && to == null) return <pre>{raw}</pre>;
  return (
    <details className="audit-payload" title={raw}>
      <summary>
        Role: {from != null ? `${roleWord(from)} → ` : ""}
        {to != null ? roleWord(to) : "—"}
      </summary>
      <pre>{raw}</pre>
    </details>
  );
}

export function Audit({ prefix = "", title = "Audit log" }: { prefix?: string; title?: string }) {
  const [action, setAction] = useState("");
  const [page, setPage] = useState(0);
  const q = useLoad<AuditRow[]>(
    `/admin/audit-events?limit=100&skip=${page * 100}${prefix ? `&action_prefix=${encodeURIComponent(prefix)}` : ""}${action ? `&action=${encodeURIComponent(action)}` : ""}`,
  );
  const sort = useSort(q.data, {
    when: (e) => e.created_at,
    actor: (e) => e.actor_role,
    action: (e) => e.action,
    target: (e) => e.resource_type,
  });
  return (
    <Section title={title}>
      <div className="toolbar">
        <input
          className="input"
          type="search"
          placeholder="Filter by exact action, e.g. admin.user.role"
          value={action}
          onChange={(e) => {
            setPage(0);
            setAction(e.target.value);
          }}
          aria-label="Filter by action"
        />
      </div>
      <State
        loading={q.loading && !q.data}
        error={q.error}
        empty={q.data?.length === 0}
        retry={q.reload}
        emptyTitle="No audit events match"
        emptyHint="Clear the action filter or check the exact action name (for example admin.user.role)."
        emptyIcon="list"
      />
      {!!q.data?.length && (
        <div className="card">
          <table>
            <thead>
              <tr>
                {sort.th("when", "When")}
                {sort.th("actor", "Actor")}
                {sort.th("action", "Action")}
                {sort.th("target", "Target")}
                <th>Details</th>
              </tr>
            </thead>
            <tbody>
              {sort.sorted.map((e) => (
                <tr key={e.id}>
                  <td className="time">
                    <At iso={e.created_at} />
                  </td>
                  <td>
                    <div className="person-cell">
                      <span className={`nav-icon small accent-${e.actor_role ? "indigo" : "amber"}`} aria-hidden>
                        <Ic n={e.actor_role ? "user" : "zap"} s={15} />
                      </span>
                      <div>
                        <strong>{e.actor_role ? roleWord(e.actor_role) : "System"}</strong>
                        <div className="muted mono-id">{e.actor_id}</div>
                      </div>
                    </div>
                  </td>
                  <td title={e.action}>{human(e.action)}</td>
                  <td>
                    {human(e.resource_type)}
                    <div className="muted mono-id">{e.resource_id}</div>
                  </td>
                  <td>
                    <AuditPayload payload={e.payload} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {q.data && (
        <div className="pager">
          <span className="muted">Page {page + 1}</span>
          <div className="row">
            <button className="btn" disabled={page === 0} onClick={() => setPage((p) => p - 1)}>
              Newer
            </button>
            <button className="btn" disabled={(q.data?.length ?? 0) < 100} onClick={() => setPage((p) => p + 1)}>
              Older
            </button>
          </div>
        </div>
      )}
    </Section>
  );
}

/* ---------------- AI usage ---------------- */

export function AiUsage() {
  const q = useLoad<{
    total_calls: number;
    total_tokens: number;
    estimated_cost_usd: number;
    model_breakdown: Record<string, number>;
    feature_breakdown: Record<string, number>;
  }>("/admin/ai-usage");
  const d = q.data;
  return (
    <Section title="AI usage & allowances">
      <State loading={q.loading && !d} error={q.error} retry={q.reload} />
      {d && (
        <>
          <div className="kpi-grid">
            <div className="card metric kpi accent-pink">
              <span className="kpi-label">
                <Ic n="spark" s={16} />
                Calls
              </span>
              <strong>{d.total_calls.toLocaleString()}</strong>
            </div>
            <div className="card metric kpi accent-violet">
              <span className="kpi-label">
                <Ic n="layers" s={16} />
                Tokens
              </span>
              <strong>{d.total_tokens.toLocaleString()}</strong>
            </div>
            <div className="card metric kpi accent-green">
              <span className="kpi-label">
                <Ic n="chart" s={16} />
                List-price equivalent
              </span>
              <strong>${d.estimated_cost_usd.toFixed(2)}</strong>
            </div>
          </div>
          <p className="muted">
            Free-tier providers only; no paid fallback is configured. Per-user monthly allowances and a platform daily
            cap apply.
          </p>
          <div className="dash-cols">
            {(["model_breakdown", "feature_breakdown"] as const).map((k) => (
              <div className={`card accent-${k === "model_breakdown" ? "pink" : "violet"} card-accented`} key={k}>
                <div className="card-head">
                  <div className="card-title-row">
                    <span className={`nav-icon small accent-${k === "model_breakdown" ? "pink" : "violet"}`} aria-hidden>
                      <Ic n={k === "model_breakdown" ? "spark" : "layers"} s={15} />
                    </span>
                    <h3>{k === "model_breakdown" ? "By model" : "By feature"}</h3>
                  </div>
                </div>
                {Object.keys(d[k]).length ? (
                  <BarChart
                    label={k === "model_breakdown" ? "Calls by model" : "Calls by feature"}
                    rows={Object.entries(d[k])
                      .sort((a, b) => b[1] - a[1])
                      .map(([raw, value]) => {
                        const name = k === "feature_breakdown" ? human(raw) : raw;
                        return { name: name.length > 22 ? `${name.slice(0, 21)}…` : name, value };
                      })}
                  />
                ) : (
                  <p className="muted">No AI calls recorded yet.</p>
                )}
              </div>
            ))}
          </div>
        </>
      )}
      <MatchQuality />
    </Section>
  );
}

type QualityBand = { band: string; shown: number; positive: number; dismissed: number };

const pct = (n: number, of: number) => (of ? `${Math.round((n / of) * 100)}%` : "–");

/** A-10: match quality by score band, from members' own actions (aggregates only). */
export function MatchQuality() {
  const q = useLoad<QualityBand[]>("/admin/matching/quality");
  const sort = useSort(q.data, {
    band: (b) => b.band,
    shown: (b) => b.shown,
  });
  return (
    <div className="card accent-teal card-accented">
      <div className="card-head">
        <div className="card-title-row">
          <span className="nav-icon small accent-teal" aria-hidden>
            <Ic n="chart" s={15} />
          </span>
          <h3>Match quality</h3>
        </div>
      </div>
      <p className="muted">
        Percentages use all generated matches in each score band, including matches members may never have seen. Saves
        and applications can come from anywhere on the platform.
      </p>
      <State loading={q.loading && !q.data} error={q.error} retry={q.reload} />
      {q.data && (
        <table>
          <thead>
            <tr>
              {sort.th("band", "Score")}
              {sort.th("shown", "Generated matches")}
              <th>Saved or applied</th>
              <th>Not relevant</th>
            </tr>
          </thead>
          <tbody>
            {sort.sorted.map((b) => {
              const posPct = b.shown ? Math.round((b.positive / b.shown) * 100) : 0;
              const disPct = b.shown ? Math.round((b.dismissed / b.shown) * 100) : 0;
              return (
                <tr key={b.band}>
                  <td>
                    <span className="pill blue">{b.band}</span>
                  </td>
                  <td>{b.shown.toLocaleString()}</td>
                  <td>
                    <div className="pct-cell">
                      <span className="bar-track">
                        <span className="bar-fill ok" style={{ width: `${posPct}%` }} />
                      </span>
                      <span>{pct(b.positive, b.shown)}</span>
                    </div>
                  </td>
                  <td>
                    <div className="pct-cell">
                      <span className="bar-track">
                        <span className="bar-fill bad" style={{ width: `${disPct}%` }} />
                      </span>
                      <span>{pct(b.dismissed, b.shown)}</span>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </div>
  );
}

/* ---------------- Flags ---------------- */

export function Flags() {
  const q = useLoad<{ flags: Record<string, boolean> }>("/admin/feature-flags");
  return (
    <Section title="Feature flags">
      <p className="muted">
        Read-only. Flags change through the deployment&apos;s secret manager (Infisical), never from the browser.
      </p>
      <State loading={q.loading && !q.data} error={q.error} retry={q.reload} />
      {q.data && (
        <div className="card">
          <table>
            <tbody>
              {Object.entries(q.data.flags).map(([name, on]) => (
                <tr key={name}>
                  <td>{name}</td>
                  <td className="actions">
                    <span className={`pill ${on ? "green" : ""}`}>{on ? "on" : "off"}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Section>
  );
}

/* ---------------- Job sources ---------------- */

export function JobSources() {
  const q = useLoad<
    {
      id: string;
      source: string;
      status: string;
      jobs_fetched: number;
      jobs_inserted: number;
      jobs_updated: number;
      error_message: string | null;
      duration_ms: number;
      created_at: string;
    }[]
  >("/admin/sync-logs");
  const [show, setShow] = useState<"all" | "ok" | "failed">("all");
  const failed = (s: { status: string; error_message: string | null }) =>
    toneOf(s.status) === "red" || !!s.error_message;
  const inView = useMemo(
    () => q.data?.filter((s) => show === "all" || failed(s) === (show === "failed")),
    [q.data, show],
  );
  const failures = q.data?.filter(failed).length ?? 0;
  const f = useFilter(inView, (s) => `${s.source} ${s.status} ${s.error_message ?? ""}`);
  const sort = useSort(f.shown, {
    when: (s) => s.created_at,
    source: (s) => s.source,
    status: (s) => s.status,
    fetched: (s) => s.jobs_fetched,
    duration: (s) => s.duration_ms,
    error: (s) => s.error_message,
  });
  return (
    <Section title="Job sources">
      <State
        loading={q.loading && !q.data}
        error={q.error}
        empty={q.data?.length === 0}
        retry={q.reload}
        emptyTitle="No import runs recorded yet"
        emptyHint="Each run of a job source is listed here. Schedules are under Background processing."
      />
      {!!q.data?.length && (
        <FilterBar
          label="Filter by source, status or error"
          value={f.q}
          onChange={f.setQ}
          shown={f.shown.length}
          total={inView?.length ?? 0}
          lead={
            <Chips
              label="Show runs"
              value={show}
              onChange={setShow}
              options={[
                ["all", "All", q.data.length],
                ["failed", "Failed", failures],
                ["ok", "Clean", q.data.length - failures],
              ]}
            />
          }
        />
      )}
      {!f.filtering && !!q.data?.length && !f.shown.length && (
        <State
          empty
          emptyTitle={show === "failed" ? "No failed imports" : "No runs in this view"}
          emptyHint="Pick All to see every recorded run."
          emptyIcon="check"
        />
      )}
      {f.filtering && !f.shown.length && <NoMatches onClear={() => f.setQ("")} />}
      {!!f.shown.length && (
        <div className="card">
          <table>
            <thead>
              <tr>
                {sort.th("when", "When")}
                {sort.th("source", "Source")}
                {sort.th("status", "Status")}
                {sort.th("fetched", "Fetched / new / updated", "num")}
                {sort.th("duration", "Duration", "num")}
                {sort.th("error", "Error")}
              </tr>
            </thead>
            <tbody>
              {sort.sorted.map((s) => (
                <tr key={s.id}>
                  <td className="time">
                    <At iso={s.created_at} />
                  </td>
                  <td>
                    <div className="person-cell">
                      <Monogram name={s.source} size={26} />
                      <strong>{s.source}</strong>
                    </div>
                  </td>
                  <td>
                    <Badge status={s.status} />
                  </td>
                  <td className="num">
                    {s.jobs_fetched.toLocaleString()} / {s.jobs_inserted.toLocaleString()} /{" "}
                    {s.jobs_updated.toLocaleString()}
                  </td>
                  <td className="num">{(s.duration_ms / 1000).toFixed(1)} s</td>
                  <td className="error">{s.error_message ?? ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Section>
  );
}

/* ---------------- Integrations inventory ---------------- */

// What the platform depends on, who owns it and where the runbook is. No secrets here.
const INTEGRATIONS = [
  [
    "Oracle VM (docker compose)",
    "caddy, web, admin, api, worker, scheduler, postgres, redis, job-cache",
    "Owner",
    "docs/operations/deploy.md",
  ],
  [
    "PostgreSQL 17 (compose)",
    "Primary database; nightly encrypted backups",
    "Owner",
    "docs/operations/backups-restore.md",
  ],
  ["Redis (compose)", "Celery broker, rate limits, cache (disposable)", "Owner", "docs/operations/deploy.md"],
  ["Oracle Object Storage", "Private files and backups", "Owner", "docs/operations/backups-restore.md"],
  ["Cloudflare", "DNS only (no Workers, no proxy features)", "Owner", "docs/operations/deploy.md"],
  ["WorkOS AuthKit", "Sign-in for members and staff", "Owner", "docs/operations/secrets-and-config.md"],
  ["Brevo", "Transactional email", "Owner", "docs/operations/secrets-and-config.md"],
  ["Stripe", "Billing and subscriptions", "Owner", "docs/operations/secrets-and-config.md"],
  ["LiteLLM free-tier chain", "AI features, metered per user", "Owner", "docs/architecture"],
  [
    "GlitchTip + Uptime Kuma",
    "Errors, uptime and TLS checks (ops stack on the VM)",
    "Owner",
    "docs/operations/monitoring-and-alerts.md",
  ],
  ["Slack", "Alerts and /rap ChatOps", "Owner", "docs/operations/slack.md"],
  ["Jitsi Meet (meet.jit.si)", "External meeting rooms; no data stored by us", "Owner", "docs/product"],
  ["GitHub Actions", "CI and deploys only (imports run on the VM worker)", "Owner", "docs/operations/deploy.md"],
  ["Infisical", "Secrets source of truth; renders /opt/rap/.env", "Owner", "docs/operations/secrets-and-config.md"],
];

export function Integrations() {
  return (
    <Section title="Integrations">
      <SlackLink />
      <div className="card">
        <table>
          <thead>
            <tr>
              <th>Integration</th>
              <th>Purpose</th>
              <th>Owner</th>
              <th>Runbook</th>
            </tr>
          </thead>
          <tbody>
            {INTEGRATIONS.map(([name, purpose, owner, runbook]) => (
              <tr key={name}>
                <td>
                  <div className="person-cell">
                    <Monogram name={name} size={30} />
                    <strong>{name}</strong>
                  </div>
                </td>
                <td>{purpose}</td>
                <td>
                  <span className="pill blue">{owner}</span>
                </td>
                <td>
                  <code className="muted">{runbook}</code>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Section>
  );
}

/* ---------------- Job moderation ---------------- */

interface AdminJob {
  id: string;
  title: string;
  company_name: string;
  source?: string | null;
  is_active: boolean;
  posted_at?: string | null;
}

export function Jobs({ writable }: { writable: boolean }) {
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(0);
  const [active, setActive] = useState("");
  const q = useLoad<AdminJob[]>(
    `/admin/jobs?limit=50&skip=${page * 50}${active}${query ? `&q=${encodeURIComponent(query)}` : ""}`,
  );
  const sort = useSort(q.data, {
    job: (j) => j.title,
    source: (j) => j.source,
    status: (j) => j.is_active,
    posted: (j) => j.posted_at,
  });
  const [pending, setPending] = useState<{ job: AdminJob; kind: "toggle" | "delete" } | null>(null);
  return (
    <Section title="Job listings">
      <form
        className="toolbar"
        onSubmit={(e) => {
          e.preventDefault();
          setPage(0);
          setQuery(search.trim());
        }}
      >
        <Chips
          label="Show jobs"
          value={active}
          onChange={(v) => {
            setPage(0);
            setActive(v);
          }}
          options={[
            ["", "All"],
            ["&active=true", "Live"],
            ["&active=false", "Hidden"],
          ]}
        />
        <input
          className="input"
          type="search"
          placeholder="Title or company"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          aria-label="Search jobs"
        />
        <button className="btn">Search</button>
      </form>
      <State
        loading={q.loading && !q.data}
        error={q.error}
        empty={q.data?.length === 0}
        retry={q.reload}
        emptyTitle="No job listings match"
        emptyHint="Change the search or status filter. Imported jobs appear here after each source run."
      />
      {!!q.data?.length && (
        <div className="card">
          <table>
            <thead>
              <tr>
                {sort.th("job", "Job")}
                {sort.th("source", "Source")}
                {sort.th("status", "Status")}
                {sort.th("posted", "Posted")}
                <th className="actions">
                  <span className="muted">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {sort.sorted.map((j) => (
                <tr key={j.id}>
                  <td>
                    <div className="person-cell">
                      <Monogram name={j.company_name || j.title} size={32} />
                      <div>
                        <strong>{j.title}</strong>
                        <div className="muted">{j.company_name}</div>
                      </div>
                    </div>
                  </td>
                  <td>
                    {j.source ? <span className="pill blue">{j.source}</span> : "—"}
                  </td>
                  <td>
                    <span className={`pill ${j.is_active ? "green" : ""}`}>{j.is_active ? "Live" : "Hidden"}</span>
                  </td>
                  <td className="time">
                    <At iso={j.posted_at} />
                  </td>
                  <td className="actions">
                    <RowMenu label={`Actions for ${j.title}`}>
                      <button
                        className="menu-item"
                        disabled={!writable}
                        onClick={() => setPending({ job: j, kind: "toggle" })}
                      >
                        {j.is_active ? "Hide" : "Restore"}
                      </button>
                      <button
                        className="menu-item danger"
                        disabled={!writable}
                        onClick={() => setPending({ job: j, kind: "delete" })}
                      >
                        Delete
                      </button>
                    </RowMenu>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {q.data && <Pager page={page} size={50} count={q.data.length} total={q.total} onPage={setPage} />}
      {pending && (
        <ReasonDialog
          title={
            pending.kind === "delete"
              ? `Delete “${pending.job.title}” permanently`
              : `${pending.job.is_active ? "Hide" : "Restore"} “${pending.job.title}”`
          }
          reasonStored={false}
          danger={pending.kind === "delete"}
          confirmWord={pending.kind === "delete" ? "DELETE" : undefined}
          onCancel={() => setPending(null)}
          onConfirm={async () => {
            if (pending.kind === "delete") await api(`/admin/jobs/${pending.job.id}`, { method: "DELETE" });
            else
              await api(`/admin/jobs/${pending.job.id}/status`, {
                method: "PATCH",
                json: { is_active: !pending.job.is_active },
              });
            setPending(null);
            q.reload();
          }}
        />
      )}
    </Section>
  );
}

/* ---------------- Verification queue ---------------- */

export function Verifications({ writable }: { writable: boolean }) {
  const q =
    useLoad<{ id: string; user_id: string; verification_type: string; status: string; created_at: string }[]>(
      "/trust/verifications",
    );
  const [show, setShow] = useState("");
  const inView = useMemo(() => q.data?.filter((v) => !show || v.status === show), [q.data, show]);
  const countOf = (s: string) => q.data?.filter((v) => v.status === s).length;
  const f = useFilter(inView, (v) => `${v.verification_type} ${v.user_id} ${v.status}`);
  const sort = useSort(f.shown, {
    type: (v) => v.verification_type,
    user: (v) => v.user_id,
    status: (v) => v.status,
    submitted: (v) => v.created_at,
  });
  const [pending, setPending] = useState<{ id: string; status: "VERIFIED" | "REJECTED" } | null>(null);
  return (
    <Section title="Identity verification">
      <State
        loading={q.loading && !q.data}
        error={q.error}
        empty={q.data?.length === 0}
        retry={q.reload}
        emptyTitle="No verification requests"
        emptyHint="Identity checks members submit wait here for review."
      />
      {!!q.data?.length && (
        <FilterBar
          label="Filter by type, user or status"
          value={f.q}
          onChange={f.setQ}
          shown={f.shown.length}
          total={inView?.length ?? 0}
          lead={
            <Chips
              label="Show requests"
              value={show}
              onChange={setShow}
              options={[
                ["", "All", q.data.length],
                ["PENDING", "Waiting", countOf("PENDING")],
                ["VERIFIED", "Verified", countOf("VERIFIED")],
                ["REJECTED", "Rejected", countOf("REJECTED")],
              ]}
            />
          }
        />
      )}
      {!f.filtering && !!q.data?.length && !f.shown.length && (
        <State empty emptyTitle="No requests in this view" emptyHint="Pick All to see every request." />
      )}
      {f.filtering && !f.shown.length && <NoMatches onClear={() => f.setQ("")} />}
      {!!f.shown.length && (
        <div className="card">
          <table>
            <thead>
              <tr>
                {sort.th("type", "Type")}
                {sort.th("user", "User")}
                {sort.th("status", "Status")}
                {sort.th("submitted", "Submitted")}
                <th className="actions">Decision</th>
              </tr>
            </thead>
            <tbody>
              {sort.sorted.map((v) => (
                <tr key={v.id}>
                  <td>
                    <div className="person-cell">
                      <span className="nav-icon small accent-indigo" aria-hidden>
                        <Ic n="shield" s={15} />
                      </span>
                      <strong>{human(v.verification_type)}</strong>
                    </div>
                  </td>
                  <td className="muted mono-id">{v.user_id}</td>
                  <td>
                    <Badge status={v.status} />
                  </td>
                  <td className="time">
                    <At iso={v.created_at} />
                  </td>
                  <td className="actions">
                    {v.status === "PENDING" ? (
                      <RowMenu label={`Decide verification ${v.id}`}>
                        <button
                          className="menu-item"
                          disabled={!writable}
                          onClick={() => setPending({ id: v.id, status: "VERIFIED" })}
                        >
                          Verify
                        </button>
                        <button
                          className="menu-item danger"
                          disabled={!writable}
                          onClick={() => setPending({ id: v.id, status: "REJECTED" })}
                        >
                          Reject
                        </button>
                      </RowMenu>
                    ) : (
                      <span className="muted">Decided</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {pending && (
        <ReasonDialog
          title={pending.status === "VERIFIED" ? "Verify credential" : "Reject credential"}
          onCancel={() => setPending(null)}
          onConfirm={async (note) => {
            await api(`/trust/verifications/${pending.id}/review`, {
              method: "PATCH",
              json: { status: pending.status, verifier_notes: note },
            });
            setPending(null);
            q.reload();
          }}
        />
      )}
    </Section>
  );
}

/* ---------------- Organisations directory ---------------- */

export function Organisations() {
  const q =
    useLoad<
      { id: string; name: string; industry?: string | null; location?: string | null; website?: string | null }[]
    >("/companies/public?limit=100");
  const f = useFilter(q.data, (c) => `${c.name} ${c.industry ?? ""} ${c.location ?? ""}`);
  const sort = useSort(f.shown, {
    name: (c) => c.name,
    industry: (c) => c.industry,
    location: (c) => c.location,
  });
  return (
    <Section title="Company directory">
      <State
        loading={q.loading && !q.data}
        error={q.error}
        empty={q.data?.length === 0}
        retry={q.reload}
        emptyTitle="No companies yet"
        emptyHint="Company pages appear here once members create them."
      />
      {!!q.data?.length && (
        <FilterBar
          label="Filter companies"
          value={f.q}
          onChange={f.setQ}
          shown={f.shown.length}
          total={q.data.length}
        />
      )}
      {f.filtering && !f.shown.length && <NoMatches onClear={() => f.setQ("")} />}
      {!!f.shown.length && (
        <div className="card">
          <table>
            <thead>
              <tr>
                {sort.th("name", "Name")}
                {sort.th("industry", "Industry")}
                {sort.th("location", "Location")}
              </tr>
            </thead>
            <tbody>
              {sort.sorted.map((c) => (
                <tr key={c.id}>
                  <td>
                    <div className="person-cell">
                      <Monogram name={c.name} size={32} />
                      <strong>{c.name}</strong>
                    </div>
                  </td>
                  <td>
                    {c.industry ? <span className="pill blue">{c.industry}</span> : "—"}
                  </td>
                  <td>{c.location ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Section>
  );
}

/* ---------------- Marketplace: contracts ---------------- */

interface ContractRow {
  id: string;
  title: string;
  status: string;
  rate_type: string;
  rate_amount: number;
  currency: string;
  client: { name: string | null; email: string | null };
  worker: { name: string | null; email: string | null };
  created_at: string;
}

export function Contracts() {
  const [statusF, setStatusF] = useState("");
  const q = useLoad<ContractRow[]>(`/admin/contracts?limit=200${statusF ? `&status=${statusF}` : ""}`);
  const f = useFilter(
    q.data,
    (c) => `${c.title} ${c.client.name ?? ""} ${c.client.email ?? ""} ${c.worker.name ?? ""} ${c.worker.email ?? ""}`,
  );
  const sort = useSort(f.shown, {
    title: (c) => c.title,
    client: (c) => c.client.name || c.client.email,
    worker: (c) => c.worker.name || c.worker.email,
    rate: (c) => c.rate_amount,
    status: (c) => c.status,
    created: (c) => c.created_at,
  });
  return (
    <Section title="Contracts">
      <FilterBar
        label="Filter contracts by text"
        value={f.q}
        onChange={f.setQ}
        shown={f.shown.length}
        total={q.data?.length ?? 0}
        noInput={!q.data || q.data.length <= 10}
        lead={
          <Chips
            label="Filter contracts"
            value={statusF}
            onChange={setStatusF}
            options={[
              ["", "All"],
              ["DRAFT", "Draft"],
              ["PENDING", "Pending"],
              ["SIGNED", "Signed"],
              ["ACTIVE", "Active"],
              ["COMPLETED", "Completed"],
              ["TERMINATED", "Terminated"],
            ]}
          />
        }
      />
      <State
        loading={q.loading && !q.data}
        error={q.error}
        empty={q.data?.length === 0}
        retry={q.reload}
        emptyTitle="No contracts in this view"
        emptyHint="Contracts appear here once members draft one. Pick All to see every status."
      />
      {f.filtering && !f.shown.length && <NoMatches onClear={() => f.setQ("")} />}
      {!!f.shown.length && (
        <div className="card">
          <table>
            <thead>
              <tr>
                {sort.th("title", "Contract")}
                {sort.th("client", "Client")}
                {sort.th("worker", "Professional")}
                {sort.th("rate", "Rate", "num")}
                {sort.th("status", "Status")}
                {sort.th("created", "Created")}
              </tr>
            </thead>
            <tbody>
              {sort.sorted.map((c) => (
                <tr key={c.id}>
                  <td>
                    <div className="person-cell">
                      <Monogram name={c.title} size={28} />
                      <strong>{c.title}</strong>
                    </div>
                  </td>
                  <td>{c.client.name || c.client.email || "—"}</td>
                  <td>{c.worker.name || c.worker.email || "—"}</td>
                  <td className="num">
                    <strong>
                      {c.rate_amount} {c.currency}
                    </strong>{" "}
                    <span className="muted">{c.rate_type === "HOURLY" ? "/ h" : ""}</span>
                  </td>
                  <td>
                    <Badge status={c.status} />
                  </td>
                  <td className="time">
                    <At iso={c.created_at} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Section>
  );
}

/* ---------------- AI & automation: assistant activity ---------------- */

export function AssistantActivity() {
  const [statusF, setStatusF] = useState("");
  const q = useLoad<
    { id: string; user_email: string; tool: string; summary: string; status: string; created_at: string }[]
  >(`/admin/assistant-actions?limit=200${statusF ? `&status=${statusF}` : ""}`);
  const f = useFilter(q.data, (a) => `${a.user_email} ${a.tool} ${a.summary}`);
  const sort = useSort(f.shown, {
    when: (a) => a.created_at,
    member: (a) => a.user_email,
    tool: (a) => a.tool,
    summary: (a) => a.summary,
    status: (a) => a.status,
  });
  return (
    <Section title="Assistant activity">
      <FilterBar
        label="Filter assistant actions"
        value={f.q}
        onChange={f.setQ}
        shown={f.shown.length}
        total={q.data?.length ?? 0}
        noInput={!q.data || q.data.length <= 10}
        lead={
          <Chips
            label="Filter actions"
            value={statusF}
            onChange={setStatusF}
            options={[
              ["", "All"],
              ["PENDING", "Pending"],
              ["EXECUTED", "Executed"],
              ["FAILED", "Failed"],
              ["CANCELLED", "Cancelled"],
            ]}
          />
        }
      />
      <p className="muted">
        Actions the AI assistant proposed and members confirmed. Arguments are hidden: they can contain private content.
      </p>
      <State
        loading={q.loading && !q.data}
        error={q.error}
        empty={q.data?.length === 0}
        retry={q.reload}
        emptyTitle="No assistant actions yet"
        emptyHint="Actions the AI assistant proposes and members confirm are listed here."
      />
      {f.filtering && !f.shown.length && <NoMatches onClear={() => f.setQ("")} />}
      {!!f.shown.length && (
        <div className="card">
          <table>
            <thead>
              <tr>
                {sort.th("when", "When")}
                {sort.th("member", "Member")}
                {sort.th("tool", "Tool")}
                {sort.th("summary", "Summary")}
                {sort.th("status", "Status")}
              </tr>
            </thead>
            <tbody>
              {sort.sorted.map((a) => (
                <tr key={a.id}>
                  <td className="time">
                    <At iso={a.created_at} />
                  </td>
                  <td>{a.user_email}</td>
                  <td>
                    <div className="person-cell">
                      <span className="nav-icon small accent-pink" aria-hidden>
                        <Ic n="spark" s={15} />
                      </span>
                      <code>{a.tool}</code>
                    </div>
                  </td>
                  <td>{a.summary}</td>
                  <td>
                    <Badge status={a.status} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Section>
  );
}

/* ---------------- Platform configuration: announcements ---------------- */

interface AnnouncementRow {
  id: string;
  title: string;
  body: string;
  severity: string;
  active: boolean;
  created_at: string;
}

export function Announcements({ writable }: { writable: boolean }) {
  const q = useLoad<AnnouncementRow[]>("/admin/announcements");
  const f = useFilter(q.data, (a) => `${a.title} ${a.body} ${a.severity}`);
  const sort = useSort(f.shown, {
    title: (a) => a.title,
    severity: (a) => ["INFO", "WARNING", "CRITICAL"].indexOf(a.severity),
    published: (a) => a.created_at,
    status: (a) => a.active,
  });
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [severity, setSeverity] = useState("INFO");
  const [err, setErr] = useState("");
  const publish = async () => {
    setErr("");
    try {
      await api("/admin/announcements", { method: "POST", json: { title, body, severity } });
      setTitle("");
      setBody("");
      q.reload();
    } catch (e) {
      setErr(errText(e));
    }
  };
  const toggle = async (a: AnnouncementRow) => {
    try {
      await api(`/admin/announcements/${a.id}`, { method: "PATCH", json: { active: !a.active } });
      q.reload();
    } catch (e) {
      setErr(errText(e));
    }
  };
  return (
    <Section title="Announcements">
      <div className="card accent-teal card-accented">
        <div className="card-head">
          <div className="card-title-row">
            <span className="nav-icon small accent-teal" aria-hidden>
              <Ic n="bell" s={15} />
            </span>
            <h3>Publish announcement</h3>
          </div>
        </div>
        <p className="muted" style={{ marginTop: 0 }}>
          Active announcements appear as a banner for every signed-in member.
        </p>
        <label>
          Title
          <input className="input" value={title} maxLength={160} onChange={(e) => setTitle(e.target.value)} />
        </label>
        <label>
          Message
          <textarea className="input" value={body} maxLength={2000} onChange={(e) => setBody(e.target.value)} />
        </label>
        <div className="row" style={{ marginTop: 8 }}>
          <select
            className="input"
            aria-label="Severity"
            value={severity}
            onChange={(e) => setSeverity(e.target.value)}
          >
            <option value="INFO">Information</option>
            <option value="WARNING">Warning</option>
            <option value="CRITICAL">Critical</option>
          </select>
          <button className="btn primary" disabled={!writable || !title.trim() || !body.trim()} onClick={publish}>
            Publish
          </button>
        </div>
        {err && <p className="error">{err}</p>}
      </div>
      <State
        loading={q.loading && !q.data}
        error={q.error}
        empty={q.data?.length === 0}
        retry={q.reload}
        emptyTitle="No announcements yet"
        emptyHint="Banners you publish to members are listed here with their schedule."
      />
      {q.data && q.data.length > 10 && (
        <FilterBar
          label="Filter announcements"
          value={f.q}
          onChange={f.setQ}
          shown={f.shown.length}
          total={q.data.length}
        />
      )}
      {f.filtering && !f.shown.length && <NoMatches onClear={() => f.setQ("")} />}
      {!!f.shown.length && (
        <div className="card">
          <table>
            <thead>
              <tr>
                {sort.th("title", "Title")}
                {sort.th("severity", "Severity")}
                {sort.th("published", "Published")}
                {sort.th("status", "Status")}
                <th className="actions">
                  <span className="muted">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {sort.sorted.map((a) => (
                <tr key={a.id}>
                  <td>
                    <b>{a.title}</b>
                    <div className="muted cell-text">{a.body}</div>
                  </td>
                  <td>
                    <Badge status={a.severity} />
                  </td>
                  <td className="time">
                    <At iso={a.created_at} />
                  </td>
                  <td>
                    <span className={`pill ${a.active ? "green" : ""}`}>{a.active ? "Live" : "Off"}</span>
                  </td>
                  <td className="actions">
                    <RowMenu label={`Actions for ${a.title}`}>
                      <button className="menu-item" disabled={!writable} onClick={() => toggle(a)}>
                        {a.active ? "Turn off" : "Turn on"}
                      </button>
                    </RowMenu>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Section>
  );
}

/* ---------------- Platform configuration: system status ---------------- */

export function SystemStatus() {
  const health = useLoad<Health>("/admin/health/details");
  const sort = useSort(health.data?.services, {
    service: (x) => x.service,
    status: (x) => x.status,
    latency: (x) => x.latency_ms,
  });
  return (
    <Section
      title="System status"
      action={
        <button className="btn" onClick={health.reload}>
          Refresh
        </button>
      }
    >
      <State loading={health.loading && !health.data} error={health.error} retry={health.reload} />
      {health.data && (
        <div className="card">
          <div
            className={`status-banner ${
              overallOf(health.data) === "OPERATIONAL"
                ? "good"
                : overallOf(health.data) === "DEGRADED"
                  ? "warn"
                  : "bad"
            }`}
          >
            <span className="banner-icon" aria-hidden>
              <Ic n={overallOf(health.data) === "OPERATIONAL" ? "check" : "alert"} s={18} />
            </span>
            <div className="banner-copy">
              <Overall h={health.data} />
            </div>
          </div>
          <table>
            <thead>
              <tr>
                {sort.th("service", "Service")}
                {sort.th("status", "Status")}
                {sort.th("latency", "Latency", "num")}
                <th>Details</th>
              </tr>
            </thead>
            <tbody>
              {sort.sorted.map((x) => {
                const maxLat = Math.max(
                  100,
                  ...health.data!.services.map((s) => s.latency_ms ?? 0),
                );
                return (
                  <tr key={x.service}>
                    <td>
                      <div className="person-cell">
                        <Monogram name={x.service} size={28} />
                        <strong>{x.service}</strong>
                      </div>
                    </td>
                    <td>
                      <StatusDot tone={healthTone(x.status)}>{human(x.status)}</StatusDot>
                    </td>
                    <td className="num">
                      {x.latency_ms == null ? (
                        "—"
                      ) : (
                        <div className="pct-cell right">
                          <span className="bar-track">
                            <span
                              className={`bar-fill ${x.latency_ms > 500 ? "bad" : x.latency_ms > 200 ? "warn" : "ok"}`}
                              style={{ width: `${Math.max(4, Math.min(100, (x.latency_ms / maxLat) * 100))}%` }}
                            />
                          </span>
                          <span>{Math.round(x.latency_ms)} ms</span>
                        </div>
                      )}
                    </td>
                    <td className="muted">{x.details ?? "—"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </Section>
  );
}

/* ---------------- Platform configuration: usage & limits ---------------- */

interface Usage {
  measured_at: string;
  limits: Record<string, number>;
  database_bytes: number | null;
  users_total: number;
  users_new_this_month: number;
  jobs_live: number;
  jobs_by_source: Record<string, number>;
  posts_total: number;
  emails_sent_today: number;
  emails_sent_this_month: number;
  ai_calls_this_month: number;
  last_import: { source: string; status: string; at: string; fetched: number; new: number; error: string | null }[];
  dashboards: Record<string, string>;
}

function Meter({
  label,
  value,
  limit,
  unit = "",
  accent = "teal",
  icon = "chart",
}: {
  label: string;
  value: number;
  limit: number;
  unit?: string;
  accent?: string;
  icon?: string;
}) {
  const pct = Math.min(100, Math.round((value / limit) * 100));
  const tone = pct >= 85 ? " bad" : pct >= 60 ? " warn" : "";
  return (
    <div className={`card kpi metric accent-${pct >= 85 ? "red" : pct >= 60 ? "amber" : accent}`}>
      <span className="kpi-label">
        <Ic n={icon} s={16} />
        {label}
      </span>
      <strong>
        {value.toLocaleString()}
        {unit}{" "}
        <small className="muted">
          / {limit.toLocaleString()}
          {unit}
        </small>
      </strong>
      <div className="bar-track">
        <span className={`bar-fill${tone}`} style={{ width: `${pct}%` }} />
      </div>
      <span className="kpi-hint">{pct}% of the free limit</span>
    </div>
  );
}

export function UsageLimits() {
  const q = useLoad<Usage>("/admin/usage");
  const u = q.data;
  const mb = (b: number) => Math.round(b / 1024 / 1024);
  return (
    <Section
      title="Usage & limits"
      action={
        <button className="btn" onClick={q.reload}>
          Refresh
        </button>
      }
    >
      <p className="muted">
        Live counts from the platform against the free-tier limits. Numbers only the provider sees (web requests, server
        hours, Redis commands, sign-in emails) are on each provider&apos;s dashboard below.
      </p>
      <State loading={q.loading && !q.data} error={q.error} retry={q.reload} />
      {u && (
        <>
          <div className="kpi-grid">
            {u.database_bytes != null && (
              <Meter
                label="Database size (PostgreSQL on the VM)"
                value={mb(u.database_bytes)}
                limit={mb(u.limits.database_bytes)}
                unit=" MB"
                accent="teal"
                icon="layers"
              />
            )}
            <Meter
              label="Registered users"
              value={u.users_total}
              limit={u.limits.monthly_active_users}
              accent="blue"
              icon="users"
            />
            <Meter
              label="Notification emails today (Brevo)"
              value={u.emails_sent_today}
              limit={u.limits.emails_per_day}
              accent="indigo"
              icon="inbox"
            />
            <Meter
              label="Notification emails this month"
              value={u.emails_sent_this_month}
              limit={u.limits.emails_per_month}
              accent="violet"
              icon="bell"
            />
          </div>
          <div className="kpi-grid">
            <div className="card kpi metric accent-teal">
              <span className="kpi-label">
                <Ic n="briefcase" s={16} />
                Live jobs
              </span>
              <strong>{u.jobs_live.toLocaleString()}</strong>
            </div>
            <div className="card kpi metric accent-blue">
              <span className="kpi-label">
                <Ic n="user" s={16} />
                New users this month
              </span>
              <strong>{u.users_new_this_month.toLocaleString()}</strong>
            </div>
            <div className="card kpi metric accent-violet">
              <span className="kpi-label">
                <Ic n="chat" s={16} />
                Feed posts
              </span>
              <strong>{u.posts_total.toLocaleString()}</strong>
            </div>
            <div className="card kpi metric accent-pink">
              <span className="kpi-label">
                <Ic n="spark" s={16} />
                AI calls this month
              </span>
              <strong>{u.ai_calls_this_month.toLocaleString()}</strong>
            </div>
          </div>
          {Object.keys(u.jobs_by_source).length > 0 && (
            <div className="card accent-teal card-accented">
              <div className="card-head">
                <div className="card-title-row">
                  <span className="nav-icon small accent-teal" aria-hidden>
                    <Ic n="chart" s={15} />
                  </span>
                  <h3>Live jobs by source</h3>
                </div>
              </div>
              <BarChart
                label="Live jobs by source"
                rows={Object.entries(u.jobs_by_source)
                  .sort((a, b) => b[1] - a[1])
                  .map(([name, value]) => ({ name, value }))}
              />
            </div>
          )}
          <div className="card">
            <h3>Job import by source</h3>
            <table>
              <thead>
                <tr>
                  <th>Source</th>
                  <th className="num">Live jobs</th>
                  <th>Last run</th>
                  <th>Status</th>
                  <th className="num">Fetched / new</th>
                </tr>
              </thead>
              <tbody>
                {Object.entries(u.jobs_by_source).map(([src, n]) => {
                  const run = u.last_import.find((r) => r.source === src);
                  return (
                    <tr key={src}>
                      <td>{src}</td>
                      <td className="num">{n.toLocaleString()}</td>
                      <td className="muted">{run ? when(run.at) : "—"}</td>
                      <td>{run ? <Badge status={run.status} /> : "—"}</td>
                      <td className="num">{run ? `${run.fetched} / ${run.new}` : "—"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="card">
            <h3>Provider dashboards</h3>
            <ul>
              {Object.entries(u.dashboards).map(([name, url]) => (
                <li key={name}>
                  <a href={url} target="_blank" rel="noopener noreferrer">
                    {name}
                  </a>
                </li>
              ))}
            </ul>
          </div>
        </>
      )}
    </Section>
  );
}

/* ---------------- Platform configuration: Google search ---------------- */

interface SearchRow {
  key: string;
  clicks: number;
  impressions: number;
  position: number;
}
interface SearchStatus {
  configured: boolean;
  error?: string;
  period_days?: number;
  sitemaps?: { path: string; last_read: string; submitted: number; indexed: number; errors: number }[];
  clicks?: number;
  impressions?: number;
  average_position?: number | null;
  top_queries?: SearchRow[];
  top_pages?: SearchRow[];
}

function SearchTable({ title, rows, first }: { title: string; rows: SearchRow[]; first: string }) {
  const maxImp = Math.max(1, ...rows.map((r) => r.impressions));
  return (
    <div className="card accent-blue card-accented">
      <div className="card-head">
        <div className="card-title-row">
          <span className="nav-icon small accent-blue" aria-hidden>
            <Ic n="search" s={15} />
          </span>
          <h3>{title}</h3>
        </div>
      </div>
      {rows.length ? (
        <table>
          <thead>
            <tr>
              <th>{first}</th>
              <th className="num">Position</th>
              <th className="num">Impressions</th>
              <th className="num">Clicks</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.key}>
                <td style={{ wordBreak: "break-all" }}>{r.key}</td>
                <td className="num">
                  <span className={`pill ${r.position <= 10 ? "green" : r.position <= 30 ? "amber" : ""}`}>
                    {r.position}
                  </span>
                </td>
                <td className="num">
                  <div className="pct-cell right">
                    <span className="bar-track">
                      <span
                        className="bar-fill"
                        style={{
                          width: `${Math.max(2, Math.round((r.impressions / maxImp) * 100))}%`,
                          background: "var(--accent-blue)",
                        }}
                      />
                    </span>
                    <span>{r.impressions.toLocaleString()}</span>
                  </div>
                </td>
                <td className="num">
                  <strong>{r.clicks.toLocaleString()}</strong>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p className="muted">No search data yet. Google reports it a few days after pages are indexed.</p>
      )}
    </div>
  );
}

export function GoogleSearch() {
  const q = useLoad<SearchStatus>("/admin/search-status");
  const s = q.data;
  return (
    <Section
      title="Google search"
      action={
        <button className="btn" onClick={q.reload}>
          Refresh
        </button>
      }
    >
      <p className="muted">
        How remoteaiplatform.com appears in Google over the last {s?.period_days ?? 28} days, from Search Console.
        Position 1–10 means the first page of results. Search “site:remoteaiplatform.com” on Google to see indexed
        pages.
      </p>
      <State loading={q.loading && !q.data} error={q.error} retry={q.reload} />
      {s && !s.configured && (
        <div className="card">
          Search Console is not connected yet.{" "}
          <span className="setting-hint">Setting: GOOGLE_INDEXING_CREDENTIALS_B64</span>
        </div>
      )}
      {s?.error && <div className="card error">Search Console didn’t answer: {s.error}</div>}
      {s?.configured && !s.error && (
        <>
          <div className="kpi-grid">
            <div className="card kpi metric accent-blue">
              <span className="kpi-label">
                <Ic n="search" s={16} />
                Searches that showed the site (impressions)
              </span>
              <strong>{(s.impressions ?? 0).toLocaleString()}</strong>
            </div>
            <div className="card kpi metric accent-green">
              <span className="kpi-label">
                <Ic n="chart" s={16} />
                Clicks from Google
              </span>
              <strong>{(s.clicks ?? 0).toLocaleString()}</strong>
            </div>
            <div className="card kpi metric accent-violet">
              <span className="kpi-label">
                <Ic n="globe" s={16} />
                Average position
              </span>
              <strong>{s.average_position || "—"}</strong>
            </div>
            {(s.sitemaps ?? []).map((m) => (
              <div className="card kpi metric accent-teal" key={m.path}>
                <span className="kpi-label">
                  <Ic n="layers" s={16} />
                  Pages indexed / in sitemap
                </span>
                <strong>
                  {m.indexed.toLocaleString()} / {m.submitted.toLocaleString()}
                </strong>
              </div>
            ))}
          </div>
          <SearchTable title="Top searches" rows={s.top_queries ?? []} first="Search" />
          <SearchTable title="Top pages" rows={s.top_pages ?? []} first="Page" />
          <div className="card">
            <h3>Check yourself</h3>
            <ul>
              <li>
                <a
                  href="https://www.google.com/search?q=site%3Aremoteaiplatform.com"
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Google: site:remoteaiplatform.com
                </a>{" "}
                — every page Google has indexed
              </li>
              <li>
                <a
                  href="https://search.google.com/search-console/index?resource_id=sc-domain%3Aremoteaiplatform.com"
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Search Console → Pages
                </a>{" "}
                — indexed count and reasons for anything not indexed
              </li>
              <li>
                <a href="https://search.google.com/test/rich-results" target="_blank" rel="noopener noreferrer">
                  Rich Results Test
                </a>{" "}
                — paste a job page: should say “Job posting: valid”
              </li>
            </ul>
          </div>
        </>
      )}
    </Section>
  );
}
