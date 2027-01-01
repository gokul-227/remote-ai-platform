"use client";

import { Ic } from "./icons";
import { Monogram } from "./illustrations";
import { Section, State, StatusDot, human, useLoad, when } from "./kit";

interface TrendDay {
  day: string;
  signups: number;
  jobs: number;
  posts: number;
  ai_calls: number;
}
const TREND: [key: Exclude<keyof TrendDay, "day">, label: string, accent: string][] = [
  ["signups", "Sign-ups", "indigo"],
  ["jobs", "Jobs added", "teal"],
  ["posts", "Posts", "violet"],
  ["ai_calls", "AI calls", "pink"],
];
const shortDay = (day: string) =>
  new Date(`${day}T00:00:00Z`).toLocaleDateString(undefined, { day: "numeric", month: "short", timeZone: "UTC" });

/** Daily counts for the last 14 days (GET /admin/trends): one small chart per measure, each on its own scale. */
export function Trends() {
  const q = useLoad<TrendDay[]>("/admin/trends?days=14");
  const rows = Array.isArray(q.data) ? q.data : [];
  return (
    <div className="card accent-blue card-accented">
      <div className="card-head">
        <div className="card-title-row">
          <span className="nav-icon small accent-blue" aria-hidden>
            <Ic n="chart" s={15} />
          </span>
          <h3>Last 14 days</h3>
        </div>
        <span className="muted">Per day, UTC</span>
      </div>
      <State
        loading={q.loading && !q.data}
        error={q.error}
        retry={q.reload}
        empty={!q.loading && !q.error && !rows.length}
        emptyIcon="list"
        emptyTitle="No daily figures yet"
        emptyHint="Sign-ups, new jobs, posts and AI calls are charted here per day once they happen."
        action={<span />}
      />
      {!!rows.length && (
        <div className="trend-grid">
          {TREND.map(([key, label, accent]) => {
            const max = Math.max(1, ...rows.map((r) => r[key]));
            const total = rows.reduce((sum, r) => sum + r[key], 0);
            return (
              <figure className={`trend accent-${accent}`} key={key}>
                <figcaption>
                  <span>{label}</span>
                  <strong>{total.toLocaleString()}</strong>
                </figcaption>
                <div
                  className="trend-bars"
                  role="img"
                  aria-label={`${label} per day. ${rows.map((r) => `${shortDay(r.day)}: ${r[key]}`).join("; ")}`}
                >
                  {rows.map((r) => (
                    <span className="trend-slot" key={r.day} data-tip={`${shortDay(r.day)}: ${r[key].toLocaleString()}`}>
                      <i style={{ height: r[key] ? `${Math.max(4, (r[key] / max) * 100)}%` : 0 }} />
                    </span>
                  ))}
                </div>
                <div className="trend-axis" aria-hidden>
                  <span>{shortDay(rows[0].day)}</span>
                  <span>Peak {max === 1 && !total ? 0 : max.toLocaleString()}</span>
                  <span>Today</span>
                </div>
              </figure>
            );
          })}
        </div>
      )}
    </div>
  );
}

export interface Kpis {
  users: number | null;
  signups_24h: number | null;
  signups_7d: number | null;
  jobs_live: number | null;
  imports_ok_24h: number | null;
  imports_failed_24h: number | null;
  revenue_30d_cents: number | null;
  subscriptions_active: number | null;
  posts: number | null;
  posts_24h: number | null;
  ai_tokens_24h: number | null;
  ai_calls_24h: number | null;
}

const n = (v: number | null | undefined) => (v == null ? "—" : v.toLocaleString());
const eur = (cents: number | null | undefined) =>
  cents == null ? "—" : `€${(cents / 100).toLocaleString(undefined, { minimumFractionDigits: 2 })}`;

/** " · +12% vs daily average" for a 24 h figure against its 7-day total. */
const delta = (day: number | null, week: number | null) => {
  if (day == null || !week) return "";
  const avg = week / 7;
  const pct = Math.round(((day - avg) / avg) * 100);
  return ` · ${pct >= 0 ? "+" : ""}${pct}% vs avg`;
};

