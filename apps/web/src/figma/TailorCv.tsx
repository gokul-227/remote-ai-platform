"use client";

// "Tailor my profile for this job" (RAP-F-036): AI suggestions for the headline, summary and experience
// descriptions (POST /engineers/me/tailor/{jobId}, one AI call). Nothing changes until the member accepts
// a suggestion, one at a time; the server drops suggestions that add facts the profile does not have.
import { useEffect, useState } from "react";
import api, { extractErrorMessage } from "@/lib/api";
import { Btn, Card } from "./rap_kit";

export type TailorSuggestion = {
  id: number;
  field: string;
  index: number | null;
  label: string;
  original: string;
  suggested: string;
  reason: string;
  applied: boolean;
};

export type TailorReport = {
  id: string;
  job_id: string;
  job_title: string;
  prompt_version: string;
  created_at: string | null;
  suggestions: TailorSuggestion[];
  dropped: number;
};

export function TailorCvCard({ jobId }: { jobId: string }) {
  const [report, setReport] = useState<TailorReport | null>(null);
  const [busy, setBusy] = useState(false);
  const [applying, setApplying] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const base = `/engineers/me/tailor/${encodeURIComponent(jobId)}`;

  useEffect(() => {
    let live = true;
    api
      .get<TailorReport | null>(base, { params: { optional: true } })
      .then((res) => live && Array.isArray(res.data?.suggestions) && setReport(res.data))
      .catch(() => undefined); // none yet
    return () => {
      live = false;
    };
  }, [base]);

  const suggest = async () => {
    setBusy(true);
    setError(null);
    try {
      setReport((await api.post<TailorReport>(base)).data);
    } catch (e) {
      setError(extractErrorMessage(e, "We couldn’t make suggestions. Try again."));
    }
    setBusy(false);
  };

  const accept = async (s: TailorSuggestion) => {
    if (!report) return;
    setApplying(s.id);
    setError(null);
    try {
      const url = `/engineers/me/tailor/reports/${encodeURIComponent(report.id)}/apply/${s.id}`;
      setReport((await api.post<TailorReport>(url)).data);
    } catch (e) {
      setError(extractErrorMessage(e, "We couldn’t update your profile. Try again."));
    }
    setApplying(null);
  };

  return (
    <Card c="rounded-xl" p="p-5">
      <h3 className="mb-1 font-bold">Tailor my profile for this job</h3>
      <p className="mb-3 text-sm text-slate-600">
        AI suggests clearer wording for your headline, summary and experience, using only what your profile already
        says. Nothing changes until you accept a suggestion. Uses one AI call.
      </p>
      {error && (
        <div role="alert" className="mb-3 text-sm text-red-700">
          {error}
        </div>
      )}
      {report && (
        <div className="mb-3 space-y-3 text-sm" data-testid="tailor-result">
          {report.suggestions.length === 0 && <p>No changes suggested: your profile already fits this job well.</p>}
          {report.suggestions.map((s) => (
            <div key={s.id} className="rounded-lg border border-slate-200 p-3">
              <b>{s.label}</b>
              <div className="mt-2 grid gap-2 md:grid-cols-2">
                <div>
                  <div className="text-xs font-semibold text-slate-500">Now</div>
                  <p className="whitespace-pre-wrap">{s.original || "(empty)"}</p>
                </div>
                <div>
                  <div className="text-xs font-semibold text-slate-500">Suggested</div>
                  <p className="whitespace-pre-wrap">{s.suggested}</p>
                </div>
              </div>
              {s.reason && <p className="mt-2 text-slate-600">{s.reason}</p>}
              <div className="mt-2">
                {s.applied ? (
                  <span className="font-semibold text-green-700">Accepted</span>
                ) : (
                  <Btn sm v="outline" disabled={applying !== null} onClick={() => accept(s)}>
                    {applying === s.id ? "Saving…" : "Accept"}
                  </Btn>
                )}
              </div>
            </div>
          ))}
          {report.dropped > 0 && (
            <p className="text-slate-600">
              {report.dropped === 1 ? "1 suggestion was" : `${report.dropped} suggestions were`} left out because{" "}
              {report.dropped === 1 ? "it" : "they"} added facts your profile doesn’t have.
            </p>
          )}
        </div>
      )}
      <Btn v={report ? "outline" : "primary"} sm disabled={busy} onClick={suggest}>
        {busy ? "Thinking…" : report ? "Suggest again" : "Suggest changes"}
      </Btn>
    </Card>
  );
}
