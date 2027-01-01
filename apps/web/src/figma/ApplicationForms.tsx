"use client";

// Reusable application forms (RAP-F-058): the organisation's library of screening question sets, and
// attaching one to a job (its questions are copied, so later edits do not change the job).
import { useEffect, useState } from "react";
import api, { extractErrorMessage } from "@/lib/api";
import { Btn, Card } from "./rap_kit";
import type { ScreeningQ } from "./ScreeningField";
import { sure } from "./sure";

export type Form = { id: string; name: string; questions: ScreeningQ[] };
type Draft = { question: string; type: NonNullable<ScreeningQ["type"]>; required: boolean; options: string; min: string; max: string };

const TYPES: [Draft["type"], string][] = [
  ["text", "Text"],
  ["choice", "Choice"],
  ["number", "Number"],
  ["yes_no", "Yes or no"],
  ["file", "File"],
];
const MAX_QUESTIONS = 5;
const blank = (): Draft => ({ question: "", type: "text", required: true, options: "", min: "", max: "" });

export function toQuestions(drafts: Draft[]): ScreeningQ[] {
  return drafts
    .filter((d) => d.question.trim().length >= 3)
    .map((d, i) => ({
      id: `q${i + 1}`,
      question: d.question.trim(),
      required: d.required,
      type: d.type,
      options:
        d.type === "choice"
          ? d.options
              .split(/\n|,/)
              .map((o) => o.trim())
              .filter(Boolean)
          : [],
      min_value: d.type === "number" && d.min !== "" ? Number(d.min) : null,
      max_value: d.type === "number" && d.max !== "" ? Number(d.max) : null,
    }));
}

const fromQuestion = (q: ScreeningQ): Draft => ({
  question: q.question,
  type: q.type ?? "text",
  required: q.required !== false,
  options: (q.options ?? []).join("\n"),
  min: q.min_value != null ? String(q.min_value) : "",
  max: q.max_value != null ? String(q.max_value) : "",
});

