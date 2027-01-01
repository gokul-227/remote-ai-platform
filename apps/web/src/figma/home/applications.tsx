import { InterviewPrepPanel } from "../InterviewPrep";
import { InterviewList } from "../Interviews";
import { MockInterviewPanel } from "../MockInterview";
import { useState } from "react";
import api, { extractErrorMessage } from "@/lib/api";
import { useApi } from "../live";
import { Ic, Lg, Btn, Tag, Modal, cx, Field, inputCls } from "../rap_kit";
import { openJob, visit, LoadError, Loading, Page } from "./shared";
import { SavedList } from "./saved";

const STATUS_LABEL: Record<string, string> = {
  OPENED: "Opened application",
  EXTERNAL_APPLIED: "Applied",
  DECLINED: "Not for me",
  INVITED: "Invited",
  SUBMITTED: "Applied",
  APPLIED: "Applied",
  REVIEWING: "In review",
  SHORTLISTED: "Interviewing",
  WITHDRAWN: "Withdrawn",
  REJECTED: "Not selected",
  ACCEPTED: "Accepted",
  CANCELLED: "Cancelled",
};
const statusLabel = (s: string) => STATUS_LABEL[s] ?? s.replaceAll("_", " ").toLowerCase();
const statusTone = (s: string) =>
  ["ACCEPTED", "SHORTLISTED"].includes(s)
    ? "green"
    : s === "REJECTED"
      ? "red"
      : ["WITHDRAWN", "CANCELLED"].includes(s)
        ? "gray"
        : s === "INVITED"
          ? "amber"
          : "blue";
