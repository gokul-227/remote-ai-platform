"use client";

// "Check my CV for this job" (RAP-F-035): a free, rule-based check of the member's own CV against one
// job (POST /jobs/{id}/ats-check). No AI call, nothing stored; the result lists concrete fixes.
import { useState } from "react";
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
    </Card>
  );
}
