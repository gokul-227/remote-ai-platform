"use client";

import { Ic } from "./icons";
import { Section, State, StatusDot, human, useLoad, when } from "./kit";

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

/** " · +12% vs 7-day average" for a 24 h figure against its 7-day total. */
const delta = (day: number | null, week: number | null) => {
  if (day == null || !week) return "";
  const avg = week / 7;
  const pct = Math.round(((day - avg) / avg) * 100);
  return ` · ${pct >= 0 ? "+" : ""}${pct}% vs avg`;
};

/** Horizontal bar chart (HTML, token colours) comparing a few figures on one scale. Text keeps the
    console's type sizes instead of scaling with the card width as the old SVG did. */
export function BarChart({ label, rows }: { label: string; rows: { name: string; value: number; tone?: string }[] }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <div
      className="bar-chart"
      role="img"
      aria-label={`${label}. ${rows.map((r) => `${r.name}: ${r.value.toLocaleString()}`).join("; ")}`}
    >
      {rows.map((r) => (
        <div className="bar-row" key={r.name} aria-hidden>
          <span className="bar-name">{r.name}</span>
          <span className="bar-track">
            <span className={`bar-fill ${r.tone ?? ""}`} style={{ width: `${(r.value / max) * 100}%` }} />
          </span>
          <span className="bar-value">{r.value.toLocaleString()}</span>
        </div>
      ))}
    </div>
  );
}

/** Dashboard activity chart from the KPI payload. */
export function ActivityChart({ k }: { k: Kpis }) {
  const rows = [
    { name: "Sign-ups (24 h)", value: k.signups_24h ?? 0 },
    { name: "Sign-ups / day (7 d)", value: Math.round((k.signups_7d ?? 0) / 7) },
    { name: "Posts (24 h)", value: k.posts_24h ?? 0 },
    { name: "Imports OK (24 h)", value: k.imports_ok_24h ?? 0, tone: "ok" },
    { name: "Imports failed (24 h)", value: k.imports_failed_24h ?? 0, tone: "bad" },
  ];
  return <BarChart label="Activity in the last 24 hours" rows={rows} />;
}

/** One KPI card: a module-coloured marker, the figure and a short context line. */
function Kpi({
  label,
  value,
  hint,
  accent,
  href,
  tone,
}: {
  label: string;
  value: string;
  hint?: string;
  accent: string;
  href: string;
  tone?: "good" | "bad";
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
      <span className={`kpi-hint${tone ? ` ${tone}` : ""}`}>{hint ?? "\u00a0"}</span>
    </a>
  );
}

/** Dashboard KPI cards (GET /admin/kpis; Slack: `/rap kpis`). */
export function KpiCards({ q: given }: { q?: ReturnType<typeof useLoad<Kpis>> } = {}) {
  const own = useLoad<Kpis>(given ? null : "/admin/kpis");
  const q = given ?? own;
  const k = q.data;
  return (
    <>
      <State loading={q.loading && !k} error={q.error} retry={q.reload} />
      {k && (
        <div className="kpi-grid" aria-label="Key figures">
          <Kpi label="Users" value={n(k.users)} accent="indigo" href="users" />
          <Kpi
            label="Sign-ups (24 h)"
            value={n(k.signups_24h)}
            hint={`${n(k.signups_7d)} in 7 days${delta(k.signups_24h, k.signups_7d)}`}
            accent="indigo"
            href="users"
          />
          <Kpi label="Live jobs" value={n(k.jobs_live)} accent="teal" href="jobs" />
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
            accent="teal"
            href="background"
          />
          <Kpi label="Revenue (30 days)" value={eur(k.revenue_30d_cents)} accent="green" href="revenue" />
          <Kpi label="Active subscriptions" value={n(k.subscriptions_active)} accent="green" href="subscriptions" />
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
  const body = (
    <>
      <State
        loading={q.loading && !q.data}
        error={q.error || (incomplete ? "Container status is unavailable." : undefined)}
        retry={q.reload}
      />
      {q.data && !incomplete && (
        <div className="card">
          <p>
            Oracle VM, docker compose ({q.data.environment}):{" "}
            <span className={`pill ${q.data.healthy ? "green" : "red"}`}>
              {q.data.healthy ? "All containers healthy" : "Attention needed"}
            </span>{" "}
            <span className="muted">checked {when(q.data.checked_at)}</span>
          </p>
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
                  <td>{c.name}</td>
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
