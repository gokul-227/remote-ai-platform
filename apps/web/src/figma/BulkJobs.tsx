"use client";

// Bulk job posting from a CSV file (RAP-F-059): choose a file, check every row, then post the valid ones.
import { useState } from "react";
import api, { extractErrorMessage } from "@/lib/api";
import { Btn, Card } from "./rap_kit";

type Row = { row: number; title: string | null; ok: boolean; errors: string[]; job_id?: string | null };
type Result = { published: number; valid: number; invalid: number; ignored_columns: string[]; rows: Row[] };

export const TEMPLATE =
  "title,description,job_type,experience_level,location,salary_min,salary_max,salary_period,currency,skills\n" +
  'Backend Engineer,"Build and run our APIs.",full_time,senior,Remote,90000,120000,year,USD,Go; Postgres\n';
const MAX_KB = 512;

export function BulkJobs({ onPosted }: { onPosted?: () => void }) {
  const [text, setText] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [preview, setPreview] = useState<Result | null>(null);
  const [done, setDone] = useState<Result | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const choose = async (file: File | undefined) => {
    setPreview(null);
    setDone(null);
    setError(null);
    if (!file) return;
    if (file.size > MAX_KB * 1024) {
      setError(`The file is larger than ${MAX_KB} KB.`);
      return;
    }
    const content = await file.text();
    setName(file.name);
    setText(content);
    setBusy(true);
    try {
      setPreview((await api.post<Result>("/jobs/bulk", { csv: content, publish: false })).data);
    } catch (e) {
      setError(extractErrorMessage(e, "We couldn’t read that file."));
    }
    setBusy(false);
  };
  const publish = async () => {
    if (!text) return;
    setBusy(true);
    setError(null);
    try {
      const res = (await api.post<Result>("/jobs/bulk", { csv: text, publish: true })).data;
      setDone(res);
      setPreview(null);
      onPosted?.();
    } catch (e) {
      setError(extractErrorMessage(e, "We couldn’t post the jobs."));
    }
    setBusy(false);
  };
  const shown = done ?? preview;
  return (
    <Card c="mb-4" p="p-4">
      <section aria-labelledby="bulk-title" className="text-sm">
        <h2 id="bulk-title">Post several jobs from a CSV file</h2>
        <p className="text-slate-600">
          One job per row, up to 200 rows and {MAX_KB} KB. Columns: title and description (required), and job_type,
          experience_level, location, salary_min, salary_max, salary_period, currency, skills (separated by ;).{" "}
          <a
            className="font-semibold text-link"
            href={"data:text/csv;charset=utf-8," + encodeURIComponent(TEMPLATE)}
            download="jobs-template.csv"
          >
            Download a template
          </a>
        </p>
        <label className="mt-2 block">
          CSV file
          <input type="file" accept=".csv,text/csv" className="block" onChange={(e) => choose(e.target.files?.[0])} />
        </label>
        {busy && <p role="status">Checking…</p>}
        {error && (
          <p role="alert" className="text-red-700">
            {error}
          </p>
        )}
        {shown && (
          <div className="mt-3">
            <p role="status">
              {done
                ? `Posted ${done.published} job${done.published === 1 ? "" : "s"}; ${done.invalid} row${done.invalid === 1 ? "" : "s"} not posted.`
                : `${name}: ${shown.valid} ready to post, ${shown.invalid} with problems.`}
            </p>
            {shown.ignored_columns.length > 0 && (
              <p className="text-xs text-slate-600">Ignored columns: {shown.ignored_columns.join(", ")}</p>
            )}
            <table className="mt-2 w-full">
              <thead>
                <tr className="text-left">
                  <th scope="col">Row</th>
                  <th scope="col">Title</th>
                  <th scope="col">Result</th>
                </tr>
              </thead>
              <tbody>
                {shown.rows.map((r) => (
                  <tr key={r.row}>
                    <td>{r.row}</td>
                    <td>{r.title || "—"}</td>
                    <td className={r.ok ? "" : "text-red-700"}>
                      {r.ok ? (done ? (r.job_id ? "Posted" : "Ready") : "Ready") : r.errors.join("; ")}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {preview && preview.valid > 0 && (
              <Btn type="button" sm c="mt-2" disabled={busy} onClick={publish}>
                Post {preview.valid} job{preview.valid === 1 ? "" : "s"}
              </Btn>
            )}
          </div>
        )}
      </section>
    </Card>
  );
}
