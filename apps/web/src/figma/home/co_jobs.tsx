import { JobPipeline } from "../JobPipeline";
import { OrgSwitcher } from "../OrgSwitcher";
import { BulkJobs } from "../BulkJobs";
import { OrgSetup, needsOrganisation } from "../OrgSetup";
import { useState } from "react";
import { WorkFigures } from "../WorkFigures";
import api, { extractErrorMessage } from "@/lib/api";
import { useApi } from "../live";
import { Btn, Card, Tag, Tabs, cx, TableScroll } from "../rap_kit";
import { visit, LoadError, Loading, Page } from "./shared";

const REVIEW_LABEL: Record<string, string> = { HELD: "Under review", REMOVED: "Removed after review" };
const REVIEW_NOTE: Record<string, string> = {
  HELD: "Our team is checking this posting before it is shown; it moves to Open once approved.",
  REMOVED: "Our team reviewed this posting and it will not be shown. Contact support if you think this is a mistake.",
};

export function CoJobs() {
  // Live: the company's real postings with applicant counts; pause / reactivate.
  const jobs = useApi<any[]>("/jobs/company", { limit: 100 });
  const [bulk, setBulk] = useState(false);
  const apps = useApi<any[]>("/applications/company", { limit: 100 });
  const [err, setErr] = useState("");
  const count = (id: string, st?: string[]) =>
    (apps.data ?? []).filter((a: any) => a.job.id === id && (!st || st.includes(a.application.status))).length;
  const toggle = async (j: any) => {
    setErr("");
    try {
      await api.patch(`/jobs/${j.id}`, { is_active: !j.is_active });
      jobs.reload();
    } catch (e) {
      setErr(extractErrorMessage(e, "We couldn't update that job."));
    }
  };
  const rows = jobs.data ?? [];
  const [tab, setTab] = useState("Open");
  const [pipe, setPipe] = useState<{ id: string; title: string } | null>(null);
  const group = (r: any) => (r.expired_at ? "Closed" : r.is_active ? "Open" : "Paused");
  const visible = rows.filter((r) => group(r) === tab);
  const hasCounts = Array.isArray(apps.data) && !apps.error;
  const applicants = (r: any) => r.applicant_count ?? (hasCounts ? count(r.id) : "—");
  return (
    <Page
      art="hiring"
      title="Job postings"
      sub="Manage your roles and see how many people applied."
      act={
        <span className="flex gap-2">
          <Btn v="outline" onClick={() => setBulk(!bulk)}>
            {bulk ? "Close CSV upload" : "Post from CSV"}
          </Btn>
          <Btn v="primary" icon="plus" onClick={() => visit("postjob")}>
            Post a job
          </Btn>
        </span>
      }
    >
      <OrgSwitcher />
      {bulk && <BulkJobs onPosted={jobs.reload} />}
      {err && (
        <p role="alert" className="mb-3 text-sm text-red-600">
          {err}
        </p>
      )}
      {rows.length === 100 && <p className="mb-2 text-sm">Showing the latest 100 postings.</p>}
      {rows.length > 0 && (
        <WorkFigures
          label="Postings at a glance"
          items={[
            { icon: "briefcase", label: "Postings", value: rows.length, tone: 0 },
            { icon: "check", label: "Active", value: rows.filter((r: any) => group(r) === "Open").length, tone: 1 },
            {
              icon: "users",
              label: "Applicants",
              value: rows.every((r) => typeof r.applicant_count === "number")
                ? rows.reduce((total, r) => total + r.applicant_count, 0)
                : hasCounts
                  ? apps.data!.length
                  : "—",
              tone: 4,
            },
            {
              icon: "star",
              label: "Shortlisted",
              value: !hasCounts
                ? "—"
                : (apps.data ?? []).filter((a: any) => ["SHORTLISTED", "ACCEPTED"].includes(a.application.status))
                    .length,
              tone: 2,
            },
          ]}
        />
      )}
      {!jobs.error && !!apps.error && <LoadError what="shortlist counts" onRetry={apps.reload} />}
      {apps.loading && <Loading text="Loading shortlist counts…" />}
      {apps.data?.length === 100 && (
        <p className="mb-2 text-sm">Shortlist counts include accepted applications and use the latest 100 records.</p>
      )}
      <Card p={false} c="hiring-postings">
        <Tabs items={["Open", "Paused", "Closed"]} label="Posting status" v={tab} set={setTab} />
        <TableScroll label="Job postings">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-left text-xs uppercase text-slate-500">
              <tr>
                {["Job", "Status", "Applicants", "Shortlisted", "Actions"].map((h) => (
                  <th key={h} scope="col" className={cx("px-4 py-3", h === "Actions" && "text-right")}>
                    {h === "Actions" ? <span className="sr-only">Actions</span> : h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {visible.map((r: any) => (
                <tr key={r.id} className="border-t border-slate-100">
                  <td className="px-4 py-3 font-semibold">
                    {r.title}
                    {r.risk_status && (
                      <p className="mt-1 max-w-sm text-xs font-normal text-slate-600">{REVIEW_NOTE[r.risk_status]}</p>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    {r.risk_status ? (
                      <Tag t={r.risk_status === "HELD" ? "amber" : "gray"}>{REVIEW_LABEL[r.risk_status]}</Tag>
                    ) : (
                      <Tag t={group(r) === "Open" ? "green" : group(r) === "Paused" ? "amber" : "gray"}>{group(r)}</Tag>
                    )}
                  </td>
                  <td className="px-4 py-3">{applicants(r)}</td>
                  <td className="px-4 py-3">{!hasCounts ? "—" : count(r.id, ["SHORTLISTED", "ACCEPTED"])}</td>
                  <td className="px-4 py-3 text-right">
                    <span className="inline-flex flex-wrap justify-end gap-2">
                      <Btn v="gray" sm onClick={() => visit("jobdetail/" + encodeURIComponent(r.id))}>
                        View
                      </Btn>
                      <Btn v="gray" sm onClick={() => setPipe({ id: String(r.id), title: r.title })}>
                        Pipeline
                      </Btn>
                      {!r.risk_status && (
                        <Btn v="outline" sm onClick={() => toggle(r)}>
                          {r.is_active ? "Pause" : "Reactivate"}
                        </Btn>
                      )}
                    </span>
                  </td>
                </tr>
              ))}
              {!jobs.loading && !!jobs.error && !jobs.data && (
                <tr>
                  <td colSpan={5} className="px-4 py-10 text-center text-slate-500">
                    {needsOrganisation(jobs.error) ? (
                      <OrgSetup what="Job postings" />
                    ) : (
                      <>
                        <span role="alert">We couldn’t load your job postings.</span>{" "}
                        <button className="font-semibold text-link" onClick={jobs.reload}>
                          Try again
                        </button>
                      </>
                    )}
                  </td>
                </tr>
              )}
              {!jobs.loading && !jobs.error && !!rows.length && !visible.length && (
                <tr>
                  <td colSpan={5} className="py-10 text-center">
                    No {tab.toLowerCase()} job postings.
                  </td>
                </tr>
              )}
              {!jobs.loading && !jobs.error && !rows.length && (
                <tr>
                  <td colSpan={5} className="px-4 py-10 text-center text-slate-500">
                    No job postings yet. Use <b>Post a job</b> to publish your first role.
                  </td>
                </tr>
              )}
              {jobs.loading && (
                <tr>
                  <td colSpan={5} className="px-4 py-10 text-center text-slate-500" role="status">
                    Loading your job postings…
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </TableScroll>
      </Card>
      {pipe && <JobPipeline key={pipe.id} jobId={pipe.id} title={pipe.title} />}
    </Page>
  );
}
