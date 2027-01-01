"use client";

// Project AI reports: make a plan (and approve it onto an empty board), a progress summary or
// documentation, and read every earlier report.
import { useState } from "react";
import api, { extractErrorMessage } from "@/lib/api";
import { dateTime, useApi } from "./live";
import { Btn } from "./rap_kit";

type Report = {
  id: string;
  report_type: string;
  payload: Record<string, unknown> | null;
  content: string | null;
  created_at: string;
};
const NAMES: Record<string, string> = {
  PROJECT_PLAN: "Project plan",
  PROGRESS_SUMMARY: "Progress summary",
  RISK_ANALYSIS: "Risk analysis",
  DOCUMENTATION: "Documentation",
};
const words = (k: string) => k.charAt(0).toUpperCase() + k.slice(1).replace(/_/g, " ");

/** AI output has no fixed shape: show text, lists and objects as plain readable lines. */
function lines(v: unknown): string[] {
  if (v === null || v === undefined || v === "") return [];
  if (Array.isArray(v)) return v.flatMap((x) => lines(x).join(" · ") || []);
  if (typeof v === "object") {
    const o = v as Record<string, unknown>;
    const head = o.title ?? o.name;
    const rest = Object.entries(o)
      .filter(([k, x]) => !["title", "name", "position"].includes(k) && x !== null && x !== "" && typeof x !== "object")
      .map(([k, x]) => (k === "description" ? String(x) : `${words(k)}: ${x}`));
    return [[head, ...rest].filter(Boolean).join(" · ")];
  }
  return [String(v)];
}

export function ReportBody({ report }: { report: Report }) {
  const parts = Object.entries(report.payload ?? {})
    .filter(([k]) => k !== "summary")
    .map(([k, v]) => [k, lines(v)] as const)
    .filter(([, l]) => l.length);
  return (
    <div className="mt-2 grid gap-2 text-sm">
      {report.content && <p className="whitespace-pre-line">{report.content}</p>}
      {parts.map(([k, l]) => (
        <section key={k}>
          <h4 className="font-semibold">{words(k)}</h4>
          {l.length === 1 ? (
            <p className="whitespace-pre-line">{l[0]}</p>
          ) : (
            <ul className="list-disc pl-5">
              {l.map((x, i) => (
                <li key={i}>{x}</li>
              ))}
            </ul>
          )}
        </section>
      ))}
    </div>
  );
}

export function ProjectReports({
  projectId,
  canPlan,
  onApproved,
}: {
  projectId: string;
  /** The organisation's own project with an empty board: a plan can fill it. */
  canPlan: boolean;
  onApproved: () => void;
}) {
  const q = useApi<Report[]>(`/projects/${projectId}/ai-report`);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const run = async (key: string, path: string, after: () => void = q.reload) => {
    setBusy(key);
    setError("");
    try {
      await api.post(`/projects/${projectId}/${path}`);
      after();
    } catch (e) {
      setError(extractErrorMessage(e, "AI is unavailable right now. Please try again later."));
    }
    setBusy("");
  };
  const reports = Array.isArray(q.data) ? q.data : [];
  const plan = reports.find((r) => r.report_type === "PROJECT_PLAN");
  return (
    <div>
      <p className="text-sm text-slate-600">AI answers can be wrong. Check a report before you act on it.</p>
      <div className="mt-3 flex flex-wrap gap-2">
        {canPlan && (
          <Btn sm icon="spark" disabled={!!busy} onClick={() => void run("plan", "plan")}>
            {busy === "plan" ? "Planning…" : plan ? "New plan" : "Create a plan"}
          </Btn>
        )}
        <Btn sm v="outline" disabled={!!busy} onClick={() => void run("progress", "ai/progress-summary")}>
          {busy === "progress" ? "Writing…" : "Progress summary"}
        </Btn>
        <Btn sm v="outline" disabled={!!busy} onClick={() => void run("docs", "ai/documentation")}>
          {busy === "docs" ? "Writing…" : "Documentation"}
        </Btn>
      </div>
      {error && (
        <p role="alert" className="mt-3 text-sm text-red-700">
          {error}
        </p>
      )}
      {!!q.error && (
        <p role="alert" className="mt-3 text-sm">
          We couldn’t load the reports.{" "}
          <button type="button" className="text-link" onClick={q.reload}>
            Try again
          </button>
        </p>
      )}
      {!q.data && !q.error && <p className="mt-3 text-sm">Loading reports…</p>}
      {q.data && !reports.length && <p className="mt-3 text-sm text-slate-600">No reports yet. Choose a report above to create one from this project’s tasks and milestones.</p>}
      <ul className="mt-3 divide-y divide-slate-100">
        {reports.map((r, i) => (
          <li key={r.id} className="py-2">
            <details open={i === 0}>
              <summary className="min-h-11 cursor-pointer py-2 font-semibold">
                {NAMES[r.report_type] ?? words(r.report_type.toLowerCase())}{" "}
                <span className="text-sm font-normal text-slate-500">{dateTime(r.created_at)}</span>
              </summary>
              <ReportBody report={r} />
              {canPlan && r.id === plan?.id && (
                <div className="mt-3">
                  <Btn sm disabled={!!busy} onClick={() => void run("approve", "approve-plan", onApproved)}>
                    {busy === "approve" ? "Adding…" : "Approve and add to the board"}
                  </Btn>
                </div>
              )}
            </details>
          </li>
        ))}
      </ul>
    </div>
  );
}
