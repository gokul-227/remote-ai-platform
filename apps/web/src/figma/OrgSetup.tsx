import { Art } from "@/components/Art";
import { Btn, Card } from "./rap_kit";
import { goRoute, statusOf } from "./live";

/** The hiring APIs answer 404 "Create your organization profile first" to members without one (A-08). */
export function needsOrganisation(error: unknown): boolean {
  const detail = (error as { response?: { data?: { detail?: unknown } } } | undefined)?.response?.data?.detail;
  return statusOf(error) === 404 && typeof detail === "string" && /organi[sz]ation profile first/i.test(detail);
}

/** Shown on hiring screens instead of a load error when the member has no organization yet. Posting a job
 * makes the organisation page on the way, so the jobs screens lead straight to Post a job. */
export function OrgSetup({ what }: { what: string }) {
  const boards = what === "Project boards";
  return (
    <Card>
      <div role="status" data-testid="org-setup" className="v2-empty">
        <Art name={boards ? "companies" : "hiring"} className="rap-empty-art" />
        <h3>{boards ? "Set up your organisation page first" : "Post your first job"}</h3>
        <p>
          {boards
            ? `${what} live on your public organisation page.`
            : "Your company page is made for you when you publish it."}
        </p>
        <Btn c="mt-4" onClick={() => goRoute(boards ? "coprofile/projects" : "postjob")}>
          {boards ? "Set up organisation page" : "Post a job"}
        </Btn>
      </div>
    </Card>
  );
}
