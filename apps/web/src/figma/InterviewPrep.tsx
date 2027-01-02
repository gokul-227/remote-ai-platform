"use client";

// Interview preparation for one application (RAP-F-042): likely questions, why each is likely, an answer
// outline from the member's own profile and tips. One AI call; saved, so it is there next time.
import { useEffect, useState } from "react";
import api, { extractErrorMessage } from "@/lib/api";
import { Btn } from "./rap_kit";

type PrepQuestion = {
  category: "technical" | "behavioural" | "role";
  question: string;
  why: string;
  answer: string;
  check: string[];
};
export type InterviewPrep = {
  id: string;
  application_id: string;
  job_title: string;
  prompt_version: string;
  created_at: string | null;
  questions: PrepQuestion[];
  tips: string[];
};

const CATEGORY: Record<PrepQuestion["category"], string> = {
  technical: "Technical",
  behavioural: "Behavioural",
  role: "About the role",
};

export function InterviewPrepPanel({ applicationId }: { applicationId: string }) {
  const [prep, setPrep] = useState<InterviewPrep | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const url = `/applications/${encodeURIComponent(applicationId)}/interview-prep`;

  useEffect(() => {
    let live = true;
    api
      .get<InterviewPrep>(url + "?allow_missing=true")
      .then((res) => live && Array.isArray(res.data?.questions) && setPrep(res.data))
      .catch(() => undefined); // none yet
    return () => {
      live = false;
    };
  }, [url]);

  const prepare = async () => {
    setBusy(true);
    setError(null);
    try {
      setPrep((await api.post<InterviewPrep>(url)).data);
    } catch (e) {
      setError(extractErrorMessage(e, "We couldn’t prepare your interview questions. Try again."));
    }
    setBusy(false);
  };

  return (
    <section className="mt-5" aria-labelledby="prep-title">
      <h3 id="prep-title">Prepare for the interview</h3>
      <p className="my-2 text-sm text-slate-600">
        Likely questions for this job with answer outlines from your profile. Uses one AI call; saved here for later.
      </p>
      {error && (
        <p role="alert" className="text-sm text-red-700">
          {error}
        </p>
      )}
      {prep && (
        <div className="my-3 space-y-3 text-sm" data-testid="interview-prep">
          <ol className="space-y-3">
            {prep.questions.map((q, i) => (
              <li key={i} className="rounded-lg border border-slate-200 p-3">
                <div className="text-xs font-semibold text-slate-500">{CATEGORY[q.category]}</div>
                <b>{q.question}</b>
                {q.why && <p className="text-slate-600">{q.why}</p>}
                {q.answer && (
                  <details className="mt-1">
                    <summary className="cursor-pointer font-semibold">Answer outline</summary>
                    <p className="mt-1 whitespace-pre-wrap">{q.answer}</p>
                  </details>
                )}
                {!!q.check.length && <p className="mt-1 text-amber-800">Check: the outline {q.check.join("; ")}.</p>}
              </li>
            ))}
          </ol>
          {!!prep.tips.length && (
            <>
              <b>Tips</b>
              <ul className="list-disc space-y-1 pl-5">
                {prep.tips.map((t) => (
                  <li key={t}>{t}</li>
                ))}
              </ul>
            </>
          )}
        </div>
      )}
      <Btn type="button" sm v={prep ? "outline" : "primary"} disabled={busy} onClick={prepare}>
        {busy ? "Preparing…" : prep ? "Prepare again" : "Prepare questions"}
      </Btn>
    </section>
  );
}
