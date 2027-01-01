"use client";

// Hiring pipeline for one job (RAP-F-050): a column per stage, move a candidate with an optional note,
// and see every move. The professional only ever sees the coarse status of their application.
import { useCallback, useEffect, useRef, useState } from "react";
import api, { extractErrorMessage } from "@/lib/api";
import { Btn } from "./rap_kit";
import { ScheduleInterview } from "./Interviews";
import { TeamAssessment } from "./Scorecards";
import { ShortlistSummary } from "./ShortlistSummary";
import { JobEmailsToggle } from "./HiringEmails";
import { UseFormOnJob } from "./ApplicationForms";
import { displayName } from "./live";
import { PipelineStages } from "./PipelineStages";

type Stage = { key: string; label: string };
type CardT = { application_id: string; full_name: string | null; status: string; stage: string };
export type Pipeline = { job_id: string; stages: Stage[]; cards: CardT[]; closed: CardT[] };
type Event = {
  id: string;
  from_stage: string | null;
  to_stage: string;
  note: string | null;
  actor_name: string | null;
  created_at: string;
};

const FINAL = new Set(["hired", "rejected"]);

function History({ id, labels }: { id: string; labels: Record<string, string> }) {
  const [rows, setRows] = useState<Event[] | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    api
      .get<Event[]>(`/applications/${encodeURIComponent(id)}/stage-history`)
      .then((r) => setRows(Array.isArray(r.data) ? r.data : []))
      .catch(() => setError(true));
  }, [id]);
  if (error) return <p className="text-xs text-red-700">We couldn’t load the history.</p>;
  if (!rows) return <p className="text-xs">Loading history…</p>;
  if (!rows.length) return <p className="text-xs text-slate-600">No moves yet.</p>;
  return (
    <ol className="mt-1 space-y-1 text-xs text-slate-600">
      {rows.map((e) => (
        <li key={e.id}>
          {new Date(e.created_at).toLocaleDateString()}: {e.from_stage ? (labels[e.from_stage] ?? e.from_stage) : "—"} →{" "}
          {labels[e.to_stage] ?? e.to_stage}
          {e.actor_name ? ` by ${e.actor_name}` : ""}
          {e.note ? ` · “${e.note}”` : ""}
        </li>
      ))}
    </ol>
  );
}

