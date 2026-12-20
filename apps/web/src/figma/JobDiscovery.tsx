import { useState } from "react";
import api, { extractErrorMessage } from "@/lib/api";
import { parseFilters, type Filters } from "@/lib/jobFilters";
import { goRoute, useApi, type ApiJob } from "./live";
import { Btn, Modal, inputCls } from "./rap_kit";
import { ShareButtons } from "./ShareButtons";

export type Search = {
  id: string;
  name: string;
  alerts: boolean;
  params: Record<string, string | string[] | number | boolean>;
};
// Saved searches return JSON booleans and numbers, while URL filters use strings.
export function savedFilters(params: Search["params"]) {
  return parseFilters(
    Object.fromEntries(Object.entries(params).map(([k, v]) => [k, Array.isArray(v) ? v : String(v)])),
  );
}
type Match = { job: ApiJob; status: string; overall_score: number; matching_skills: string[]; skill_score: number };
const collections: [string, Filters][] = [
  ["Easy Apply", { apply: "platform" }],
  ["Remote", { workplace: ["remote"] }],
  ["Contract", { job_type: ["contract"] }],
  ["Part-time", { job_type: ["part-time"] }],
  ["Entry level", { seniority: ["entry"] }],
  ["Salary listed", { has_salary: "true" }],
  ["Visa sponsorship", { visa_sponsorship: "true" }],
];

export function JobDiscovery({
  member,
  change,
  recent,
  retry,
  loading,
  error,
}: {
  member: boolean;
  change: (f: Filters) => void;
  recent: Search[];
  retry: () => void;
  loading: boolean;
  error: boolean;
}) {
  const matches = useApi<Match[]>(member ? "/matching/recommendations" : null, { limit: 30 });
  const network = useApi<ApiJob[]>(member ? "/jobs" : null, { diverse: true, in_network: "true", limit: 3 });
  const rows = (matches.data ?? []).filter((m) => m.job && m.status !== "dismissed");
  const skills = rows.filter((m) => m.matching_skills?.length).sort((a, b) => b.skill_score - a.skill_score);
  const link = (j: ApiJob, reason?: string) => (
    <button key={j.id} onClick={() => goRoute("jobdetail/" + encodeURIComponent(j.id))}>
      {j.title}
      <small>{[j.company_name, reason].filter(Boolean).join(" · ")}</small>
    </button>
  );
  return (
    <div className="job-discovery">
      <section>
        <h2>Job collections</h2>
        <div className="job-collections">
          {collections.map(([label, f]) => (
            <button key={label} onClick={() => change(f)}>
              {label}
            </button>
          ))}
        </div>
      </section>
      {member && (
        <div className="job-discovery-cards">
          <section>
            <h2>Recent job searches</h2>
            {loading ? (
              "Loading saved searches…"
            ) : error ? (
              <button onClick={retry}>Couldn’t load searches. Retry</button>
            ) : recent.length ? (
              recent.slice(0, 4).map((s) => (
                <button key={s.id} onClick={() => change(savedFilters(s.params))}>
                  {s.name}
                </button>
              ))
            ) : (
              "Save a search to find it here."
            )}
          </section>
          <section>
            <h2>Recommended for you</h2>
            {matches.loading ? (
              "Finding matches…"
            ) : matches.error ? (
              <button onClick={matches.reload}>Couldn’t load matches. Retry</button>
            ) : rows.length ? (
              rows.slice(0, 2).map((m) => link(m.job, Math.round(m.overall_score) + "% profile match"))
            ) : (
              <button onClick={() => goRoute("profile")}>No matches yet. Update your skills</button>
            )}
          </section>
          {!!skills.length && (
            <section>
              <h2>Jobs where you match most skills</h2>
              {skills.slice(0, 2).map((m) => link(m.job, m.matching_skills.slice(0, 3).join(", ")))}
            </section>
          )}
          {network.loading ? (
            <section role="status">Checking your network…</section>
          ) : network.error ? (
            <section>
              <button onClick={network.reload}>Couldn’t load network jobs. Retry</button>
            </section>
          ) : null}
          {!!network.data?.length && (
            <section>
              <h2>Hiring in your network</h2>
              {network.data.map((j) => link(j))}
            </section>
          )}
        </div>
      )}
    </div>
  );
}

export function JobOptions({ job, member }: { job: ApiJob; member: boolean }) {
  const [report, setReport] = useState(false);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [sent, setSent] = useState(false);
  return (
    <details className="job-options">
      <summary>Share{member ? " or report" : ""}</summary>
      <ShareButtons
        title={job.title}
        label="Share job"
        url={
          typeof window === "undefined"
            ? ""
            : window.location.origin + window.location.pathname + "#jobdetail/" + encodeURIComponent(job.id)
        }
      />
      {member &&
        (sent ? (
          <p role="status">Report sent for review.</p>
        ) : (
          <Btn v="gray" onClick={() => setReport(true)}>
            Report job
          </Btn>
        ))}
      <Modal title="Report job" open={report} onClose={() => setReport(false)}>
        <label>
          What’s wrong with this job?
          <textarea className={inputCls} value={reason} maxLength={5000} onChange={(e) => setReason(e.target.value)} />
        </label>
        {error && <p role="alert">{error}</p>}
        <Btn v="gray" onClick={() => setReport(false)}>
          Cancel
        </Btn>
        <Btn
          disabled={busy || reason.trim().length < 5}
          onClick={async () => {
            setBusy(true);
            try {
              await api.post("/moderation/reports", { target_type: "JOB", target_id: job.id, reason: reason.trim() });
              setSent(true);
              setReport(false);
            } catch (e) {
              setError(extractErrorMessage(e, "Couldn’t send report. Try again."));
            } finally {
              setBusy(false);
            }
          }}
        >
          Send report
        </Btn>
      </Modal>
    </details>
  );
}
