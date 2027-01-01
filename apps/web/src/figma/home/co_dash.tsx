import { OrgSwitcher } from "../OrgSwitcher";
import { MyAnalyticsCard } from "../Analytics";
import { WorkFigures } from "../WorkFigures";
import { HiringAnalytics } from "../HiringAnalytics";
import { HiringEmails } from "../HiringEmails";
import { ApplicationForms } from "../ApplicationForms";
import { useApi } from "../live";
import { Ic, Btn, Card } from "../rap_kit";
import { visit, Page } from "./shared";

export function CoDash() {
  const hiring = useApi<{
    organisation: { id: string; name: string } | null;
    open_jobs: number;
    new_applicants: number;
  }>("/companies/me/hiring-summary");
  const h = hiring.data;
  return (
    <Page
      art="hiring"
      title="Hiring overview"
      sub="Find the right people and keep hiring moving"
      act={
        <Btn icon="plus" onClick={() => visit("postjob")}>
          Post a job
        </Btn>
      }
    >
      <OrgSwitcher />
      {h && (
        <WorkFigures
          label="Hiring at a glance"
          items={[
            {
              icon: "building",
              label: "Organisation",
              value: h.organisation?.name ?? "Not set up",
              tone: 7,
              onClick: () => visit("coprofile"),
            },
            { icon: "briefcase", label: "Open jobs", value: h.open_jobs, tone: 0, onClick: () => visit("cojobs") },
            {
              icon: "users",
              label: "New applicants",
              value: h.new_applicants,
              tone: 1,
              onClick: () => visit("candidates"),
            },
          ]}
        />
      )}
      <div className="mb-4">
        <MyAnalyticsCard focus="jobs" />
      </div>
      {h?.organisation && <HiringAnalytics />}
      {h?.organisation && <HiringEmails />}
      {h?.organisation && <ApplicationForms />}
      <div className="grid gap-4 md:grid-cols-3">
        {[
          ["Job postings", "cojobs", "briefcase", "Manage active and paused roles.", 0],
          ["Candidates", "candidates", "users", "Review applications and explainable matches.", 1],
          ["Contracts & delivery", "contracts", "file", "Turn an accepted application into a clear agreement.", 4],
        ].map(([title, path, icon, copy, tone]) => (
          <Card key={path as string} c="rap-codash-card">
            <span className="rap-nav-icon rap-codash-icon" data-tone={tone} aria-hidden>
              <Ic n={icon as string} s={24} />
            </span>
            <h2 className="mt-4">{title}</h2>
            <p className="my-3 text-sm text-slate-500">{copy}</p>
            <Btn v="outline" onClick={() => visit(path as string)}>
              Open {(title as string).toLowerCase()}
            </Btn>
          </Card>
        ))}
      </div>
      <Card c="mt-5">
        <h2>A clear path from hiring to delivery</h2>
        <ol className="rap-codash-path mt-4 grid gap-3 md:grid-cols-4">
          {[
            ["1", "Post a role", "postjob", "Describe the work and publish it."],
            ["2", "Review candidates", "candidates", "Compare applicants by match score."],
            ["3", "Agree on a contract", "contracts", "Send an offer with scope and rate."],
            ["4", "Start the project", "workspace", "Plan tasks and deliver together."],
          ].map(([n, title, path, copy]) => (
            <li key={n}>
              <button onClick={() => visit(path)} className="rap-codash-step">
                <span className="rap-codash-num" data-n={n} aria-hidden>
                  {n}
                </span>
                <b className="mt-3 block">{title}</b>
                <span className="mt-1 block text-sm text-slate-500">{copy}</span>
              </button>
            </li>
          ))}
        </ol>
      </Card>
      <Card p={false} c="rap-codash-company mt-5 overflow-hidden">
        <div className="rap-codash-company-art" aria-hidden />
        <div className="p-5">
          <h2>Your company profile</h2>
          <p className="my-3 text-slate-500">
            Give professionals a clear picture of your team, mission and working style.
          </p>
          <Btn onClick={() => visit("coprofile")}>Edit company profile</Btn>
        </div>
      </Card>
    </Page>
  );
}
