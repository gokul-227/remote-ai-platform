"use client";
// The one way to apply, on every screen size: who you are, your files, the employer's questions, a note, send.
// It replaces a four-step dialog on computers and a shorter one on phones that could not attach a CV.
import { useRef, useState } from "react";
import api, { extractErrorMessage } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { CoverDraftButton } from "./CoverDraft";
import { ScreeningField, type ScreeningQ } from "./ScreeningField";
import { displayName, goRoute, safeHref, toFigmaJob, useApi, type ApiJob } from "./live";
import { ApplicationsLeft, paymentRequired } from "./rap_billing";
import { Av, Btn, Ic, Lg, Modal, cx, inputCls } from "./rap_kit";
import type { Applied } from "./ApplySuccess";

type MyFile = { id: string; name: string; kind: string; mime: string | null };
const MAX_FILES = 3;

export function ApplySheet({
  job,
  onClose,
  onSent,
  onLimit,
}: {
  job: ApiJob;
  onClose: () => void;
  onSent: (sent: Applied) => void;
  /** The weekly allowance is used up. */
  onLimit?: () => void;
}) {
  const { user } = useAuth();
  const fj = toFigmaJob(job);
  const questions: ScreeningQ[] = job.screening_questions ?? [];
  const filesQ = useApi<MyFile[]>("/files", { view: "mine", sort: "updated", limit: 50 });
  const [added, setAdded] = useState<MyFile[]>([]);
  const files = [...added, ...(filesQ.data ?? []).filter((f) => f.kind === "file" && !added.some((a) => a.id === f.id))];
  const [picked, setPicked] = useState<string[]>([]);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState<"" | "upload" | "send">("");
  const [uploadError, setUploadError] = useState("");
  const [sendError, setSendError] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const open = questions.filter((q) => q.required !== false && !(answers[q.id] ?? "").trim()).length;

  const upload = async (file: File | undefined) => {
    if (!file) return;
    setBusy("upload");
    setUploadError("");
    try {
      const form = new FormData();
      form.append("file", file);
      const { data } = await api.post<{ id: string }>("/files/upload", form);
      setAdded((list) => [{ id: data.id, name: file.name, kind: "file", mime: file.type }, ...list]);
      setPicked((ids) => [...ids, data.id].slice(-MAX_FILES));
    } catch (e) {
      setUploadError(extractErrorMessage(e, "We couldn’t upload that file."));
    } finally {
      setBusy("");
      if (input.current) input.current.value = "";
    }
  };

  const send = async () => {
    setBusy("send");
    setSendError("");
    try {
      await api.post(`/applications/jobs/${job.id}`, {
        cover_note: note.trim() || undefined,
        answers: questions
          .filter((q) => (answers[q.id] ?? "").trim())
          .map((q) => ({ question_id: q.id, answer: answers[q.id].trim() })),
        ...(picked.length ? { attachment_ids: picked } : {}),
      });
      onSent({ title: fj.t, company: fj.co });
    } catch (e) {
      const code = (e as { response?: { data?: { code?: string } } })?.response?.data?.code;
      // The weekly-limit 402 opens the upgrade sheet (rap_upgrade.tsx) instead of a notice.
      if (code !== "APPLICATION_LIMIT") setSendError(extractErrorMessage(e, "We couldn't submit your application."));
      if (paymentRequired(e)) {
        onLimit?.();
        onClose();
      }
    }
    setBusy("");
  };

  return (
    <Modal open onClose={onClose} title={"Apply to " + fj.co} w="max-w-xl rap-apply">
      <div className="rap-apply-job">
        {safeHref(job.company_logo) ? <Av name={fj.co} s={48} src={safeHref(job.company_logo)} /> : <Lg name={fj.co} s={48} r={12} />}
        <div>
          <strong>{fj.t}</strong>
          <span>{[fj.loc, fj.pay].filter(Boolean).join(" · ")}</span>
        </div>
      </div>

      <section className="rap-apply-part">
        <h4>You</h4>
        <div className="rap-apply-me">
          <Av name={user?.full_name || "You"} s={44} src={user?.avatar_url} />
          <div>
            <strong>{displayName(user)}</strong>
            <span>{user?.email}</span>
          </div>
          <button type="button" className="rap-link-btn" onClick={() => { onClose(); goRoute("profile"); }}>
            Edit profile
          </button>
        </div>
        <p className="rap-apply-hint">{fj.co} sees your profile and email.</p>
      </section>

      <section className="rap-apply-part">
        <h4>CV and files <small>optional, up to {MAX_FILES}</small></h4>
        <div className="rap-apply-files" data-testid="apply-attachments">
          <input
            ref={input}
            type="file"
            hidden
            aria-label="Upload a CV or portfolio"
            onChange={(e) => void upload(e.target.files?.[0])}
          />
          <button
            type="button"
            className="rap-apply-upload"
            disabled={!!busy || picked.length >= MAX_FILES}
            onClick={() => input.current?.click()}
          >
            <Ic n="upload" s={20} />
            {busy === "upload" ? "Uploading…" : "Upload CV"}
          </button>
          {files.slice(0, 20).map((f) => {
            const on = picked.includes(f.id);
            return (
              <label key={f.id} className={cx("rap-apply-file", on && "is-on")}>
                <input
                  type="checkbox"
                  checked={on}
                  disabled={!on && picked.length >= MAX_FILES}
                  onChange={() => setPicked((ids) => (on ? ids.filter((x) => x !== f.id) : [...ids, f.id]))}
                />
                <Ic n={on ? "check" : "file"} s={18} />
                <span>{f.name}</span>
              </label>
            );
          })}
        </div>
        {uploadError && <p role="alert" className="mt-2 text-sm text-red-600">{uploadError}</p>}
        {!!filesQ.error && (
          <button type="button" className="rap-link-btn" onClick={filesQ.reload}>
            Couldn’t load your files. Retry
          </button>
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
                value={answers[q.id] ?? ""}
                onChange={(v) => setAnswers((a) => ({ ...a, [q.id]: v }))}
                files={files.slice(0, 50)}
                className={cx(inputCls, q.type && q.type !== "text" ? "" : "h-auto py-2")}
              />
            </div>
          ))}
        </section>
      )}

      <section className="rap-apply-part">
        <h4 id="apply-note">Cover note <small>optional</small></h4>
        <textarea
          rows={4}
          maxLength={2000}
          aria-label="Cover note (optional)"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          className={cx(inputCls, "h-auto py-2")}
          placeholder="Why you are a strong fit"
        />
        <CoverDraftButton jobId={String(job.id)} hasText={!!note.trim()} onDraft={setNote} />
      </section>

      {/* What was typed stays in place, so a failed send never costs the applicant their answers. */}
      {sendError && <p role="alert" className="mt-3 text-sm text-red-600">{sendError}</p>}
      <div className="rap-apply-foot">
        <div aria-live="polite">
          {open > 0 ? `${open} ${open === 1 ? "answer" : "answers"} still needed` : <ApplicationsLeft />}
        </div>
        <Btn disabled={!!busy || open > 0} onClick={() => void send()}>
          {busy === "send" ? "Sending…" : "Submit application"}
        </Btn>
      </div>
    </Modal>
  );
}
