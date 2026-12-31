"use client";

// Text mock interview for one application (RAP-F-043): the AI asks, the member answers one question at a
// time, gets feedback on each answer and a summary at the end. A session counts as one AI call.
import { useEffect, useState } from "react";
import api, { extractErrorMessage } from "@/lib/api";
import { Btn } from "./rap_kit";

type Feedback = { good: string[]; improve: string[]; score: number | null };
type Turn = {
  position: number;
  category: "technical" | "behavioural" | "role";
  question: string;
  answer: string | null;
  feedback: Feedback | null;
};
type Summary = { overall: string; strengths: string[]; improve: string[]; score: number | null };
export type PracticeSession = {
  id: string;
  application_id: string | null;
  role: string;
  status: "ACTIVE" | "COMPLETED" | "ENDED";
  question_count: number;
  answered: number;
  summary: Summary | null;
  turns: Turn[];
};
type SessionItem = { id: string; application_id: string | null; status: string };

const URL = "/interviews/practice";

function Points({ title, items }: { title: string; items: string[] }) {
  if (!items.length) return null;
  return (
    <div>
      <b>{title}</b>
      <ul className="list-disc pl-5">
        {items.map((t) => (
          <li key={t}>{t}</li>
        ))}
      </ul>
    </div>
  );
}

export function MockInterviewPanel({ applicationId }: { applicationId: string }) {
  const [session, setSession] = useState<PracticeSession | null>(null);
  const [count, setCount] = useState(5);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    // Pick up an unfinished session for this application.
    let live = true;
    api
      .get<SessionItem[]>(URL)
      .then(async (res) => {
        const open = (Array.isArray(res.data) ? res.data : []).find(
          (s) => s.application_id === applicationId && s.status === "ACTIVE",
        );
        if (open && live) setSession((await api.get<PracticeSession>(`${URL}/${open.id}`)).data);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [applicationId]);

  const act = async (run: () => Promise<PracticeSession>, fallback: string) => {
    setBusy(true);
    setError(null);
    try {
      setSession(await run());
      return true;
    } catch (e) {
      setError(extractErrorMessage(e, fallback));
      return false;
    } finally {
      setBusy(false);
    }
  };

  const start = () =>
    act(
      async () => (await api.post<PracticeSession>(URL, { application_id: applicationId, questions: count })).data,
      "We couldn’t start the practice interview. Try again.",
    );
  const send = async () => {
    if (!session || !draft.trim()) return;
    const ok = await act(
      async () => (await api.post<PracticeSession>(`${URL}/${session.id}/answer`, { answer: draft })).data,
      "We couldn’t get feedback on that answer. Your answer is still here; try again.",
    );
    if (ok) setDraft("");
  };
  const stop = () =>
    session &&
    act(async () => (await api.post<PracticeSession>(`${URL}/${session.id}/end`)).data, "We couldn’t end the session.");

  const current = session?.status === "ACTIVE" ? session.turns.find((t) => t.answer === null) : undefined;

  return (
    <section className="mt-5" aria-labelledby="mock-title">
      <h3 id="mock-title">Practice interview</h3>
      <p className="my-2 text-sm text-slate-600">
        Answer the interviewer’s questions in writing and get feedback on each answer, then a summary. One practice
        session counts as one AI call.
      </p>
      {error && (
        <p role="alert" className="text-sm text-red-700">
          {error}
        </p>
      )}
      {session && (
        <div className="my-3 space-y-3 text-sm" data-testid="mock-interview">
          <p className="text-xs text-slate-500">
            {session.role} · {session.answered} of {session.question_count} answered
          </p>
          <ol className="space-y-3">
            {session.turns.map((t) => (
              <li key={t.position} className="space-y-2">
                <div className="max-w-prose rounded-lg bg-slate-100 p-3">
                  <span className="sr-only">Interviewer: </span>
                  {t.question}
                </div>
                {t.answer !== null && (
                  <div className="ml-auto max-w-prose whitespace-pre-wrap rounded-lg border border-slate-200 p-3">
                    <span className="sr-only">Your answer: </span>
                    {t.answer}
                  </div>
                )}
                {t.feedback && (
                  <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3">
                    {t.feedback.score !== null && <b>Score {t.feedback.score} of 5</b>}
                    <Points title="What worked" items={t.feedback.good} />
                    <Points title="To improve" items={t.feedback.improve} />
                  </div>
                )}
              </li>
            ))}
          </ol>
          {current && (
            <div className="space-y-2">
              <label htmlFor="mock-answer" className="block font-semibold">
                Your answer
              </label>
              <textarea
                id="mock-answer"
                className="w-full rounded-lg border border-slate-300 p-2"
                rows={5}
                maxLength={4000}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
              />
              <div className="flex flex-wrap gap-2">
                <Btn type="button" sm v="primary" disabled={busy || !draft.trim()} onClick={send}>
                  {busy ? "Getting feedback…" : "Send answer"}
                </Btn>
                <Btn type="button" sm v="outline" disabled={busy} onClick={stop}>
                  End practice
                </Btn>
              </div>
            </div>
          )}
          {session.summary && (
            <div className="rounded-lg border border-slate-200 p-3" data-testid="mock-summary">
              <b>Summary{session.summary.score !== null ? ` · ${session.summary.score} of 5` : ""}</b>
              {session.summary.overall && <p>{session.summary.overall}</p>}
              <Points title="Strengths" items={session.summary.strengths} />
              <Points title="Practise next" items={session.summary.improve} />
            </div>
          )}
          {session.status === "ENDED" && <p>This practice session has ended.</p>}
        </div>
      )}
      {(!session || session.status !== "ACTIVE") && (
        <div className="flex flex-wrap items-center gap-2">
          <label className="text-sm">
            Questions{" "}
            <select
              className="rounded border border-slate-300 p-1"
              value={count}
              onChange={(e) => setCount(Number(e.target.value))}
            >
              {[3, 5, 8].map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </label>
          <Btn type="button" sm v={session ? "outline" : "primary"} disabled={busy} onClick={start}>
            {busy ? "Starting…" : session ? "Practise again" : "Start a practice interview"}
          </Btn>
        </div>
      )}
    </section>
  );
}
