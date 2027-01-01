"use client";

import { useState } from "react";
import { BarChart } from "./dashboard";
import { Ic } from "./icons";
import { Chips, Section, State, human, useLoad } from "./kit";

/* Founder Growth screen: GET /admin/growth reads the product's own database. Every figure is a
   real count; "–" means the data cannot answer yet (nothing recorded, or a cohort too young). */

type DayCount = { day: string; count: number };
type NamedCount = { name: string; count: number };
type Cohort = { week_start: string; size: number; d1: number | null; d7: number | null; d30: number | null };
export type Growth = {
  days: number;
  since: string;
  events_recorded_since: string | null;
  signups_total: number;
  signups_daily: DayCount[];
  signups_weekly: DayCount[];
  activation_eligible: number;
  activated: number;
  activation_rate: number | null;
  returning_members: number;
  funnel: { step: string; count: number | null }[];
  cohorts: Cohort[];
  top_features: NamedCount[];
  key_actions: NamedCount[];
  signup_sources: NamedCount[];
  referred_signups: number;
  visit_sources: NamedCount[];
  support_weekly: DayCount[];
  support_by_category: NamedCount[];
};

const RANGES: ["30" | "90" | "180", string][] = [
  ["30", "30 days"],
  ["90", "90 days"],
  ["180", "180 days"],
];

const STEP_LABEL: Record<string, string> = {
  visits: "Visits (landing pages)",
  signups: "Sign-ups",
  activated: "Activated within 7 days",
  returning: "Came back on a later day",
};

const ACTION_LABEL: Record<string, string> = {
  search_performed: "Job searches",
  application_submitted: "Applications",
  message_sent: "Messages sent",
  project_created: "Projects created",
  integration_used: "Integrations connected",
};

export const rate = (v: number | null | undefined) => (v == null ? "–" : `${Math.round(v * 1000) / 10}%`);
const shortDay = (day: string) =>
  new Date(`${day.slice(0, 10)}T00:00:00Z`).toLocaleDateString(undefined, { day: "numeric", month: "short", timeZone: "UTC" });

function Card({ title, icon, accent, children }: { title: string; icon: string; accent: string; children: React.ReactNode }) {
  return (
    <div className={`card accent-${accent} card-accented`}>
      <div className="card-head">
        <div className="card-title-row">
          <span className={`nav-icon small accent-${accent}`} aria-hidden>
            <Ic n={icon} s={15} />
          </span>
          <h3>{title}</h3>
        </div>
      </div>
      {children}
    </div>
  );
}

function Bars({ label, rows, empty }: { label: string; rows: NamedCount[]; empty: string }) {
  return rows.length ? (
    <BarChart label={label} rows={rows.map((r) => ({ name: r.name === "unknown" ? "Not tagged" : human(r.name), value: r.count }))} />
  ) : (
    <p className="muted">{empty}</p>
  );
}

