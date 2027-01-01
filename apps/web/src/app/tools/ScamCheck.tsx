"use client";
import { useState } from "react";
import { FLAGS, SOURCES, hintsFromText, verdict } from "./scam";

const HEAD = { none: "Nothing found yet", some: "Stop and check", many: "This looks like a scam" } as const;

/** The checklist: tap what you noticed. Answers and pasted text stay in this tab; nothing is sent anywhere. */
export function ScamCheck() {
  const [answers, setAnswers] = useState<Record<string, boolean>>({});
  const [ad, setAd] = useState("");
  const hints = new Set(hintsFromText(ad));
  const yes = FLAGS.filter((f) => answers[f.id]);
  const result = verdict(yes.length);
  return (
    <div className="rap-sc">
      <div className="rap-sc-says" data-level={result.level}>
        <b aria-hidden="true">{yes.length}</b>
        <div role="status" aria-live="polite">
          <strong>{HEAD[result.level]}</strong>
          <span>{result.text}</span>
        </div>
      </div>
      <fieldset>
        <legend>What did you notice?</legend>
        <ul>
          {FLAGS.map((f) => (
            <li key={f.id}>
              <label data-hint={hints.has(f.id) || undefined}>
                <input
                  type="checkbox"
                  checked={!!answers[f.id]}
                  onChange={(e) => setAnswers({ ...answers, [f.id]: e.target.checked })}
                />
                <span>
                  <b>{f.label}</b>
                  {f.hint && <small>{f.hint}</small>}
                  {hints.has(f.id) && <em>Your text mentions this</em>}
                </span>
              </label>
            </li>
          ))}
        </ul>
      </fieldset>
      <label className="rap-sc-paste">
        Or paste the job ad: we mark what it mentions
        <textarea rows={4} value={ad} onChange={(e) => setAd(e.target.value)} />
        <small>Your text stays in this tab.</small>
      </label>
      {yes.length > 0 && (
        <section className="rap-sc-why" aria-labelledby="sc-why">
          <h2 id="sc-why">Why it matters</h2>
          <ul>
            {yes.map((f) => (
              <li key={f.id}>
                <b>{f.label}</b>
                <p>{f.why}</p>
                {f.sources.map((s) => (
                  <a key={s} href={SOURCES[s].url} target="_blank" rel="noopener noreferrer">
                    {SOURCES[s].name}
                  </a>
                ))}
              </li>
            ))}
          </ul>
        </section>
      )}
      <p className="rap-sc-note">A checklist cannot prove that a job is real. It shows the signs official fraud advice names.</p>
    </div>
  );
}