export function JobPipeline({ jobId, title }: { jobId: string; title: string }) {
  const [data, setData] = useState<Pipeline | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [scheduling, setScheduling] = useState<string | null>(null);
  const [scheduled, setScheduled] = useState<Record<string, string>>({});
  const [assessing, setAssessing] = useState<string | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [moved, setMoved] = useState<string | null>(null);
  const url = `/applications/jobs/${encodeURIComponent(jobId)}/pipeline`;

  const load = useCallback(() => {
    api
      .get<Pipeline>(url)
      .then((r) => {
        setData(r.data);
        setError(null);
      })
      .catch((e) => setError(extractErrorMessage(e, "We couldn’t load the pipeline.")));
  }, [url]);
  useEffect(load, [load]);

  const move = async (card: CardT, stage: string) => {
    setBusy(card.application_id);
    setError(null);
    try {
      await api.patch(`/applications/${encodeURIComponent(card.application_id)}/stage`, {
        stage,
        note: notes[card.application_id]?.trim() || null,
      });
      setNotes((n) => ({ ...n, [card.application_id]: "" }));
      const to = data?.stages.find((t) => t.key === stage)?.label ?? stage;
      setMoved(`${displayName(card.full_name ?? "")} moved to ${to}.`);
      load();
    } catch (e) {
      setError(extractErrorMessage(e, "We couldn’t move that candidate."));
    }
    setBusy(null);
  };

  const withdrawInvitation = async (card: CardT) => {
    if (!window.confirm(`Withdraw the invitation to ${displayName(card.full_name ?? "")}?`)) return;
    setBusy(card.application_id);
    setError(null);
    try {
      await api.post(`/applications/${encodeURIComponent(card.application_id)}/cancel-invitation`);
      load();
    } catch (e) {
      setError(extractErrorMessage(e, "We couldn’t withdraw that invitation."));
    }
    setBusy(null);
  };

  const labels = Object.fromEntries((data?.stages ?? []).map((s) => [s.key, s.label]));
  // It opens below the postings table: bring it into view and move focus to it, so choosing
  // "Pipeline" visibly does something (on a phone it would otherwise open off screen).
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
    heading.current?.scrollIntoView?.({ behavior: reduce ? "auto" : "smooth", block: "start" });
    heading.current?.focus({ preventScroll: true });
  }, []);
  return (
    <section className="rap-card mt-4 scroll-mt-20 p-4" aria-labelledby="pipeline-title" data-testid="job-pipeline">
      <h2 id="pipeline-title" ref={heading} tabIndex={-1} className="mb-2 text-lg font-semibold">
        Pipeline: {title}
      </h2>
      {error && (
        <p role="alert" className="mb-2 text-sm text-red-700">
          {error}
        </p>
      )}
      {moved && (
        <p role="status" className="mb-2 rounded-lg bg-[var(--rap-success-soft)] px-3 py-2 text-sm font-semibold text-[var(--rap-success-text)]">
          ✓ {moved}
        </p>
      )}
      {!data && !error && <p className="text-sm">Loading the pipeline…</p>}
      {data && <PipelineStages jobId={jobId} stages={data.stages} onSaved={load} />}
      {data && <JobEmailsToggle jobId={jobId} />}
      {data && <UseFormOnJob jobId={jobId} hasApplications={data.cards.length + data.closed.length > 0} />}
      {data && data.cards.length >= 2 && <ShortlistSummary jobId={jobId} />}
      {data && (
        <div className="flex gap-3 overflow-x-auto pb-2">
          {data.stages.map((s) => {
            const cards = data.cards.filter((c) => c.stage === s.key);
            return (
              <div
                key={s.key}
                className="w-60 shrink-0 rounded-lg bg-slate-50 p-2"
                aria-label={`${s.label} stage`}
                role="group"
              >
                <h3 className="mb-2 text-sm font-semibold">
                  {s.label} <span className="text-slate-500">({cards.length})</span>
                </h3>
                <ul className="space-y-2">
                  {cards.map((c) => (
                    <li key={c.application_id} className="rounded border border-slate-200 bg-white p-2 text-sm">
                      <b>{displayName(c.full_name ?? "")}</b>
                      {!FINAL.has(c.stage) && c.status !== "INVITED" && (
                        <div className="mt-1 space-y-1">
                          <input
                            className="w-full rounded border border-slate-300 p-1 text-xs"
                            placeholder="Note (optional)"
                            aria-label={`Note for ${displayName(c.full_name ?? "")}`}
                            value={notes[c.application_id] ?? ""}
                            onChange={(e) => setNotes((n) => ({ ...n, [c.application_id]: e.target.value }))}
                          />
                          <select
                            className="w-full rounded border border-slate-300 p-1 text-xs"
                            aria-label={`Move ${displayName(c.full_name ?? "")} to`}
                            value=""
                            disabled={busy === c.application_id}
                            onChange={(e) => e.target.value && move(c, e.target.value)}
                          >
                            <option value="">Move to…</option>
                            {data.stages
                              .filter((t) => t.key !== c.stage)
                              .map((t) => (
                                <option key={t.key} value={t.key}>
                                  {t.label}
                                </option>
                              ))}
                          </select>
                        </div>
                      )}
                      {c.status === "INVITED" && (
                        <div className="text-xs text-slate-600">
                          <p>Invitation not answered yet</p>
                          <button
                            type="button"
                            className="mt-1 font-semibold text-link"
                            disabled={busy === c.application_id}
                            onClick={() => void withdrawInvitation(c)}
                          >
                            Withdraw invitation{" "}
                            <span className="sr-only">to {displayName(c.full_name ?? "")}</span>
                          </button>
                        </div>
                      )}
                      <button
                        type="button"
                        className="mt-1 text-xs font-semibold text-link"
                        aria-expanded={open === c.application_id}
                        onClick={() => setOpen(open === c.application_id ? null : c.application_id)}
                      >
                        History
                      </button>
                      {open === c.application_id && <History id={c.application_id} labels={labels} />}
                      {!FINAL.has(c.stage) && c.status !== "INVITED" && (
                        <button
                          type="button"
                          className="ml-3 mt-1 text-xs font-semibold text-link"
                          aria-expanded={scheduling === c.application_id}
                          onClick={() => setScheduling(scheduling === c.application_id ? null : c.application_id)}
                        >
                          Schedule interview
                        </button>
                      )}
                      <button
                        type="button"
                        className="ml-3 mt-1 text-xs font-semibold text-link"
                        aria-expanded={assessing === c.application_id}
                        onClick={() => setAssessing(assessing === c.application_id ? null : c.application_id)}
                      >
                        Scorecards and notes
                      </button>
                      {assessing === c.application_id && <TeamAssessment applicationId={c.application_id} />}
                      {scheduled[c.application_id] && (
                        <p className="text-xs text-slate-600" role="status">
                          Invitation sent for {new Date(scheduled[c.application_id]).toLocaleString()}
                        </p>
                      )}
                      {scheduling === c.application_id && (
                        <ScheduleInterview
                          applicationId={c.application_id}
                          name={displayName(c.full_name ?? "")}
                          onDone={(m) => {
                            setScheduled((x) => ({ ...x, [c.application_id]: m.starts_at }));
                            setScheduling(null);
                          }}
                        />
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
        </div>
      )}
      {!!data?.closed.length && (
        <p className="mt-2 text-xs text-slate-600">
          Withdrawn or cancelled: {data.closed.map((c) => displayName(c.full_name ?? "")).join(", ")}
        </p>
      )}
      <Btn type="button" sm v="outline" c="mt-2" onClick={load}>
        Refresh
      </Btn>
    </section>
  );
}
