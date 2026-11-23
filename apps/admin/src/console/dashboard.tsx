"use client";

import { Section, State, useLoad, when } from "./kit";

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

/** One KPI card: a module-coloured marker, the figure and a short context line. */
function Kpi({
  label,
  value,
  hint,
  accent,
  href,
}: {
  label: string;
  value: string;
  hint?: string;
  accent: string;
  href: string;
}) {
  return (
    <a className={`card kpi accent-${accent}`} href={`#${href}`}>
      <span className="kpi-label">{label}</span>
      <strong>{value}</strong>
      {hint && <span className="kpi-hint">{hint}</span>}
    </a>
  );
}

/** Dashboard KPI cards (GET /admin/kpis; Slack: `/rap kpis`). */
export function KpiCards() {
  const q = useLoad<Kpis>("/admin/kpis");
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
            hint={`${n(k.signups_7d)} in 7 days`}
            accent="indigo"
            href="users"
          />
          <Kpi label="Live jobs" value={n(k.jobs_live)} accent="teal" href="jobs" />
          <Kpi
            label="Imports OK / failed (24 h)"
            value={`${n(k.imports_ok_24h)} / ${n(k.imports_failed_24h)}`}
            hint={k.imports_failed_24h ? "Failures need a look" : "All clean"}
            accent={k.imports_failed_24h ? "red" : "teal"}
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
  const body = (
    <>
      <State loading={q.loading && !q.data} error={q.error} retry={q.reload} />
      {q.data && (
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
                    <span className={`pill ${c.status === "healthy" ? "green" : c.status === "unknown" ? "" : "red"}`}>
                      {c.status}
                    </span>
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
