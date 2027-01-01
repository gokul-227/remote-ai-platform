import { useState } from "react";
import { ScreeningField } from "./ScreeningField";
import api, { extractErrorMessage } from "@/lib/api";
import { useApi, goRoute, type ApiJob } from "./live";
import { Btn, Card, Modal, Field, inputCls } from "./rap_kit";
import { ErrorState, LoadingState } from "./rap_workkit";

type Submission = {
  job: ApiJob;
  application: { id: string; status: string; cover_note?: string; invite_expires_at?: string };
};
export const buckets = ["Invitations", "Active proposals", "Submitted proposals", "Archived"];
export function bucket(row: Submission) {
  const { status, invite_expires_at } = row.application;
  if (!["contract", "freelance"].includes(row.job.job_type?.toLowerCase() ?? "")) return "";
  if (status === "INVITED")
    return invite_expires_at && Date.parse(invite_expires_at) <= Date.now() ? "Archived" : "Invitations";
  if (["SUBMITTED", "APPLIED"].includes(status)) return "Submitted proposals";
  return ["REVIEWING", "SHORTLISTED", "ACCEPTED"].includes(status) ? "Active proposals" : "Archived";
}
export function ProposalList({ tab }: { tab?: string }) {
  const [page, setPage] = useState(0);
  const q = useApi<Submission[]>("/applications/me", { limit: 100, skip: page * 100 });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const rows = (q.data ?? []).filter((r) => bucket(r));
  if (q.loading) return <LoadingState label="Loading proposals…" />;
  if (q.error) return <ErrorState title="Couldn’t load proposals" onRetry={q.reload} />;
  if (!tab)
    return (
      <Card>
        <h2>Proposals</h2>
        {buckets.map((b) => (
          <p key={b}>
            {b} · {rows.filter((r) => bucket(r) === b).length}
          </p>
        ))}
        {q.data?.length === 100 && <small>Based on your latest 100 applications</small>}
        <Btn v="gray" onClick={() => goRoute("taskmarket")}>
          View proposals
        </Btn>
      </Card>
    );
  const list = rows.filter((r) => bucket(r) === tab);
  async function respond(id: string, accept: boolean) {
    setBusy(true);
    setError("");
    try {
      await api.patch("/applications/" + id + "/respond", { accept });
      q.reload();
    } catch (e) {
      setError(extractErrorMessage(e, "Couldn’t respond to the invitation."));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="space-y-3">
      {error && <p role="alert">{error}</p>}
      {(page > 0 || q.data?.length === 100) && (
        <div className="flex flex-wrap gap-2">
          <Btn v="gray" disabled={!page} onClick={() => setPage(page - 1)}>
            Newer applications
          </Btn>
          <Btn v="gray" disabled={q.data?.length !== 100} onClick={() => setPage(page + 1)}>
            Older applications
          </Btn>
        </div>
      )}
      {!list.length && (
        <Card>
          <h2>
            No {tab.toLowerCase()} {page || q.data?.length === 100 ? "on this page" : "yet"}
          </h2>
          <Btn onClick={() => goRoute("work")}>Find projects</Btn>
        </Card>
      )}
      {list.map(({ job, application: a }) => (
        <Card key={a.id}>
          <h2>
            <a href={"#jobdetail/" + encodeURIComponent(job.id)}>{job.title}</a>
          </h2>
          <p>
            {[
              job.company_name,
              bucket({ job, application: a }) === "Archived" && a.status === "INVITED"
                ? "Expired"
                : a.status.toLowerCase(),
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
          {a.cover_note && (
            <details>
              <summary>View proposal</summary>
              <p className="whitespace-pre-wrap">{a.cover_note}</p>
            </details>
          )}
          {tab === "Invitations" && (
            <div className="flex gap-2">
              <Btn disabled={busy} onClick={() => respond(a.id, true)}>
                Accept invitation
              </Btn>
              <Btn v="gray" disabled={busy} onClick={() => respond(a.id, false)}>
                Decline
              </Btn>
            </div>
          )}
        </Card>
      ))}
    </div>
  );
}

export function ProposalForm({
  job,
  rate,
  credits,
  close,
  sent,
}: {
  job: ApiJob;
  rate: number;
  credits?: number;
  close: () => void;
  sent: () => void;
}) {
  const [bid, setBid] = useState(rate);
  const [fixed, setFixed] = useState(job.salary_period === "project");
  const [duration, setDuration] = useState("");
  const [cover, setCover] = useState("");
  const [ids, setIds] = useState<string[]>([]);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [drafting, setDrafting] = useState(false);
  const [draftNote, setDraftNote] = useState<{ basis: string; check: string[] } | null>(null);
  // RAP-F-038: one AI call drafts the letter; the terms are a rule-based suggestion. Both stay editable.
  async function draft() {
    if (cover.trim() && !window.confirm("Replace your cover letter with an AI draft?")) return;
    setDrafting(true);
    setError("");
    try {
      const res = await api.post<{
        text: string;
        check: string[];
        terms: { kind: "hourly" | "fixed"; amount: number | null; basis: string };
      }>(`/applications/jobs/${encodeURIComponent(String(job.id))}/proposal-draft`);
      setCover(res.data.text.slice(0, 1900));
      setFixed(res.data.terms.kind === "fixed");
      if (res.data.terms.amount != null) setBid(res.data.terms.amount);
      setDraftNote({ basis: res.data.terms.basis, check: res.data.check });
    } catch (e) {
      setError(extractErrorMessage(e, "We couldn't draft your proposal."));
    } finally {
      setDrafting(false);
    }
  }
  const files = useApi<{ id: string; kind: string; name: string }[]>("/files", {
    view: "mine",
    sort: "updated",
    limit: 50,
  });
  const available = files.data?.filter((f) => f.kind === "file") ?? [];
  const questions = job.screening_questions ?? [];
  async function send() {
    setBusy(true);
    setError("");
    try {
      await api.post("/applications/jobs/" + job.id, {
        cover_note:
          [
            bid ? (fixed ? "Fixed price" : "Proposed rate") + ": $" + bid + (fixed ? "" : "/hr") : "",
            duration.trim() && "Duration: " + duration.trim(),
            cover.trim(),
          ]
            .filter(Boolean)
            .join("\n\n") || undefined,
        attachment_ids: ids,
        answers: Object.entries(answers)
          .filter(([, v]) => v.trim())
          .map(([question_id, answer]) => ({ question_id, answer: answer.trim() })),
      });
      sent();
    } catch (e) {
      setError(extractErrorMessage(e, "We couldn't send your proposal."));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal open onClose={close} title="Submit a proposal" w="max-w-2xl">
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          void send();
        }}
      >
        <h2>{job.title}</h2>
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <Btn type="button" sm v="outline" disabled={drafting} onClick={() => void draft()}>
            {drafting ? "Drafting…" : "Draft with AI"}
          </Btn>
          <span className="text-slate-500">Uses one AI call. Fills the form; edit anything before you send.</span>
        </div>
        {draftNote && (
          <div role="status" className="text-sm">
            <p>Suggested terms: {draftNote.basis}</p>
            {!!draftNote.check.length && (
              <p className="text-amber-800">Check before sending: the draft {draftNote.check.join("; ")}.</p>
            )}
          </div>
        )}
        <Field label="Terms">
          <select
            className={inputCls}
            value={fixed ? "fixed" : "hour"}
            onChange={(e) => {
              setFixed(e.target.value === "fixed");
              setBid(0);
            }}
          >
            <option value="hour">Hourly</option>
            <option value="fixed">Fixed-price</option>
          </select>
        </Field>
        <label>
          {fixed ? "Fixed price" : "Hourly rate"} (USD)
          <input
            className={inputCls}
            type="number"
            step=".01"
            min="0.01"
            value={bid || ""}
            onChange={(e) => setBid(Number(e.target.value))}
          />
        </label>
        <p>
          Service fee $0.00{" "}
          {bid > 0 && (
            <>
              · Your rate ${bid.toFixed(2)}
              {fixed ? "" : "/hr"}
            </>
          )}
        </p>
        <p>Payments are arranged with the client directly; the platform takes no fee.</p>
        <label>
          Estimated duration
          <input className={inputCls} maxLength={100} value={duration} onChange={(e) => setDuration(e.target.value)} />
        </label>
        <label>
          Cover letter
          <textarea
            className={inputCls + " h-auto"}
            rows={5}
            maxLength={1900}
            value={cover}
            onChange={(e) => setCover(e.target.value)}
          />
        </label>
        {questions.map((q) => (
          <label key={q.id}>
            {q.question}
            <ScreeningField
              q={q}
              className={inputCls}
              value={answers[q.id] ?? ""}
              onChange={(v) => setAnswers({ ...answers, [q.id]: v })}
              files={available}
            />
          </label>
        ))}
        <fieldset>
          <legend>Attachments · up to 3 files</legend>
          {files.loading ? (
            "Loading files…"
          ) : files.error ? (
            <button type="button" onClick={files.reload}>
              Couldn’t load files. Retry
            </button>
          ) : available.length ? (
            available.map((f) => (
              <label key={f.id}>
                <input
                  type="checkbox"
                  checked={ids.includes(f.id)}
                  disabled={ids.length >= 3 && !ids.includes(f.id)}
                  onChange={(e) => setIds(e.target.checked ? [...ids, f.id] : ids.filter((id) => id !== f.id))}
                />{" "}
                {f.name}
              </label>
            ))
          ) : (
            "Add files in Files before starting your proposal."
          )}
        </fieldset>
        {error && <p role="alert">{error}</p>}
        <div className="flex flex-wrap gap-2">
          <button type="button" className="rap-pill-btn soft" onClick={close}>
            Cancel
          </button>
          <button className="rap-pill-btn primary" disabled={busy || credits === 0}>
            {credits != null ? `Send for 1 proposal credit (${credits} left)` : "Send proposal"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
