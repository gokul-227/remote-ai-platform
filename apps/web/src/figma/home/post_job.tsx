import { OrgSwitcher } from "../OrgSwitcher";
import { JobHeading, JobBody } from "../JobHeading";
import { OrgSetup } from "../OrgSetup";
import { useState } from "react";
import { UpgradeLink } from "../rap_billing";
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
  // Up to 5 screening questions every applicant answers.
  const [questions, setQuestions] = useState<{ question: string; required: boolean }[]>([]);
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const company = useApi<any>("/companies/me");
  const coName = company.data?.name || "Your company";
  const r = rate ? Number(rate) : undefined;
  const posting = {
    title: title.trim(),
    description: desc.trim(),
    job_type: ({ Contract: "contract", "Full-time": "full-time", "Fixed price project": "freelance" } as any)[kind],
    experience_level: ({ Mid: "mid", Senior: "senior", Staff: "lead", Principal: "lead" } as any)[level],
    skills,
    remote_preference: tz,
    salary_min: r,
    salary_max: r,
    salary_period: r ? "hour" : undefined,
    currency: "USD",
    timeline: hours ? `${hours} hrs/week` : undefined,
    is_remote: true,
    location: "Remote",
    screening_questions: questions
      .filter((q) => q.question.trim().length >= 3)
      .map((q, i) => ({ id: `q${i + 1}`, question: q.question.trim(), required: q.required })),
  };
  const preview = toFigmaJob({ ...posting, id: "", company_name: coName, company_logo: company.data?.logo_url });
  const publish = async () => {
    if (title.trim().length < 2 || !desc.trim()) {
      setErr("Add a job title and description before publishing.");
      setStep(0);
      return;
    }
    setBusy(true);
    setErr("");
    try {
      await api.post("/jobs", posting);
      setDone(true);
    } catch (e) {
      setErr(
        extractErrorMessage(
          e,
          company.data ? "We couldn't publish this job." : "Create your company profile before posting a job.",
        ),
      );
    } finally {
      setBusy(false);
    }
  };
  const lbl = "mb-1 block text-sm font-semibold";
  const sub = "Describe the role, set the budget and publish. Applicants are ranked by match score.";
  // Every state keeps the page's one h1 (F090), not only the form.
  if (company.loading || (company.error && statusOf(company.error) !== 404) || !company.data)
    return (
      <Page title="Post a job" sub={sub}>
        {company.loading ? (
          <Loading text="Loading your company…" />
        ) : company.error && statusOf(company.error) !== 404 ? (
          <LoadError what="your company" error={company.error} onRetry={company.reload} />
        ) : (
          <OrgSetup what="Job postings" />
        )}
      </Page>
    );
  return (
    <Page title="Post a job" sub={sub} w="max-w-none">
      <OrgSwitcher />
      <div className="hiring-guide">
        <Card c="hiring-steps" p="p-2">
          {steps.map((x, i) => (
            <button
              key={x}
              aria-current={i === step ? "step" : undefined}
              disabled={done || busy}
              onClick={() => setStep(i)}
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
              <span className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-full bg-brand-soft text-link">
                <Ic n="check" s={28} />
              </span>
              <h2 className="text-xl font-bold">Job published</h2>
              <p className="mt-1 text-sm text-slate-500">
                Your role is live. Candidates are ranked by explainable match as they apply.
              </p>
              <p className="mt-2 text-sm text-slate-600">
                Want more visibility? Ultra lets you feature it or mark it Urgent (always labelled).{" "}
                <UpgradeLink text="See Ultra" plan="launch_ultra_monthly" />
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
                  <div className="grid gap-4 grid-cols-1 xl:grid-cols-2">
                    <div>
                      <label className={lbl} htmlFor="pj-hourly-rate-usd">
                        Hourly rate (USD)
                      </label>
                      <input
                        id="pj-hourly-rate-usd"
                        value={rate}
                        onChange={(e) => setRate(e.target.value)}
                        className={inputCls}
                      />
                    </div>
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
                  {Number(rate) > 0 && Number(hours) > 0 && Number.isFinite(Number(rate) * Number(hours)) && (
                    <div className="rounded-lg bg-brand-soft p-4 text-sm">
                      <p className="font-semibold text-link">Estimated monthly spend</p>
                      <p className="mt-1 text-2xl font-bold">
                        USD {(Number(rate) * Number(hours) * 4).toLocaleString()}
                      </p>
                      <p className="text-slate-600">
                        {hours} hrs x 4 weeks at USD {rate}/hr + 5% platform fee on release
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
                    ["Title", title],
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
                  <Btn v="primary" onClick={() => setStep(step + 1)}>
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