export function GrowthScreen() {
  const [range, setRange] = useState<"30" | "90" | "180">("90");
  const q = useLoad<Growth>(`/admin/growth?days=${range}`);
  const g = q.data;
  const weekly = g?.signups_weekly ?? [];
  const peak = Math.max(1, ...weekly.map((w) => w.count));
  return (
    <Section title="Growth" action={<Chips label="Period" options={RANGES} value={range} onChange={setRange} />}>
      <State loading={q.loading && !g} error={q.error} retry={q.reload} />
      {g && (
        <>
          <div className="kpi-grid" role="list" aria-label="Headline figures">
            {(
              [
                ["Sign-ups", g.signups_total.toLocaleString(), `since ${shortDay(g.since)}`],
                [
                  "Activation rate",
                  rate(g.activation_rate),
                  g.activation_eligible
                    ? `${g.activated} of ${g.activation_eligible} sign-ups at least 7 days old`
                    : "No sign-up is 7 days old yet",
                ],
                ["Returning members", g.returning_members.toLocaleString(), "came back on a later day in this period"],
                ["Referred sign-ups", g.referred_signups.toLocaleString(), "joined through a member's invite link"],
              ] as const
            ).map(([label, value, hint]) => (
              <div className="card kpi" role="listitem" key={label}>
                <span>{label}</span>
                <strong>{value}</strong>
                <small className="muted">{hint}</small>
              </div>
            ))}
          </div>

          <div className="dash-cols">
            <Card title="Sign-ups per week" icon="users" accent="blue">
              {weekly.length ? (
                <table>
                  <tbody>
                    {weekly.map((w) => (
                      <tr key={w.day}>
                        <td style={{ whiteSpace: "nowrap" }}>Week of {shortDay(w.day)}</td>
                        <td className="funnel-bar-cell" aria-hidden="true">
                          <span className="bar-track">
                            <span className="bar-fill" style={{ width: `${Math.max(2, (w.count / peak) * 100)}%`, background: "var(--accent-blue)" }} />
                          </span>
                        </td>
                        <td className="num">
                          <strong>{w.count.toLocaleString()}</strong>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : (
                <p className="muted">No sign-ups in this period.</p>
              )}
            </Card>
            <Card title="Funnel" icon="chart" accent="teal">
              <table>
                <tbody>
                  {g.funnel.map((s) => (
                    <tr key={s.step}>
                      <td>{STEP_LABEL[s.step] ?? human(s.step)}</td>
                      <td className="num">
                        <strong>{s.count == null ? "–" : s.count.toLocaleString()}</strong>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="muted">
                Visits are counted once per browser visit without any visitor id, so they are visits, not people. Activation
                counts only sign-ups whose first 7 days have passed.
              </p>
            </Card>
          </div>

          <Card title="Retention by sign-up week" icon="clock" accent="violet">
            {g.cohorts.length ? (
              <table>
                <thead>
                  <tr>
                    <th>Signed up (week of)</th>
                    <th>Members</th>
                    <th>Day 1</th>
                    <th>Days 7–13</th>
                    <th>Days 30–59</th>
                  </tr>
                </thead>
                <tbody>
                  {g.cohorts.map((c) => (
                    <tr key={c.week_start}>
                      <td>{shortDay(c.week_start)}</td>
                      <td className="num">{c.size.toLocaleString()}</td>
                      <td className="num">{rate(c.d1)}</td>
                      <td className="num">{rate(c.d7)}</td>
                      <td className="num">{rate(c.d30)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <p className="muted">No sign-ups in the last 12 weeks.</p>
            )}
            <p className="muted">
              Share of each week&apos;s new members who came back in that window. “–” means the window has not ended yet.
              {g.events_recorded_since
                ? ` Return visits are recorded from ${shortDay(g.events_recorded_since)}.`
                : " No return visits have been recorded yet."}
            </p>
          </Card>

          <div className="dash-cols">
            <Card title="Features used" icon="layers" accent="pink">
              <Bars label="Feature use" rows={g.top_features} empty="No feature use recorded in this period." />
              <h4 className="section-label">Key actions</h4>
              <Bars
                label="Key actions"
                rows={g.key_actions.map((a) => ({ name: ACTION_LABEL[a.name] ?? a.name, count: a.count }))}
                empty="No actions recorded in this period."
              />
            </Card>
            <Card title="Where sign-ups come from" icon="link" accent="green">
              <Bars label="Sign-ups by campaign source" rows={g.signup_sources} empty="No sign-ups recorded with a source yet." />
              <h4 className="section-label">Visits by referrer</h4>
              <Bars label="Visits by referrer" rows={g.visit_sources} empty="No visits recorded in this period." />
            </Card>
          </div>

          <Card title="Support requests" icon="inbox" accent="orange">
            {g.support_by_category.length ? (
              <>
                <Bars label="Support requests by category" rows={g.support_by_category} empty="" />
                <p className="muted">
                  {g.support_weekly.map((w) => `Week of ${shortDay(w.day)}: ${w.count}`).join(" · ")}
                </p>
              </>
            ) : (
              <p className="muted">No support requests in this period.</p>
            )}
          </Card>
        </>
      )}
    </Section>
  );
}
