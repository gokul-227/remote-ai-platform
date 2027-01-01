import { OrgSwitcher } from "../OrgSwitcher";
import { BulkJobs } from "../BulkJobs";
import { OrgSetup, needsOrganisation } from "../OrgSetup";
import { useState } from "react";
import api, { extractErrorMessage } from "@/lib/api";
import { toFigmaJob, useApi } from "../live";
import { Btn, Ic, Tag, Tabs } from "../rap_kit";
import { visit, Empty, LoadError, Loading, Page } from "./shared";

const REVIEW_LABEL: Record<string, string> = { HELD: "Under review", REMOVED: "Removed after review" };
const REVIEW_NOTE: Record<string, string> = {
  HELD: "Our team is checking this posting before it is shown; it moves to Open once approved.",
  REMOVED: "Our team reviewed this posting and it will not be shown. Contact support if you think this is a mistake.",
};

/** Where a job's applicants are now, in the order people move through. */
const PATH: [label: string, statuses: string[]][] = [
  ["New", ["SUBMITTED", "APPLIED"]],
  ["In review", ["REVIEWING"]],
  ["Interview", ["SHORTLISTED"]],
  ["Hired", ["ACCEPTED"]],
];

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
  const group = (r: any) => (r.expired_at ? "Closed" : r.is_active ? "Open" : "Paused");
  const visible = rows.filter((r) => group(r) === tab);
  const hasCounts = Array.isArray(apps.data) && !apps.error;
  const applicants = (r: any) => r.applicant_count ?? (hasCounts ? count(r.id) : "—");
  return (
    <Page
      title="Job postings"
      tone="blue"
      art="jobs"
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
      {!jobs.error && !!apps.error && <LoadError what="where applicants stand" onRetry={apps.reload} />}
      {!!rows.length && (
        <div className="rap-posts-tabs">
          <Tabs items={["Open", "Paused", "Closed"]} label="Posting status" v={tab} set={setTab} />
        </div>
      )}
      {jobs.loading && <Loading text="Loading your job postings…" />}
      {!jobs.loading &&
        !!jobs.error &&
        !jobs.data &&
        (needsOrganisation(jobs.error) ? (
          <OrgSetup what="Job postings" />
        ) : (
          <LoadError what="your job postings" error={jobs.error} onRetry={jobs.reload} />
        ))}
      {!jobs.loading && !jobs.error && !rows.length && (
        <Empty
          icon="briefcase"
          text="No job postings yet"
          body="Write the job once; people who fit are suggested right away."
          action="Post a job"
          to="postjob"
        />
      )}
      {!jobs.loading && !jobs.error && !!rows.length && !visible.length && (
        <p className="rap-posts-none">No {tab.toLowerCase()} job postings.</p>
      )}
      <ul className="rap-posts">
        {visible.map((r: any) => {
          const total = applicants(r);
          const job = toFigmaJob(r);
          const board = () => visit(`candidates?job=${encodeURIComponent(r.id)}`);
          // The path counts the latest 100 records; with more than that the total alone is exact.
          const path = hasCounts && apps.data!.length < 100 && PATH.some(([, st]) => count(r.id, st) > 0);
          return (
            <li key={r.id} className="rap-postcard">
              <div className="rap-postcard-main">
                <h2>{r.title}</h2>
                <p>
                  {r.risk_status ? (
                    <Tag t={r.risk_status === "HELD" ? "amber" : "gray"}>{REVIEW_LABEL[r.risk_status]}</Tag>
                  ) : (
                    group(r) !== "Open" && <Tag t={group(r) === "Paused" ? "amber" : "gray"}>{group(r)}</Tag>
                  )}
                  {[job.pay, job.loc, job.post && `Posted ${job.post}`].filter(Boolean).join(" · ")}
                </p>
                {r.risk_status && <p className="rap-postcard-note">{REVIEW_NOTE[r.risk_status]}</p>}
              </div>
              <button type="button" className="rap-postcard-board" onClick={board}>
                <span>
                  <b>{total}</b> {total === 1 ? "applicant" : "applicants"} <span className="sr-only">for {r.title}</span>
                </span>
                {path && (
                  <span className="rap-postcard-path">
                    {PATH.map(([label, st]) => (
                      <span key={label} data-on={count(r.id, st) > 0}>
                        <b>{count(r.id, st)}</b> {label}
                      </span>
                    ))}
                  </span>
                )}
                <Ic n="right" s={20} />
              </button>
              <div className="rap-postcard-act">
                {group(r) === "Open" && !r.risk_status && (
                  <Btn v="soft" icon="users" onClick={() => visit(`ride?job=${encodeURIComponent(r.id)}`)}>
                    Who matches
                  </Btn>
                )}
                <Btn v="gray" onClick={() => visit("jobdetail/" + encodeURIComponent(r.id))}>
                  View
                </Btn>
                {!r.risk_status && (
                  <Btn v="gray" onClick={() => toggle(r)}>
                    {r.is_active ? "Pause" : "Reactivate"}
                  </Btn>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </Page>
  );
}
