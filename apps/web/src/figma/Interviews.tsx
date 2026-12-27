"use client";

// Interviews linked to an application (RAP-F-051): the organisation schedules one from the pipeline; the
// applicant sees it on the application. Either side can add it to a calendar (.ics download).
import { useEffect, useState } from "react";
import api, { extractErrorMessage } from "@/lib/api";
import { Btn } from "./rap_kit";

export type Interview = { id: string; title: string; starts_at: string; ends_at: string; status: string };

const fmt = (iso: string) =>
  new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });

export async function downloadIcs(id: string) {
  const res = await api.get<Blob>(`/meetings/${encodeURIComponent(id)}/ics`, { responseType: "blob" });
  const url = URL.createObjectURL(res.data);
  const a = document.createElement("a");
  a.href = url;
  a.download = `interview-${id}.ics`;
  a.click();
  URL.revokeObjectURL(url);
}

export function InterviewList({ applicationId }: { applicationId: string }) {
  const [rows, setRows] = useState<Interview[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    api
      .get<Interview[]>(`/applications/${encodeURIComponent(applicationId)}/interviews`)
      .then((r) => setRows(Array.isArray(r.data) ? r.data : []))
      .catch(() => setRows([]));
  }, [applicationId]);
  if (!rows?.length) return null;
  return (
    <section className="mt-5" aria-labelledby="interviews-title">
      <h3 id="interviews-title">Interviews</h3>
      {error && (
        <p role="alert" className="text-sm text-red-700">
          {error}
        </p>
      )}
      <ul className="mt-2 space-y-2 text-sm">
        {rows.map((m) => (
          <li key={m.id} className="flex flex-wrap items-center gap-2">
            <span>
              <b>{m.title}</b> · {fmt(m.starts_at)}
              {m.status === "CANCELLED" ? " · cancelled" : ""}
            </span>
            {m.status !== "CANCELLED" && (
              <Btn
                type="button"
                sm
                v="outline"
                onClick={() => downloadIcs(m.id).catch((e) => setError(extractErrorMessage(e, "We couldn’t create the calendar file.")))}
              >
                Add to calendar
              </Btn>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

export function ScheduleInterview({
  applicationId,
  name,
  onDone,
}: {
  applicationId: string;
  name: string;
  onDone: (m: Interview) => void;
}) {
  const [when, setWhen] = useState("");
  const [minutes, setMinutes] = useState(45);
  const [agenda, setAgenda] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submit = async () => {
    const start = new Date(when);
    if (!when || Number.isNaN(start.getTime())) {
      setError("Choose a date and time.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await api.post<Interview>(`/applications/${encodeURIComponent(applicationId)}/interviews`, {
        starts_at: start.toISOString(),
        ends_at: new Date(start.getTime() + minutes * 60_000).toISOString(),
        agenda: agenda.trim() || null,
      });
      onDone(res.data);
    } catch (e) {
      setError(extractErrorMessage(e, "We couldn’t schedule the interview."));
    }
    setBusy(false);
  };
  return (
    <div className="mt-2 space-y-1 rounded border border-slate-200 p-2 text-xs" role="group" aria-label={`Schedule an interview with ${name}`}>
      <label className="block">
        Date and time
        <input
          type="datetime-local"
          className="block w-full rounded border border-slate-300 p-1"
          value={when}
          onChange={(e) => setWhen(e.target.value)}
        />
      </label>
      <label className="block">
        Length
        <select className="block w-full rounded border border-slate-300 p-1" value={minutes} onChange={(e) => setMinutes(Number(e.target.value))}>
          {[30, 45, 60, 90].map((n) => (
            <option key={n} value={n}>
              {n} minutes
            </option>
          ))}
        </select>
      </label>
      <label className="block">
        Agenda (optional)
        <textarea className="block w-full rounded border border-slate-300 p-1" rows={2} value={agenda} onChange={(e) => setAgenda(e.target.value)} />
      </label>
      {error && (
        <p role="alert" className="text-red-700">
          {error}
        </p>
      )}
      <Btn type="button" sm v="primary" disabled={busy} onClick={submit}>
        {busy ? "Scheduling…" : "Send invitation"}
      </Btn>
    </div>
  );
}
