import { ProgressRing } from "@/components/Motion";
import { goRoute, statusOf, uniqueSkills, useApi, type ApiJob } from "../live";
import { Btn, Ic, Lg } from "../rap_kit";
import { ErrorState, LoadingState } from "../States";
import { openJob } from "./shared";

type Match = { id: string; status?: string; overall_score: number; job?: ApiJob | null; missing_skills?: string[] };
type Mine = { application: { status: string } };

// How far each application got. Every later stage also counts for the stages before it.
const STAGE: Record<string, number> = {
  EXTERNAL_APPLIED: 1,
  SUBMITTED: 1,
  APPLIED: 1,
  REVIEWING: 2,
  SHORTLISTED: 3,
  ACCEPTED: 4,
};
const STEPS = ["Applied", "In review", "Interview", "Yes"];

/** How many open jobs ask for one skill: the same count the Jobs search shows. */
function SkillDemand({ skill, tone }: { skill: string; tone: number }) {
  const q = useApi<{ total: number; total_capped?: boolean }>("/jobs/facets", { skills: [skill] });
  if (q.error || (!q.loading && q.data?.total == null)) return null;
  return (
    <li data-tone={tone}>
      <button type="button" onClick={() => goRoute(`jobs?skills=${encodeURIComponent(skill)}`)}>
        <b>{q.data ? `${q.data.total.toLocaleString("en")}${q.data.total_capped ? "+" : ""}` : "…"}</b>
        <span>open jobs</span>
        <strong>{skill}</strong>
      </button>
    </li>
  );
}

/** Career insights: where your applications get to, what employers ask for, and what to do next. Real counts only. */
export function Dashboard() {
  const matches = useApi<Match[]>("/matching/recommendations", { limit: 50 });
  const apps = useApi<Mine[]>("/applications/me", { limit: 100 });
  const prof = useApi<{ profile_score?: number | null; skills?: string[] }>("/engineers/me");
  const rows = (matches.data ?? []).filter((m) => m.job && m.status !== "dismissed");
  const sent = (Array.isArray(apps.data) ? apps.data : []).map((a) => STAGE[a.application.status] ?? 0).filter(Boolean);
  const counts = STEPS.map((_, i) => sent.filter((s) => s > i).length);
  const wanted = new Map<string, number>();
  for (const m of rows) for (const s of uniqueSkills(m.missing_skills ?? [])) wanted.set(s, (wanted.get(s) ?? 0) + 1);
  const learn = [...wanted].sort((a, b) => b[1] - a[1]).slice(0, 5);
  const skills = uniqueSkills(prof.data?.skills ?? []).slice(0, 4);
  const score = prof.data?.profile_score == null ? null : Math.round(prof.data.profile_score);
  const noProfile = statusOf(matches.error) === 404 || statusOf(prof.error) === 404;
  const next: [string, string, string] = noProfile
    ? ["Create your profile", "Start", "onboarding"]
    : score != null && score < 80
      ? ["Finish your profile", "Continue", "profile"]
      : rows.length
        ? [`${rows.length} ${rows.length === 1 ? "job fits" : "jobs fit"} you`, "See them", "recs"]
        : ["Find your next job", "Search jobs", "jobs"];
  return (
    <div className="rap-gig rap-ci">
      <header className="rap-ci-hero">
        <div>
          <h1>Career insights</h1>
          <p>{next[0]}</p>
          <Btn onClick={() => goRoute(next[2])}>{next[1]}</Btn>
        </div>
        {score != null && (
          <button type="button" onClick={() => goRoute("profile")}>
            <ProgressRing pct={score} size={168} stroke={15} title={`Profile ${score}% complete`} label={`${score}%`} />
            <span>Open profile</span>
          </button>
        )}
      </header>

      <section aria-labelledby="ci-apps" className="rap-ci-path">
        <h2 id="ci-apps">Your applications</h2>
        {apps.loading && !apps.data ? (
          <LoadingState text="Loading your applications…" rows={1} />
        ) : apps.error && !apps.data ? (
          <ErrorState title="We couldn’t load your applications." onRetry={apps.reload} />
        ) : (
          <ol>
            {STEPS.map((s, i) => (
              <li key={s} data-step={i}>
                <i aria-hidden="true" style={{ height: `${counts[0] ? (counts[i] / counts[0]) * 100 : 0}%` }} />
                <b>{counts[i]}</b>
                <span>{s}</span>
              </li>
            ))}
          </ol>
        )}
        <Btn v="gray" onClick={() => goRoute("applications")}>
          Open job tracker
        </Btn>
      </section>

      {skills.length > 0 && (
        <section aria-labelledby="ci-have">
          <h2 id="ci-have">Jobs asking for your skills</h2>
          <ul className="rap-ci-skills">
            {skills.map((s, i) => (
              <SkillDemand key={s} skill={s} tone={i} />
            ))}
          </ul>
        </section>
      )}

      {learn.length > 0 && (
        <section aria-labelledby="ci-learn">
          <h2 id="ci-learn">Worth learning next</h2>
          <ul className="rap-ci-learn">
            {learn.map(([s, n]) => (
              <li key={s}>
                <b>{s}</b>
                <span>
                  in {n} of {rows.length} matches
                </span>
                <i aria-hidden="true">
                  <i style={{ width: `${(n / rows.length) * 100}%` }} />
                </i>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section aria-labelledby="ci-best">
        <h2 id="ci-best">
          {rows.length
            ? `${rows.length} ${rows.length === 1 ? "role" : "roles"} matched to you`
            : "Roles matched to you"}
        </h2>
        {matches.loading && !matches.data ? (
          <LoadingState text="Finding your best matches…" />
        ) : statusOf(matches.error) === 404 ? (
          <div className="rap-ci-note">
            <span>Create your professional profile to get roles matched to you.</span>
            <Btn onClick={() => goRoute("onboarding")}>Create my profile</Btn>
          </div>
        ) : matches.error && !matches.data ? (
          <ErrorState title="We couldn’t load your matches." onRetry={matches.reload} />
        ) : !rows.length ? (
          <div className="rap-ci-note">
            <span>No matches yet. Add skills and we match you as jobs arrive.</span>
            <Btn onClick={() => goRoute("onboarding")}>Add skills</Btn>
          </div>
        ) : (
          <ul className="rap-ci-best">
            {rows.slice(0, 3).map((m) => (
              <li key={m.id}>
                <button type="button" onClick={() => openJob(m.job!.id)}>
                  <Lg name={m.job!.company_name || m.job!.title} s={52} r={15} />
                  <span>
                    <b>{m.job!.title}</b>
                    <small>{[m.job!.company_name, m.job!.location || "Remote"].filter(Boolean).join(" · ")}</small>
                  </span>
                  <em>{Math.round(m.overall_score)}%</em>
                  <Ic n="right" s={20} />
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
