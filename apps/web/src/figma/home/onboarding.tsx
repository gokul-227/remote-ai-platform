import { ReferralCard } from "../ReferralCard";
import { ProfileHistory } from "../ProfileHistory";
import { useEffect, useRef, useState } from "react";
import api, { extractErrorMessage } from "@/lib/api";
import { resumeParseMessage, waitForResumeParse } from "@/lib/resumeParse";
import { peekReturnTo, takeReturnTo, statusOf, toFigmaJob, useApi } from "../live";
import { useAuth } from "@/lib/auth";
import { Av, Ic, Lg, Btn, cx, inputCls } from "../rap_kit";
import { SkillsField, withTyped } from "../SkillsField";
import { visit, LoadError, Loading, Page } from "./shared";

const WHEN = ["Available now", "In 2 weeks", "In 1 month", "Not available"];
const here = () => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone;
  } catch {
    return "";
  }
};
const EMPTY = {
  headline: "",
  role: "",
  location: "",
  rate: "",
  availability: "",
  isPublic: false,
  timezone: here(),
  bio: "",
  experience: [] as any[],
  education: [] as any[],
};
type Form = typeof EMPTY;

/** Setting up: what brings you here, one page that fills itself from a CV, then the jobs that fit. */
export function Onboarding({ resume = false }: { resume?: boolean } = {}) {
  const { user, updateUser } = useAuth();
  const [knownNoProfile] = useState(user?.has_professional_profile === false);
  const [view, setView] = useState<"why" | "form" | "done">(resume || !knownNoProfile ? "form" : "why");
  const [data, setData] = useState<Form>(EMPTY);
  const [skills, setSkills] = useState<string[]>([]);
  const [skill, setSkill] = useState("");
  const [busy, setBusy] = useState(false);
  const [reading, setReading] = useState(false);
  const [error, setError] = useState("");
  const [imported, setImported] = useState("");
  const [exists, setExists] = useState(false);
  // What the member typed themselves; a CV read afterwards fills the rest and leaves these alone.
  const typed = useRef(new Set<string>());
  // A stale account flag or another setup tab must never trigger the legacy replacement POST.
  const createProfile = async (fields: object) => {
    try {
      await api.post("/engineers/me", fields, { headers: { "If-None-Match": "*" } });
      return true;
    } catch (e) {
      if (statusOf(e) !== 412) throw e;
      updateUser({ has_professional_profile: true });
      setError("A profile already exists. Reload this page to review it before continuing. Nothing was overwritten.");
      return false;
    }
  };
  const [load, setLoad] = useState(knownNoProfile ? "ready" : "loading");
  const [retry, setRetry] = useState(0);
  const rateInput = useRef<HTMLInputElement>(null);
  const update = (k: keyof Form, v: string | boolean) => {
    typed.current.add(k);
    setData((d) => ({ ...d, [k]: v }));
  };
  const editSkills = (v: string[]) => {
    typed.current.add("skills");
    setSkills(v);
  };
  const fill = (p: any) => {
    if (!p) return;
    const from: Partial<Form> = {
      headline: p.headline,
      role: p.primary_role,
      location: p.location,
      bio: p.bio,
      rate: p.hourly_rate != null ? String(p.hourly_rate) : undefined,
      // The server starts everyone with its own word; only an answer given here counts.
      availability: WHEN.includes(p.availability) ? p.availability : undefined,
      timezone: p.timezone,
      experience: p.experience,
      education: p.education,
    };
    setData((d) => ({
      ...d,
      ...Object.fromEntries(Object.entries(from).filter(([k, v]) => v && !typed.current.has(k))),
    }));
    if (p.skills?.length && !typed.current.has("skills")) setSkills(p.skills);
  };
  useEffect(() => {
    // No profile yet (from /auth/me): nothing to prefill, and no 404 to provoke (A-13).
    if (knownNoProfile) return;
    let active = true;
    api
      .get("/engineers/me")
      .then((r) => {
        if (!active) return;
        setExists(true);
        fill(r.data);
        setData((d) => ({ ...d, timezone: r.data.timezone ?? "", isPublic: !!r.data.is_public }));
        setLoad("ready");
      })
      .catch((e) => {
        if (!active) return;
        const none = statusOf(e) === 404;
        setLoad(none ? "ready" : "error");
        if (none && !resume) setView("why");
      });
    return () => {
      active = false;
    };
  }, [knownNoProfile, retry, resume]);
  const readResume = async (file: File) => {
    setReading(true);
    setError("");
    setImported("");
    try {
      if (!exists) {
        if (!(await createProfile({ is_public: false, is_open_to_work: false }))) return;
        setExists(true);
        updateUser({ has_professional_profile: true });
      }
      const form = new FormData();
      form.append("file", file);
      /* The upload stores the file; the reading runs on the worker ("processing") and the profile fills
         in when it is done, so poll it (A-07). Older servers answer with the final status at once. */
      const up = await api.post("/engineers/me/resume", form, {
        headers: { "Content-Type": "multipart/form-data" },
        timeout: 90_000,
      });
      if (up.data?.ai_parse_status === "processing") {
        const { status, profile } = await waitForResumeParse();
        fill(profile);
        setImported(resumeParseMessage(status));
      } else {
        fill((await api.get("/engineers/me")).data);
        setImported(up.data?.message || "Resume uploaded.");
      }
    } catch (e) {
      setError(extractErrorMessage(e, "We couldn't read that file. You can still fill in the page by hand."));
    } finally {
      setReading(false);
    }
  };
  const save = async () => {
    setBusy(true);
    setError("");
    try {
      // An omitted property leaves the previous value in place on PUT.
      const blank = exists ? null : undefined;
      const rate = data.rate === "" ? blank : Number(data.rate);
      if (rateInput.current?.validity.badInput || (rate != null && (!Number.isFinite(rate) || rate < 0))) {
        setError("Enter the hourly rate as a number, or leave it empty.");
        rateInput.current?.focus();
        return;
      }
      const fields = {
        headline: data.headline.trim() || blank,
        primary_role: data.role.trim() || blank,
        location: data.location.trim() || blank,
        bio: data.bio.trim() || blank,
        skills: withTyped(skills, skill),
        hourly_rate: rate,
        timezone: data.timezone.trim() || blank,
        // Only an answer given here changes whether someone is open to work.
        ...(typed.current.has("availability")
          ? { availability: data.availability, is_open_to_work: data.availability !== "Not available" }
          : exists
            ? {}
            : { is_open_to_work: false }),
        is_public: data.isPublic,
      };
      if (exists) await api.put("/engineers/me", fields);
      else if (!(await createProfile(fields))) return;
      updateUser({ has_professional_profile: true });
      setView("done");
      window.scrollTo?.({ top: 0 });
    } catch (e) {
      setError(extractErrorMessage(e, "We couldn't save your profile. Check your entries and try again."));
    } finally {
      setBusy(false);
    }
  };
  const first = (user?.full_name || "").trim().split(/\s+/)[0];
  if (view === "done") return <Ready first={first} />;
  if (view === "why")
    return (
      <Page title={first ? `Welcome, ${first}` : "Welcome"} sub="What brings you here?" w="max-w-[1100px]">
        <div className="rap-why rap-first-setup">
          {(
            [
              ["Find work", "Your profile in two minutes, then jobs that fit.", "briefcase", () => setView("form")],
              ["Hire people", "Write the job once and see who matches.", "users", () => visit("postjob")],
              ["Meet people", "Follow your field, join groups, work together.", "chat", () => visit("suggestions")],
            ] as const
          ).map(([title, text, icon, go]) => (
            <button key={title} type="button" onClick={go}>
              <span>
                <Ic n={icon} s={34} />
              </span>
              <strong>{title}</strong>
              <em>{text}</em>
              <Ic n="right" s={24} />
            </button>
          ))}
        </div>
        <p className="rap-why-later">
          You can do all of it with one account.{" "}
          <button type="button" className="rap-link-btn" onClick={() => visit(takeReturnTo("home"))}>
            {peekReturnTo() ? "Back to where you were" : "Look around first"}
          </button>
        </p>
      </Page>
    );
  const text = (key: "headline" | "role" | "location" | "timezone", label: string, placeholder = "") => (
    <div>
      <label className="rap-pj-label" htmlFor={`ob-${key}`}>
        {label}
      </label>
      <input
        id={`ob-${key}`}
        className={inputCls}
        maxLength={key === "timezone" ? 50 : 255}
        placeholder={placeholder}
        value={data[key]}
        onChange={(e) => update(key, e.target.value)}
      />
    </div>
  );
  const shownSkills = withTyped(skills, skill);
  const name = user?.full_name || "Your name";
  return (
    <Page title="Your profile" w="max-w-none">
      {load === "loading" ? (
        <Loading text="Loading your profile…" />
      ) : load === "error" ? (
        <LoadError
          what="your profile"
          onRetry={() => {
            setLoad("loading");
            setRetry((n) => n + 1);
          }}
        />
      ) : (
        <div className={cx("rap-pj", knownNoProfile && "rap-first-setup")}>
          <form
            className="rap-pj-form"
            noValidate
            onSubmit={(e) => {
              e.preventDefault();
              void save();
            }}
          >
            <label
              className="rap-cv"
              data-busy={reading}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                const f = e.dataTransfer.files?.[0];
                if (f && !reading) void readResume(f);
              }}
            >
              <span className="rap-cv-icon">
                <Ic n={imported ? "check" : "file"} s={30} />
              </span>
              <span>
                <strong>{reading ? "Reading your CV…" : imported ? "CV added" : "Start with your CV"}</strong>
                <span role="status">
                  {reading
                    ? "The fields below fill in by themselves. You can keep typing."
                    : imported || "PDF or Word. AI reads it and fills in the page."}
                </span>
                {exists && data.isPublic && !reading && !imported && (
                  <span>Your profile is public: empty parts fill in there right away.</span>
                )}
              </span>
              <span className="rap-cv-pick">{imported ? "Choose another" : "Choose file"}</span>
              <input
                aria-label="Resume file"
                type="file"
                accept=".pdf,.docx"
                className="sr-only"
                disabled={reading}
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  e.target.value = "";
                  if (f) void readResume(f);
                }}
              />
            </label>
            <section>
              <h2>What you do</h2>
              {text("role", "Primary role", "Product designer")}
              <SkillsField
                id="ob-skills"
                label="Skills"
                inputLabel="Add a skill"
                skills={skills}
                onSkills={editSkills}
                text={skill}
                onText={setSkill}
              />
              <label className="rap-pj-see-me">
                <input type="checkbox" checked={data.isPublic} onChange={(e) => update("isPublic", e.target.checked)} />
                <span>
                  <strong>Show my profile in the public directory</strong>
                  <span>Companies can find and invite you. Off: only people you contact see it.</span>
                </span>
              </label>
            </section>
            <section>
              <details className="rap-profile-details" open={!knownNoProfile || !!imported}>
                <summary>Headline, bio and experience</summary>
                <div>
                  {text("headline", "Professional headline", "I make complex products easy to use")}
                  <div>
                    <label className="rap-pj-label" htmlFor="ob-bio">
                      About you
                    </label>
                    <textarea
                      id="ob-bio"
                      className={cx(inputCls, "h-auto py-2")}
                      rows={4}
                      maxLength={10000}
                      value={data.bio}
                      onChange={(e) => update("bio", e.target.value)}
                    />
                  </div>
                  {!!data.experience?.length && <ProfileHistory section="experience" rows={data.experience} />}
                  {!!data.education?.length && <ProfileHistory section="education" rows={data.education} />}
                </div>
              </details>
            </section>
            <section>
              <h2>The work you want</h2>
              <fieldset>
                <legend className="rap-pj-label">Availability</legend>
                <div className="rap-pj-choices four" role="radiogroup" aria-label="Availability">
                  {WHEN.map((v) => (
                    <label key={v} className={cx("rap-pj-choice", data.availability === v && "on")}>
                      <input
                        type="radio"
                        name="ob-when"
                        value={v}
                        checked={data.availability === v}
                        onChange={() => update("availability", v)}
                      />
                      {v}
                    </label>
                  ))}
                </div>
              </fieldset>
              <div className="rap-pj-row three">
                {text("location", "Location", "Berlin, Germany")}
                {text("timezone", "Timezone")}
                <div>
                  <label className="rap-pj-label" htmlFor="ob-rate">
                    Hourly rate (USD)
                  </label>
                  <input
                    id="ob-rate"
                    type="number"
                    min="0"
                    step="any"
                    ref={rateInput}
                    className={inputCls}
                    placeholder="Optional"
                    value={data.rate}
                    onChange={(e) => update("rate", e.target.value)}
                  />
                </div>
              </div>
            </section>
            <div className="rap-pj-bar">
              {error && <p role="alert">{error}</p>}
              <button type="button" className="rap-pj-later" disabled={busy || reading} onClick={() => visit(takeReturnTo("home"))}>
                {peekReturnTo()?.startsWith("jobdetail/") ? "Back to job" : "Set up later"}
              </button>
              <Btn type="submit" v="primary" disabled={busy || reading}>
                {busy ? "Saving…" : "Save profile"}
              </Btn>
            </div>
          </form>
          <aside className="rap-pj-preview rap-me" aria-label="Your card">
            <p className="rap-pj-eyebrow">
              {data.isPublic ? "This is what companies see" : "Your card. Private for now"}
            </p>
            <div className="rap-me-card">
              <Av name={name} s={92} src={user?.avatar_url ?? undefined} />
              <h2>{name}</h2>
              <p>{data.headline || data.role || "What you do"}</p>
              <p className="rap-me-where">
                {[data.location, data.rate && `$${data.rate}/hr`].filter(Boolean).join(" · ") || "Where you are"}
              </p>
              {data.availability && data.availability !== "Not available" && <b>{data.availability}</b>}
              <div className="rap-tm-skills">
                {shownSkills.length ? (
                  shownSkills.slice(0, 12).map((s) => <span key={s}>{s}</span>)
                ) : (
                  <span className="no">Skills bring the best matches</span>
                )}
              </div>
            </div>
          </aside>
        </div>
      )}
    </Page>
  );
}

