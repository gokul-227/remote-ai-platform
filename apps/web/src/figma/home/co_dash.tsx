import { OrgSwitcher } from "../OrgSwitcher";
import { MyAnalyticsCard } from "../Analytics";
import { HiringAnalytics } from "../HiringAnalytics";
import { HiringEmails } from "../HiringEmails";
import { ApplicationForms } from "../ApplicationForms";
import { displayName, useApi } from "../live";
import { Av, Btn, Ic } from "../rap_kit";
import { visit, Empty, LoadError, Loading, Page } from "./shared";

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
      {h && !h.open_jobs && !rows.length && !apps.loading && (
        <Empty
          icon="briefcase"
          text="Find your next colleague"
          body="Write the job once; people who fit are suggested right away."
          action="Post a job"
          to="postjob"
        />
      )}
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
