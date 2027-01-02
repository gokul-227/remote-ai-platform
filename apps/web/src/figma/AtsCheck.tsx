"use client";

// "Check my CV for this job" (RAP-F-035): a free, rule-based check of the member's own CV against one
// job (POST /jobs/{id}/ats-check). No AI call, nothing stored; the result lists concrete fixes.
// Below it, "How does my resume match this job?" (F072) asks the AI once (POST /jobs/{id}/resume-match):
// what matches, what is missing and what to change first, each point quoting the job or the resume. The
// result is saved, so it is loaded on open (GET) and costs nothing to see again.
import { useEffect, useState } from "react";
import api, { extractErrorMessage } from "@/lib/api";
import { Bar, Btn, Card } from "./rap_kit";
import { goRoute } from "./live";

export type AtsResult = {
  score: number;
  readable: boolean;
  file_format: string;
  word_count: number;
  sections: Record<string, boolean>;
  has_contact: boolean;
  matched_skills: string[];
  missing_skills: string[];
  fixes: string[];
};

export type MatchPoint = { point: string; job_quote: string | null; resume_quote: string | null };
export type ResumeMatch = {
  id: string;
  matches: MatchPoint[];
  missing: MatchPoint[];
  changes: MatchPoint[];
  dropped: number;
};

const MATCH_LISTS: [keyof Pick<ResumeMatch, "matches" | "missing" | "changes">, string][] = [
  ["matches", "What matches"],
  ["missing", "What is missing"],
  ["changes", "What to change in your resume first"],
];

function Quotes({ p }: { p: MatchPoint }) {
  return (
    <>
      {p.job_quote && (
        <span className="block text-xs text-slate-500">
          Job: <q>{p.job_quote}</q>
        </span>
      )}
      {p.resume_quote && (
        <span className="block text-xs text-slate-500">
          Your resume: <q>{p.resume_quote}</q>
        </span>
      )}
    </>
  );
}

function ResumeMatchSection({ jobId }: { jobId: string }) {
  const url = `/jobs/${encodeURIComponent(jobId)}/resume-match`;
  const [match, setMatch] = useState<ResumeMatch | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ text: string; noCv: boolean } | null>(null);

  useEffect(() => {
    let live = true;
    api
      .get<ResumeMatch | null>(url, { params: { optional: true } })
      .then((res) => live && Array.isArray(res.data?.matches) && setMatch(res.data))
      .catch(() => undefined) // none saved yet
      .finally(() => live && setLoading(false));
    return () => {
      live = false;
    };
  }, [url]);

  const explain = async () => {
    setBusy(true);
    setError(null);
    try {
      setMatch((await api.post<ResumeMatch>(url)).data);
    } catch (e) {
      const status = (e as { response?: { status?: number } })?.response?.status;
      const fallback =
        status === 402
          ? "You have used this week’s AI allowance. Try again next week."
          : status === 503
            ? "The AI is not available right now. Try again in a few minutes."
            : "We couldn’t explain the match. Try again.";
      setError({ text: extractErrorMessage(e, fallback), noCv: status === 409 });
    }
    setBusy(false);
  };

  const empty = match && !match.matches.length && !match.missing.length && !match.changes.length;
  return (
    <div className="mt-4 border-t border-slate-200 pt-4" aria-busy={loading || busy}>
      <h4 className="mb-1 font-bold">How does my resume match this job?</h4>
      {!match && (
        <p className="mb-3 text-sm text-slate-600">
          The AI compares your resume with this job and quotes both. Uses one AI call from your weekly allowance;
          contact details are removed first, and the result is saved for you.
        </p>
      )}
      {error && (
        <div role="alert" className="mb-3 text-sm text-red-700">
          {error.text}{" "}
          {error.noCv && (
            <button type="button" className="font-semibold underline" onClick={() => goRoute("profile")}>
              Go to my profile
            </button>
          )}
        </div>
      )}
      {match && (
        <div className="mb-1 space-y-3 text-sm" data-testid="resume-match">
          {empty && <p>We found nothing we could back up with a quote from the job or your resume.</p>}
          {MATCH_LISTS.map(([key, title]) =>
            match[key].length ? (
              <div key={key}>
                <b>{title}</b>
                <ul className="mt-1 list-disc space-y-2 pl-5">
                  {match[key].map((p) => (
                    <li key={p.point}>
                      {p.point}
                      <Quotes p={p} />
                    </li>
                  ))}
                </ul>
              </div>
            ) : null,
          )}
          {match.dropped > 0 && (
            <p className="text-xs text-slate-500">
              We left out {match.dropped} {match.dropped === 1 ? "point" : "points"} we could not check against the job
              or your resume.
            </p>
          )}
        </div>
      )}
      {loading ? (
        <p className="text-sm text-slate-500">Loading…</p>
      ) : (
        !match && (
          <Btn v="primary" sm disabled={busy} onClick={explain}>
            {busy ? "Comparing…" : "Explain with AI"}
          </Btn>
        )
      )}
    </div>
  );
}

