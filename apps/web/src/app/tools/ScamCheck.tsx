"use client";
import { useState } from "react";
import { FLAGS, SOURCES, hintsFromText, verdict } from "./scam";

const field = "mt-2 mb-4 min-w-0 max-w-full w-full rounded-xl border border-slate-400 bg-surface p-3 font-normal";

/** The checklist. Answers and pasted text stay in this tab; nothing is sent anywhere. */
export function ScamCheck() {
  const [answers, setAnswers] = useState<Record<string, boolean>>({});
  const [ad, setAd] = useState("");
  const hints = new Set(hintsFromText(ad));
  const yes = FLAGS.filter((f) => answers[f.id]).length;
  const result = verdict(yes);
  return (
    <>
      <p className="mb-4">Answer each question about the job. Your answers and any text you paste stay in this tab.</p>
      <label className="font-semibold">
        Optional: paste the job ad or message to highlight likely warning signs
        <textarea className={field} rows={5} value={ad} onChange={(e) => setAd(e.target.value)} />
      </label>
      <fieldset>
        <legend className="mb-2 font-bold">Warning signs</legend>
        <ol className="grid gap-3">
          {FLAGS.map((f) => (
            <li key={f.id} className="rounded-xl border border-slate-200 p-3">
              <label className="flex gap-3 font-semibold">
                <input
                  type="checkbox"
                  className="mt-1 h-5 w-5"
                  checked={!!answers[f.id]}
                  onChange={(e) => setAnswers({ ...answers, [f.id]: e.target.checked })}
                />
                <span>
                  {f.question}
                  {hints.has(f.id) && (
                    <span className="ml-2 rounded-full bg-amber-100 px-2 py-0.5 text-xs text-amber-900">
                      Your text mentions this
                    </span>
                  )}
                </span>
              </label>
              <p className="mt-1 text-sm text-slate-700">
                {f.why}{" "}
                {f.sources.map((s, i) => (
                  <span key={s}>
                    {i > 0 && " · "}
                    <a className="underline" href={SOURCES[s].url} target="_blank" rel="noopener noreferrer">
                      Source: {SOURCES[s].name}
                    </a>
                  </span>
                ))}
              </p>
            </li>
          ))}
        </ol>
      </fieldset>
      <p
        role="status"
        aria-live="polite"
        className={`mt-4 rounded-xl p-4 font-semibold ${
          result.level === "many" ? "bg-red-50 text-red-900" : result.level === "some" ? "bg-amber-50 text-amber-900" : "bg-emerald-50 text-emerald-900"
        }`}
      >
        {result.text}
      </p>
      <p className="mt-3 text-sm text-slate-700">
        A checklist cannot prove a job is real. It only shows the warning signs official fraud advice names.
      </p>
    </>
  );
}
