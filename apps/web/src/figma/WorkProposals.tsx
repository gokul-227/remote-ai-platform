import { useState } from "react";
import api, { extractErrorMessage } from "@/lib/api";
import { AttachFiles, MAX_FILES, useAttachments } from "./AttachFiles";
import { ScreeningField } from "./ScreeningField";
import { toFigmaJob, type ApiJob } from "./live";
import { Btn, Ic, Lg, Modal, inputCls } from "./rap_kit";
import { sure } from "./sure";

export type Submission = {
  job: ApiJob;
  application: { id: string; status: string; cover_note?: string; invite_expires_at?: string };
};
/** "Invitations", "Submitted proposals", "Active proposals" or "Archived"; "" for ordinary jobs. */
export function bucket(row: Submission) {
  const { status, invite_expires_at } = row.application;
  if (!["contract", "freelance"].includes(row.job.job_type?.toLowerCase() ?? "")) return "";
  if (status === "INVITED")
    return invite_expires_at && Date.parse(invite_expires_at) <= Date.now() ? "Archived" : "Invitations";
  if (["SUBMITTED", "APPLIED"].includes(status)) return "Submitted proposals";
  return ["REVIEWING", "SHORTLISTED", "ACCEPTED"].includes(status) ? "Active proposals" : "Archived";
}

const MONEY = ["USD", "EUR", "GBP"];
const LENGTHS = ["Under a week", "1 to 4 weeks", "1 to 3 months", "Longer"];
const sign = (currency: string) => (currency === "USD" ? "$" : currency + " ");

