import { OrgSwitcher } from "../OrgSwitcher";
import { MyAnalyticsCard } from "../Analytics";
import { HiringAnalytics } from "../HiringAnalytics";
import { HiringEmails } from "../HiringEmails";
import { ApplicationForms } from "../ApplicationForms";
import { displayName, useApi } from "../live";
import { Av, Btn, Ic } from "../rap_kit";
import { visit, LoadError, Loading, Page } from "./shared";

type Row = {
  application: { id: string; status: string };
  job: { id: string; title: string };
  candidate: { full_name?: string | null; headline?: string | null; primary_role?: string | null };
  match?: { overall_score: number } | null;
};

/** The hiring home: who waits for an answer, what is running, then results and set-up. */
export function CoDash() {
  const hiring = useApi<{
    organisation: { id: string; name: string } | null;
    open_jobs: number;
    new_applicants: number;
  }>("/companies/me/hiring-summary");
  const h = hiring.data;
  const apps = useApi<Row[]>(h?.organisation ? "/applications/company" : null, { limit: 100 });
  const rows = Array.isArray(apps.data) ? apps.data : [];
  const waiting = rows
    .filter((a) => ["SUBMITTED", "APPLIED"].includes(a.application.status))
    .sort((a, b) => (b.match?.overall_score ?? -1) - (a.match?.overall_score ?? -1));
  const talking = rows.filter((a) => ["REVIEWING", "SHORTLISTED"].includes(a.application.status)).length;
  return (
    <Page
      title="Hiring overview"
      tone="green"
      act={
        <Btn icon="plus" onClick={() => visit("postjob")}>
          Post a job
        </Btn>
      }
    >
      <OrgSwitcher />
      {hiring.loading && !h && <Loading text="Loading your hiring…" />}
      {!!hiring.error && !h && <LoadError what="your hiring" error={hiring.error} onRetry={hiring.reload} />}
      {h && !apps.loading && <HiringPath rows={rows} openJobs={h.open_jobs} />}
      {h && (!!h.open_jobs || !!rows.length) && (
        <div className="rap-hh">
          <section className="rap-hh-wait" aria-labelledby="hh-wait">
            <div>
              <h2 id="hh-wait">
                {h.new_applicants ? `${h.new_applicants} waiting for your answer` : "Waiting for your answer"}
              </h2>
              {waiting.length > 5 && (
                <Btn v="soft" onClick={() => visit("candidates")}>
                  See all
                </Btn>
              )}
            </div>
            {apps.loading && !apps.data && <Loading text="Loading applicants…" />}
            {!!apps.error && !apps.data && (
              <LoadError what="your applicants" error={apps.error} onRetry={apps.reload} />
            )}
            {apps.data && !waiting.length && <p>Nobody is waiting. Invite people who fit to fill your jobs sooner.</p>}
            <ul>
              {waiting.slice(0, 5).map((a) => {
                const name = displayName(a.candidate);
                return (
                  <li key={a.application.id}>
                    <button type="button" onClick={() => visit(`candidates?job=${encodeURIComponent(a.job.id)}`)}>
                      <Av name={name} s={48} />
                      <span className="rap-hire-who">
                        <strong>{name}</strong>
                        <span>{a.job.title}</span>
                        {a.match && (
                          <b data-good={a.match.overall_score >= 70}>{Math.round(a.match.overall_score)}% match</b>
                        )}
                      </span>
                      <Ic n="right" s={20} />
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
          <section aria-labelledby="hh-now">
            <h2 id="hh-now">Running now</h2>
            <div className="rap-hh-steps">
              <button type="button" onClick={() => visit("cojobs")}>
                <b>{h.open_jobs}</b> {h.open_jobs === 1 ? "open job" : "open jobs"} <Ic n="right" s={20} />
              </button>
              <button type="button" onClick={() => visit("candidates")}>
                <b>{talking}</b> in review or interview <Ic n="right" s={20} />
              </button>
              <button type="button" onClick={() => visit("ride")}>
                <Ic n="spark" s={24} /> People who match your jobs <Ic n="right" s={20} />
              </button>
            </div>
          </section>
        </div>
      )}
      <nav className="rap-hh-links" aria-label="After the hire">
        <button type="button" onClick={() => visit("coprofile")}>
          <Ic n="building" s={20} /> {h?.organisation?.name ?? "Company page"}
        </button>
        <button type="button" onClick={() => visit("contracts")}>
          <Ic n="edit" s={20} /> Contracts
        </button>
        <button type="button" onClick={() => visit("workspace")}>
          <Ic n="layers" s={20} /> Project boards
        </button>
      </nav>
      {h?.organisation && <HiringAnalytics />}
      <div className="mb-4">
        <MyAnalyticsCard focus="jobs" />
      </div>
      {h?.organisation && <HiringEmails />}
      {h?.organisation && <ApplicationForms />}
    </Page>
  );
}

/** The four steps of hiring as one path: what is done, and the one thing to do next. */
const PATH_STEPS = [
  { key: "post", label: "Post a job", icon: "briefcase" },
  { key: "review", label: "Review applicants", icon: "users" },
  { key: "interview", label: "Interview", icon: "calendar" },
  { key: "hire", label: "Hire", icon: "check" },
] as const;

export function HiringPath({ rows, openJobs }: { rows: Row[]; openJobs: number }) {
  const has = (...st: string[]) => rows.some((a) => st.includes(a.application.status));
  const done = {
    post: openJobs > 0 || rows.length > 0,
    review: has("REVIEWING", "SHORTLISTED", "ACCEPTED"),
    interview: has("SHORTLISTED", "ACCEPTED"),
    hire: has("ACCEPTED"),
  };
  const next = PATH_STEPS.find((s) => !done[s.key]);
  const waiting = rows.filter((a) => ["SUBMITTED", "APPLIED"].includes(a.application.status)).length;
  const lead: Record<string, [title: string, line: string, button: string, to: string]> = {
    post: ["Post your first job", "It takes two minutes. Your company page is made for you.", "Post a job", "postjob"],
    review: rows.length
      ? [`${waiting || rows.length} ${rows.length === 1 ? "person has" : "people have"} applied`, "Open each one and move them on.", "Review applicants", "candidates"]
      : ["Waiting for applicants", "Invite people who fit to hear back sooner.", "See who matches", "ride"],
    interview: ["Invite someone to an interview", "Pick a time in their panel; they get the invitation.", "Open applicants", "candidates"],
    hire: ["Make your decision", "Hire from the panel, then send the offer.", "Open applicants", "candidates"],
  };
  if (!next && rows.length) return null;
  const [title, line, button, to] = lead[next?.key ?? "post"];
  return (
    <section className="rap-hpath" aria-labelledby="hpath-title">
      <div className="rap-hpath-lead">
        <h2 id="hpath-title">{title}</h2>
        <p>{line}</p>
        <Btn c="rap-hpath-go" icon={next?.key === "post" ? "plus" : "right"} onClick={() => visit(to)}>
          {button}
        </Btn>
      </div>
      <ol className="rap-hpath-steps" aria-label="Your hiring path">
        {PATH_STEPS.map((s, i) => (
          <li key={s.key} data-state={done[s.key] ? "done" : s.key === next?.key ? "now" : "later"}>
            <span className="rap-hpath-dot" aria-hidden="true">
              {done[s.key] ? <Ic n="check" s={20} /> : <Ic n={s.icon} s={20} />}
            </span>
            <span>
              <small>Step {i + 1}</small>
              {s.label}
              <span className="sr-only">{done[s.key] ? ", done" : s.key === next?.key ? ", next" : ""}</span>
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}
