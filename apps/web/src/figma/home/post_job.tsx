import { OrgSwitcher } from "../OrgSwitcher";
import { JobHeading, JobBody } from "../JobHeading";
import { useState } from "react";
import { jobPlace } from "@/lib/workStyle";
import { useAuth } from "@/lib/auth";
import api, { extractErrorMessage } from "@/lib/api";
import { useApi, toFigmaJob, statusOf } from "../live";
import { Ic, Btn, Card, cx, inputCls } from "../rap_kit";
import { visit, LoadError, Loading, Page } from "./shared";

export function PostJob() {
  const steps = ["Basics", "Details", "Skills", "Screening", "Review"];
  const [step, setStep] = useState(0);
  const [title, setTitle] = useState("");
  const [kind, setKind] = useState("Contract");
  const [level, setLevel] = useState("Senior");
  const [desc, setDesc] = useState("");
  const [skills, setSkills] = useState<string[]>([]);
  const [skill, setSkill] = useState("");
  const [rate, setRate] = useState("");
  const [hours, setHours] = useState("40");
  const [tz, setTz] = useState("Europe (CET +/- 3h)");
  // Where the job is done (flows.md broken #1): remote from a region, or a place for hybrid and on-site.
  const [workplace, setWorkplace] = useState<"remote" | "hybrid" | "onsite">("remote");
  const [place, setPlace] = useState("");
  const [period, setPeriod] = useState("hour");
  const [currency, setCurrency] = useState("USD");
  const [orgName, setOrgName] = useState("");
  // Up to 5 screening questions every applicant answers.
  const [questions, setQuestions] = useState<{ question: string; required: boolean }[]>([]);
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const { user } = useAuth();
  const company = useApi<any>("/companies/me");
  // No organisation page yet: the form asks for the name it posts under and makes the page on publish,
  // so nobody fills a separate form first (flows.md broken #4).
  const needsOrg = !company.loading && !company.data && (!company.error || statusOf(company.error) === 404);
  const coName = company.data?.name || orgName.trim() || user?.full_name || "Your organisation";
  const r = rate ? Number(rate) : undefined;
  const remote = workplace === "remote";
  const posting = {
    title: title.trim(),
    description: desc.trim(),
    job_type: ({ Contract: "contract", "Full-time": "full-time", "Fixed price project": "freelance" } as any)[kind],
    experience_level: ({ Mid: "mid", Senior: "senior", Staff: "lead", Principal: "lead" } as any)[level],
    skills,
    remote_preference: tz,
    salary_min: r,
    salary_max: r,
    salary_period: r ? period : undefined,
    currency,
    timeline: hours ? `${hours} hrs/week` : undefined,
    is_remote: remote,
    workplace_type: workplace,
    location: remote ? (place.trim() ? `Remote, ${place.trim()}` : "Remote") : place.trim(),
    screening_questions: questions
      .filter((q) => q.question.trim().length >= 3)
      .map((q, i) => ({ id: `q${i + 1}`, question: q.question.trim(), required: q.required })),
  };
  const preview = toFigmaJob({ ...posting, id: "", company_name: coName, company_logo: company.data?.logo_url });
  // What a step still needs (flows.md broken #5): Continue says so instead of moving on.
  const missing = (i: number) => {
    if (i === 0) {
      if (needsOrg && !coName.trim()) return "Add the name this job is posted under.";
      if (title.trim().length < 2) return "Add a job title.";
      if (!desc.trim()) return "Add a description of the job.";
    }
    if (i === 1) {
      if (!remote && !place.trim()) return "Add where the job is (city and country).";
      if (rate && !(Number(rate) > 0)) return "Enter the pay as a number, or leave it empty.";
    }
    return "";
  };
  // The field a message is about, focused so the poster lands on it (phones show it above the fold).
  const FIELD: Record<string, string> = {
    "Add the name this job is posted under.": "pj-org-name",
    "Add a job title.": "pj-job-title",
    "Add a description of the job.": "pj-description",
    "Add where the job is (city and country).": "pj-place",
    "Enter the pay as a number, or leave it empty.": "pj-pay",
  };
  const focusField = (m: string) => requestAnimationFrame(() => document.getElementById(FIELD[m] || "")?.focus());
  const next = () => {
    const m = missing(step);
    setErr(m);
    if (m) focusField(m);
    else setStep(step + 1);
  };
  const publish = async () => {
    const bad = [0, 1].find((i) => missing(i));
    if (bad !== undefined) {
      setErr(missing(bad));
      setStep(bad);
      focusField(missing(bad));
      return;
    }
    setBusy(true);
    setErr("");
    try {
      if (needsOrg) {
        await api.post("/companies/me", { name: coName.trim().slice(0, 255) });
        company.reload();
      }
      await api.post("/jobs", posting);
      setDone(true);
    } catch (e) {
      setErr(extractErrorMessage(e, "We couldn't publish this job."));
    } finally {
      setBusy(false);
    }
  };
  const lbl = "mb-1 block text-sm font-semibold";
  const sub = "Describe the role, set the budget and publish. Applicants are ranked by match score.";
  // Every state keeps the page's one h1 (F090), not only the form.
  if (company.loading || (company.error && statusOf(company.error) !== 404))
    return (
      <Page art="hiring" title="Post a job" sub={sub}>
        {company.loading ? (
          <Loading text="Loading your organisation…" />
        ) : (
          <LoadError what="your organisation" error={company.error} onRetry={company.reload} />
        )}
      </Page>
    );
  return (
    <Page art="hiring" title="Post a job" sub={sub} w="max-w-none">
      {!needsOrg && <OrgSwitcher />}
      <div className="hiring-guide">
        <Card c="hiring-steps" p="p-2">
          {steps.map((x, i) => (
            <button
              key={x}
              aria-current={i === step ? "step" : undefined}
              disabled={done || busy}
              onClick={() => {
                // Jumping ahead still stops at the first step that needs something.
                const bad = [0, 1].find((k) => k < i && missing(k));
                setErr(bad !== undefined ? missing(bad) : "");
                setStep(bad !== undefined ? bad : i);
              }}
              className={cx(
                "flex items-center gap-2  rounded-lg px-3 py-2 text-left text-sm font-semibold",
                i === step ? "bg-brand-soft text-link" : "text-slate-700 hover:bg-slate-100",
              )}
            >
              <span
                className={cx(
                  "flex h-7 w-7 items-center justify-center rounded-full text-xs font-bold",
                  i < step
                    ? "bg-brand text-white"
                    : i === step
                      ? "border-2 border-brand text-link"
                      : "bg-slate-200 text-slate-600",
                )}
              >
                {i < step ? <Ic n="check" s={14} /> : i + 1}
              </span>
              {x}
            </button>
          ))}
        </Card>
        <Card c="rounded-xl" p="p-4">
          {done ? (
            <div className="py-10 text-center">
              <span className="rap-celebrate mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-full bg-brand-soft text-link">
                <Ic n="check" s={28} />
              </span>
              <h2 className="text-xl font-bold">Job published</h2>
              <p className="mt-1 text-sm text-slate-500">
                Your role is live. Candidates are ranked by explainable match as they apply.
              </p>
              <div className="mt-4 flex flex-wrap justify-center gap-2">
                <Btn v="primary" icon="users" onClick={() => visit("candidates")}>
                  View candidates
                </Btn>
                <Btn
                  v="outline"
                  onClick={() => {
                    setDone(false);
                    setStep(0);
                    setTitle("");
                    setDesc("");
                    setSkills([]);
                    setSkill("");
                    setQuestions([]);
                    setRate("");
                    setHours("40");
                    setTz("Europe (CET +/- 3h)");
                    setWorkplace("remote");
                    setPlace("");
                    setPeriod("hour");
                    setLevel("Senior");
                    setKind("Contract");
                  }}
                >
                  Post another
                </Btn>
              </div>
            </div>
          ) : (
            <>
              <h2 className="mb-4 text-xl font-bold">{steps[step]}</h2>
              {step === 0 && (
                <div className="space-y-4">
                  {needsOrg && (
                    <div>
                      <label className={lbl} htmlFor="pj-org-name">
                        Posted by
                      </label>
                      <input
                        id="pj-org-name"
                        value={orgName}
                        placeholder={user?.full_name || "Organisation name"}
                        onChange={(e) => setOrgName(e.target.value)}
                        aria-describedby="pj-org-hint"
                        className={inputCls}
                      />
                      <p id="pj-org-hint" className="mt-1 text-sm text-slate-500">
                        Your organisation&apos;s name, or your own name when you hire for yourself. Publishing sets up
                        its page; add a logo and details later.
                      </p>
                    </div>
                  )}
                  <div>
                    <label className={lbl} htmlFor="pj-job-title">
                      Job title
                    </label>
                    <input
                      id="pj-job-title"
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      className={inputCls}
                    />
                  </div>
                  <div className="grid gap-4 grid-cols-1 xl:grid-cols-2">
                    <label className="block">
                      <span className={lbl}>Engagement</span>
                      <select value={kind} onChange={(e) => setKind(e.target.value)} className={inputCls}>
                        <option>Contract</option>
                        <option>Full-time</option>
                        <option>Fixed price project</option>
                      </select>
                    </label>
                    <label className="block">
                      <span className={lbl}>Seniority</span>
                      <select value={level} onChange={(e) => setLevel(e.target.value)} className={inputCls}>
                        <option>Mid</option>
                        <option>Senior</option>
                        <option>Staff</option>
                        <option>Principal</option>
                      </select>
                    </label>
                  </div>
                  <div>
                    <label className={lbl} htmlFor="pj-description">
                      Description
                    </label>
                    <textarea
                      id="pj-description"
                      value={desc}
                      onChange={(e) => setDesc(e.target.value)}
                      rows={8}
                      className={cx(inputCls, "h-auto py-2")}
                    />
                  </div>
                </div>
              )}
              {step === 1 && (
                <div className="space-y-4">
                  <fieldset>
                    <legend className={lbl}>Workplace</legend>
                    <div className="rap-pj-choices" role="radiogroup" aria-label="Workplace">
                      {(
                        [
                          ["remote", "Remote"],
                          ["hybrid", "Hybrid"],
                          ["onsite", "On-site"],
                        ] as const
                      ).map(([v, l]) => (
                        <label key={v} className={cx("rap-pj-choice", workplace === v && "on")}>
                          <input
                            type="radio"
                            name="pj-workplace"
                            value={v}
                            checked={workplace === v}
                            onChange={() => setWorkplace(v)}
                          />
                          {l}
                        </label>
                      ))}
                    </div>
                  </fieldset>
                  <div>
                    <label className={lbl} htmlFor="pj-place">
                      {remote ? "Where people can work from (optional)" : "Job location"}
                    </label>
                    <input
                      id="pj-place"
                      value={place}
                      placeholder={remote ? "Anywhere, or a region or country" : "City, country"}
                      onChange={(e) => setPlace(e.target.value)}
                      className={inputCls}
                    />
                  </div>
                  <div className="grid gap-4 grid-cols-1 xl:grid-cols-2">
                    <label className="block">
                      <span className={lbl}>Timezone overlap</span>
                      <select value={tz} onChange={(e) => setTz(e.target.value)} className={inputCls}>
                        <option>Europe (CET +/- 3h)</option>
                        <option>US East (+/- 3h)</option>
                        <option>Asia Pacific</option>
                        <option>Any</option>
                      </select>
                    </label>
                  </div>
                  <div className="grid gap-4 grid-cols-1 xl:grid-cols-3">
                    <div>
                      <label className={lbl} htmlFor="pj-pay">
                        Pay (optional)
                      </label>
                      <input
                        id="pj-pay"
                        inputMode="decimal"
                        value={rate}
                        onChange={(e) => setRate(e.target.value)}
                        className={inputCls}
                      />
                    </div>
                    <label className="block">
                      <span className={lbl}>Pay period</span>
                      <select value={period} onChange={(e) => setPeriod(e.target.value)} className={inputCls}>
                        <option value="hour">Per hour</option>
                        <option value="month">Per month</option>
                        <option value="year">Per year</option>
                        <option value="project">Per project</option>
                      </select>
                    </label>
                    <label className="block">
                      <span className={lbl}>Currency</span>
                      <select value={currency} onChange={(e) => setCurrency(e.target.value)} className={inputCls}>
                        {["USD", "EUR", "GBP", "CAD", "AUD", "INR", "CHF", "SGD"].map((c) => (
                          <option key={c}>{c}</option>
                        ))}
                      </select>
                    </label>
                  </div>
                  <div className="grid gap-4 grid-cols-1 xl:grid-cols-3">
                    <div>
                      <label className={lbl} htmlFor="pj-hours-per-week">
                        Hours per week
                      </label>
                      <input
                        id="pj-hours-per-week"
                        value={hours}
                        onChange={(e) => setHours(e.target.value)}
                        className={inputCls}
                      />
                    </div>
                  </div>
                  {period === "hour" &&
                    Number(rate) > 0 &&
                    Number(hours) > 0 &&
                    Number.isFinite(Number(rate) * Number(hours)) && (
                      <div className="rounded-lg bg-brand-soft p-4 text-sm">
                        <p className="font-semibold text-link">Estimated monthly spend</p>
                        <p className="mt-1 text-2xl font-bold">
                          {currency} {(Number(rate) * Number(hours) * 4).toLocaleString()}
                        </p>
                        <p className="text-slate-600">
                          {hours} hrs x 4 weeks at {currency} {rate}/hr + 5% platform fee on release
                        </p>
                      </div>
                    )}
                </div>
              )}
              {step === 2 && (
                <div className="space-y-4">
                  <div>
                    <label className={lbl}>Required skills</label>
                    <div className="flex flex-wrap gap-2">
                      {skills.map((k) => (
                        <button
                          key={k}
                          onClick={() => setSkills(skills.filter((x) => x !== k))}
                          className="flex items-center gap-1 rounded-full bg-brand-soft px-3 py-1 text-sm font-semibold text-link"
                        >
                          {k}
                          <Ic n="x" s={12} />
                        </button>
                      ))}
                    </div>
                    <div className="mt-2 flex gap-2">
                      <input
                        value={skill}
                        onChange={(e) => setSkill(e.target.value)}
                        placeholder="Add a skill"
                        aria-label="Add a required skill"
                        className={inputCls}
                      />
                      <Btn
                        v="outline"
                        onClick={() => {
                          if (skill.trim()) {
                            setSkills([...skills, skill.trim()]);
                            setSkill("");
                          }
                        }}
                      >
                        Add
                      </Btn>
                    </div>
                  </div>
                </div>
              )}
              {step === 3 && (
                <div className="space-y-4">
                  {" "}
                  <div data-testid="screening-questions">
                    <label className={lbl}>Screening questions (optional, up to 5)</label>
                    <div className="space-y-2">
                      {questions.map((q, i) => (
                        <div key={i} className="flex flex-wrap items-center gap-2">
                          <input
                            value={q.question}
                            maxLength={300}
                            onChange={(e) =>
                              setQuestions(questions.map((x, j) => (j === i ? { ...x, question: e.target.value } : x)))
                            }
                            placeholder="e.g. How many years have you worked with Python?"
                            aria-label={`Screening question ${i + 1}`}
                            className={inputCls}
                          />
                          <label className="flex shrink-0 items-center gap-1 text-sm">
                            <input
                              type="checkbox"
                              checked={q.required}
                              onChange={() =>
                                setQuestions(questions.map((x, j) => (j === i ? { ...x, required: !x.required } : x)))
                              }
                            />
                            Required
                          </label>
                          <button
                            aria-label={`Remove question ${i + 1}`}
                            onClick={() => setQuestions(questions.filter((_, j) => j !== i))}
                          >
                            <Ic n="x" s={14} />
                          </button>
                        </div>
                      ))}
                      {questions.length < 5 && (
                        <Btn
                          v="outline"
                          icon="plus"
                          onClick={() => setQuestions([...questions, { question: "", required: true }])}
                        >
                          Add a question
                        </Btn>
                      )}
                    </div>
                  </div>
                </div>
              )}
              {step === 4 && (
                <div className="space-y-3 text-sm">
                  {[
                    ["Posted by", coName],
                    ["Title", title],
                    ["Workplace", jobPlace(posting)],
                    ["Engagement", kind + " · " + level],
                    ["Skills", skills.join(", ")],
                    ["Timezone", tz],
                    ["Budget", [preview.pay, posting.timeline].filter(Boolean).join(" · ")],
                    [
                      "Screening",
                      posting.screening_questions
                        .map((q) => q.question + (q.required ? " (required)" : ""))
                        .join(" · "),
                    ],
                  ].map((x) => (
                    <div key={x[0]} className="flex justify-between gap-3 border-b border-slate-100 pb-2">
                      <span className="text-slate-500">{x[0]}</span>
                      <span className="font-semibold">{x[1] || "—"}</span>
                    </div>
                  ))}
                </div>
              )}
              {err && (
                <p role="alert" className="mt-4 text-sm text-red-600">
                  {err}
                </p>
              )}
              <div className="mt-6 flex justify-between border-t border-slate-200 pt-4">
                <Btn disabled={!step || busy} v="gray" onClick={() => setStep(Math.max(0, step - 1))}>
                  Back
                </Btn>
                {step < 4 ? (
                  <Btn v="primary" onClick={next}>
                    Continue
                  </Btn>
                ) : (
                  <Btn v="primary" icon="send" disabled={busy} onClick={publish}>
                    {busy ? "Publishing…" : "Publish job"}
                  </Btn>
                )}
              </div>
            </>
          )}
        </Card>
        <div className="hiring-preview space-y-4">
          <Card c="rounded-xl" p="p-4">
            <p className="mb-2 text-xs font-semibold text-slate-500">Live preview</p>
            <JobHeading as="h2" job={{ ...preview.raw, ...posting, title: preview.t || "Job title" }} />
            <h2 className="mb-2 mt-3 text-xl font-bold">About the job</h2>
            <JobBody job={preview.raw} />
          </Card>
          <Card c="rounded-xl bg-accent-soft" p="p-4">
            <p className="mb-1 flex items-center gap-2 font-bold text-accent">
              <Ic n="spark" s={16} />
              How matching works
            </p>
            <p className="text-sm text-slate-700">
              Applicants are scored on skills, experience, role fit, timezone, availability and rate against this brief
              — with the reasoning shown for every candidate.
            </p>
          </Card>
        </div>
      </div>
    </Page>
  );
}
