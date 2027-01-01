import { OrgSwitcher } from "../OrgSwitcher";
import { MyAnalyticsCard } from "../Analytics";
import { WorkFigures } from "../WorkFigures";
import { HiringAnalytics } from "../HiringAnalytics";
import { HiringEmails } from "../HiringEmails";
import { ApplicationForms } from "../ApplicationForms";
import { useApi } from "../live";
import { Btn } from "../rap_kit";
import { Tile } from "../PicTile";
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
      <div className="rap-bento">
        <Tile title="Job postings" photo="glass" tone="violet" to="cojobs" action="Open job postings" count={h?.open_jobs} big>
          <p>Post a role in minutes.</p>
        </Tile>
        <Tile title="Candidates" photo="handshake" tone="pink" to="candidates" action="Open candidates" count={h?.new_applicants}>
          <p>Best matches first.</p>
        </Tile>
        <Tile title="Contracts & delivery" photo="signing" tone="green" to="contracts" action="Open contracts & delivery">
          <p>Scope, rate, signature.</p>
        </Tile>
        <Tile title="Your company profile" photo="towers" tone="navy" to="coprofile" action="Edit company profile" wide>
          <p>Show people who you are.</p>
        </Tile>
        <Tile title="Project boards" photo="notes" tone="amber" to="workspace" action="Start the project">
          <p>Plan and deliver together.</p>
        </Tile>
      </div>
    </Page>
  );
}