/** Saved: the first useful result straight away, jobs that fit, not another menu. */
function Ready({ first }: { first: string }) {
  const matches = useApi<any[]>("/matching/recommendations", { limit: 6 });
  const latest = useApi<any[]>(matches.loading || matches.data?.length ? null : "/jobs", { diverse: true, limit: 6 });
  const fits = (matches.data ?? []).filter((m: any) => m.job);
  const jobs: { job: any; score?: number }[] = fits.length
    ? fits.map((m: any) => ({ job: m.job, score: m.overall_score }))
    : (Array.isArray(latest.data) ? latest.data : []).map((job: any) => ({ job }));
  return (
    <Page title={first ? `You’re ready to explore, ${first}` : "You’re ready to explore"} w="max-w-[1100px]">
      <div className="rap-ready-head">
        <h2>{fits.length ? "These jobs fit you" : "New jobs to start with"}</h2>
        <div>
          {peekReturnTo() && <Btn onClick={() => visit(takeReturnTo("dash"))}>Back to where you were</Btn>}
          <Btn v={peekReturnTo() ? "gray" : "primary"} onClick={() => visit(fits.length ? "recs" : "jobs")}>
            {fits.length ? "See recommended jobs" : "Search jobs"}
          </Btn>
          <Btn v="gray" onClick={() => visit("explore")}>
            Explore everything
          </Btn>
        </div>
      </div>
      {(matches.loading || latest.loading) && !jobs.length && <Loading text="Finding jobs that fit…" />}
      <ul className="rap-tm">
        {jobs.slice(0, 6).map(({ job, score }) => {
          const j = toFigmaJob(job);
          return (
            <li key={job.id}>
              <button
                type="button"
                className="rap-ready-job"
                onClick={() => visit(`jobdetail/${encodeURIComponent(job.id)}`)}
              >
                <span className="rap-tm-top">
                  <Lg name={j.co} s={52} r={16} />
                  <span>{j.co}</span>
                  {score != null && (
                    <span className="rap-hire-score" data-good={score >= 70}>
                      {Math.round(score)}%
                    </span>
                  )}
                </span>
                <strong>{j.t}</strong>
                <span>{[j.pay, j.loc].filter(Boolean).join(" · ")}</span>
              </button>
            </li>
          );
        })}
      </ul>
      <ReferralCard />
    </Page>
  );
}