const SERIES_COLORS = [
  "var(--accent-blue)",
  "var(--accent-green)",
  "var(--accent-violet)",
  "var(--accent-teal)",
  "var(--accent-orange)",
  "var(--accent-pink)",
];

/** Horizontal bar chart (HTML, colourful token palette) comparing figures on one scale. */
export function BarChart({
  label,
  rows,
}: {
  label: string;
  rows: { name: string; value: number; tone?: string; color?: string }[];
}) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <div
      className="bar-chart"
      role="img"
      aria-label={`${label}. ${rows.map((r) => `${r.name}: ${r.value.toLocaleString()}`).join("; ")}`}
    >
      {rows.map((r, idx) => (
        <div className="bar-row" key={r.name} aria-hidden>
          <span className="bar-name">{r.name}</span>
          <span className="bar-track">
            <span
              className={`bar-fill ${r.tone ?? ""}`}
              style={{
                width: `${r.value === 0 ? 0 : Math.max(2, (r.value / max) * 100)}%`,
                ...(r.tone ? {} : { background: r.color ?? SERIES_COLORS[idx % SERIES_COLORS.length] }),
              }}
            />
          </span>
          <span className="bar-value">{r.value.toLocaleString()}</span>
        </div>
      ))}
    </div>
  );
}

/** Pure-SVG donut chart with exact numeric legend (renders only real slices; never fakes values). */
export function DonutChart({
  label,
  segments,
  centreLabel,
  centreValue,
}: {
  label: string;
  segments: { name: string; value: number; color: string; formatted?: string }[];
  centreLabel?: string;
  centreValue?: string;
}) {
  const active = segments.filter((s) => s.value > 0);
  const total = active.reduce((sum, s) => sum + s.value, 0);
  const radius = 44;
  const circumference = 2 * Math.PI * radius;
  let offset = 0;

  return (
    <div
      className="donut-wrap"
      role="img"
      aria-label={`${label}. ${segments.map((s) => `${s.name}: ${s.formatted ?? s.value.toLocaleString()}`).join("; ")}`}
    >
      <div className="donut-svg-wrap" aria-hidden>
        <svg viewBox="0 0 120 120" className="donut-svg">
          <circle cx="60" cy="60" r={radius} fill="none" stroke="var(--chip)" strokeWidth="16" />
          {total > 0 &&
            active.map((s) => {
              const frac = s.value / total;
              const dash = frac * circumference;
              const el = (
                <circle
                  key={s.name}
                  cx="60"
                  cy="60"
                  r={radius}
                  fill="none"
                  stroke={s.color}
                  strokeWidth="16"
                  strokeDasharray={`${dash} ${circumference}`}
                  strokeDashoffset={-offset}
                  transform="rotate(-90 60 60)"
                />
              );
              offset += dash;
              return el;
            })}
        </svg>
        <div className="donut-center">
          <strong>{centreValue ?? total.toLocaleString()}</strong>
          {centreLabel && <span>{centreLabel}</span>}
        </div>
      </div>
      <ul className="donut-legend" aria-hidden>
        {segments.map((s) => {
          const pct = total > 0 ? Math.round((s.value / total) * 100) : 0;
          return (
            <li key={s.name}>
              <span className="donut-dot" style={{ background: s.color }} />
              <span className="donut-name">{s.name}</span>
              <span className="donut-val">{s.formatted ?? s.value.toLocaleString()}</span>
              <span className="donut-pct">{total > 0 ? `${pct}%` : "0%"}</span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** Dashboard activity chart from the KPI payload. */
export function ActivityChart({ k }: { k: Kpis }) {
  const rows = [
    { name: "Sign-ups (24 h)", value: k.signups_24h ?? 0, color: "var(--accent-blue)" },
    { name: "Sign-ups / day (7 d)", value: Math.round((k.signups_7d ?? 0) / 7), color: "var(--accent-indigo)" },
    { name: "Posts (24 h)", value: k.posts_24h ?? 0, color: "var(--accent-violet)" },
    { name: "Imports OK (24 h)", value: k.imports_ok_24h ?? 0, tone: "ok" },
    { name: "Imports failed (24 h)", value: k.imports_failed_24h ?? 0, tone: "bad" },
  ];
  return <BarChart label="Activity in the last 24 hours" rows={rows} />;
}

/** Tiny real-data proportion bar inside a KPI card when paired figures exist. */
function MicroBar({ value, total, color }: { value: number; total: number; color?: string }) {
  if (!total || total <= 0) return null;
  const pct = Math.max(0, Math.min(100, Math.round((value / total) * 100)));
  return (
    <span className="kpi-meter" aria-hidden>
      <span style={{ width: `${pct}%`, background: color ?? "var(--accent)" }} />
    </span>
  );
}

/** One KPI card: a module-coloured marker, the figure, optional real ratio bar and context line. */
function Kpi({
  label,
  value,
  hint,
  accent,
  href,
  tone,
  meter,
}: {
  label: string;
  value: string;
  hint?: string;
  accent: string;
  href: string;
  tone?: "good" | "bad";
  meter?: { value: number; total: number; color?: string };
}) {
  const icons: Record<string, string> = {
    users: "users",
    jobs: "briefcase",
    background: "layers",
    revenue: "chart",
    subscriptions: "clock",
    reports: "chat",
    ai: "spark",
  };
  return (
    <a className={`card kpi accent-${accent}`} href={`#${href}`}>
      <span className="kpi-label">
        <Ic n={icons[href] ?? "chart"} s={17} />
        {label}
      </span>
      <strong>{value}</strong>
      {meter && <MicroBar value={meter.value} total={meter.total} color={meter.color} />}
      <span className={`kpi-hint${tone ? ` ${tone}` : ""}`}>{hint ?? "\u00a0"}</span>
    </a>
  );
}

/** Dashboard KPI cards (GET /admin/kpis; Slack: `/rap kpis`). */
export function KpiCards({ q: given }: { q?: ReturnType<typeof useLoad<Kpis>> } = {}) {
  const own = useLoad<Kpis>(given ? null : "/admin/kpis");
  const q = given ?? own;
  const k = q.data;
  const importTotal = (k?.imports_ok_24h ?? 0) + (k?.imports_failed_24h ?? 0);
  return (
    <>
      <State loading={q.loading && !k} error={q.error} retry={q.reload} />
      {k && (
        <div className="kpi-grid" aria-label="Key figures">
          <Kpi label="Users" value={n(k.users)} hint="All accounts" accent="blue" href="users" />
          <Kpi
            label="Sign-ups (24 h)"
            value={n(k.signups_24h)}
            hint={`${n(k.signups_7d)} in 7 days${delta(k.signups_24h, k.signups_7d)}`}
            accent="indigo"
            href="users"
            meter={
              k.signups_24h != null && k.signups_7d != null && k.signups_7d > 0
                ? { value: k.signups_24h, total: k.signups_7d }
                : undefined
            }
          />
          <Kpi label="Live jobs" value={n(k.jobs_live)} hint="Open to applications" accent="teal" href="jobs" />
          <Kpi
            label="Imports OK / failed (24 h)"
            value={`${n(k.imports_ok_24h)} / ${n(k.imports_failed_24h)}`}
            hint={
              k.imports_failed_24h == null
                ? "Import health unavailable"
                : k.imports_failed_24h
                  ? "Failures need a look"
                  : k.imports_ok_24h
                    ? "All clean"
                    : "No imports ran"
            }
            tone={k.imports_failed_24h ? "bad" : k.imports_failed_24h === 0 && k.imports_ok_24h ? "good" : undefined}
            accent={k.imports_failed_24h ? "red" : "green"}
            href="background"
            meter={
              importTotal > 0
                ? { value: k.imports_ok_24h ?? 0, total: importTotal, color: "var(--accent-green)" }
                : undefined
            }
          />
          <Kpi label="Revenue (30 days)" value={eur(k.revenue_30d_cents)} hint="One-off purchases, net of refunds" accent="green" href="revenue" />
          <Kpi label="Active subscriptions" value={n(k.subscriptions_active)} hint="Trials included" accent="amber" href="subscriptions" />
          <Kpi label="Posts" value={n(k.posts)} hint={`${n(k.posts_24h)} in 24 h`} accent="violet" href="reports" />
          <Kpi
            label="AI usage (24 h)"
            value={`${n(k.ai_tokens_24h)} tokens`}
            hint={`${n(k.ai_calls_24h)} calls`}
            accent="pink"
            href="ai"
          />
        </div>
      )}
    </>
  );
}

interface Container {
  name: string;
  status: string;
  detail?: string;
  git_sha?: string | null;
  latency_ms?: number;
}

/** Live SHA and container health (GET /admin/deploy/status; Slack: `/rap deploy status`). Read-only. */
export function DeployStatus({ compact }: { compact?: boolean }) {
  const q = useLoad<{ environment: string; containers: Container[]; healthy: boolean; checked_at: string }>(
    "/admin/deploy/status",
  );
  const incomplete = q.data && !Array.isArray(q.data.containers);
  const healthyCount = q.data && !incomplete ? q.data.containers.filter((c) => c.status === "healthy").length : 0;
  const none = !!q.data && !incomplete && q.data.containers.length === 0;
  const body = (
    <>
      <State
        loading={q.loading && !q.data}
        error={q.error || (incomplete ? "Container status is unavailable." : undefined)}
        retry={q.reload}
        empty={none}
        emptyIcon="layers"
        emptyTitle="No containers reported"
        emptyHint="The deploy check found no running containers. Check the server, then refresh this view."
        action={
          <button type="button" className="btn empty-action" onClick={q.reload}>
            Refresh
          </button>
        }
      />
      {q.data && !incomplete && !none && (
        <div className="card">
          <div className={`status-banner ${q.data.healthy ? "good" : "bad"}`}>
            <span className="banner-icon" aria-hidden>
              <Ic n={q.data.healthy ? "check" : "alert"} s={18} />
            </span>
            <div className="banner-copy">
              <strong>
                <span className={`pill ${q.data.healthy ? "green" : "red"}`}>
                  {q.data.healthy ? "All containers healthy" : "Attention needed"}
                </span>
              </strong>
              <span className="muted">
                Oracle VM, docker compose ({q.data.environment}) · {healthyCount}/{q.data.containers.length} healthy ·
                checked {when(q.data.checked_at)}
              </span>
            </div>
          </div>
          <table aria-label="Containers">
            <thead>
              <tr>
                <th>Container</th>
                <th>Status</th>
                <th>Git SHA</th>
                <th>Details</th>
              </tr>
            </thead>
            <tbody>
              {q.data.containers.map((c) => (
                <tr key={c.name}>
                  <td>
                    <div className="person-cell">
                      <Monogram name={c.name} size={28} />
                      <strong>{c.name}</strong>
                    </div>
                  </td>
                  <td>
                    <StatusDot tone={c.status === "healthy" ? "ok" : c.status === "unknown" ? "off" : "bad"}>
                      {human(c.status)}
                    </StatusDot>
                  </td>
                  <td>{c.git_sha ? <code>{c.git_sha.slice(0, 7)}</code> : "—"}</td>
                  <td className="muted">{c.detail ?? ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="muted">
            Ops stack on the same VM: GlitchTip (errors) and Uptime Kuma (uptime, TLS) alert to Slack. Cloudflare is DNS
            only; Caddy terminates TLS.
          </p>
        </div>
      )}
    </>
  );
  if (compact) return body;
  return (
    <Section
      title="Deploy & containers"
      action={
        <button className="btn" onClick={q.reload}>
          Refresh
        </button>
      }
    >
      {body}
    </Section>
  );
}
