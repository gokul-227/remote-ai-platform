"use client";

import { useEffect, useMemo, useState } from "react";
import { ApiError, api } from "@/lib/client";
import {
  DetailHeader,
  Drawer,
  Facts,
  Pager,
  Person,
  ReasonDialog,
  RowMenu,
  Section,
  State,
  StaffPicker,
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
  useCan,
  useSort,
  actionLabel,
  FunnelBars,
  MoreInfo,
  DoneBar,
} from "./kit";
import { SlackLink } from "./slack";
import { ActivityChart, BarChart, DeployStatus, KpiCards, Trends, type Kpis } from "./dashboard";
import { Ic } from "./icons";
import { Monogram } from "./illustrations";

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

/** One ring segment per service that is switched on, coloured by its state, with the working share inside. */
export function HealthRing({ h }: { h: Health }) {
  const live = h.services.filter((s) => s.status !== "DISABLED");
  const ok = live.filter((s) => s.status === "OPERATIONAL").length;
  const n = Math.max(1, live.length);
  const r = 26;
  const c = 2 * Math.PI * r;
  const gap = live.length > 1 ? 3 : 0;
  const seg = c / n;
  return (
    <span className="health-ring" role="img" aria-label={`${ok} of ${live.length} services working`}>
      <svg viewBox="0 0 64 64" aria-hidden="true">
        <circle cx="32" cy="32" r={r} className="health-ring-base" />
        {live.map((s, i) => (
          <circle
            key={s.service}
            cx="32"
            cy="32"
            r={r}
            className={`health-ring-seg ${healthTone(s.status)}`}
            strokeDasharray={`${Math.max(0, seg - gap)} ${c}`}
            strokeDashoffset={-i * seg}
            style={{ ["--step" as string]: i }}
          />
        ))}
      </svg>
      <span className="health-ring-figure" aria-hidden="true">
        <span>
          <strong>{ok}</strong>/{live.length}
        </span>
      </span>
    </span>
  );
}

function Overall({ h }: { h: Health }) {
  const off = h.services.filter((s) => s.status === "DISABLED").length;
  const live = h.services.length - off;
  const ok = h.services.filter((s) => s.status === "OPERATIONAL").length;
  return (
    <div className="overall-row">
      <HealthRing h={h} />
      <p>
        Overall: <Badge status={overallOf(h)} />
        <span className="overall-count">
          {ok} of {live} working
          {off > 0 && <span className="muted"> · {off} disabled by configuration, not counted</span>}
        </span>
      </p>
    </div>
  );
}

export function Overview() {
  // Each card asks only for what the member's staff roles cover, so a limited role sees no error cards.
  const can = useCan();
  const when_ = (area: string, path: string) => (can(area) ? path : null);
  const stats = useLoad<Record<string, number | string>>("/admin/stats");
  const health = useLoad<Health>(when_("health", "/admin/health/details"));
  const limited = !can("kpis");
  const active = useLoad<Ticket[]>(when_("support", `/admin/support/tickets?status=active&limit=${limited ? 8 : 1}`));
  const overdue = useLoad<unknown[]>(when_("support", "/admin/support/tickets?overdue=true&limit=1"));
  const reports = useLoad<Report[]>(when_("moderation", "/moderation/reports"));
  const waiting = useLoad<unknown[]>(when_("trust", "/trust/verifications?status=WAITING&limit=1"));
  const kpis = useLoad<Kpis>(when_("kpis", "/admin/kpis"));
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
      <NextForYou
        loading={(can("support") && active.loading) || (can("moderation") && reports.loading)}
        ticket={can("support") && Array.isArray(active.data) ? active.data[0] : undefined}
        overdue={overdue.total ?? 0}
        report={
          Array.isArray(reports.data)
            ? reports.data
                .filter((r) => r.status === "OPEN")
                .sort((a, b) => String(a.created_at ?? "").localeCompare(String(b.created_at ?? "")))[0]
            : undefined
        }
        verifications={can("trust") ? (waiting.total ?? 0) : 0}
      />
      <h3 className="section-label">Queues</h3>
      <div className="queue-grid">
        {can("support") && queue("Open support tickets", active.total, "inbox", "tickets", "orange")}
        {can("support") && queue("Overdue first responses", overdue.total, "clock", "tickets", "amber")}
        {can("moderation") &&
          queue(
            "Open content reports",
            reports.data?.filter((r) => r.status === "OPEN").length,
            "flag",
            "reports",
            "red",
          )}
        {can("trust") && queue("Verifications waiting", waiting.total, "check", "verifications", "indigo")}
      </div>
      {limited && <NextUp tickets={active.data} reports={reports.data} />}
      {can("kpis") && <h3 className="section-label">Key figures</h3>}
      {can("kpis") && <KpiCards q={kpis} />}
      <div className="dash-stacks">
        <div>
          {can("trends") && <Trends />}
          {can("analytics") && <Funnel />}
          {can("background") && <FailingJobs />}
        </div>
        <div>
        {can("audit-events") && <RecentActivity />}
        {can("health") && (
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
        )}
        {can("kpis") && (
        <div className="card accent-blue card-accented">
          <div className="card-head">
            <div className="card-title-row">
              <span className="nav-icon small accent-blue" aria-hidden>
                <Ic n="chart" s={15} />
              </span>
              <h3>Activity (24 h)</h3>
            </div>
          </div>
          {kpis.data ? (
            <ActivityChart k={kpis.data} />
          ) : (
            <State loading={kpis.loading} error={kpis.error} retry={kpis.reload} />
          )}
          <div className="count-row">
            <span>Matches computed (all time)</span>
            <strong>
              {typeof stats.data?.total_matches === "number" ? stats.data.total_matches.toLocaleString() : "—"}
            </strong>
          </div>
        </div>
        )}
        </div>
      </div>
      {can("deploy") && (
        <>
          <h3 className="section-label">Deploy &amp; containers</h3>
          <DeployStatus compact />
        </>
      )}
    </Section>
  );
}

/** Roles without the platform figures (support, moderation) get their own next items instead. */
/** The one thing to do next, across the staff queues: an overdue ticket first, then the oldest report, then a ticket, then checks. */
function NextForYou({
  loading,
  ticket,
  overdue,
  report,
  verifications,
}: {
  loading: boolean;
  ticket?: Ticket;
  overdue: number;
  report?: Report;
  verifications: number;
}) {
  if (loading && !ticket && !report) return null;
  const pick: [string, string, string, string, string, string] | null =
    ticket && ticket.overdue
      ? ["Overdue ticket", ticket.subject, `${ticket.requester_name ?? ticket.requester_email ?? "Deleted account"}${ticket.created_at ? ` · waiting since ${relTime(ticket.created_at)}` : ""}`, "tickets", "Answer ticket", "orange"]
      : report
        ? ["Report to decide", report.target_label ?? `${human(report.target_type)} no longer exists`, `“${String(report.reason ?? "").slice(0, 120)}”${report.created_at ? ` · ${relTime(report.created_at)}` : ""}`, "reports", "Decide", "red"]
        : ticket
          ? ["Next ticket", ticket.subject, `${ticket.requester_name ?? ticket.requester_email ?? "Deleted account"}${ticket.created_at ? ` · ${relTime(ticket.created_at)}` : ""}`, "tickets", "Answer ticket", "orange"]
          : verifications
            ? ["Checks waiting", `${verifications.toLocaleString()} identity ${verifications === 1 ? "check" : "checks"}`, "Verify or reject, with a reason.", "verifications", "Review checks", "indigo"]
            : null;
  if (!pick)
    return (
      <div className="next-for-you is-clear" role="status">
        <span className="next-icon" aria-hidden>
          <Ic n="check" s={26} />
        </span>
        <div>
          <span className="next-kicker">All queues are clear</span>
          <strong>Nothing is waiting for a decision.</strong>
        </div>
      </div>
    );
  const [kicker, title, sub, href, action, accent] = pick;
  return (
    <a className={`next-for-you accent-${accent}`} href={`#${href}`}>
      <span className="next-icon" aria-hidden>
        <Ic n={href === "reports" ? "flag" : href === "tickets" ? "inbox" : "check"} s={26} />
      </span>
      <div>
        <span className="next-kicker">
          {kicker}
          {overdue > 1 && href === "tickets" ? ` · ${overdue} overdue` : ""}
        </span>
        <strong>{title}</strong>
        <span className="next-sub">{sub}</span>
      </div>
      <span className="next-go">
        {action} <span aria-hidden>→</span>
      </span>
    </a>
  );
}