function FormEditor({ form, onDone }: { form?: Form; onDone: () => void }) {
  const [name, setName] = useState(form?.name ?? "");
  const [drafts, setDrafts] = useState<Draft[]>(form ? form.questions.map(fromQuestion) : [blank()]);
  const [error, setError] = useState<string | null>(null);
  const set = (i: number, patch: Partial<Draft>) => setDrafts((ds) => ds.map((d, j) => (j === i ? { ...d, ...patch } : d)));
  const save = async () => {
    setError(null);
    try {
      const body = { name: name.trim(), questions: toQuestions(drafts) };
      if (form) await api.put(`/companies/me/application-forms/${encodeURIComponent(form.id)}`, body);
      else await api.post("/companies/me/application-forms", body);
      onDone();
    } catch (e) {
      setError(extractErrorMessage(e, "We couldn’t save the form."));
    }
  };
  return (
    <div className="mt-2 space-y-2 rounded border border-slate-200 p-3 text-sm">
      <label className="block">
        Form name
        <input className="block w-full rounded border border-slate-300 p-1" maxLength={80} value={name} onChange={(e) => setName(e.target.value)} />
      </label>
      {drafts.map((d, i) => (
        <fieldset key={i} className="space-y-1 rounded bg-slate-50 p-2">
          <legend className="text-xs font-semibold">Question {i + 1}</legend>
          <input
            className="block w-full rounded border border-slate-300 p-1"
            aria-label={`Question ${i + 1}`}
            maxLength={300}
            value={d.question}
            onChange={(e) => set(i, { question: e.target.value })}
          />
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <label>
              Type{" "}
              <select
                aria-label={`Type of question ${i + 1}`}
                className="rounded border border-slate-300 p-1"
                value={d.type}
                onChange={(e) => set(i, { type: e.target.value as Draft["type"] })}
              >
                {TYPES.map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </label>
            <label className="inline-flex items-center gap-1">
              <input type="checkbox" checked={d.required} onChange={(e) => set(i, { required: e.target.checked })} />
              Required
            </label>
            <button
              type="button"
              className="text-link"
              aria-label={`Remove question ${i + 1}`}
              onClick={() => setDrafts((ds) => ds.filter((_, j) => j !== i))}
            >
              Remove
            </button>
          </div>
          {d.type === "choice" && (
            <label className="block text-xs">
              Options, one per line (2 to 10)
              <textarea
                className="block w-full rounded border border-slate-300 p-1"
                rows={3}
                value={d.options}
                onChange={(e) => set(i, { options: e.target.value })}
              />
            </label>
          )}
          {d.type === "number" && (
            <div className="flex gap-2 text-xs">
              <label>
                Smallest{" "}
                <input type="number" className="w-24 rounded border border-slate-300 p-1" value={d.min} onChange={(e) => set(i, { min: e.target.value })} />
              </label>
              <label>
                Largest{" "}
                <input type="number" className="w-24 rounded border border-slate-300 p-1" value={d.max} onChange={(e) => set(i, { max: e.target.value })} />
              </label>
            </div>
          )}
        </fieldset>
      ))}
      {drafts.length < MAX_QUESTIONS && (
        <button type="button" className="text-sm font-semibold text-link" onClick={() => setDrafts([...drafts, blank()])}>
          Add a question
        </button>
      )}
      {error && (
        <p role="alert" className="text-red-700">
          {error}
        </p>
      )}
      <div className="flex gap-2">
        <Btn type="button" sm onClick={save}>
          Save form
        </Btn>
        <Btn type="button" sm v="outline" onClick={onDone}>
          Cancel
        </Btn>
      </div>
    </div>
  );
}

export function ApplicationForms() {
  const [forms, setForms] = useState<Form[] | null>(null);
  const [none, setNone] = useState(false);
  const [editing, setEditing] = useState<string | null>(null); // form id, or "new"
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    let live = true;
    api
      .get<Form[]>("/companies/me/application-forms")
      .then((r) => live && setForms(Array.isArray(r.data) ? r.data : []))
      .catch(() => live && setNone(true));
    return () => {
      live = false;
    };
  }, [tick]);
  if (none || !forms) return null;
  const done = () => {
    setEditing(null);
    setTick((t) => t + 1);
  };
  const remove = async (f: Form) => {
    if (!(await sure(`Delete the form “${f.name}”?`, "Delete form", "Jobs that use it keep their questions."))) return;
    try {
      await api.delete(`/companies/me/application-forms/${encodeURIComponent(f.id)}`);
      done();
    } catch (e) {
      setError(extractErrorMessage(e, "We couldn’t delete the form."));
    }
  };
  return (
    <Card c="mb-4" p="p-4">
      <section aria-labelledby="forms-title">
        <div className="flex items-center justify-between">
          <h2 id="forms-title">Application forms</h2>
          {editing === null && (
            <Btn type="button" sm v="outline" onClick={() => setEditing("new")}>
              New form
            </Btn>
          )}
        </div>
        <p className="text-sm text-slate-600">
          Reusable screening questions (text, choice, number, yes or no, file). Use one on a job from its Pipeline.
        </p>
        {error && (
          <p role="alert" className="text-sm text-red-700">
            {error}
          </p>
        )}
        {editing === "new" && <FormEditor onDone={done} />}
        <ul className="mt-2 space-y-1 text-sm">
          {forms.map((f) => (
            <li key={f.id}>
              <span className="font-semibold">{f.name}</span>{" "}
              <span className="text-slate-500">
                ({f.questions.length} question{f.questions.length === 1 ? "" : "s"})
              </span>
              <button type="button" className="ml-3 text-link" onClick={() => setEditing(f.id)}>
                Edit
              </button>
              <button type="button" className="ml-3 text-link" onClick={() => remove(f)}>
                Delete
              </button>
              {editing === f.id && <FormEditor form={f} onDone={done} />}
            </li>
          ))}
        </ul>
      </section>
    </Card>
  );
}

export function UseFormOnJob({ jobId, hasApplications }: { jobId: string; hasApplications: boolean }) {
  const [forms, setForms] = useState<Form[]>([]);
  const [pick, setPick] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  useEffect(() => {
    let live = true;
    api
      .get<Form[]>("/companies/me/application-forms")
      .then((r) => live && setForms(Array.isArray(r.data) ? r.data.filter((f) => f?.id && Array.isArray(f.questions)) : []))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, []);
  if (!forms.length) return null;
  const attach = async () => {
    try {
      const res = await api.post<ScreeningQ[]>(`/applications/jobs/${encodeURIComponent(jobId)}/form`, { form_id: pick });
      setMsg({ ok: true, text: `This job now asks ${res.data.length} question${res.data.length === 1 ? "" : "s"}.` });
    } catch (e) {
      setMsg({ ok: false, text: extractErrorMessage(e, "We couldn’t use that form.") });
    }
  };
  return (
    <div className="mb-2 flex flex-wrap items-center gap-2 text-sm">
      <label>
        Application form{" "}
        <select className="rounded border border-slate-300 p-1" value={pick} onChange={(e) => setPick(e.target.value)} disabled={hasApplications}>
          <option value="">Choose a form…</option>
          {forms.map((f) => (
            <option key={f.id} value={f.id}>
              {f.name}
            </option>
          ))}
        </select>
      </label>
      <Btn type="button" sm v="outline" disabled={!pick || hasApplications} onClick={attach}>
        Use for this job
      </Btn>
      {hasApplications && <span className="text-xs text-slate-500">Questions stay fixed once people have applied.</span>}
      {msg && (
        <span role={msg.ok ? "status" : "alert"} className={msg.ok ? "text-slate-700" : "text-red-700"}>
          {msg.text}
        </span>
      )}
    </div>
  );
}
