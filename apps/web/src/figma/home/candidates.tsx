import { OrgSwitcher } from "../OrgSwitcher";
import { CompareCandidates, MAX_COMPARE } from "../CompareCandidates";
import { AddToPool } from "../TalentPools";
import { OfferTask } from "../OfferTask";
import { ScheduleInterview } from "../Interviews";
import { TeamAssessment } from "../Scorecards";
import { ShortlistSummary } from "../ShortlistSummary";
import { JobEmailsToggle } from "../HiringEmails";
import { UseFormOnJob } from "../ApplicationForms";
import { PipelineStages } from "../PipelineStages";
import { StageHistory, type Pipeline } from "../StageHistory";
import { JobMatch } from "../JobMatch";
import { useEffect, useRef, useState, type ReactNode } from "react";
import api, { extractErrorMessage } from "@/lib/api";
import { useApi, displayName, safeHref } from "../live";
import { downloadCsv } from "@/lib/csv";
import { Ic, Av, Btn, Modal, Tag, inputCls } from "../rap_kit";
import { visit, Empty, LoadError, Loading, Page } from "./shared";
import { sure } from "../sure";

const STAGES = ["Applied", "In review", "Shortlisted", "Invited", "Accepted", "Cancelled"];
/** All jobs together: the steps every job shares, in the order people move through them. */
const SHARED = [
  { key: "3", label: "Invited" },
  { key: "0", label: "New" },
  { key: "1", label: "In review" },
  { key: "2", label: "Interview" },
  { key: "4", label: "Hired" },
];
const NEXT_LABEL: Record<string, string> = {
  SUBMITTED: "Start review",
  APPLIED: "Start review",
  REVIEWING: "Shortlist",
  SHORTLISTED: "Hire",
};
const jobFromHash = () =>
  typeof window === "undefined" ? "" : (new URLSearchParams(window.location.hash.split("?")[1] ?? "").get("job") ?? "");
