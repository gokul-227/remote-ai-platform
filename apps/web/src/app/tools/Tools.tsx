"use client";
import { useState } from "react";
import Link from "@/components/QuietLink";
import { ShareSheet } from "@/components/ShareSheet";
import { PLACES, topicBySlug } from "@/lib/seo";
import type { Snapshot } from "@/lib/landingSnapshot";
import { ROLES } from "@/lib/landing";
import { rememberReturnTo } from "@/lib/returnTo";
import { useAuth } from "@/lib/auth";
import { keywords, review } from "./checks";
import { resumeText } from "./resume";

const field = "mt-2 mb-4 min-w-0 max-w-full w-full rounded-xl border border-slate-400 bg-surface p-3 font-normal";
const action = "inline-block rounded-full bg-blue-700 px-5 py-3 font-semibold text-white hover:bg-blue-800";

export function TextTool({ resume }: { resume: boolean }) {
  const { user } = useAuth();
  const [text, setText] = useState("");
  const [job, setJob] = useState("");
  const [status, setStatus] = useState("");
  const busy = status === "Reading file…";
  const [failed, setFailed] = useState(false);
  const report = resume && !busy && !failed && text.trim() ? review(text, job) : null;
  const terms = keywords(job);
  async function read(file: File) {
    setStatus("Reading file…");
    try {
      setText(await resumeText(file));
      setFailed(false);
      setStatus("Check the extracted text below before reviewing your score.");
    } catch {
      setFailed(true);
      setStatus(
        "Couldn’t read this file. Choose a text-based PDF (up to 30 pages) or DOCX under 5 MB, or edit the text below to review it.",
      );
    }
  }
  return (
    <>
      <p className="mb-4">
        Your text stays in this tab. Sharing includes only the {resume ? "score" : "number of terms"} and a link to this
        tool.
      </p>
      {resume && (
        <>
          <label className="font-semibold">
            Choose a PDF or DOCX (5 MB max)
            <input
              type="file"
              accept=".pdf,.docx"
              className={field}
              disabled={busy}
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (file) void read(file);
              }}
            />
          </label>
          <p role="status">{status}</p>
          <label className="font-semibold">
            Resume text
            <textarea
              disabled={busy}
              maxLength={60000}
              rows={7}
              spellCheck={false}
              className={field}
              value={text}
              onChange={(e) => {
                setText(e.target.value);
                setStatus("");
                setFailed(false);
              }}
            />
          </label>
        </>
      )}
      <label className="font-semibold">
        Job description{resume ? " (optional)" : ""}
        <textarea
          maxLength={40000}
          rows={resume ? 4 : 9}
          className={field}
          spellCheck={false}
          value={job}
          onChange={(e) => setJob(e.target.value)}
        />
      </label>
      {report && (
        <section>
          <h2 className="text-xl font-bold">Resume checklist · {report.score}/100</h2>
          <p className="my-2">
            Points earned as a percentage of available points. Keyword matching uses up to 12 terms when supplied. This
            is a writing guide and cannot predict hiring decisions.
          </p>
          {report.checks.map((c) => (
            <div key={c.label} className="border-t border-slate-200 py-3">
              <strong>
                {c.label} · {c.points}/{c.max}
              </strong>
              {c.points < c.max && <p className="break-words">{c.fix}</p>}
            </div>
          ))}
          <ShareSheet
            key={report.score}
            path="/tools/resume-checker"
            summary={"My resume checklist score is " + report.score + "/100."}
            result
            label="Share result"
          />
        </section>
      )}
      {resume ? (
        <>
          <p className="my-3">Choose your file again in profile setup to import it.</p>
          <a
            href={user ? "/#onboarding/resume" : "/#register"}
            onClick={() => {
              if (!user) rememberReturnTo("onboarding/resume");
            }}
            className={action}
          >
            {user ? "Import this resume into my profile" : "Create a free profile from this resume"}
          </a>
        </>
      ) : (
        <>
          <h2 className="text-lg font-bold">Most frequent terms</h2>
          <p>
            {terms.length
              ? "Highlight terms that match your actual work. The number shows how often each occurs."
              : "Paste a description with specific skills or responsibilities to see terms."}
          </p>
          <ul className="my-4 flex flex-wrap gap-2">
            {terms.map(([word, count]) => (
              <li
                className="max-w-full break-words rounded-xl bg-indigo-50 px-3 py-2 font-semibold text-indigo-900"
                key={word}
              >
                {word} · {count}
              </li>
            ))}
          </ul>
          {terms.length > 0 && (
            <ShareSheet
              key={terms.length}
              path="/tools/job-keywords"
              summary={"I found " + terms.length + " key terms to review for my application."}
              result
              label="Share result"
            />
          )}
          <Link className="font-semibold text-link" href="/tools/resume-checker">
            Open the resume checker and paste the requirements there →
          </Link>
        </>
      )}
    </>
  );
}

export function SalaryTool({ groups, updated }: { groups: Snapshot["explorer"]; updated?: string }) {
  const { user, loading } = useAuth();
  const [role, setRole] = useState(ROLES[0]);
  const [place, setPlace] = useState("");
  const title = topicBySlug(role)!.name + " · " + (PLACES.find((p) => p.slug === place)?.name ?? "All locations");
  const results = groups?.[role + (place ? "/" + place : "")]?.filter((g) => g.count >= 5) ?? [];
  const lines = results.map(
    (g) => g.median.toLocaleString("en-US") + " " + g.currency + " per " + g.period + " (" + g.count + " postings)",
  );
  return (
    <>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="min-w-0 font-semibold">
          Role
          <select className={field} value={role} onChange={(e) => setRole(e.target.value)}>
            {ROLES.map((r) => (
              <option key={r} value={r}>
                {topicBySlug(r)!.name}
              </option>
            ))}
          </select>
        </label>
        <label className="min-w-0 font-semibold">
          Location
          <select className={field} value={place} onChange={(e) => setPlace(e.target.value)}>
            <option value="">All locations</option>
            {PLACES.map((p) => (
              <option key={p.slug} value={p.slug}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div aria-live="polite">
        <h2 className="text-xl font-bold">{title}</h2>
        {lines.length ? (
          lines.map((line) => (
            <p className="my-3 rounded-xl bg-teal-50 p-4 text-lg font-bold text-teal-950" key={line}>
              {line}
            </p>
          ))
        ) : (
          <p className="my-3">
            {groups
              ? "Fewer than five comparable salaries. Try another location or role."
              : "Salary data is temporarily unavailable. Browse current listings below."}
          </p>
        )}
      </div>
      <p>
        Median advertised pay from open remote jobs posted in the previous 90 days{updated ? " as of " + updated : ""}.
        We use the midpoint of each range or the single amount provided. Locations reflect wording in listings. Each
        currency and period needs at least five postings.
      </p>
      {lines.length > 0 && (
        <ShareSheet
          result
          key={title}
          path="/tools/salary-explorer"
          summary={title + " · Median advertised pay" + (updated ? " as of " + updated : "") + " — " + lines.join(", ")}
          label="Share result"
        />
      )}
      <div className="mt-5 flex flex-wrap items-center gap-4">
        <Link className="font-semibold text-link" href={"/remote-jobs/" + role + (place ? "/in/" + place : "")}>
          Browse matching jobs →
        </Link>
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
        {!loading && (
          <a
            className={action}
            href={user ? "/#jobs" : "/#register"}
            onClick={() => {
              if (!user) rememberReturnTo("jobs");
            }}
          >
            {user ? "Set up job alerts" : "Sign up free for job alerts"}
          </a>
        )}
      </div>
    </>
  );
}
