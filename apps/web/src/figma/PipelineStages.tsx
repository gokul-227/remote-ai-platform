"use client";

// Edit the working stages of one job's pipeline. Applied, Hired and Rejected are fixed; the API refuses
// to drop a stage that still holds people, and its message says which one.
import { useState } from "react";
import api, { extractErrorMessage } from "@/lib/api";
import { Btn, Modal, inputCls } from "./rap_kit";

type Stage = { key: string; label: string };
const FIXED = new Set(["applied", "hired", "rejected"]);
const MAX = 8;

/** A key the API accepts (a-z, 0-9, _; starts with a letter) that no other stage uses. */
export function stageKey(label: string, taken: string[]): string {
  const base =
    label
      .normalize("NFKD")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/^[^a-z]+|_+$/g, "")
      .slice(0, 20) || "stage";
  const used = new Set([...taken, ...Array.from(FIXED)]);
  let key = base;
  for (let n = 2; used.has(key); n++) key = `${base}_${n}`;
  return key;
}

export function PipelineStages({ jobId, stages, onSaved }: { jobId: string; stages: Stage[]; onSaved: () => void }) {
  const [rows, setRows] = useState<Stage[] | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const start = () => {
    setError("");
    setRows(stages.filter((s) => !FIXED.has(s.key)));
  };
  const swap = (i: number, by: number) =>
    setRows((r) => {
      if (!r || !r[i + by]) return r;
      const next = [...r];
      [next[i], next[i + by]] = [next[i + by], next[i]];
      return next;
    });
  const save = async () => {
    if (!rows) return;
    setBusy(true);
    setError("");
    const working: Stage[] = [];
    for (const r of rows) {
      const label = r.label.trim();
      const keys = [...rows.map((x) => x.key), ...working.map((x) => x.key)].filter(Boolean);
      working.push({ key: r.key || stageKey(label, keys), label });
    }
    try {
      await api.put(`/applications/jobs/${encodeURIComponent(jobId)}/stages`, { working });
      setRows(null);
      onSaved();
    } catch (e) {
      setError(extractErrorMessage(e, "We couldn’t save the stages."));
    }
    setBusy(false);
  };
  return (
    <>
      <Btn type="button" sm v="outline" c="mb-3" onClick={start}>
        Edit stages
      </Btn>
      {rows && (
        <Modal open onClose={() => setRows(null)} title="Edit stages">
          <p className="mb-3 text-sm text-slate-600">
            Every pipeline starts with Applied and ends with Hired or Rejected. You choose the steps in between.
          </p>
          <ol className="grid gap-2">
            {rows.map((r, i) => {
              const name = r.label || `stage ${i + 1}`;
              return (
                <li key={r.key || `new-${i}`} className="flex flex-wrap items-center gap-2">
                  <input
                    className={`${inputCls} min-w-0 flex-1`}
                    aria-label={`Name of stage ${i + 1}`}
                    maxLength={40}
                    value={r.label}
                    onChange={(e) => setRows(rows.map((x, k) => (k === i ? { ...x, label: e.target.value } : x)))}
                  />
                  <Btn type="button" sm v="ghost" disabled={i === 0} aria-label={`Move ${name} earlier`} onClick={() => swap(i, -1)}>
                    ↑
                  </Btn>
                  <Btn
                    type="button"
                    sm
                    v="ghost"
                    disabled={i === rows.length - 1}
                    aria-label={`Move ${name} later`}
                    onClick={() => swap(i, 1)}
                  >
                    ↓
                  </Btn>
                  <Btn
                    type="button"
                    sm
                    v="ghost"
                    disabled={rows.length === 1}
                    aria-label={`Remove ${name}`}
                    onClick={() => setRows(rows.filter((_, k) => k !== i))}
                  >
                    Remove
                  </Btn>
                </li>
              );
            })}
          </ol>
          {rows.length < MAX && (
            <Btn type="button" sm v="outline" c="mt-3" onClick={() => setRows([...rows, { key: "", label: "" }])}>
              Add stage
            </Btn>
          )}
          {error && (
            <p role="alert" className="mt-3 text-sm text-red-700">
              {error}
            </p>
          )}
          <div className="mt-4 flex justify-end gap-2">
            <Btn type="button" v="gray" onClick={() => setRows(null)}>
              Cancel
            </Btn>
            <Btn type="button" disabled={busy || rows.some((r) => !r.label.trim())} onClick={() => void save()}>
              {busy ? "Saving…" : "Save stages"}
            </Btn>
          </div>
        </Modal>
      )}
    </>
  );
}
