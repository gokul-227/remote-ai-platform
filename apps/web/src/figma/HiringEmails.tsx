"use client";

// Automatic candidate emails (RAP-F-057): the organisation's own text for "received", "moved on to
// interviews" and "not selected", plain text with variables. JobEmailsToggle turns them off per job.
import { useEffect, useState } from "react";
import api, { extractErrorMessage } from "@/lib/api";
import { Btn, Card } from "./rap_kit";

type Template = { event: string; label: string; subject: string; body: string; enabled: boolean; saved: boolean };
const VARIABLES = ["{candidate_name}", "{job_title}", "{organisation}"];

function TemplateForm({ t, onSaved }: { t: Template; onSaved: (t: Template) => void }) {
  const [subject, setSubject] = useState(t.subject);
  const [body, setBody] = useState(t.body);
  const [enabled, setEnabled] = useState(t.saved ? t.enabled : true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const save = async () => {
    setBusy(true);
    setError(null);
    setDone(false);
    try {
      const res = await api.put<Template>(`/companies/me/hiring-emails/${encodeURIComponent(t.event)}`, {
        subject,
        body,
        enabled,
      });
      onSaved(res.data);
      setDone(true);
    } catch (e) {
      setError(extractErrorMessage(e, "We couldn’t save this email."));
    }
    setBusy(false);
  };
  return (
    <fieldset className="mt-3 space-y-1 rounded border border-slate-200 p-3 text-sm">
      <legend className="px-1 font-semibold">
        {t.label}
        <span className="ml-2 font-normal text-slate-500">{t.saved ? (t.enabled ? "On" : "Off") : "Not set up"}</span>
      </legend>
      <label className="block">
        Subject
        <input className="block w-full rounded border border-slate-300 p-1" maxLength={150} value={subject} onChange={(e) => setSubject(e.target.value)} />
      </label>
      <label className="block">
        Message
        <textarea className="block w-full rounded border border-slate-300 p-1" rows={3} maxLength={4000} value={body} onChange={(e) => setBody(e.target.value)} />
      </label>
      <label className="flex items-center gap-2">
        <input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} />
        Send this email automatically
      </label>
      {error && (
        <p role="alert" className="text-red-700">
          {error}
        </p>
      )}
      {done && <p role="status">Saved.</p>}
      <Btn type="button" sm v="outline" disabled={busy} onClick={save}>
        {busy ? "Saving…" : "Save"}
      </Btn>
    </fieldset>
  );
}

export function HiringEmails() {
  const [rows, setRows] = useState<Template[] | null>(null);
  const [none, setNone] = useState(false);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    let live = true;
    api
      .get<Template[]>("/companies/me/hiring-emails")
      .then((r) => live && setRows(Array.isArray(r.data) ? r.data : []))
      .catch(() => live && setNone(true));
    return () => {
      live = false;
    };
  }, []);
  if (none || !rows) return null;
  return (
    <Card c="mb-4" p="p-4">
      <section aria-labelledby="hiring-emails-title">
        <div className="flex items-center justify-between">
          <h2 id="hiring-emails-title">Candidate emails</h2>
          <button type="button" className="text-sm font-semibold text-link" aria-expanded={open} onClick={() => setOpen(!open)}>
            {open ? "Close" : `Edit (${rows.filter((r) => r.saved && r.enabled).length} on)`}
          </button>
        </div>
        <p className="text-sm text-slate-600">
          Your own words when an application is received, moves on to interviews, or is not selected. Plain text; you can use{" "}
          {VARIABLES.join(", ")}. Each is sent once per application, by email and in the app, as the person’s
          notification settings allow.
        </p>
        {open &&
          rows.map((t) => (
            <TemplateForm key={t.event} t={t} onSaved={(saved) => setRows((rs) => (rs ?? []).map((r) => (r.event === saved.event ? saved : r)))} />
          ))}
      </section>
    </Card>
  );
}

export function JobEmailsToggle({ jobId }: { jobId: string }) {
  const url = `/applications/jobs/${encodeURIComponent(jobId)}/status-emails`;
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    api
      .get<{ enabled: boolean }>(url)
      .then((r) => live && setEnabled(r.data?.enabled !== false))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [url]);
  if (enabled === null) return null;
  const change = async (next: boolean) => {
    setError(null);
    try {
      setEnabled((await api.put<{ enabled: boolean }>(url, { enabled: next })).data.enabled);
    } catch (e) {
      setError(extractErrorMessage(e, "We couldn’t change this setting."));
    }
  };
  return (
    <p className="mb-2 text-sm">
      <label className="inline-flex items-center gap-2">
        <input type="checkbox" checked={enabled} onChange={(e) => change(e.target.checked)} />
        Send your candidate emails for this job
      </label>
      {error && (
        <span role="alert" className="ml-2 text-red-700">
          {error}
        </span>
      )}
    </p>
  );
}
