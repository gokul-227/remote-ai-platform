import { OrgSwitcher } from "../OrgSwitcher";
import { JobHeading, JobBody } from "../JobHeading";
import { useEffect, useState } from "react";
import { useAuth } from "@/lib/auth";
import api, { extractErrorMessage } from "@/lib/api";
import { useApi, toFigmaJob, statusOf, uniqueSkills } from "../live";
import { Ic, Btn, cx, inputCls } from "../rap_kit";
import { visit, LoadError, Loading, Page } from "./shared";

/** What someone typed, kept in this tab until the job is published, so leaving the page loses nothing. */
const DRAFT = "rap-job-draft";
type Draft = Record<string, unknown>;
const readDraft = (owner?: string): Draft => {
  try {
    const d = JSON.parse(sessionStorage.getItem(DRAFT) ?? "null");
    return d && d.owner === owner ? d : {};
  } catch {
    return {};
  }
};
export function PostJob() {
  const { user } = useAuth();
  const [draft] = useState(() => readDraft(user?.id));
  const kept = <T,>(key: string, start: T): T => (draft[key] === undefined ? start : (draft[key] as T));
  const [title, setTitle] = useState(kept("title", ""));
  const [kind, setKind] = useState(kept("kind", "Contract"));
  const [level, setLevel] = useState(kept("level", "Senior"));
  const [desc, setDesc] = useState(kept("desc", ""));
  const [skills, setSkills] = useState<string[]>(kept("skills", []));
  const [skill, setSkill] = useState(kept("skill", ""));
  const [rate, setRate] = useState(kept("rate", ""));
  const [hours, setHours] = useState(kept("hours", "40"));
  const [tz, setTz] = useState(kept("tz", "Europe (CET +/- 3h)"));
  // Where the job is done (flows.md broken #1): remote from a region, or a place for hybrid and on-site.
  const [workplace, setWorkplace] = useState<"remote" | "hybrid" | "onsite">(kept("workplace", "remote"));
  const [place, setPlace] = useState(kept("place", ""));
  const [period, setPeriod] = useState(kept("period", "hour"));
  const [currency, setCurrency] = useState(kept("currency", "USD"));
  const [orgName, setOrgName] = useState(kept("orgName", ""));
  // Up to 5 screening questions every applicant answers.
  const [questions, setQuestions] = useState<{ question: string; required: boolean }[]>(kept("questions", []));
  const [upTo, setUpTo] = useState(kept("upTo", ""));
  const [done, setDone] = useState<{ id?: string; risk_status?: string | null } | null>(null);
  const [seen, setSeen] = useState(false); // phones: the preview opens on request
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | { field: string; text: string }>("");
  const company = useApi<any>("/companies/me");
  // No organisation page yet: the form asks for the name it posts under and makes the page on publish,
  // so nobody fills a separate form first (flows.md broken #4).
  const needsOrg = !company.loading && !company.data && (!company.error || statusOf(company.error) === 404);
  const coName = company.data?.name || orgName.trim() || user?.full_name || "Your organisation";
  useEffect(() => {
    if (done) return;
    const d = {
      owner: user?.id,
      title,
      kind,
      level,
      desc,
      skills,
      skill,
      rate,
      upTo,
      hours,
      tz,
      workplace,
      place,
      period,
      currency,
      orgName,
      questions,
    };
    if (title || desc || skills.length || questions.length) sessionStorage.setItem(DRAFT, JSON.stringify(d));
  }, [
    done,
    user?.id,
    title,
    kind,
    level,
    desc,
    skills,
    skill,
    rate,
    upTo,
    hours,
    tz,
    workplace,
    place,
    period,
    currency,
    orgName,
    questions,
  ]);
  const r = rate ? Number(rate) : undefined;
  // A skill still in the box counts too: nobody loses one by not pressing Add.
  const allSkills = skill.trim() && !skills.includes(skill.trim()) ? [...skills, skill.trim()] : skills;
  const remote = workplace === "remote";
  const posting = {
    title: title.trim(),
    description: desc.trim(),
    job_type: ({ Contract: "contract", "Full-time": "full-time", "Fixed price project": "freelance" } as any)[kind],
    experience_level: ({ Mid: "mid", Senior: "senior", Staff: "lead", Principal: "lead" } as any)[level],
    skills: allSkills,
    remote_preference: tz,
    salary_min: r,
    salary_max: r && upTo ? Number(upTo) : r,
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
  // What the job still needs, in the order of the page. Each one is a button that leads to its field.
  const needs: [field: string, text: string][] = [
    needsOrg && !coName.trim() && ["pj-org-name", "Add the name this job is posted under."],
    title.trim().length < 2 && ["pj-job-title", "Add a job title."],
    !desc.trim() && ["pj-description", "Add a description of the job."],
    !remote && !place.trim() && ["pj-place", "Add where the job is (city and country)."],
    rate && !(Number(rate) > 0) && ["pj-pay", "Enter the pay as a number, or leave it empty."],
    upTo && !(Number(upTo) >= Number(rate || NaN)) && ["pj-pay-max", "The highest pay must be at least the lowest."],
  ].filter(Boolean) as [string, string][];
  // The message goes as soon as what it asked for is there.
  const shownErr = typeof err === "string" ? err : needs.some(([id]) => id === err.field) ? err.text : "";
  const goTo = (id: string) => {
    const el = document.getElementById(id);
    el?.scrollIntoView?.({ block: "center", behavior: "smooth" });
    el?.focus({ preventScroll: true });
  };
  const publish = async () => {
    if (needs.length) {
      setErr({ field: needs[0][0], text: needs[0][1] });
      goTo(needs[0][0]);
      return;
    }
    setBusy(true);
    setErr("");
    try {
      if (needsOrg) {
        await api.post("/companies/me", { name: coName.trim().slice(0, 255) });
        company.reload();
      }
      const { data } = await api.post<{ id?: string; risk_status?: string | null }>("/jobs", posting);
      sessionStorage.removeItem(DRAFT);
      setDone(data ?? {});
      window.scrollTo?.({ top: 0 });
    } catch (e) {
      setErr(extractErrorMessage(e, "We couldn't publish this job."));
    } finally {
      setBusy(false);
    }
  };
  const addSkill = () => {
    setSkills(uniqueSkills([...skills, ...skill.split(",")].map((x) => x.trim()).filter(Boolean)));
    setSkill("");
  };
  const lbl = "rap-pj-label";
  // Every state keeps the page's one h1 (F090), not only the form.
  if (company.loading || (company.error && statusOf(company.error) !== 404))
    return (
      <Page title="Post a job">
        {company.loading ? (
          <Loading text="Loading your organisation…" />
        ) : (
          <LoadError what="your organisation" error={company.error} onRetry={company.reload} />
        )}
      </Page>
    );
  const pick = (label: string, value: string, set: (v: string) => void, options: string[][]) => (
    <label className="block">
      <span className={lbl}>{label}</span>
      <select value={value} onChange={(e) => set(e.target.value)} className={inputCls}>
        {options.map(([v, text]) => (
          <option key={v} value={v}>
            {text ?? v}
          </option>
        ))}
      </select>
    </label>
  );
  const card = (
    <>
      <JobHeading as="h2" job={{ ...preview.raw, ...posting, title: preview.t || "Job title" }} />
      <div className="rap-job-about">
        <h3>About the job</h3>
        <JobBody job={preview.raw} />
      </div>
    </>
  );
  if (done)
    return (
      <Page title="Post a job" w="max-w-[900px]">
        <div className="rap-pj-done">
          <span className="rap-celebrate">
            <Ic n="check" s={34} />
          </span>
          <h2>{done.risk_status === "HELD" ? "Job sent for a short check" : "Job published"}</h2>
          <p>
            {done.risk_status === "HELD"
              ? "Our team looks at it before people can see it. You can already invite people."
              : "People can find it now. Invite the best matches to hear back sooner."}
          </p>
          <div className="rap-pj-done-act">
            <Btn
              v="primary"
              icon="users"
              onClick={() => visit(done.id ? `ride?job=${encodeURIComponent(done.id)}` : "ride")}
            >
              See who matches
            </Btn>
            {done.id && (
              <Btn v="gray" icon="eye" onClick={() => visit(`jobdetail/${encodeURIComponent(done.id!)}`)}>
                View the job
              </Btn>
            )}
            <Btn
              v="gray"
              onClick={() => visit(done.id ? `candidates?job=${encodeURIComponent(done.id)}` : "candidates")}
            >
              Applicants
            </Btn>
            <Btn
              v="gray"
              icon="plus"
              onClick={() => {
                // The next job starts from this one's pay and place; only what makes a job unique is cleared.
                setDone(null);
                setTitle("");
                setDesc("");
                setSkills([]);
                setSkill("");
                setQuestions([]);
              }}
            >
              Post another
            </Btn>
          </div>
        </div>
        <div className="rap-pj-preview">{card}</div>
      </Page>
    );
  return (
    <Page title="Post a job" w="max-w-none" act={!needsOrg && <OrgSwitcher />}>
      <div className="rap-pj">
        <form
          className="rap-pj-form"
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            void publish();
          }}
        >
          <section>
            <h2>The job</h2>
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
                  Your organisation, or your own name when you hire for yourself.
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
                placeholder="Product designer"
                onChange={(e) => setTitle(e.target.value)}
                className={cx(inputCls, "rap-pj-title")}
              />
            </div>
            <div>
              <label className={lbl} htmlFor="pj-description">
                Description
              </label>
              <textarea
                id="pj-description"
                value={desc}
                onChange={(e) => setDesc(e.target.value)}
                rows={9}
                placeholder="What will this person do, and what should they bring?"
                className={cx(inputCls, "h-auto py-2")}
              />
            </div>
            <div>
              <label className={lbl} htmlFor="pj-skill">
                Skills
              </label>
              <div className="rap-pj-skills">
                {skills.map((k) => (
                  <button
                    key={k}
                    type="button"
                    aria-label={`Remove ${k}`}
                    onClick={() => setSkills(skills.filter((x) => x !== k))}
                  >
                    {k}
                    <Ic n="x" s={14} />
                  </button>
                ))}
                <input
                  id="pj-skill"
                  value={skill}
                  onChange={(e) => (e.target.value.endsWith(",") ? addSkill() : setSkill(e.target.value))}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      addSkill();
                    }
                  }}
                  placeholder={skills.length ? "Another skill" : "Figma, Python, German…"}
                  aria-label="Add a required skill"
                />
                {!!skill.trim() && (
                  <Btn type="button" v="soft" onClick={addSkill}>
                    Add
                  </Btn>
                )}
              </div>
            </div>
          </section>
          <section>
            <h2>Where</h2>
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
            {pick("Timezone overlap", tz, setTz, [
              ["Europe (CET +/- 3h)"],
              ["US East (+/- 3h)"],
              ["Asia Pacific"],
              ["Any"],
            ])}
          </section>
          <section>
            <h2>Pay and terms</h2>
            <div className="rap-pj-row">
              <div>
                <label className={lbl} htmlFor="pj-pay">
                  Pay (optional)
                </label>
                <input
                  id="pj-pay"
                  inputMode="decimal"
                  placeholder="From"
                  value={rate}
                  onChange={(e) => setRate(e.target.value)}
                  className={inputCls}
                />
              </div>
              <div>
                <label className={lbl} htmlFor="pj-pay-max">
                  Up to (optional)
                </label>
                <input
                  id="pj-pay-max"
                  inputMode="decimal"
                  value={upTo}
                  onChange={(e) => setUpTo(e.target.value)}
                  className={inputCls}
                />
              </div>
              {pick(
                "Currency",
                currency,
                setCurrency,
                ["USD", "EUR", "GBP", "CAD", "AUD", "INR", "CHF", "SGD"].map((c) => [c]),
              )}
              {pick("Pay period", period, setPeriod, [
                ["hour", "Per hour"],
                ["month", "Per month"],
                ["year", "Per year"],
                ["project", "Per project"],
              ])}
            </div>
            <div className="rap-pj-row three">
              {pick("Engagement", kind, setKind, [["Contract"], ["Full-time"], ["Fixed price project"]])}
              {pick("Seniority", level, setLevel, [["Mid"], ["Senior"], ["Staff"], ["Principal"]])}
              <div>
                <label className={lbl} htmlFor="pj-hours-per-week">
                  Hours per week
                </label>
                <input
                  id="pj-hours-per-week"
                  inputMode="numeric"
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
                <p className="rap-pj-sum">
                  About{" "}
                  <b>
                    {currency} {(Number(rate) * Number(hours) * 4).toLocaleString()}
                  </b>{" "}
                  for four weeks of {hours} hours
                </p>
              )}
          </section>
          <section data-testid="screening-questions">
            <h2>Screening questions</h2>
            <p>Optional, up to 5. Everyone who applies answers them.</p>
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
                    type="button"
                    aria-label={`Remove question ${i + 1}`}
                    onClick={() => setQuestions(questions.filter((_, j) => j !== i))}
                  >
                    <Ic n="x" s={14} />
                  </button>
                </div>
              ))}
              {questions.length < 5 && (
                <Btn
                  type="button"
                  v="outline"
                  icon="plus"
                  onClick={() => setQuestions([...questions, { question: "", required: true }])}
                >
                  Add a question
                </Btn>
              )}
            </div>
          </section>
          <div className="rap-pj-bar">
            {shownErr && <p role="alert">{shownErr}</p>}
            {!shownErr && !!needs.length && (
              <div className="rap-pj-needs">
                Still needed:
                {needs.map(([id, text]) => (
                  <button key={id} type="button" onClick={() => goTo(id)}>
                    {text.replace(/^Add (a |the )?|\.$/g, "")}
                  </button>
                ))}
              </div>
            )}
            <button type="button" className="rap-pj-see" aria-expanded={seen} onClick={() => setSeen(!seen)}>
              {seen ? "Keep writing" : "Preview"}
            </button>
            <Btn type="submit" v="primary" icon="send" disabled={busy}>
              {busy ? "Publishing…" : "Publish job"}
            </Btn>
          </div>
        </form>
        <aside className="rap-pj-preview" data-open={seen} aria-label="Preview">
          <p className="rap-pj-eyebrow">This is what people see</p>
          {card}
        </aside>
      </div>
    </Page>
  );
}
