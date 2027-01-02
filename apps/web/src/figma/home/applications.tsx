import { InterviewPrepPanel } from "../InterviewPrep";
import { InterviewList } from "../Interviews";
import { MockInterviewPanel } from "../MockInterview";
import { useState } from "react";
import api, { extractErrorMessage } from "@/lib/api";
import { useApi } from "../live";
import { Ic, Lg, Btn, Tag, Modal, cx, Field, inputCls } from "../rap_kit";
import { openJob, visit, LoadError, Loading, Page } from "./shared";
import { SavedList } from "./saved";
import { FriendlyEmpty } from "../FriendlyEmpty";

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
  ACCEPTED: "Offer",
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
  Offer: ["ACCEPTED"],
  Archived: ["DECLINED", "WITHDRAWN", "REJECTED", "CANCELLED"],
};
/** The stages an application passes, in order. Ended applications show no path. */
const PATH = ["Applied", "In review", "Interview", "Offer"];
const PATH_AT: Record<string, number> = {
  EXTERNAL_APPLIED: 0,
  SUBMITTED: 0,
  APPLIED: 0,
  REVIEWING: 1,
  SHORTLISTED: 2,
  ACCEPTED: 3,
};
function Path({ status }: { status: string }) {
  const at = PATH_AT[status];
  if (at === undefined) return null;
  return (
    <ol className="rap-track-path" aria-label="Progress">
      {PATH.map((name, i) => (
        <li key={name} data-state={i < at ? "done" : i === at ? "now" : "next"} aria-current={i === at ? "step" : undefined}>
          <i aria-hidden="true">{i < at ? <Ic n="check" s={14} /> : i + 1}</i>
          <span>{name}</span>
        </li>
      ))}
    </ol>
  );
}
function nextStep(status: string, company: string): string {
  switch (status) {
    case "INVITED":
      return `${company} invited you. Answer to start.`;
    case "OPENED":
      return "You opened the employer's page. Did you apply?";
    case "EXTERNAL_APPLIED":
      return "You applied on the employer's site. They will contact you directly.";
    case "SUBMITTED":
    case "APPLIED":
      return `Sent. We'll tell you when ${company} replies.`;
    case "WITHDRAWN":
      return "You withdrew this application. Check the listing to apply again if it’s still open.";
    case "REVIEWING":
      return `${company} is reading your application.`;
    case "SHORTLISTED":
      return "You're shortlisted. Practise for the interview.";
    case "ACCEPTED":
      return `${company} wants to hire you. Reply to agree the next steps, or turn the offer down.`;
    default:
      return "";
  }
}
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
    status: a.next_interview_at && ["SUBMITTED", "APPLIED", "REVIEWING"].includes(a.application.status)
      ? "SHORTLISTED" : a.application.status,
    originalStatus: a.application.status,
    interview: a.next_interview_at as string | null,
    note: a.application.cover_note || "",
    expires: a.application.invite_expires_at as string | null,
  }));
  const external = useApi<{ id: string; title: string; company: string; status: string }[]>("/applications/external");
  for (const item of external.data ?? []) {
    if (item.status) rows.push({ ...item, originalStatus: item.status, interview: null, jobId: item.id, note: "", expires: null });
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
  const [turning, setTurning] = useState<any>(null);
  const [turnReason, setTurnReason] = useState("NOT_INTERESTED");
  const [opening, setOpening] = useState<string | null>(null);
  // Write to the hiring team: the server finds who (interviewer or organisation owner), Messages opens the chat.
  const contact = async (x: any) => {
    setErr("");
    setOpening(x.id);
    try {
      const r = await api.post<{ participant_id: string }>(`/applications/${x.id}/contact`);
      sessionStorage.setItem("rap-contact-id", r.data.participant_id);
      visit("messenger");
    } catch (e) {
      setErr(extractErrorMessage(e, "Couldn’t open the conversation. Please try again."));
    } finally {
      setOpening(null);
    }
  };
  // Open on the most urgent stage that has something in it (pending invitations first), so the next step is in front.
  const tab =
    picked ??
    ["In progress", "Offer", "Interview", "Applied", "Archived"].find((t) => rows.some((x) => TRACKER[t].includes(x.status))) ??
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
      title={tab === "Saved" ? "Saved jobs" : "Job tracker"}
      tone={tab === "Saved" ? "orange" : "violet"}
      art={tab === "Saved" ? "jobs" : "projects"}
      act={<Btn onClick={() => visit("jobs")}>Find jobs</Btn>}
    >
      <div role="tablist" aria-label="Job tracker" className="rap-myjobs-tabs">
        {["Saved", ...Object.keys(TRACKER)].map((t) => (
          <button
            key={t}
            role="tab"
            aria-selected={tab === t}
            onClick={() => setTab(t)}
            // Phones show three stages at a time: keep the chosen one in sight.
            ref={tab === t ? (el) => el?.scrollIntoView?.({ block: "nearest", inline: "nearest" }) : undefined}
          >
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
          <div key={x.id} className={cx("rap-myjobs-row", x.status === "ACCEPTED" && "rap-track-offer")}>
            <div className="rap-track-top">
              <Lg name={x.company} s={56} r={16} />
              <div className="rap-myjobs-main">
                <button className="rap-myjobs-title" onClick={() => openJob(x.jobId)}>
                  {x.title}
                </button>
                <p>{x.company}</p>
              </div>
              <span className={cx("rap-status-pill", statusTone(x.status))}>{statusLabel(x.status)}</span>
            </div>
            <Path status={x.status} />
            <p className="rap-track-next">{x.interview && x.status === "SHORTLISTED" ?
              <strong>Interview · <time dateTime={x.interview}>{new Date(x.interview).toLocaleString(undefined, {
                dateStyle: "medium", timeStyle: "short",
              })}</time></strong> : nextStep(x.status, x.company)}</p>
            <div className="rap-track-actions">
              {["REVIEWING", "SHORTLISTED", "ACCEPTED"].includes(x.status) && !!x.company && (
                <Btn
                  v={x.status === "ACCEPTED" || x.interview ? undefined : "gray"}
                  disabled={opening === x.id}
                  onClick={() => contact(x)}
                >
                  <Ic n="chat" s={16} /> {opening === x.id ? "Opening…" : `Message ${x.company}`}
                </Btn>
              )}
              {x.status === "ACCEPTED" && (
                <Btn v="outline" onClick={() => setTurning(x)}>
                  Turn down offer
                </Btn>
              )}
              {x.status === "WITHDRAWN" && <Btn onClick={() => visit("jobdetail/" + encodeURIComponent(x.jobId))}>View job</Btn>}
              {x.status === "INVITED" && expired(x) && <Tag t="gray">Invitation expired</Tag>}
              {x.status === "INVITED" && !expired(x) && (
                <>
                  <Btn onClick={() => act(() => api.patch(`/applications/${x.id}/respond`, { accept: true }))}>
                    Accept invitation
                  </Btn>
                  <Btn v="gray" onClick={() => setDeclining(x)}>
                    Decline
                  </Btn>
                  {x.expires && (
                    <span className="text-xs text-slate-500">
                      Open until {new Date(x.expires).toLocaleDateString()}
                    </span>
                  )}
                </>
              )}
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
              {["SUBMITTED", "APPLIED"].includes(x.originalStatus) && (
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
            </div>
          </div>
        ))}
        {tab !== "Saved" && !apps.loading && !(apps.error && !apps.data) && !shown.length && (
          <FriendlyEmpty
            icon="briefcase"
            title={tab === "Archived" ? "Nothing archived yet" : tab === "Interview" ? "No interviews yet" : "No applications here yet"}
            body={tab === "Archived" ? "Finished applications stay here." : "Apply to a job and follow it here."}
            action={<Btn onClick={() => visit("jobs")}>Explore jobs</Btn>}
          />
        )}
      </div>
      <Modal open={!!selected} onClose={() => setSelected(null)} title="Application details">
        {selected && (
          <>
            <h2>{selected.title}</h2>
            <p className="my-2 text-slate-500">{selected.company}</p>
            <span className={cx("rap-status-pill", statusTone(selected.status))}>{statusLabel(selected.status)}</span>
            <InterviewList applicationId={String(selected.id)} />
            <h3 className="mt-5">Your cover note</h3>
            <p className="my-3 text-slate-600">{selected.note || "No cover note attached."}</p>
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
      <Modal open={!!turning} onClose={() => setTurning(null)} title="Turn down this offer?">
        <p className="mb-4 text-slate-600">
          {turning?.company} is told you turned it down, with the reason you pick. This can’t be undone.
        </p>
        <Field label="Reason (shared with the organisation)">
          <select className={inputCls} value={turnReason} onChange={(e) => setTurnReason(e.target.value)}>
            <option value="NOT_INTERESTED">I’ve chosen another role</option>
            <option value="NOT_AVAILABLE">Not available right now</option>
            <option value="RATE_TOO_LOW">The pay doesn’t fit</option>
            <option value="NOT_A_FIT">The role isn’t a fit</option>
            <option value="OTHER">Other</option>
          </select>
        </Field>
        <div className="mt-5 flex justify-end gap-2">
          <Btn v="gray" onClick={() => setTurning(null)}>
            Keep offer
          </Btn>
          <Btn
            v="danger"
            onClick={() => {
              const t = turning;
              setTurning(null);
              act(async () => {
                await api.patch(`/applications/${t.id}/withdraw`, { reason: turnReason });
                setTab("Archived");
              });
            }}
          >
            Turn down offer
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
              act(async () => {
                await api.patch(`/applications/${w.id}/withdraw`);
                setTab("Archived");
              });
            }}
          >
            Withdraw application
          </Btn>
        </div>
      </Modal>
    </Page>
  );
}