/** One proposal in the order a client reads it: price, time, message, answers, files. */
export function ProposalForm({
  job,
  rate,
  credits,
  close,
  sent,
}: {
  job: ApiJob & { timeline?: string | null };
  rate: number;
  credits?: number;
  close: () => void;
  sent: () => void;
}) {
  const fj = toFigmaJob(job);
  const own = (job.currency || "USD").toUpperCase();
  const perProject = job.salary_period === "project";
  const [bid, setBid] = useState(perProject ? 0 : rate);
  const [fixed, setFixed] = useState(perProject);
  // A rate taken from the profile is in US dollars; otherwise start in the client's own currency.
  const [currency, setCurrency] = useState(!perProject && rate ? "USD" : own);
  const [duration, setDuration] = useState("");
  const [cover, setCover] = useState("");
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [drafting, setDrafting] = useState(false);
  const [draftNote, setDraftNote] = useState<{ basis: string; check: string[] } | null>(null);
  const attach = useAttachments();
  const questions = job.screening_questions ?? [];
  const open = questions.filter((q) => q.required !== false && !(answers[q.id] ?? "").trim()).length;
  // RAP-F-038: one AI call drafts the letter; the terms are a rule-based suggestion. Both stay editable.
  async function draft() {
    if (cover.trim() && !(await sure("Replace your message with an AI draft?", "Replace", undefined, true))) return;
    setDrafting(true);
    setError("");
    try {
      const res = await api.post<{
        text: string;
        check: string[];
        terms: { kind: "hourly" | "fixed"; amount: number | null; basis: string; currency?: string };
      }>(`/applications/jobs/${encodeURIComponent(String(job.id))}/proposal-draft`);
      const { terms } = res.data;
      setCover(res.data.text.slice(0, 1900));
      setFixed(terms.kind === "fixed");
      if (terms.amount != null) {
        setBid(terms.amount);
        setCurrency(terms.currency ?? "USD");
      }
      setDraftNote({ basis: terms.basis, check: res.data.check });
    } catch (e) {
      setError(extractErrorMessage(e, "We couldn't draft your proposal."));
    } finally {
      setDrafting(false);
    }
  }
  async function send() {
    setBusy(true);
    setError("");
    try {
      await api.post("/applications/jobs/" + job.id, {
        cover_note:
          [
            bid ? (fixed ? "Fixed price" : "Proposed rate") + ": " + sign(currency) + bid + (fixed ? "" : "/hr") : "",
            duration.trim() && "Duration: " + duration.trim(),
            cover.trim(),
          ]
            .filter(Boolean)
            .join("\n\n") || undefined,
        attachment_ids: attach.picked,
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
    <Modal open onClose={close} title="Your proposal" w="max-w-2xl rap-apply">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void send();
        }}
      >
        <div className="rap-apply-job">
          <Lg name={fj.co} s={48} r={12} />
          <div>
            <strong>{job.title}</strong>
            <span>{[fj.co, fj.pay && `Budget ${fj.pay}`, job.timeline].filter(Boolean).join(" · ")}</span>
          </div>
        </div>
        <section className="rap-apply-part">
          <h4>Your price</h4>
          <div className="rap-gig-kind" role="radiogroup" aria-label="How you charge">
            {[false, true].map((v) => (
              <label key={String(v)}>
                <input
                  type="radio"
                  name="kind"
                  checked={fixed === v}
                  onChange={() => {
                    setFixed(v);
                    setBid(0);
                  }}
                />
                <Ic n={v ? "check" : "clock"} s={20} />
                {v ? "Fixed price" : "By the hour"}
              </label>
            ))}
          </div>
          <div className="rap-gig-price">
            <label>
              <span className="sr-only">
                {fixed ? "Fixed price" : "Hourly rate"} ({currency})
              </span>
              <input
                type="number"
                inputMode="decimal"
                step=".01"
                min="0.01"
                placeholder="0"
                value={bid || ""}
                onChange={(e) => setBid(Number(e.target.value))}
              />
              {!fixed && <i aria-hidden="true">/ hour</i>}
            </label>
            <select aria-label="Currency" value={currency} onChange={(e) => setCurrency(e.target.value)}>
              {[...new Set([own, ...MONEY])].map((m) => (
                <option key={m}>{m}</option>
              ))}
            </select>
          </div>
          <p className="rap-apply-hint">The client pays you directly. We take no fee.</p>
        </section>
        <section className="rap-apply-part">
          <h4>How long it takes</h4>
          <div className="rap-gig-time">
            {LENGTHS.map((l) => (
              <button
                key={l}
                type="button"
                aria-pressed={duration === l}
                onClick={() => setDuration(duration === l ? "" : l)}
              >
                {l}
              </button>
            ))}
          </div>
          <input
            aria-label="Estimated duration"
            className={inputCls}
            maxLength={100}
            placeholder="Or in your own words"
            value={duration}
            onChange={(e) => setDuration(e.target.value)}
          />
        </section>
        <section className="rap-apply-part">
          <div className="rap-gig-row">
            <h4>Your message</h4>
            <Btn type="button" sm v="gray" icon="spark" disabled={drafting} onClick={() => void draft()}>
              {drafting ? "Writing…" : "Draft with AI"}
            </Btn>
          </div>
          <textarea
            aria-label="Cover letter"
            className={inputCls + " h-auto"}
            rows={6}
            maxLength={1900}
            placeholder="What would you do first? Which work of yours is most like this?"
            value={cover}
            onChange={(e) => setCover(e.target.value)}
          />
          {draftNote && (
            <div role="status" className="rap-apply-hint">
              <p>Suggested terms: {draftNote.basis}</p>
              {!!draftNote.check.length && <p>Check before sending: the draft {draftNote.check.join("; ")}.</p>}
            </div>
          )}
        </section>
        {!!questions.length && (
          <section className="rap-apply-part">
            <h4>Questions from {fj.co}</h4>
            {questions.map((q) => (
              <div key={q.id} className="rap-apply-q">
                <p aria-hidden="true">
                  {q.question} {q.required === false && <small>optional</small>}
                </p>
                <ScreeningField
                  q={q}
                  className={inputCls}
                  value={answers[q.id] ?? ""}
                  onChange={(v) => setAnswers({ ...answers, [q.id]: v })}
                  files={attach.files}
                />
              </div>
            ))}
          </section>
        )}
        <section className="rap-apply-part">
          <h4>
            Show your work <small>optional, up to {MAX_FILES} files</small>
          </h4>
          <AttachFiles of={attach} button="Upload a file" label="Upload a sample of your work" disabled={busy} />
        </section>
        {error && (
          <p role="alert" className="rap-gig-error">
            {error}
          </p>
        )}
        <div className="rap-apply-foot">
          <div aria-live="polite">
            {open
              ? `${open} ${open === 1 ? "answer" : "answers"} still needed`
              : credits === 0
                ? "No proposals left this month"
                : credits != null
                  ? `${credits} ${credits === 1 ? "proposal" : "proposals"} left this month`
                  : ""}
          </div>
          <Btn disabled={busy || attach.uploading || credits === 0 || open > 0 || !(bid > 0 || cover.trim())}>
            {busy ? "Sending…" : "Send proposal"}
          </Btn>
        </div>
      </form>
    </Modal>
  );
}