const SECTION_NAMES: Record<string, string> = {
  summary: "Summary",
  experience: "Experience",
  education: "Education",
  skills: "Skills",
};

export function AtsCheckCard({ jobId }: { jobId: string }) {
  const [result, setResult] = useState<AtsResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ text: string; noCv: boolean } | null>(null);
  const run = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await api.post<AtsResult>(`/jobs/${encodeURIComponent(jobId)}/ats-check`);
      setResult(res.data);
    } catch (e) {
      const status = (e as { response?: { status?: number } })?.response?.status;
      setError({ text: extractErrorMessage(e, "We couldn’t check your CV. Try again."), noCv: status === 409 });
    }
    setBusy(false);
  };
  return (
    <Card c="rounded-xl" p="p-5">
      <h3 className="mb-1 font-bold">Check my CV for this job</h3>
      <p className="mb-3 text-sm text-slate-600">
        See whether applicant tracking systems can read your CV and find this job’s skills. Free; your CV is not changed
        or shared.
      </p>
      {error && (
        <div role="alert" className="mb-3 text-sm text-red-700">
          {error.text}{" "}
          {error.noCv && (
            <button type="button" className="font-semibold underline" onClick={() => goRoute("profile")}>
              Go to my profile
            </button>
          )}
        </div>
      )}
      {result && (
        <div className="mb-3 space-y-2 text-sm" data-testid="ats-result">
          <div className="flex items-baseline justify-between">
            <b>CV score for this job</b>
            <span className="text-lg font-bold" aria-label={`Score ${result.score} out of 100`}>
              {result.score}/100
            </span>
          </div>
          <Bar
            v={result.score}
            c={result.score >= 70 ? "bg-green-600" : result.score >= 40 ? "bg-amber-500" : "bg-red-600"}
          />
          {result.readable ? (
            <p>
              Sections found:{" "}
              {Object.entries(result.sections)
                .filter(([, found]) => found)
                .map(([key]) => SECTION_NAMES[key] ?? key)
                .join(", ") || "none"}{" "}
              · {result.word_count} words
            </p>
          ) : (
            <p className="text-red-700">Your CV’s text could not be read.</p>
          )}
          {!!result.matched_skills.length && (
            <p>
              <b>Job skills in your CV</b> · {result.matched_skills.join(", ")}
            </p>
          )}
          {!!result.missing_skills.length && (
            <p>
              <b>Job skills not in your CV</b> · {result.missing_skills.join(", ")}
            </p>
          )}
          {result.fixes.length ? (
            <>
              <b>What to fix</b>
              <ul className="list-disc space-y-1 pl-5">
                {result.fixes.map((fix) => (
                  <li key={fix}>{fix}</li>
                ))}
              </ul>
            </>
          ) : (
            <p>Nothing to fix: your CV reads well for this job.</p>
          )}
        </div>
      )}
      <Btn v={result ? "outline" : "primary"} sm disabled={busy} onClick={run}>
        {busy ? "Checking…" : result ? "Check again" : "Check my CV"}
      </Btn>
      <ResumeMatchSection jobId={jobId} />
    </Card>
  );
}