// One job tracker (spec gap 1): saved jobs and every application stage behind status pills.
const TRACKER: Record<string, string[]> = {
  "In progress": ["INVITED", "OPENED"],
  Applied: ["EXTERNAL_APPLIED", "SUBMITTED", "APPLIED", "REVIEWING"],
  Interview: ["SHORTLISTED"],
  Archived: ["DECLINED", "WITHDRAWN", "REJECTED", "ACCEPTED", "CANCELLED"],
};
export function Applications({ initial }: { initial?: string } = {}) {
  /* Live */ const [picked, setTab] = useState<string | null>(initial ?? null);
  const apps = useApi<any[]>("/applications/me", { limit: 100 });
  const [skip, setSkip] = useState(0);
  const savedQ = useApi<any[]>("/saved-jobs", { skip, limit: 100 });
  const rows = (apps.data ?? []).map((a: any) => ({
    id: a.application.id,
    jobId: a.job.id,
    title: a.job.title,
    company: a.job.company_name || "Company",
    status: a.application.status,
    note: a.application.cover_note || "",
    expires: a.application.invite_expires_at as string | null,
  }));
  const external = useApi<{ id: string; title: string; company: string; status: string }[]>("/applications/external");
  for (const item of external.data ?? []) {
    if (item.status) rows.push({ ...item, jobId: item.id, note: "", expires: null });
  }
  const [declining, setDeclining] = useState<any>(null);
  const [declineReason, setDeclineReason] = useState("NOT_INTERESTED");
  const [revising, setRevising] = useState<any>(null);
  const [revision, setRevision] = useState("");
  // Read the clock once per mount so rendering stays pure.
  const [now] = useState(() => Date.now());
  const expired = (x: any) => !!x.expires && new Date(x.expires).getTime() < now;
  const [selected, setSelected] = useState<any>(null);
  const [withdraw, setWithdraw] = useState<any>(null);
  const [err, setErr] = useState("");
  // Open on the most urgent stage that has something in it (pending invitations first), so the next step is in front.
  const tab =
    picked ??
    ["In progress", "Interview", "Applied"].find((t) => rows.some((x) => TRACKER[t].includes(x.status))) ??
    "Applied";
  const shown = rows.filter((x) => (TRACKER[tab] ?? []).includes(x.status));
  const count = (t: string) =>
    t === "Saved"
      ? (savedQ.total ?? savedQ.data?.length ?? "…")
      : rows.filter((x) => TRACKER[t].includes(x.status)).length;
  const act = async (fn: () => Promise<unknown>) => {
    setErr("");
    try {
      await fn();
      apps.reload();
    } catch (e) {
      setErr(extractErrorMessage(e, "That didn't work. Please try again."));
    }
  };
  return (
    <Page
      art="jobs"
      title={tab === "Saved" ? "Saved jobs" : "Job tracker"}
      sub="Saved jobs and every application, with a clear next step"
    >
      <div role="tablist" aria-label="Job tracker" className="rap-myjobs-tabs">
        {["Saved", ...Object.keys(TRACKER)].map((t) => (
          <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)}>
            {t} <span className="rap-myjobs-count">{count(t)}</span>
          </button>
        ))}
      </div>
      {tab === "Saved" && (
        <>
          <SavedList
            q={savedQ}
            onRemove={() => {
              if (skip && savedQ.data?.length === 1) setSkip(skip - 100);
              else savedQ.reload();
            }}
          />
          <div className="flex flex-wrap gap-2">
            {skip > 0 && (
              <Btn v="outline" onClick={() => setSkip(skip - 100)}>
                Previous saved jobs
              </Btn>
            )}
            {skip + 100 < (savedQ.total ?? 0) && <Btn onClick={() => setSkip(skip + 100)}>More saved jobs</Btn>}
          </div>
        </>
      )}
      {err && (
        <p role="alert" className="mt-3 text-sm text-red-600">
          {err}
        </p>
      )}
      <div className={cx("rap-myjobs-list", tab === "Saved" && "hidden")}>
        {!!external.error && <LoadError what="external applications" onRetry={external.reload} />}
        {apps.loading && <Loading text="Loading your applications…" />}
        {!apps.loading && !!apps.error && !apps.data && <LoadError what="your applications" onRetry={apps.reload} />}
        {shown.map((x) => (
          <div key={x.id} className="rap-myjobs-row">
            <div className="flex flex-wrap items-center gap-3">
              <Lg name={x.company} s={56} r={4} />
              <div className="rap-myjobs-main">
                <button className="rap-myjobs-title" onClick={() => openJob(x.jobId)}>
                  {x.title}
                </button>
                <p className="text-sm text-slate-500">{x.company}</p>
              </div>
              <span className={cx("rap-status-pill", statusTone(x.status))}>{statusLabel(x.status)}</span>
              {["OPENED", "EXTERNAL_APPLIED", "DECLINED"].includes(x.status) ?
                <Btn v="gray" onClick={() => openJob(x.jobId)}>View job</Btn> :
              <Btn v="gray" onClick={() => setSelected(x)}>
                View details
              </Btn>}
              {!["OPENED", "EXTERNAL_APPLIED", "DECLINED", "WITHDRAWN", "REJECTED", "ACCEPTED", "INVITED"].includes(x.status) && (
                <Btn v="outline" onClick={() => setWithdraw(x)}>
                  Withdraw
                </Btn>
              )}
              {["SUBMITTED", "APPLIED"].includes(x.status) && (
                <Btn
                  v="gray"
                  onClick={() => {
                    setRevision(x.note);
                    setRevising(x);
                  }}
                >
                  Edit cover note
                </Btn>
              )}
              {x.status === "INVITED" && expired(x) && <Tag t="gray">Invitation expired</Tag>}
              {x.status === "INVITED" && !expired(x) && (
                <>
                  {x.expires && (
                    <span className="text-xs text-slate-500">
                      Open until {new Date(x.expires).toLocaleDateString()}
                    </span>
                  )}
                  <Btn onClick={() => act(() => api.patch(`/applications/${x.id}/respond`, { accept: true }))}>
                    Accept invitation
                  </Btn>
                  <Btn v="gray" onClick={() => setDeclining(x)}>
                    Decline
                  </Btn>
                </>
              )}
            </div>
          </div>
        ))}
        {tab !== "Saved" && !apps.loading && !(apps.error && !apps.data) && !shown.length && (
          <div className="rap-myjobs-emptycard">
            <div className="v2-empty">
              <Ic n="briefcase" s={36} c="mx-auto text-slate-400" />
              <h2>
                {tab === "Archived"
                  ? "A record of your job search"
                  : tab === "In progress"
                    ? "Your next steps, together"
                    : "Find your next opportunity"}
              </h2>
              <p className="my-3 text-slate-500">
                {tab === "Archived"
                  ? "Withdrawn and completed applications will stay here for reference. Your active search continues in the other tabs."
                  : tab === "In progress"
                    ? "Invitations and applications under review appear here. Explore jobs and apply when you find a role that fits."
                    : "Track each application from your first introduction to the hiring decision. Start by finding a role that fits your skills."}
              </p>
              <Btn onClick={() => visit("jobs")}>Explore jobs</Btn>
            </div>
            <div className="grid gap-3 border-t border-slate-200 pt-4 sm:grid-cols-2">
              <div>
                <h3 className="font-semibold">Build your shortlist</h3>
                <p className="mt-1 text-sm text-slate-500">
                  Save interesting roles while you compare teams and requirements.
                </p>
              </div>
              <div>
                <h3 className="font-semibold">Stay ready to apply</h3>
                <p className="mt-1 text-sm text-slate-500">
                  Keep your professional profile current and tailor your introduction to each opportunity.
                </p>
              </div>
            </div>
          </div>
        )}
      </div>
      <Modal open={!!selected} onClose={() => setSelected(null)} title="Application details">
        {selected && (
          <>
            <h2>{selected.title}</h2>
            <p className="my-2 text-slate-500">{selected.company}</p>
            <span className={cx("rap-status-pill", statusTone(selected.status))}>{statusLabel(selected.status)}</span>
            <h3 className="mt-5">Your cover note</h3>
            <p className="my-3 text-slate-600">{selected.note || "No cover note attached."}</p>
            <InterviewList applicationId={String(selected.id)} />
            {selected.status !== "WITHDRAWN" && <InterviewPrepPanel applicationId={String(selected.id)} />}
            {selected.status !== "WITHDRAWN" && <MockInterviewPanel applicationId={String(selected.id)} />}
            <p className="rounded-lg bg-brand-soft p-3 text-sm">
              You will receive a notification when the company updates your application.
            </p>
            <Btn
              c="mt-5"
              onClick={() => {
                setSelected(null);
                openJob(selected.jobId);
              }}
            >
              View job
            </Btn>
          </>
        )}
      </Modal>
      <Modal open={!!declining} onClose={() => setDeclining(null)} title="Decline invitation">
        <Field label="Reason (shared with the organisation)">
          <select className={inputCls} value={declineReason} onChange={(e) => setDeclineReason(e.target.value)}>
            <option value="NOT_INTERESTED">Not interested in this role</option>
            <option value="NOT_AVAILABLE">Not available right now</option>
            <option value="RATE_TOO_LOW">The budget doesn’t fit</option>
            <option value="NOT_A_FIT">My skills aren’t a fit</option>
            <option value="OTHER">Other</option>
          </select>
        </Field>
        <p className="mt-3 text-sm text-slate-500">Declining doesn’t stop you from receiving future invitations.</p>
        <div className="mt-5 flex justify-end gap-2">
          <Btn v="gray" onClick={() => setDeclining(null)}>
            Cancel
          </Btn>
          <Btn
            onClick={() => {
              const d = declining;
              setDeclining(null);
              act(() => api.patch(`/applications/${d.id}/respond`, { accept: false, decline_reason: declineReason }));
            }}
          >
            Decline
          </Btn>
        </div>
      </Modal>
      <Modal open={!!revising} onClose={() => setRevising(null)} title="Edit your cover note">
        <Field label="Cover note">
          <textarea
            className={`${inputCls} h-40 py-2`}
            value={revision}
            maxLength={5000}
            onChange={(e) => setRevision(e.target.value)}
          />
        </Field>
        <p className="mt-2 text-sm text-slate-500">You can edit until the organisation starts reviewing it.</p>
        <div className="mt-5 flex justify-end gap-2">
          <Btn v="gray" onClick={() => setRevising(null)}>
            Cancel
          </Btn>
          <Btn
            onClick={() => {
              const r = revising;
              setRevising(null);
              act(() => api.patch(`/applications/${r.id}/proposal`, { cover_note: revision }));
            }}
          >
            Save cover note
          </Btn>
        </div>
      </Modal>
      <Modal open={!!withdraw} onClose={() => setWithdraw(null)} title="Withdraw application?">
        <p className="mb-5 text-slate-600">
          This removes your application from the active pipeline. You can review it in Archived.
        </p>
        <div className="flex justify-end gap-2">
          <Btn v="gray" onClick={() => setWithdraw(null)}>
            Keep application
          </Btn>
          <Btn
            v="danger"
            onClick={() => {
              const w = withdraw;
              setWithdraw(null);
              act(() => api.patch(`/applications/${w.id}/withdraw`));
            }}
          >
            Withdraw application
          </Btn>
        </div>
      </Modal>
    </Page>
  );
}
