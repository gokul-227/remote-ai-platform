import { Btn, Card, Ic } from "./rap_kit";
import { goRoute, statusOf } from "./live";

/** The hiring APIs answer 404 "Create your organization profile first" to members without one (A-08). */
export function needsOrganisation(error: unknown): boolean {
  const detail = (error as { response?: { data?: { detail?: unknown } } } | undefined)?.response?.data?.detail;
  return statusOf(error) === 404 && typeof detail === "string" && /organi[sz]ation profile first/i.test(detail);
}

/** Shown on hiring screens instead of a load error when the member has no organization yet. */
export function OrgSetup({ what }: { what: string }) {
  return (
    <Card>
      <div role="status" data-testid="org-setup" className="v2-empty">
        <Ic n="building" s={28} c="mx-auto" />
        <h3>Set up your organisation page first</h3>
        <p>{what} require an organisation. Setting one up publishes a public organisation page.</p>
        <Btn c="mt-4" onClick={() => goRoute(what === "Project boards" ? "coprofile/projects" : what === "Job postings" ? "coprofile/postjob" : "coprofile")}>
          Set up organisation page
        </Btn>
      </div>
    </Card>
  );
}