/** A section that loads what it holds only once it is opened. */
function Fold({ label, children }: { label: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="rap-hire-fold">
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)}>
        {label} <Ic n="down" s={18} />
      </button>
      {open && children}
    </div>
  );
}
export function Candidates() {
  const [q, setQ] = useState("");
  const [min, setMin] = useState(0);
  // Live: real applications for this company's jobs; pipeline moves are real status changes.
  const appsQ = useApi<any[]>("/applications/company", { limit: 100 });
  // One job at a time shows that job's own stages; "All jobs" shows the steps they share.
  const [jobId, setJobId] = useState(jobFromHash);
  const jobQ = useApi<any[]>(jobId ? "/applications/company" : null, { limit: 100, job_id: jobId });
  const pipe = useApi<Pipeline>(jobId ? `/applications/jobs/${encodeURIComponent(jobId)}/pipeline` : null);
  useEffect(() => {
    const follow = () => window.location.hash.startsWith("#candidates") && setJobId(jobFromHash());
    window.addEventListener("hashchange", follow);
    return () => window.removeEventListener("hashchange", follow);
  }, []);
  const [setup, setSetup] = useState(false);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [booking, setBooking] = useState(false);
  const [err, setErr] = useState("");
  const [done, setDone] = useState("");
  const stageOf = (st: string) =>
    st === "REVIEWING"
      ? 1
      : st === "SHORTLISTED"
        ? 2
        : st === "ACCEPTED"
          ? 4
          : st === "INVITED"
            ? 3
            : st === "CANCELLED"
              ? 5
              : 0;
  const NEXT: Record<string, string> = {
    SUBMITTED: "REVIEWING",
    APPLIED: "REVIEWING",
    REVIEWING: "SHORTLISTED",
    SHORTLISTED: "ACCEPTED",
  };
  // One job asks for that job alone, so a busy organisation still sees everyone who applied to it.
  const rows = [
    ...new Map([...(appsQ.data ?? []), ...(jobQ.data ?? [])].map((a: any) => [a.application.id, a])).values(),
  ];
  const list = rows
    .filter((a: any) => a.application.status !== "WITHDRAWN")
    .map((a: any) => ({
      id: a.application.id,
      application: a.application,
      questions: a.job.screening_questions ?? [],
      userId: a.candidate.id,
      status: a.application.status,
      job: a.job.title,
      jobId: a.job.id == null ? "" : String(a.job.id),
      n: displayName(a.candidate),
      r: a.candidate.headline || a.candidate.primary_role || "Professional",
      sc: a.match ? Math.round(a.match.overall_score) : null,
      m: a.match,
      sk: a.candidate.skills || [],
      st: stageOf(a.application.status),
      ex: a.candidate.years_of_experience != null ? `${a.candidate.years_of_experience} yrs` : "—",
      loc: a.candidate.location || "—",
      rate: a.candidate.hourly_rate != null ? `USD ${a.candidate.hourly_rate}/hr` : "—",
      why: a.match?.reasoning || "Match details appear once the candidate's match for this role has been calculated.",
    }))
    .sort((a, b) => (b.sc ?? -1) - (a.sc ?? -1));
  const DONE: Record<string, string> = {
    REVIEWING: "Moved to review. You can now shortlist or reject.",
    SHORTLISTED: "Shortlisted.",
    ACCEPTED: "Accepted. Send an offer from Contracts when you are ready.",
    REJECTED: "Rejected. The application has left your list.",
  };
  const run = async (call: () => Promise<unknown>, said: string) => {
    setErr("");
    setDone("");
    setBusy(true);
    try {
      await call();
      setDone(said);
      setNote("");
      appsQ.reload();
      if (jobId) {
        jobQ.reload();
        pipe.reload();
      }
    } catch (e) {
      setErr(extractErrorMessage(e, "That move isn't allowed for this application."));
    }
    setBusy(false);
  };
  // Hiring and rejecting are final and tell the person, so both ask first.
  const certain = async (stage: string, name: string) =>
    !["hired", "rejected"].includes(stage) ||
    (stage === "hired"
      ? sure(`Hire ${name}?`, "Hire", "They will be told, and this can't be undone.", true)
      : sure(`Reject ${name}'s application?`, "Reject", "They will be told, and this can't be undone."));
  const setStatus = async (id: string, status: string, name: string) => {
    if (status === "ACCEPTED" && !(await certain("hired", name))) return;
    await run(() => api.patch(`/applications/${id}/status`, { status }), DONE[status] ?? "Updated.");
  };
  const setStage = async (id: string, stage: string, name: string) => {
    if (!(await certain(stage, name))) return;
    await run(
      () => api.patch(`/applications/${encodeURIComponent(id)}/stage`, { stage, note: note.trim() || null }),
      `${name} moved to ${pipe.data?.stages.find((t) => t.key === stage)?.label ?? stage}.`,
    );
  };
  const withdrawInvitation = async (id: string, name: string) => {
    if (await sure(`Withdraw the invitation to ${name}?`, "Withdraw"))
      void run(() => api.post(`/applications/${encodeURIComponent(id)}/cancel-invitation`), "Invitation withdrawn.");
  };
  const message = async (userId: string) => {
    try {
      await api.post("/conversations", { participant_id: userId });
    } catch {}
    visit("messenger");
  };
  const exportCsv = () =>
    downloadCsv("candidates", [
      ["Name", "Role", "Job", "Status", "Match", "Skills", "Location"],
      ...shown.map((c: any) => [c.n, c.r, c.job, c.status, c.sc ?? "", c.sk.join("; "), c.loc]),
    ]);
  const [sel, setSel] = useState<string | null>();
  const opener = useRef<HTMLElement | null>(null);
  const choose = (id: string, within = false) => {
    if (!within) opener.current = document.activeElement as HTMLElement | null;
    setErr("");
    setDone("");
    setNote("");
    setBooking(false);
    setSel(id);
  };
  const close = () => {
    setSel(null);
    opener.current?.focus?.();
  };
  const [saved, setSaved] = useState<string[]>([]);
  const toggleSaved = (id: string) => setSaved((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));
  const [savedOnly, setSavedOnly] = useState(false);
  const [compare, setCompare] = useState<string[]>([]);
  const [comparing, setComparing] = useState(false);
  const toggleCompare = (id: string) =>
    setCompare((ids) =>
      ids.includes(id) ? ids.filter((x) => x !== id) : ids.length < MAX_COMPARE ? [...ids, id] : ids,
    );
  const shown = list.filter(
    (c: any) =>
      (jobId ? c.jobId === jobId : c.status !== "REJECTED") &&
      (c.sc ?? 0) >= min &&
      (!savedOnly || saved.includes(c.id)) &&
      (c.n + c.r + c.sk.join(" ")).toLowerCase().includes(q.toLowerCase()),
  );
  const cur = shown.find((c) => c.id === sel) ?? null;
  const stages = jobId && pipe.data?.job_id === jobId ? pipe.data.stages : null;
  const pool = list.filter((c) => (jobId ? c.jobId === jobId : c.status !== "REJECTED"));
  const waiting = !!jobId && !stages && !pipe.error;
  const live = list.filter((c) => c.status !== "REJECTED");
  const stageKey = (c: (typeof list)[number]) =>
    stages ? (pipe.data!.cards.find((x) => x.application_id === c.id)?.stage ?? "applied") : String(c.st);
  const columns = (stages ?? SHARED)
    .map((col) => ({ ...col, people: shown.filter((c) => stageKey(c) === col.key) }))
    .filter((col) => stages || col.key !== "3" || col.people.length);
  const order = columns.flatMap((c) => c.people);
  const other: string[] = (cur?.sk ?? []).filter(
    (k: string) => !(cur?.m?.matching_skills ?? []).some((x: string) => x.toLowerCase() === k.toLowerCase()),
  );
  // The one next step for the open person: the stage after theirs on this job's path.
  const path = (stages ?? []).filter((t) => t.key !== "rejected");
  const nextStage = cur && stages ? path[path.findIndex((t) => t.key === stageKey(cur)) + 1] : undefined;
  const offerTime = !!cur && (cur.status === "ACCEPTED" || (!!stages && stageKey(cur) === "offer"));
  const after = cur && order[(order.findIndex((c) => c.id === cur.id) + 1) % order.length];
  const jobs = [...new Map(list.filter((c) => c.jobId).map((c) => [c.jobId, c.job])).entries()];
  // A job nobody applied to yet still shows which job this is.
  const posts = useApi<{ id: string; title: string }[]>(
    jobId && !appsQ.loading && !jobs.some(([id]) => id === jobId) ? "/jobs/company" : null,
    { limit: 100 },
  );
  const post = Array.isArray(posts.data) ? posts.data.find((x) => String(x.id) === jobId) : undefined;
  if (post) jobs.unshift([jobId, post.title]);
  const pickJob = (id: string) => {
    setJobId(id);
    setSel(null);
    setSetup(false);
    setErr("");
    setDone("");
    window.history.replaceState(null, "", `#candidates${id ? `?job=${encodeURIComponent(id)}` : ""}`);
  };
  const closed = stages ? (pipe.data?.closed ?? []) : [];
  const attachment = async (id: string, file: string) => {
    setErr("");
    try {
      const { data } = await api.get(
        "/applications/" + encodeURIComponent(id) + "/attachments/" + encodeURIComponent(file),
      );
      const url = safeHref(data.url);
      if (!url) throw new Error();
      window.location.assign(url);
    } catch (e) {
      setErr(extractErrorMessage(e, "We couldn’t open this attachment."));
    }
  };
  return (
    <Page
      title="Applicants"
      tone="violet"
      art="people"
      w="max-w-none"
      act={
        <>
          {list.length > 0 && (
            <Btn v="outline" icon="download" onClick={exportCsv}>
              Export
            </Btn>
          )}
          <Btn v="primary" icon="users" onClick={() => visit("engineers")}>
            Invite candidates
          </Btn>
        </>
      }
    >
      <OrgSwitcher />
      {appsQ.data && (
        <>
          {appsQ.data.length === 100 && (
            <p className="mb-2 text-sm">Showing results from the latest 100 applications and invitations.</p>
          )}
          {(jobs.length > 1 || !!jobId) && (
            <div className="rap-hire-jobs" role="group" aria-label="Job">
              <button type="button" aria-pressed={!jobId} onClick={() => pickJob("")}>
                All jobs <span>{live.length}</span>
              </button>
              {jobs.map(([id, title]) => (
                <button key={id} type="button" aria-pressed={jobId === id} onClick={() => pickJob(id)}>
                  {title} <span>{live.filter((c) => c.jobId === id).length}</span>
                </button>
              ))}
            </div>
          )}
          <div className="rap-hire-tools">
            <div className="rap-search-field">
              <Ic n="search" s={18} />
              <input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Search name, role or skill"
                aria-label="Search candidates"
              />
            </div>
            {[
              ["All", 0],
              ["70+", 70],
              ["90+", 90],
            ].map((x: any) => (
              <button key={x[0]} type="button" aria-pressed={min === x[1]} onClick={() => setMin(x[1])}>
                Match {x[0]}
              </button>
            ))}
            <button type="button" aria-pressed={savedOnly} onClick={() => setSavedOnly(!savedOnly)}>
              <Ic n="bookmark" s={16} />
              {saved.length > 0 ? `Saved (${saved.length})` : "Saved"}
            </button>
            {!!jobId && !!stages && (
              <button type="button" aria-expanded={setup} onClick={() => setSetup(!setup)}>
                <Ic n="settings" s={16} /> Stages and emails
              </button>
            )}
            <span aria-live="polite">
              {shown.length} {shown.length === 1 ? "candidate" : "candidates"}
            </span>
          </div>
          {setup && !!stages && (
            <div className="rap-hire-setup">
              <PipelineStages jobId={jobId} stages={stages} onSaved={pipe.reload} />
              <JobEmailsToggle jobId={jobId} />
              <UseFormOnJob jobId={jobId} hasApplications={pipe.data!.cards.length + closed.length > 0} />
            </div>
          )}
          {!!stages && pipe.data!.cards.length >= 2 && <ShortlistSummary jobId={jobId} />}
          {!!jobId && !!pipe.error && <LoadError what="this job's stages" onRetry={pipe.reload} error={pipe.error} />}
        </>
      )}
      {err && !cur && (
        <p role="alert" className="mt-3 text-sm text-red-600">
          {err}
        </p>
      )}
      {done && !cur && (
        <p role="status" className="rap-hire-done">
          <Ic n="check" s={16} /> {done}
        </p>
      )}
      {(appsQ.loading || waiting) && <Loading text="Loading candidates…" />}
      {!appsQ.loading && !!appsQ.error && (
        <LoadError what="your applicants" onRetry={appsQ.reload} error={appsQ.error} />
      )}
      {!appsQ.loading && !appsQ.error && !waiting && !pool.length && (
        <div className="mt-4">
          <Empty
            icon="users"
            text="No applicants yet"
            body={
              jobId
                ? "Invite professionals to this job, or share its link."
                : "People who apply to your jobs appear here."
            }
            action="Find professionals"
            to="engineers"
          />
        </div>
      )}
      {!!pool.length && !waiting && !shown.length && (
        <div className="mt-4">
          <Empty
            text="No matching applicants"
            body="Try another search or clear the filters."
            action="Clear filters"
            onAction={() => {
              setQ("");
              setMin(0);
              setSavedOnly(false);
              setSel(undefined);
            }}
          />
        </div>
      )}
      {compare.length > 0 && (
        <p className="rap-emp-compare" role="status">
          <Ic n="layers" s={20} />
          <span>
            {compare.length < 2 ? "Pick one more person to compare" : `${compare.length} of ${MAX_COMPARE} picked`}
          </span>
          <button type="button" disabled={compare.length < 2} onClick={() => setComparing(true)}>
            Compare side by side
          </button>
          <button
            type="button"
            onClick={() => {
              setCompare([]);
              setComparing(false);
            }}
          >
            Clear
          </button>
        </p>
      )}
      {comparing && compare.length >= 2 && <CompareCandidates ids={compare} onClose={() => setComparing(false)} />}
      {!!shown.length && !waiting && (
        <div className="rap-hire-board" role="region" aria-label="Candidate pipeline" tabIndex={0}>
          {columns.map((col) => (
            <div
              key={col.key}
              className="rap-hire-col"
              role="group"
              aria-label={`${col.label} stage`}
              data-stage={col.key}
              data-empty={!col.people.length}
            >
              <h2>
                {col.label} <span>{col.people.length}</span>
              </h2>
              {col.people.map((c, index) => (
                <div key={c.id} className="rap-hire-card" data-current={cur?.id === c.id}>
                  <button
                    className="rap-hire-open"
                    aria-label={[c.n, c.job, col.label, c.sc != null ? c.sc + "%" : ""].filter(Boolean).join(", ")}
                    onClick={() => choose(c.id)}
                    onKeyDown={(e) => {
                      if (!["ArrowUp", "ArrowDown"].includes(e.key)) return;
                      e.preventDefault();
                      e.currentTarget
                        .closest(".rap-hire-col")
                        ?.querySelectorAll<HTMLButtonElement>(".rap-hire-open")
                        [index + (e.key === "ArrowUp" ? -1 : 1)]?.focus();
                    }}
                  >
                    <Av name={c.n} s={44} />
                    <span className="rap-hire-who">
                      <strong>{c.n}</strong>
                      <span>{c.r}</span>
                      {!jobId && <span>{c.job}</span>}
                      {c.sc != null && <b data-good={c.sc >= 70}>{c.sc}% match</b>}
                    </span>
                  </button>
                  <div className="rap-hire-quick">
                    {!stages && NEXT[c.status] && (
                      <button type="button" disabled={busy} onClick={() => void setStatus(c.id, NEXT[c.status], c.n)}>
                        {NEXT_LABEL[c.status]} <span className="sr-only">{c.n}</span>
                      </button>
                    )}
                    {stages && !["hired", "rejected"].includes(col.key) && c.status !== "INVITED" && (
                      <select
                        aria-label={`Move ${c.n} to`}
                        value=""
                        disabled={busy}
                        onChange={(e) => e.target.value && void setStage(c.id, e.target.value, c.n)}
                      >
                        <option value="">Move to…</option>
                        {stages
                          .filter((t) => t.key !== col.key)
                          .map((t) => (
                            <option key={t.key} value={t.key}>
                              {t.label}
                            </option>
                          ))}
                      </select>
                    )}
                    <button
                      type="button"
                      aria-label={"Compare " + c.n}
                      aria-pressed={compare.includes(c.id)}
                      disabled={!compare.includes(c.id) && compare.length >= MAX_COMPARE}
                      title="Compare"
                      onClick={() => toggleCompare(c.id)}
                    >
                      <Ic n="layers" s={18} />
                    </button>
                    <button
                      type="button"
                      aria-label={"Save " + c.n}
                      title="Save"
                      aria-pressed={saved.includes(c.id)}
                      onClick={() => toggleSaved(c.id)}
                    >
                      <Ic n="bookmark" s={18} c={saved.includes(c.id) ? "fill-current" : ""} />
                    </button>
                  </div>
                </div>
              ))}
              {!col.people.length && <p className="rap-hire-none">Nobody here</p>}
            </div>
          ))}
        </div>
      )}
      {!!closed.length && (
        <p className="mt-3 text-sm text-slate-600">
          Withdrawn or cancelled: {closed.map((c) => displayName(c.full_name ?? "")).join(", ")}
        </p>
      )}
      {cur && (
        <Modal open onClose={close} title={cur.n} w="rap-hire-panel">
          <div className="rap-hire-head">
            <Av name={cur.n} s={72} />
            <div>
              <p className="rap-hire-role">{cur.r}</p>
              <p>{[cur.loc, cur.ex, cur.rate].filter((x) => x && x !== "—").join(" · ")}</p>
              <p>
                {cur.job} · <b>{columns.find((c) => c.key === stageKey(cur))?.label ?? STAGES[cur.st]}</b>
              </p>
            </div>
          </div>
          {after && after.id !== cur.id && (
            <button type="button" className="rap-hire-next" onClick={() => choose(after.id, true)}>
              Next: {after.n} <Ic n="right" s={16} />
            </button>
          )}
          <div className="rap-hire-act">
            {cur.status === "INVITED" ? (
              <Btn v="gray" disabled={busy} onClick={() => withdrawInvitation(cur.id, cur.n)}>
                Withdraw invitation
              </Btn>
            ) : stages ? (
              ["SUBMITTED", "APPLIED", "REVIEWING", "SHORTLISTED"].includes(cur.status) && (
                <>
                {nextStage && (
                  <Btn
                    v={offerTime ? "outline" : "primary"}
                    c="rap-hire-nextstep"
                    icon={nextStage.key === "hired" ? "check" : "right"}
                    disabled={busy}
                    onClick={() => void setStage(cur.id, nextStage.key, cur.n)}
                  >
                    {nextStage.key === "hired" ? "Hire" : `Move to ${nextStage.label}`}
                  </Btn>
                )}
                <select
                  className="rap-hire-move"
                  aria-label={`Move ${cur.n} to`}
                  value=""
                  disabled={busy}
                  onChange={(e) => e.target.value && void setStage(cur.id, e.target.value, cur.n)}
                >
                  <option value="">Another step…</option>
                  {stages
                    .filter((t) => t.key !== stageKey(cur) && t.key !== "rejected" && t.key !== nextStage?.key)
                    .map((t) => (
                      <option key={t.key} value={t.key}>
                        {t.label}
                      </option>
                    ))}
                </select>
                </>
              )
            ) : (
              NEXT[cur.status] && (
                <Btn
                  v={cur.status === "SHORTLISTED" ? "outline" : "primary"}
                  disabled={busy}
                  onClick={() => void setStatus(cur.id, NEXT[cur.status], cur.n)}
                >
                  {NEXT_LABEL[cur.status]}
                </Btn>
              )
            )}
            {offerTime && (
              <Btn v="primary" icon="send" c="rap-hire-offer" onClick={() => visit(`contracts?hire=${encodeURIComponent(cur.userId)}`)}>
                Send offer
              </Btn>
            )}
            {["REVIEWING", "SHORTLISTED"].includes(cur.status) && (
              <Btn
                v={cur.status === "SHORTLISTED" && !stages ? "primary" : "outline"}
                c="rap-hire-book"
                icon="calendar"
                aria-expanded={booking}
                onClick={() => setBooking(!booking)}
              >
                Schedule interview
              </Btn>
            )}
            <Btn v="gray" icon="chat" onClick={() => message(cur.userId)}>
              Message
            </Btn>
            {["SUBMITTED", "APPLIED", "REVIEWING", "SHORTLISTED"].includes(cur.status) && (
              <Btn
                v="gray"
                c="rap-hire-reject"
                disabled={busy}
                onClick={async () => {
                  if (!(await certain("rejected", cur.n))) return;
                  void run(
                    () =>
                      api.patch(`/applications/${encodeURIComponent(cur.id)}/stage`, {
                        stage: "rejected",
                        note: note.trim() || null,
                      }),
                    DONE.REJECTED,
                  ).then(close);
                }}
              >
                Reject
              </Btn>
            )}
          </div>
          {err && (
            <p role="alert" className="mt-2 text-sm text-red-600">
              {err}
            </p>
          )}
          {done && (
            <p role="status" className="rap-hire-done">
              <Ic n="check" s={16} /> {done}
            </p>
          )}
          {booking && (
            <ScheduleInterview
              applicationId={cur.id}
              name={cur.n}
              onDone={(m) => {
                setBooking(false);
                appsQ.reload();
                if (jobId) {
                  jobQ.reload();
                  pipe.reload();
                }
                setDone(
                  `Invitation sent for ${new Date(m.starts_at).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}`,
                );
              }}
            />
          )}
          <section>
            <h4>In their words</h4>
            <p className="whitespace-pre-wrap">{cur.application.cover_note || "No cover note."}</p>
            {!!cur.application.attachment_ids?.length && (
              <div className="rap-hire-files">
                {cur.application.attachment_ids.map((file: string, i: number) => (
                  <Btn key={file} v="soft" icon="file" onClick={() => attachment(cur.id, file)}>
                    Attachment {i + 1}
                  </Btn>
                ))}
              </div>
            )}
            {cur.application.answers?.map((a: { question_id: string; answer: string }, i: number) => {
              const asked = cur.questions.find((q: { id: string }) => q.id === a.question_id);
              return (
                <div key={a.question_id} className="rap-hire-qa">
                  <strong>{asked?.question || "Question " + (i + 1)}</strong>
                  <p className="whitespace-pre-wrap">
                    {asked?.type === "file" ? "A file, in the attachments above" : a.answer}
                  </p>
                </div>
              );
            })}
          </section>
          <section>
            <h4>Match</h4>
            {cur.m ? <JobMatch m={cur.m} missingLabel="Not on their profile" /> : <p>Not calculated yet.</p>}
            {cur.m?.reasoning && (
              <details>
                <summary>Why this match</summary>
                <p>{cur.why}</p>
              </details>
            )}
            {!!other.length && (
              <div className="mt-4 flex flex-wrap items-center gap-1">
                <span className="mr-1 text-sm">{cur.m ? "Also" : "Skills"}</span>
                {other.map((k: string) => (
                  <Tag key={k} v="gray">
                    {k}
                  </Tag>
                ))}
              </div>
            )}
          </section>
          <section>
            <h4>Your team</h4>
            {["SUBMITTED", "APPLIED", "REVIEWING", "SHORTLISTED"].includes(cur.status) && (
              <input
                className={inputCls}
                placeholder="Note for the next move (optional)"
                aria-label={`Note for ${cur.n}`}
                value={note}
                maxLength={2000}
                onChange={(e) => setNote(e.target.value)}
              />
            )}
            <Fold key={`team-${cur.id}`} label="Scorecards and notes">
              <TeamAssessment applicationId={cur.id} />
            </Fold>
            <Fold key={`past-${cur.id}-${stageKey(cur)}`} label="History">
              <StageHistory id={cur.id} labels={Object.fromEntries((stages ?? []).map((t) => [t.key, t.label]))} />
            </Fold>
            <Fold key={`pool-${cur.userId}`} label="Save to a talent pool">
              <AddToPool userId={cur.userId} name={cur.n} />
            </Fold>
            <OfferTask key={`offer-${cur.userId}`} userId={cur.userId} name={cur.n} />
          </section>
        </Modal>
      )}
    </Page>
  );
}

// RAP-F-046: a posting held by the scam check, or taken down after review; only staff can publish it.