function NextUp({ tickets, reports }: { tickets?: Ticket[]; reports?: Report[] }) {
  const open = reports?.filter((r) => r.status === "OPEN").slice(0, 8);
  const card = (title: string, href: string, accent: string, icon: string, empty: string, rows: [string, string, string, string][]) => (
    <div className={`card accent-${accent} card-accented`}>
      <div className="card-head">
        <div className="card-title-row">
          <span className={`nav-icon small accent-${accent}`} aria-hidden>
            <Ic n={icon} s={15} />
          </span>
          <h3>{title}</h3>
        </div>
        <a href={`#${href}`}>Open queue</a>
      </div>
      {!rows.length && <p className="muted">{empty}</p>}
      {!!rows.length && (
        <ul className="activity-list" aria-label={title}>
          {rows.map(([id, head, sub, at]) => (
            <li key={id}>
              <span className={`nav-icon accent-${accent}`} aria-hidden>
                <Ic n={icon} s={18} />
              </span>
              <div>
                <b>{head}</b>
                <span className="muted clip">{sub}</span>
              </div>
              <time className="muted" dateTime={at} title={when(at)}>
                {relTime(at)}
              </time>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
  return (
    <div className="dash-cols">
      {tickets &&
        card(
          "Next tickets",
          "tickets",
          "orange",
          "inbox",
          "No open tickets.",
          tickets.map((t) => [
            t.id,
            t.subject,
            `${t.requester_name ?? t.requester_email ?? "Deleted account"} · ${human(t.severity)}${t.overdue ? " · overdue" : ""}`,
            t.created_at,
          ]),
        )}
      {open &&
        card(
          "Reports to review",
          "reports",
          "red",
          "flag",
          "The review queue is clear.",
          open.map((r) => [r.id, r.target_label ?? human(r.target_type), r.reason, r.created_at]),
        )}
    </div>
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
                <b>{actionLabel(e.action)}</b>
                <span className="muted clip">
                  {e.actor_name || (e.actor_role ? roleWord(e.actor_role) : "System")} ·{" "}
                  {e.resource_label || human(e.resource_type)}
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
  ["onboarding_completed", "Profile created"],
  ["search_performed", "Searched jobs"],
  ["match_viewed", "Opened a match"],
  ["outbound_apply", "Opened external application"],
  ["external_confirmed", "Confirmed external application"],
  ["application_submitted", "Applied"],
  ["project_created", "Started a project"],
  ["message_sent", "Sent a message"],
];

/** Phase 10: funnel event totals over the last 30 days (first-party events, PRODUCT_METRICS.md). */
export function Funnel() {
  const q = useLoad<{
    origins?: Record<string, string | number>[];
    rows: { event_name: string; day: string; count: number }[];
    people_30_days?: Record<string, number>;
  }>("/analytics/events/summary");
  const since = new Date(Date.now() - 30 * 86_400_000).toISOString().slice(0, 10);
  // onboarding_completed was recorded as profile_completed before 31 Dec 2026.
  const alias = (name: string) => (name === "profile_completed" ? "onboarding_completed" : name);
  const total = (name: string) =>
    (q.data?.rows ?? []).filter((r) => alias(r.event_name) === name && r.day >= since).reduce((n, r) => n + r.count, 0);
  const counts = FUNNEL.map(([name]) => total(name));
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
        <FunnelBars
          label="Funnel steps, last 30 days"
          steps={FUNNEL.map(([name, label], i) => {
            const events = counts[i];
            const people = q.data?.people_30_days?.[name];
            return people === undefined
              ? { key: name, label, value: events, unit: "events" }
              : { key: name, label, value: people, unit: "people", extra: `${events.toLocaleString()} events` };
          })}
        />
      )}
      {q.data && <section>
        <h3>Where members come from</h3>
        {!q.data.origins?.length ? <p>No sign-ups in the last 30 days.</p> :
          <div style={{ overflowX: "auto" }} tabIndex={0} role="region" aria-label="Signup sources">
            <table><caption>Top 50 sources over 30 days</caption>
              <thead><tr>{["Landing page", "Referrer", "Source", "Medium", "Campaign", "Sign-ups"].map(h =>
                <th scope="col" key={h}>{h}</th>)}</tr></thead>
              <tbody>{q.data.origins.map((row, i) => <tr key={i}>
                {["landing", "referrer", "utm_source", "utm_medium", "utm_campaign", "count"].map(k =>
                  <td key={k}>{row[k]}</td>)}
              </tr>)}</tbody>
            </table>
          </div>}
      </section>}
      <MoreInfo>
        People are members, or browsers that ran our page script (counted once a day, known crawlers left out). Events
        count every time the step happened. Sign-up, profile, search and match are recorded from 13 Dec 2026.
      </MoreInfo>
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
  requester_name?: string | null;
  assignee_name?: string | null;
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
    author_name?: string | null;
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
  const f = useFilter(q.data, (t) => `${t.subject} ${t.category} ${t.requester_name ?? ""} ${t.requester_email ?? ""} ${t.assignee_name ?? ""} ${t.severity} ${t.status}`);
  const [sel, setSel] = useState<string | null>(null);
  const sort = useSort(f.shown, {
    subject: (t) => t.subject,
    requester: (t) => t.requester_email,
    severity: (t) => ["LOW", "NORMAL", "HIGH", "URGENT"].indexOf(t.severity),
    status: (t) => t.status,
    assignee: (t) => t.assignee_name,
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
              ["assignee=me&status=active", "Assigned to me"],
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
                {sort.th("assignee", "Assignee")}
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
                    <Person name={t.requester_name} email={t.requester_email} />
                  </td>
                  <td>
                    <Badge status={t.severity} />
                  </td>
                  <td>
                    <Badge status={t.status} />
                  </td>
                  <td>
                    {t.assignee_id ? (
                      t.assignee_id === meId ? "You" : (t.assignee_name ?? "Staff member")
                    ) : (
                      <span className="muted">Unassigned</span>
                    )}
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
  const [response, setResponse] = useState("");
  const [note, setNote] = useState("");
  const [internal, setInternal] = useState(false);
  const body = internal ? note : response;
  const setBody = internal ? setNote : setResponse;
  const [feedback, setFeedback] = useState("");
  const [sending, setSending] = useState(false);
  const [assigneeLabel, setAssigneeLabel] = useState("");
  const [change, setChange] = useState<Record<string, unknown> | null>(null);
  const [err, setErr] = useState("");
  const [tab, setTab] = useState<"thread" | "details">("thread");
  const [picking, setPicking] = useState(false);
  if (!q.data) return <State loading={q.loading} error={q.error} retry={q.reload} />;
  const t = q.data.ticket;
  const reply = async () => {
    setErr("");
    setFeedback("");
    setSending(true);
    try {
      await api(`/admin/support/tickets/${id}/messages`, { method: "POST", json: { body, internal } });
      setBody("");
      setFeedback(internal ? "Internal note added." : "Reply sent.");
      q.reload();
      onChanged();
    } catch (e) {
      setErr(errText(e));
    } finally {
      setSending(false);
    }
  };
  // Taking a ticket yourself needs no explanation; the audit log still records who picked it up.
  const pickUp = async () => {
    setPicking(true);
    setErr("");
    try {
      await api(`/admin/support/tickets/${id}`, {
        method: "PATCH",
        json: { assignee_id: meId, reason: "Picked up from the queue", expected_version: t.version },
      });
      setFeedback("Assigned to you. Reply below; the member is told.");
      q.reload();
      onChanged();
    } catch (e) {
      setErr(errText(e));
      q.reload();
    } finally {
      setPicking(false);
    }
  };
  return (
    <div className="ticket-panel">
      <DetailHeader
        title={t.subject}
        subtitle={`${t.requester_name ?? t.requester_email ?? "Unknown requester"} · ${human(t.category)}`}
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
      <ol className="ticket-path" aria-label="Ticket progress">
        {(
          [
            ["OPEN", "New"],
            ["IN_PROGRESS", "In progress"],
            ["WAITING_ON_USER", "Waiting on member"],
            ["RESOLVED", "Resolved"],
          ] as const
        ).map(([k, label], i, all) => {
          const at = Math.max(0, all.findIndex(([x]) => x === (t.status === "CLOSED" ? "RESOLVED" : t.status)));
          return (
            <li key={k} data-done={i < at || (i === at && k === "RESOLVED") || undefined} aria-current={i === at ? "step" : undefined}>
              <span aria-hidden>{i < at || (i === at && k === "RESOLVED") ? "✓" : i + 1}</span>
              {label}
            </li>
          );
        })}
      </ol>
      {feedback && <DoneBar onClose={() => setFeedback("")}>{feedback}</DoneBar>}
      {(() => {
        // One main button: pick the ticket up first, then resolve it. Everything else lives in More.
        const closed = t.status === "RESOLVED" || t.status === "CLOSED";
        const mine = t.assignee_id === meId;
        if (!closed && !mine)
          return (
            <button className="btn primary ticket-next" disabled={!writable || picking} onClick={() => void pickUp()}>
              {picking ? "Assigning…" : t.assignee_id ? `Take over from ${t.assignee_name ?? "colleague"}` : "Assign to me"}
            </button>
          );
        if (!closed)
          return (
            <button className="btn primary ticket-next" disabled={!writable} onClick={() => setChange({ status: "RESOLVED" })}>
              Mark resolved
            </button>
          );
        return null;
      })()}
      <details className="ticket-more">
        <summary>More: status, severity, assignee</summary>
        <div className="ticket-actions">
          <label>
            Status
            <select
              className="input"
              disabled={!writable}
              value=""
              onChange={(e) => e.target.value && setChange({ status: e.target.value })}
            >
              <option value="">{human(t.status)} (now)</option>
              {["OPEN", "IN_PROGRESS", "WAITING_ON_USER", "RESOLVED", "CLOSED"]
                .filter((s) => s !== t.status)
                .map((s) => (
                  <option key={s} value={s}>
                    {human(s)}
                  </option>
                ))}
            </select>
          </label>
          <label>
            Severity
            <select
              className="input"
              disabled={!writable}
              value=""
              onChange={(e) => e.target.value && setChange({ severity: e.target.value })}
            >
              <option value="">{human(t.severity)} (now)</option>
              {["LOW", "NORMAL", "HIGH", "URGENT"]
                .filter((s) => s !== t.severity)
                .map((s) => (
                  <option key={s} value={s}>
                    {human(s)}
                  </option>
                ))}
            </select>
          </label>
          <div className="ticket-assign">
            <StaffPicker label="Assign to someone else" disabled={!writable} onPick={(id, label) => {
              setAssigneeLabel(label);
              setChange({ assignee_id: id });
            }} />
            {t.assignee_id && (
              <button className="btn" disabled={!writable} onClick={() => setChange({ unassign: true })}>
                Unassign
              </button>
            )}
          </div>
        </div>
      </details>
      {tab === "details" && (
        <Facts
          items={[
            ["Requester", t.requester_email ?? "Deleted account"],
            ["Severity", human(t.severity)],
            ["Status", human(t.status)],
            [
              "Assignee",
              t.assignee_id ? (t.assignee_id === meId ? "You" : (t.assignee_name ?? "Staff member")) : "Unassigned",
            ],
            ["First response due", when(t.sla_due_at)],
            ["Created", when(t.created_at)],
          ]}
        />
      )}
      <ul className="thread" hidden={tab !== "thread"}>
        {q.data.messages.map((m) => (
          <li key={m.id} className={m.internal ? "internal" : m.from_staff ? "staff" : ""}>
            <div className="muted" style={{ fontSize: 12 }}>
              {m.internal ? "Internal note" : m.from_staff ? "Staff" : "Requester"}
              {m.author_name ? ` · ${m.author_name}` : ""} · {when(m.created_at)}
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
        disabled={!writable || sending}
        aria-label={internal ? "Internal note for staff" : "Reply"}
        placeholder={internal ? "Write a note for staff" : "Write a reply to the requester"}
      />
      <div className="row" style={{ justifyContent: "space-between", marginTop: 6 }}>
        <label>
          <input
            type="checkbox"
            disabled={!writable || sending}
            checked={internal}
            onChange={(e) => {
              setInternal(e.target.checked);
              setErr("");
              setFeedback("");
            }}
          /> Internal note
          (requester never sees it)
        </label>
        <button className="btn primary" disabled={!writable || sending || !body.trim()} onClick={reply}>
          {sending ? "Sending…" : internal ? "Add note" : "Send reply"}
        </button>
      </div>
      {err && (
        <p className="error" role="alert">
          {err}
        </p>
      )}
      {change && (
        <ReasonDialog
          title={
            typeof change.status === "string" ? `Set status to ${human(change.status)}?`
              : typeof change.severity === "string" ? `Set severity to ${human(change.severity)}?`
              : change.unassign ? "Unassign ticket?"
              : change.assignee_id === meId ? "Assign ticket to yourself?"
              : `Assign ticket to ${assigneeLabel}?`
          }
          onCancel={() => setChange(null)}
          onConfirm={async (reason) => {
            await api(`/admin/support/tickets/${id}`, {
              method: "PATCH",
              json: { ...change, reason, expected_version: t.version },
            });
            setChange(null);
            setFeedback(
              typeof change.status === "string"
                ? change.status === "RESOLVED"
                  ? "Marked resolved. The member is told."
                  : `Status is now ${human(change.status)}.`
                : typeof change.severity === "string"
                  ? `Severity is now ${human(change.severity)}.`
                  : change.unassign
                    ? "Unassigned. The ticket is back in the queue."
                    : `Assigned to ${change.assignee_id === meId ? "you" : assigneeLabel}.`,
            );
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
  const [detailRow, setDetail] = useState<UserRow | null>(null);
  // Chips filter on the server (role / is_active); a preset screen (Restricted accounts) keeps its own.
  const [view, setView] = useState("");
  const q = useLoad<UserRow[]>(
    `/admin/users?limit=50&skip=${page * 50}${preset || view}${query ? `&q=${encodeURIComponent(query)}` : ""}`,
  );
  // The open panel follows the list, so it shows the new status after a change.
  const detail = detailRow && (q.data?.find((u) => u.id === detailRow.id) ?? detailRow);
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
    if (detailRow?.id === user.id && kind !== "revoke")
      setDetail({
        ...detailRow,
        ...(kind === "role" ? { role: pending.role! } : { is_active: kind === "reactivate" }),
      });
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
        emptyTitle={
          query ? "No accounts match" : preset ? "No restricted accounts" : view ? "No accounts in this view" : "No member accounts yet"
        }
        emptyHint={
          query
            ? "Try a different name or email address."
            : preset
              ? "Every account is active. Suspended accounts appear here, ready to restore."
              : view
                ? "Pick All to see every account."
                : "Accounts appear here as soon as people sign up."
        }
        emptyIcon={query ? "search" : "users"}
        action={
          preset && !query ? (
            <a className="btn empty-action" href="#users">
              Open user directory
            </a>
          ) : undefined
        }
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
          <UserOverview user={detail} />
          <p className="muted">Every action asks for a reason, which is recorded in the audit log.</p>
        </Drawer>
      )}
      {pending && (
        <ReasonDialog
          title={
            pending.kind === "role"
              ? `Change ${pending.user.email} to ${pending.role === "ADMIN" ? "staff (admin)" : "member"}`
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

interface UserCounts {
  company_name: string | null;
  has_professional_profile: boolean;
  projects: number;
  contracts: number;
  posts: number;
  open_tickets: number;
  tickets: number;
  reports_about: number;
  verified_badges: number;
  ai_calls_30d: number;
}

/** What an account has on the platform: counts only, never content. */
function UserOverview({ user }: { user: UserRow }) {
  const q = useLoad<UserCounts>(`/admin/users/${user.id}/overview`);
  const d = q.data;
  const figures: [string, number, string, string][] = d
    ? [
        ["Projects", d.projects, "layers", "violet"],
        ["Contracts", d.contracts, "file", "teal"],
        ["Posts", d.posts, "chat", "indigo"],
        ["Open tickets", d.open_tickets, "inbox", "orange"],
        ["Reports about them", d.reports_about, "flag", d.reports_about ? "red" : "slate"],
        ["AI calls (30 days)", d.ai_calls_30d, "spark", "pink"],
      ]
    : [];
  return (
    <>
      <State loading={q.loading && !d} error={q.error} retry={q.reload} />
      {d && (
        <div className="figure-grid">
          {figures.map(([label, value, icon, accent]) => (
            <div className={`figure accent-${accent}`} key={label}>
              <span>
                <Ic n={icon} s={14} /> {label}
              </span>
              <strong>{value.toLocaleString()}</strong>
            </div>
          ))}
        </div>
      )}
      <Facts
        items={[
          ["Name", user.full_name ?? "—"],
          ["Account type", roleWord(user.role)],
          ["Joined", when(user.created_at)],
          ...(d
            ? ([
                ["Company", d.company_name ?? "None"],
                ["Professional profile", d.has_professional_profile ? "Created" : "Not created"],
                ["Verified badges", d.verified_badges.toLocaleString()],
                ["Support tickets", d.tickets.toLocaleString()],
              ] as [string, string][])
            : []),
          ["Account id", <span className="mono-id" key="id">{user.id}</span>],
        ]}
      />
    </>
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
  decision_note?: string | null;
  resolved_at?: string | null;
  reporter_name?: string | null;
  reporter_email?: string | null;
  reviewed_by_name?: string | null;
  target_label?: string | null;
  target_detail?: string | null;
  created_at: string;
}

const DECISION_FOR: Record<string, string> = { JOB: "HIDE_JOB", USER: "SUSPEND_USER", POST: "REMOVE_POST" };

interface RiskFlag {
  id: string;
  target_type: string;
  target_id: string;
  rule: string;
  reason: string;
  status: string;
  created_at: string;
  target_label?: string | null;
  target_detail?: string | null;
}

/** RAP-F-029: automatic signals to look at. Closing a flag changes nothing else; act with the usual tools. */
function RiskFlagList({ q, writable }: { q: ReturnType<typeof useLoad<RiskFlag[]>>; writable: boolean }) {
  const [pending, setPending] = useState<{ f: RiskFlag; status: "REVIEWED" | "DISMISSED" } | null>(null);
  const rows = q.data ?? [];
  return (
    <>
      <p className="muted">A flag never acts on its own: open the item, decide, then close the flag.</p>
      <MoreInfo summary="What raises a flag">
        Raised by rules (bursts of requests or messages, repeated reports, new accounts sharing links, scam phrases). Job
        scam flags decide the job: a high score hid it until you choose to show it or keep it hidden.
      </MoreInfo>
      <State
        loading={q.loading && !q.data}
        error={q.error}
        empty={!q.loading && !q.error && rows.length === 0}
        retry={q.reload}
        emptyTitle="No open risk flags"
        emptyHint="Rules run every hour; new flags land here."
        emptyIcon="shield"
      />
      {!!rows.length && (
        <div className="card">
          <table>
            <thead>
              <tr>
                <th>Item</th>
                <th>Rule</th>
                <th>Why</th>
                <th>Raised</th>
                <th className="actions">Close</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((f) => (
                <tr key={f.id}>
                  <td>
                    <strong title={f.target_id}>{f.target_label ?? `${human(f.target_type)} no longer exists`}</strong>
                    <div className="muted">
                      {human(f.target_type)}
                      {f.target_detail ? ` · ${f.target_detail}` : ""}
                    </div>
                  </td>
                  <td>{human(f.rule)}</td>
                  <td className="cell-text">{f.reason}</td>
                  <td className="time">
                    <At iso={f.created_at} />
                  </td>
                  <td className="actions">
                    <div className="row">
                      <button
                        className="btn"
                        disabled={!writable}
                        onClick={() => setPending({ f, status: "REVIEWED" })}
                      >
                        {f.rule === "job_scam" ? "Confirmed: keep hidden" : "Mark reviewed"}
                      </button>
                      <button
                        className="btn"
                        disabled={!writable}
                        onClick={() => setPending({ f, status: "DISMISSED" })}
                      >
                        {f.rule === "job_scam" ? "Not a scam: show job" : "Dismiss"}
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {pending && (
        <ReasonDialog
          title={
            pending.f.rule === "job_scam"
              ? pending.status === "REVIEWED"
                ? "Confirm scam: the job stays hidden"
                : "Not a scam: show the job"
              : pending.status === "REVIEWED"
                ? "Mark flag reviewed"
                : "Dismiss flag"
          }
          onCancel={() => setPending(null)}
          onConfirm={async (note) => {
            await api(`/moderation/risk-flags/${pending.f.id}`, {
              method: "PATCH",
              json: { status: pending.status, note },
            });
            setPending(null);
            q.reload();
          }}
        />
      )}
    </>
  );
}

export function Moderation({ writable, history = false }: { writable: boolean; history?: boolean }) {
  const q = useLoad<Report[]>("/moderation/reports");
  const [show, setShow] = useState<"open" | "decided" | "all" | "flags">(history ? "decided" : "open");
  const flags = useLoad<RiskFlag[]>(history ? null : "/moderation/risk-flags");
  const [pending, setPending] = useState<{ r: Report; action: boolean; gone?: boolean } | null>(null);
  const [done, setDone] = useState("");
  const all = q.data ?? [];
  const rows = all.filter((r) => (show === "all" ? true : show === "open" ? r.status === "OPEN" : r.status !== "OPEN"));
  const shown = show === "flags" ? flags.data?.length : q.data ? rows.length : undefined;
  const sort = useSort(rows, {
    target: (r) => r.target_type,
    reason: (r) => r.reason,
    reporter: (r) => r.reporter_name,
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
            ...(history
              ? []
              : [["flags", "Risk flags", flags.data ? flags.data.length : null] as ["flags", string, number | null]]),
          ]}
        />
        <span className="muted toolbar-count" aria-live="polite">
          {shown !== undefined && `${shown.toLocaleString()} shown`}
        </span>
      </div>
      {done && (
        <p className="decision-done" role="status">
          <Ic n="check" s={18} /> {done}
          <button type="button" className="btn" onClick={() => setDone("")}>
            OK
          </button>
        </p>
      )}
      {show === "flags" && <RiskFlagList q={flags} writable={writable} />}
      {show !== "flags" && (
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
        action={
          history ? (
            <a className="btn empty-action" href="#reports">
              Open review queue
            </a>
          ) : show === "open" ? (
            <button type="button" className="btn empty-action" onClick={() => setShow("decided")}>
              See decided reports
            </button>
          ) : undefined
        }
      />
      )}
      {show !== "flags" && !!rows.length && (
        <div className="card">
          <table>
            <thead>
              <tr>
                {sort.th("target", "Reported item")}
                {sort.th("reason", "Reason")}
                {sort.th("status", "Status")}
                {sort.th("reporter", "Reported by")}
                {sort.th("reported", "Reported")}
                {show === "open" ? <th className="actions">Decision</th> : <th>Decided by</th>}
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
                        <strong title={r.target_id}>{r.target_label ?? `${human(r.target_type)} no longer exists`}</strong>
                        <div className="muted">
                          {human(r.target_type)}
                          {r.target_detail ? ` · ${r.target_detail}` : ""}
                        </div>
                      </div>
                    </div>
                  </td>
                  <td className="cell-text">{r.reason}</td>
                  <td>
                    <Badge status={r.status} />
                    {r.decision && <div className="muted">{human(r.decision)}</div>}
                  </td>
                  <td>{r.reporter_name ?? r.reporter_email ?? <span className="muted">Deleted account</span>}</td>
                  <td className="time">
                    <At iso={r.created_at} />
                  </td>
                  <td className={show === "open" || r.status === "OPEN" ? "actions" : undefined}>
                    {r.status === "OPEN" && !r.target_label ? (
                      // The item is already gone: nothing to remove, only the report to close.
                      <div className="row">
                        <button className="btn primary" disabled={!writable} onClick={() => setPending({ r, action: true, gone: true })}>
                          Close report
                        </button>
                      </div>
                    ) : r.status === "OPEN" ? (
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
                      <div className="cell-text">
                        <strong>{r.reviewed_by_name ?? "Staff"}</strong>
                        {r.resolved_at && <div className="muted">{when(r.resolved_at)}</div>}
                        {r.decision_note && <div className="muted">“{r.decision_note}”</div>}
                      </div>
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
          title={
            pending.gone
              ? `Close report: ${human(pending.r.target_type).toLowerCase()} no longer exists`
              : `${pending.action ? human(DECISION_FOR[pending.r.target_type]) : "Dismiss report"}${pending.r.target_label ? `: ${pending.r.target_label.slice(0, 80)}` : ""}`
          }
          danger={pending.action && !pending.gone}
          onCancel={() => setPending(null)}
          onConfirm={async (note) => {
            const same = all.filter(
              (r) => r.status === "OPEN" && r.target_id === pending.r.target_id && r.target_type === pending.r.target_type,
            ).length;
            try {
              await api(`/moderation/reports/${pending.r.id}`, {
                method: "PATCH",
                json: pending.action
                  ? { status: "RESOLVED", decision: DECISION_FOR[pending.r.target_type], note }
                  : { status: "DISMISSED", decision: "NO_ACTION", note },
              });
            } catch (e) {
              if (!(e instanceof ApiError && e.status === 409)) throw e;
              setPending(null);
              setDone("Someone else already decided this report. The list is up to date.");
              q.reload();
              return;
            }
            setPending(null);
            setDone(
              pending.gone
                ? `Closed. ${same > 1 ? `All ${same} people who reported it were` : "The person who reported it was"} told it is no longer on the platform.`
                : pending.action
                ? `${human(DECISION_FOR[pending.r.target_type])}: done. The author was told how to appeal, and ${
                    same > 1 ? `all ${same} people who reported it were` : "the person who reported it was"
                  } told the outcome.`
                : "Dismissed. The person who reported it was told it stays up.",
            );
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
  actor_name?: string | null;
  actor_email?: string | null;
  resource_label?: string | null;
}

/** Account role in plain words: ENGINEER and COMPANY are both a member account, ADMIN is staff. */
const roleWord = (r: unknown) =>
  r === "ADMIN" ? "Staff" : r === "ENGINEER" || r === "COMPANY" ? "Member" : human(String(r));

const isChange = (v: unknown): v is { from: unknown; to: unknown } =>
  !!v && typeof v === "object" && "from" in v && "to" in v;

/** One payload value in plain words ("old → new" for a recorded change). */
const plain = (v: unknown): string =>
  v == null || v === ""
    ? "—"
    : typeof v === "boolean"
      ? v
        ? "Yes"
        : "No"
      : Array.isArray(v) && v.every((x) => typeof x !== "object")
        ? v.map((x) => human(String(x))).join(", ")
        : isChange(v)
          ? `${plain(v.from)} → ${plain(v.to)}`
          : typeof v === "object"
            ? Object.entries(v)
                .map(([k, x]) => `${human(k)} ${typeof x === "object" && !isChange(x) ? JSON.stringify(x) : plain(x)}`)
                .join(", ")
            : /^[A-Z][A-Z_]+$/.test(String(v))
              ? human(String(v))
              : String(v);

/** Audit payload: the reason and the change in plain words, with the raw JSON one click away. */
export function AuditPayload({ payload }: { payload: Record<string, unknown> }) {
  const { reason, old_role, previous_role, new_role: to, ...rest } = payload ?? {};
  const from = previous_role ?? old_role;
  const role = from != null || to != null;
  const { before = rest.from, after = rest.to, from: _from, to: _to, ...other } = rest;
  const record = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
  const facts: [string, string][] = [];
  if (record(after)) {
    // Only what actually changed; the raw entry keeps the rest.
    for (const [k, v] of Object.entries(after)) {
      const was = record(before) ? before[k] : undefined;
      if (JSON.stringify(was) !== JSON.stringify(v)) facts.push([human(k), `${plain(was)} → ${plain(v)}`]);
    }
  } else if (before !== undefined || after !== undefined) facts.push(["Changed", `${plain(before)} → ${plain(after)}`]);
  for (const [k, v] of Object.entries(other)) if (v != null && v !== "") facts.push([human(k), plain(v)]);
  if (!role && !reason && !facts.length) return <span className="muted">—</span>;
  const raw = JSON.stringify(payload, null, 2);
  return (
    <details className="audit-payload">
      <summary>
        {role && (
          <span>
            Role: {from != null ? `${roleWord(from)} → ` : ""}
            {to != null ? roleWord(to) : "—"}
          </span>
        )}
        {facts.slice(0, 2).map(([k, v]) => (
          <span key={k}>
            {k}: {v.length > 80 ? `${v.slice(0, 79)}…` : v}
          </span>
        ))}
        {reason != null && <span className="muted">“{String(reason)}”</span>}
      </summary>
      <pre>{raw}</pre>
    </details>
  );
}

const AUDIT_AREAS: [string, string][] = [
  ["", "All"],
  ["auth.", "Sign-ins"],
  ["admin.user.,admin.bootstrap,staff.", "Accounts & roles"],
  ["admin.moderation.,trust.", "Trust & Safety"],
  ["support.", "Support"],
  ["admin.billing.", "Billing"],
  ["admin.job.,background.", "Jobs"],
  ["feature_flag.,admin.announcement.,admin.incident.,admin.project.,slack.", "Platform"],
];

export function Audit({ prefix = "", title = "Audit log" }: { prefix?: string; title?: string }) {
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [area, setArea] = useState("");
  const [page, setPage] = useState(0);
  const scope = prefix || area;
  const q = useLoad<AuditRow[]>(
    `/admin/audit-events?limit=50&skip=${page * 50}${scope ? `&action_prefix=${encodeURIComponent(scope)}` : ""}${query ? `&q=${encodeURIComponent(query)}` : ""}`,
  );
  const sort = useSort(q.data, {
    when: (e) => e.created_at,
    actor: (e) => e.actor_name ?? e.actor_role,
    action: (e) => e.action,
    target: (e) => e.resource_label ?? e.resource_type,
  });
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
        {!prefix && (
          <Chips
            label="Show events"
            value={area}
            onChange={(v) => {
              setPage(0);
              setArea(v);
            }}
            options={AUDIT_AREAS}
          />
        )}
        <input
          className="input"
          type="search"
          placeholder="Search person, action or target"
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            // Clearing the box brings the full list back at once.
            if (!e.target.value) {
              setPage(0);
              setQuery("");
            }
          }}
          aria-label="Search events"
        />
        <button className="btn">Search</button>
      </form>
      <State
        loading={q.loading && !q.data}
        error={q.error}
        empty={q.data?.length === 0}
        retry={q.reload}
        emptyTitle={query || area ? "No events match" : "No events recorded yet"}
        emptyHint={
          query || area
            ? "Pick All, or search for a staff member's name, an email or part of an action."
            : "Staff and system actions are recorded here as they happen."
        }
        emptyIcon="list"
      />
      {!!q.data?.length && (
        <div className="card">
          <table>
            <thead>
              <tr>
                {sort.th("when", "When")}
                {sort.th("actor", "Who")}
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
                    {e.actor_id ? (
                      <Person
                        id={e.actor_id}
                        name={e.actor_name ?? (e.actor_email ? null : e.actor_role && roleWord(e.actor_role))}
                        email={e.actor_email}
                      />
                    ) : (
                      <div className="person-cell">
                        <span className="nav-icon small accent-amber" aria-hidden>
                          <Ic n="zap" s={15} />
                        </span>
                        <strong>{e.actor_role ? roleWord(e.actor_role) : "System"}</strong>
                      </div>
                    )}
                  </td>
                  <td title={e.action}>{actionLabel(e.action)}</td>
                  <td title={e.resource_id ?? undefined}>
                    {e.resource_label ?? human(e.resource_type)}
                    {e.resource_label ? (
                      <div className="muted">{human(e.resource_type)}</div>
                    ) : (
                      e.resource_id && <div className="muted mono-id">{/^[0-9a-f-]{36}$/i.test(e.resource_id) ? `${e.resource_id.slice(0, 8)}…` : e.resource_id.slice(0, 40)}</div>
                    )}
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
      {q.data && <Pager page={page} size={50} count={q.data.length} total={q.total} onPage={setPage} />}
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
    failed_calls?: number;
    calls_24h?: number;
    tokens_24h?: number;
    tokens_today?: number;
    tokens_this_month?: number;
    global_daily_tokens?: number;
    free_calls_per_week?: number;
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
              <span className="kpi-hint">
                {d.failed_calls == null ? "All time" : `All time · ${d.failed_calls.toLocaleString()} failed`}
              </span>
            </div>
            <div className="card metric kpi accent-violet">
              <span className="kpi-label">
                <Ic n="layers" s={16} />
                Tokens
              </span>
              <strong>{d.total_tokens.toLocaleString()}</strong>
              <span className="kpi-hint">
                {d.tokens_this_month == null ? "All time" : `${d.tokens_this_month.toLocaleString()} this month`}
              </span>
            </div>
            <div className="card metric kpi accent-green">
              <span className="kpi-label">
                <Ic n="chart" s={16} />
                List-price equivalent
              </span>
              <strong>${d.estimated_cost_usd.toFixed(2)}</strong>
              <span className="kpi-hint">Nothing is billed: free tiers only</span>
            </div>
            {!!d.global_daily_tokens && (
              <Meter
                label="Tokens today (UTC)"
                value={d.tokens_today ?? 0}
                limit={d.global_daily_tokens}
                of="the daily platform cap"
                accent="blue"
                icon="clock"
              />
            )}
          </div>
          <p className="muted">
            Free-tier providers only, no paid fallback.
            {d.free_calls_per_week
              ? ` Members: ${d.free_calls_per_week.toLocaleString()} AI ${d.free_calls_per_week === 1 ? "call" : "calls"} in any 7 days, one platform cap per day. Staff: no limit.`
              : " A weekly allowance per member and one platform cap per day apply."}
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
      <MoreInfo>
        Percentages use all generated matches in each score band, including matches members may never have seen. Saves
        and applications can come from anywhere on the platform.
      </MoreInfo>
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
            {!sort.sorted.length && (
              <tr>
                <td colSpan={4} className="muted">
                  No matches generated yet. Score bands appear once matching has run for members.
                </td>
              </tr>
            )}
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
  // A partial run saved what it fetched and resumes from its checkpoint: a note, not a failure.
  const partial = (s: { error_message: string | null }) => !!s.error_message?.startsWith("partial run");
  const failed = (s: { status: string; error_message: string | null }) =>
    toneOf(s.status) === "red" || (!!s.error_message && !partial(s));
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
                  <td className={partial(s) && !failed(s) ? "muted" : "error"}>{s.error_message ?? ""}</td>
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
      <div className="card" tabIndex={0} role="region" aria-label="Integrations list">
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
          danger={pending.kind === "delete"}
          confirmWord={pending.kind === "delete" ? "DELETE" : undefined}
          onCancel={() => setPending(null)}
          onConfirm={async (reason) => {
            if (pending.kind === "delete")
              await api(`/admin/jobs/${pending.job.id}?reason=${encodeURIComponent(reason.slice(0, 500))}`, {
                method: "DELETE",
              });
            else
              await api(`/admin/jobs/${pending.job.id}/status`, {
                method: "PATCH",
                json: { is_active: !pending.job.is_active, reason: reason.slice(0, 500) },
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
  const proofs = useLoad<{
    id: string; name: string; domain: string; method: string | null; confirmed: string; active: boolean;
  }[]>("/trust/company-proofs");
  const [revoke, setRevoke] = useState<{ id: string; domain: string } | null>(null);
  const q = useLoad<
    {
      id: string;
      user_id: string;
      user_name?: string | null;
      user_email?: string | null;
      verification_type: string;
      status: string;
      reviewed_by_name?: string | null;
      verifier_notes?: string | null;
      created_at: string;
    }[]
  >("/trust/verifications?status=ALL&limit=200");
  // Members submit as SELF_REPORTED; PENDING is the older word for the same thing. Both wait for staff.
  // GitHub and LinkedIn checks finish by themselves when the member signs in with that account.
  const automatic = (v: { verification_type: string }) => ["GITHUB", "LINKEDIN"].includes(v.verification_type);
  const stage = (s: string) => (s === "SELF_REPORTED" || s === "PENDING" ? "WAITING" : s);
  const [show, setShow] = useState("");
  const inView = useMemo(() => q.data?.filter((v) => !show || (stage(v.status) === show && !(show === "WAITING" && automatic(v)))), [q.data, show]);
  const countOf = (s: string) =>
    q.data?.filter((v) => stage(v.status) === s && !(s === "WAITING" && automatic(v))).length;
  const f = useFilter(
    inView,
    (v) => `${v.verification_type} ${v.user_id} ${v.user_name ?? ""} ${v.user_email ?? ""} ${stage(v.status)}`,
  );
  const sort = useSort(f.shown, {
    type: (v) => v.verification_type,
    user: (v) => v.user_name ?? v.user_email ?? v.user_id,
    status: (v) => stage(v.status),
    submitted: (v) => v.created_at,
  });
  type Decision = "Verify" | "Reject" | "Revoke";
  const [pending, setPending] = useState<{ id: string; target: string; action: Decision } | null>(null);
  function review(v: NonNullable<typeof q.data>[number], action: Decision) {
    setResult("");
    setPending({ id: v.id, action, target: `${human(v.verification_type)} for ${v.user_email ?? v.user_id}` });
  }
  const [result, setResult] = useState("");
  return (
    <Section title="Identity verification">
      {result && <DoneBar onClose={() => setResult("")}>{result}</DoneBar>}
      <h2>Company checks</h2>
      <State loading={proofs.loading} error={proofs.error} retry={proofs.reload} />
      {proofs.data?.length === 0 && <p className="muted">No confirmed company domains to review.</p>}
      {Array.isArray(proofs.data) && proofs.data.map((p) => (
        <div className="row" key={p.id}>
          <span>{p.name} · {p.domain} · {p.method ?? "Previous check"} · <At iso={p.confirmed} />
            {!p.active && " · Inactive"}</span>
          <button className="btn" disabled={!writable} onClick={() => setRevoke(p)}>Revoke</button>
        </div>
      ))}
      {revoke && (
        <ReasonDialog danger title={`Revoke confirmation for ${revoke.domain}?`} onCancel={() => setRevoke(null)}
          onConfirm={async (reason) => {
            await api(`/trust/company-proofs/${revoke.id}`, { method: "DELETE", json: { reason } });
            setResult(`Revoked confirmation for ${revoke.domain}.`);
            setRevoke(null);
            proofs.reload();
          }} />
      )}
      <h2>Member checks</h2>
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
                ["WAITING", "Waiting", countOf("WAITING")],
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
                  <td>
                    <Person id={v.user_id} name={v.user_name} email={v.user_email} />
                  </td>
                  <td>
                    <Badge status={stage(v.status)} />
                    {v.verifier_notes?.trim() && (
                      <details className="review-notes">
                        <summary>Review notes</summary>
                        <p>{v.verifier_notes}</p>
                      </details>
                    )}
                  </td>
                  <td className="time">
                    <At iso={v.created_at} />
                  </td>
                  <td className="actions">
                    {stage(v.status) === "WAITING" && automatic(v) ? (
                      <span className="muted">Completes when they sign in with it</span>
                    ) : stage(v.status) === "WAITING" ? (
                      <div className="row">
                        <button
                          className="btn primary"
                          disabled={!writable}
                          aria-label={`Verify ${human(v.verification_type)} for ${v.user_email ?? v.user_id}`}
                          onClick={() => review(v, "Verify")}
                        >
                          Verify
                        </button>
                        <button
                          className="btn"
                          disabled={!writable}
                          aria-label={`Reject ${human(v.verification_type)} for ${v.user_email ?? v.user_id}`}
                          onClick={() => review(v, "Reject")}
                        >
                          Reject
                        </button>
                      </div>
                    ) : (
                      <span className="muted row">
                        {v.status === "VERIFIED" && (
                          <button className="btn" disabled={!writable}
                            onClick={() => review(v, "Revoke")}>Revoke</button>
                        )}
                        {v.reviewed_by_name ? `By ${v.reviewed_by_name}` : "Decided"}
                      </span>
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
          title={`${pending.action} ${pending.target}?`}
          danger={pending.action !== "Verify"}
          onCancel={() => setPending(null)}
          onConfirm={async (note) => {
            await api(`/trust/verifications/${pending.id}/review`, {
              method: "PATCH",
              json: { status: pending.action === "Verify" ? "VERIFIED" : "REJECTED", verifier_notes: note },
            });
            setResult(`${pending.action === "Verify" ? "Verified" : pending.action === "Reject" ? "Rejected" : "Revoked"}: ${pending.target}. The member is told.`);
            setPending(null);
            q.reload();
          }}
        />
      )}
    </Section>
  );
}

/* ---------------- Organisations directory ---------------- */

interface CompanyRow {
  id: string;
  name: string;
  industry: string | null;
  location: string | null;
  company_size: string | null;
  website: string | null;
  is_verified: boolean;
  owner_id: string;
  owner_name: string | null;
  owner_email: string | null;
  live_jobs: number;
  projects: number;
  followers: number;
  created_at: string;
}

/** A member-typed website is a link only when it really is http(s). */
const webHref = (url: string | null) => (url && /^https?:\/\//i.test(url) ? url : null);

export function Organisations() {
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [view, setView] = useState("");
  const [page, setPage] = useState(0);
  const q = useLoad<CompanyRow[]>(
    `/admin/companies?limit=50&skip=${page * 50}${view}${query ? `&q=${encodeURIComponent(query)}` : ""}`,
  );
  const sort = useSort(q.data, {
    name: (c) => c.name,
    owner: (c) => c.owner_name ?? c.owner_email,
    industry: (c) => c.industry,
    jobs: (c) => c.live_jobs,
    projects: (c) => c.projects,
    followers: (c) => c.followers,
    created: (c) => c.created_at,
  });
  return (
    <Section title="Company directory">
      <form
        className="toolbar"
        onSubmit={(e) => {
          e.preventDefault();
          setPage(0);
          setQuery(search.trim());
        }}
      >
        <Chips
          label="Show companies"
          value={view}
          onChange={(v) => {
            setPage(0);
            setView(v);
          }}
          options={[
            ["", "All"],
            ["&verified=true", "Verified"],
            ["&verified=false", "Not verified"],
          ]}
        />
        <input
          className="input"
          type="search"
          placeholder="Name, industry, location or owner email"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          aria-label="Search companies"
        />
        <button className="btn">Search</button>
      </form>
      <State
        loading={q.loading && !q.data}
        error={q.error}
        empty={q.data?.length === 0}
        retry={q.reload}
        emptyTitle={query || view ? "No companies match" : "No companies yet"}
        emptyHint={
          query || view
            ? "Pick All or change the search."
            : "Company pages appear here once members create them."
        }
        emptyIcon={query ? "search" : undefined}
      />
      {!!q.data?.length && (
        <div className="card">
          <table>
            <thead>
              <tr>
                {sort.th("name", "Company")}
                {sort.th("owner", "Owner")}
                {sort.th("industry", "Industry")}
                {sort.th("jobs", "Live jobs", "num")}
                {sort.th("projects", "Projects", "num")}
                {sort.th("followers", "Followers", "num")}
                {sort.th("created", "Created")}
              </tr>
            </thead>
            <tbody>
              {sort.sorted.map((c) => (
                <tr key={c.id}>
                  <td>
                    <div className="person-cell">
                      <Monogram name={c.name} size={34} />
                      <div>
                        {webHref(c.website) ? (
                          <a href={webHref(c.website)!} target="_blank" rel="noopener noreferrer nofollow">
                            <strong>{c.name}</strong>
                          </a>
                        ) : (
                          <strong>{c.name}</strong>
                        )}{" "}
                        {c.is_verified && <span className="pill green">Verified</span>}
                        <div className="muted">
                          {[c.location, c.company_size && `${c.company_size} people`].filter(Boolean).join(" · ") ||
                            "No location given"}
                        </div>
                      </div>
                    </div>
                  </td>
                  <td>
                    <Person id={c.owner_id} name={c.owner_name} email={c.owner_email} />
                  </td>
                  <td>{c.industry ? <span className="pill blue">{c.industry}</span> : "—"}</td>
                  <td className="num">{c.live_jobs.toLocaleString()}</td>
                  <td className="num">{c.projects.toLocaleString()}</td>
                  <td className="num">{c.followers.toLocaleString()}</td>
                  <td className="time">
                    <At iso={c.created_at} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {q.data && <Pager page={page} size={50} count={q.data.length} total={q.total} onPage={setPage} />}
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
              ["OFFERED", "Offered"],
              ["SIGNED", "Signed"],
              ["ACTIVE", "Active"],
              ["COMPLETED", "Completed"],
              ["DISPUTED", "Disputed"],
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
        emptyTitle={statusF ? "No contracts in this view" : "No contracts yet"}
        emptyHint={statusF ? "Pick All to see every status." : "Contracts appear here once members draft one."}
      />
      {f.filtering && !f.shown.length && <NoMatches onClear={() => f.setQ("")} />}
      {!!f.shown.length && (
        <div className="card tight">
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
                  <td>
                    <Person name={c.client.name} email={c.client.email} />
                  </td>
                  <td>
                    <Person name={c.worker.name} email={c.worker.email} />
                  </td>
                  <td className="num">
                    <strong>
                      {c.rate_amount.toLocaleString()} {c.currency}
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
                      <span title={a.tool}>{human(a.tool)}</span>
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
  starts_at?: string | null;
  ends_at?: string | null;
  created_at: string;
}

/** What members see right now: an active banner still waits for its start and stops at its end. */
export function announcementState(a: AnnouncementRow, now = Date.now()): ["Live" | "Scheduled" | "Ended" | "Off", string] {
  if (!a.active) return ["Off", ""];
  if (a.ends_at && Date.parse(a.ends_at) <= now) return ["Ended", ""];
  if (a.starts_at && Date.parse(a.starts_at) > now) return ["Scheduled", "blue"];
  return ["Live", "green"];
}

export function Announcements({ writable }: { writable: boolean }) {
  const q = useLoad<AnnouncementRow[]>("/admin/announcements");
  const f = useFilter(q.data, (a) => `${a.title} ${a.body} ${a.severity}`);
  const sort = useSort(f.shown, {
    title: (a) => a.title,
    severity: (a) => ["INFO", "WARNING", "CRITICAL"].indexOf(a.severity),
    published: (a) => a.created_at,
    status: (a) => announcementState(a)[0],
  });
  const [starts, setStarts] = useState("");
  const [ends, setEnds] = useState("");
  const [busy, setBusy] = useState(false);
  const badDates = !!ends && Date.parse(ends) <= (starts ? Date.parse(starts) : Date.now());
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [severity, setSeverity] = useState("INFO");
  const [err, setErr] = useState("");
  const publish = async () => {
    setErr("");
    setBusy(true);
    try {
      await api("/admin/announcements", {
        method: "POST",
        json: {
          title,
          body,
          severity,
          ...(starts ? { starts_at: new Date(starts).toISOString() } : {}),
          ...(ends ? { ends_at: new Date(ends).toISOString() } : {}),
        },
      });
      setTitle("");
      setBody("");
      setStarts("");
      setEnds("");
      q.reload();
    } catch (e) {
      setErr(errText(e));
    } finally {
      setBusy(false);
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
          Live announcements appear as a banner for every signed-in member, from the start time to the end time.
        </p>
        <label>
          Title
          <input className="input" value={title} maxLength={160} onChange={(e) => setTitle(e.target.value)} />
        </label>
        <label>
          Message
          <textarea className="input" value={body} maxLength={2000} onChange={(e) => setBody(e.target.value)} />
        </label>
        <div className="form-row">
          <label>
            Severity
            <select className="input" value={severity} onChange={(e) => setSeverity(e.target.value)}>
              <option value="INFO">Information</option>
              <option value="WARNING">Warning</option>
              <option value="CRITICAL">Critical</option>
            </select>
          </label>
          <label>
            Starts (optional)
            <input
              className="input"
              type="datetime-local"
              value={starts}
              onChange={(e) => setStarts(e.target.value)}
            />
          </label>
          <label>
            Ends (optional)
            <input
              className="input"
              type="datetime-local"
              value={ends}
              aria-invalid={badDates}
              onChange={(e) => setEnds(e.target.value)}
            />
          </label>
          <button
            className="btn primary"
            disabled={!writable || busy || badDates || !title.trim() || !body.trim()}
            onClick={publish}
          >
            {busy ? "Publishing…" : "Publish"}
          </button>
        </div>
        {badDates && <p className="field-error">The end must be in the future and after the start.</p>}
        {err && (
          <p className="error" role="alert">
            {err}
          </p>
        )}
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
                    <span className={`pill ${announcementState(a)[1]}`}>{announcementState(a)[0]}</span>
                    {a.active && (a.ends_at || a.starts_at) && (
                      <div className="muted">
                        {announcementState(a)[0] === "Scheduled"
                          ? `from ${when(a.starts_at)}`
                          : a.ends_at
                            ? `until ${when(a.ends_at)}`
                            : ""}
                      </div>
                    )}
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
              {!sort.sorted.length && (
                <tr>
                  <td colSpan={4} className="muted">
                    No service checks were reported. Refresh, and if this stays empty the health endpoint needs a look.
                  </td>
                </tr>
              )}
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
  of = "the free limit",
}: {
  label: string;
  value: number;
  limit: number;
  of?: string;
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
      <span className="kpi-hint">{pct}% of {of}</span>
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
      <p className="muted">Live counts against the free-tier limits.</p>
      <MoreInfo summary="What is counted elsewhere">
        Numbers only the provider sees (web requests, server hours, Redis commands, sign-in emails) are on each
        provider&apos;s dashboard below.
      </MoreInfo>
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
            <ul className="link-list">
              {Object.entries(u.dashboards).map(([name, url]) => (
                <li key={name}>
                  <a className="btn" href={url} target="_blank" rel="noopener noreferrer">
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
  sitemaps?: { path: string; last_read: string; submitted: number; errors: number }[];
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
        Google search, last {s?.period_days ?? 28} days. Position 1–10 is the first page.
      </p>
      <MoreInfo summary="Where this comes from">
        Figures come from Search Console. Search “site:remoteaiplatform.com” on Google to see indexed pages.
      </MoreInfo>
      <State loading={q.loading && !q.data} error={q.error} retry={q.reload} />
      {s && !s.configured && (
        <State
          empty
          emptyIcon="search"
          emptyTitle="Search Console is not connected yet"
          emptyHint="Clicks, impressions and positions appear here once the API has the setting GOOGLE_INDEXING_CREDENTIALS_B64."
          action={
            <a
              className="btn empty-action"
              href="https://www.google.com/search?q=site%3Aremoteaiplatform.com"
              target="_blank"
              rel="noopener noreferrer"
            >
              See indexed pages on Google
            </a>
          }
        />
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
                  Pages in sitemap
                </span>
                <strong>{m.submitted.toLocaleString()}</strong>
                {/* Google no longer reports an indexed count per sitemap (F089). */}
                <span className="muted">How many are indexed: Search Console → Pages (link below).</span>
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
