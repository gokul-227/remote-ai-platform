import { useState } from "react";
import api, { extractErrorMessage } from "@/lib/api";
import { ErrorState, EmptyState, LoadingState } from "../States";
import { goRoute, statusOf, toFigmaJob, uniqueSkills, useApi, type ApiJob } from "../live";
import { Btn, Ic, Lg, Notice } from "../rap_kit";

type Match = {
  id: string;
  status?: string;
  overall_score: number;
  job?: (ApiJob & { job_type?: string | null }) | null;
  matching_skills?: string[];
  missing_skills?: string[];
  reasoning?: string | null;
};
const TYPES = ["All", "Contract", "Full-time"];

/** Jobs matched to the profile. Freelance projects have their own matches: FreelanceFind `Work matched`. */
export function Recs() {
  const [filter, setFilter] = useState("All");
  const [why, setWhy] = useState("");
  const [notice, setNotice] = useState("");
  const matches = useApi<Match[]>("/matching/recommendations", { limit: 50, kind: "all" });
  const jobIds = (matches.data ?? []).flatMap((m) => (m.job?.id ? [m.job.id] : []));
  const savedQ = useApi<{ id: string }[]>(jobIds.length ? "/saved-jobs" : null, { limit: 100, job_ids: jobIds });
  const saved = new Set((savedQ.data ?? []).map((j) => j.id));
  const all = (matches.data ?? []).filter((m) => m.job && m.status !== "dismissed");
  const rows = all
    .filter((m) => filter === "All" || (m.job!.job_type || "").toLowerCase().includes(filter.toLowerCase()))
    .sort((a, b) => b.overall_score - a.overall_score);
  const noProfile = statusOf(matches.error) === 404;
  const toggle = async (id: string) => {
    try {
      await (saved.has(id) ? api.delete(`/saved-jobs/${id}`) : api.post(`/saved-jobs/${id}`));
      savedQ.reload();
    } catch (e) {
      setNotice(extractErrorMessage(e, "We couldn’t update your saved jobs. Please try again."));
    }
  };
  // "Not relevant" hides the match and is the feedback that measures match quality (A-10).
  const dismiss = async (matchId: string) => {
    try {
      await api.patch(`/matching/${matchId}/status`, { status: "dismissed" });
      matches.reload();
    } catch (e) {
      setNotice(extractErrorMessage(e, "We couldn’t hide that match. Please try again."));
    }
  };
  return (
    <div className="rap-gig">
      <header className="rap-fy-head">
        <h1>Jobs for you</h1>
        <div className="rap-gig-time" role="tablist" aria-label="Job type">
          {TYPES.map((t) => (
            <button key={t} type="button" role="tab" aria-selected={filter === t} onClick={() => setFilter(t)}>
              {t}
            </button>
          ))}
        </div>
      </header>
      {!!savedQ.error && <ErrorState title="We couldn’t load your saved jobs" onRetry={savedQ.reload} />}
      {matches.loading && !matches.data && <LoadingState text="Finding your best matches…" />}
      {!matches.loading && noProfile && (
        <EmptyState
          icon="star"
          title="Create your professional profile to see matches"
          text="Then every new job is checked against your skills."
          action={<Btn onClick={() => goRoute("onboarding")}>Create my profile</Btn>}
          secondary={
            <Btn v="gray" onClick={() => goRoute("jobs")}>
              Browse jobs
            </Btn>
          }
        />
      )}
      {!matches.loading && !!matches.error && !noProfile && !matches.data && (
        <ErrorState title="We couldn’t load your matches" onRetry={matches.reload} />
      )}
      {rows.length > 0 && (
        <ul className="rap-fy-grid" aria-label="Jobs that match your profile">
          {rows.map((m) => {
            const j = toFigmaJob(m.job!);
            const score = Math.round(m.overall_score);
            const has = uniqueSkills(m.matching_skills ?? []).slice(0, 4);
            const could = uniqueSkills(m.missing_skills ?? []).slice(0, 2);
            const reason = m.reasoning && !/doesn.t state an experience level/i.test(m.reasoning) ? m.reasoning : "";
            return (
              <li key={m.id} className="rap-fy-card">
                <div className="rap-fy-score" style={{ "--v": score } as React.CSSProperties}>
                  <b>{score}%</b>
                  <span>match</span>
                </div>
                <div className="rap-fy-body">
                  <div className="rap-fy-co">
                    <Lg name={j.co} s={44} r={13} />
                    <span>{[j.co, j.loc].filter(Boolean).join(" · ")}</span>
                  </div>
                  <h2>
                    <a href={`#jobdetail/${encodeURIComponent(j.id)}`}>{j.t}</a>
                  </h2>
                  {j.pay && <strong>{j.pay}</strong>}
                  {has.length + could.length > 0 && (
                    <ul className="rap-fy-skills" aria-label="Skills">
                      {has.map((s) => (
                        <li key={s} data-has>
                          <Ic n="check" s={15} />
                          <span className="sr-only">You have </span>
                          {s}
                        </li>
                      ))}
                      {could.map((s) => (
                        <li key={s}>
                          <span className="sr-only">You could add </span>
                          {s}
                        </li>
                      ))}
                    </ul>
                  )}
                  {reason && why === m.id && <p>{reason}</p>}
                  <div className="rap-fy-acts">
                    <Btn
                      v={saved.has(j.id) ? "soft" : "gray"}
                      icon="bookmark"
                      disabled={savedQ.loading || !!savedQ.error}
                      aria-pressed={saved.has(j.id)}
                      aria-label={`${saved.has(j.id) ? "Saved" : "Save job"}: ${j.t}`}
                      onClick={() => void toggle(j.id)}
                    >
                      {saved.has(j.id) ? "Saved" : "Save"}
                    </Btn>
                    {reason && (
                      <Btn v="gray" aria-expanded={why === m.id} onClick={() => setWhy(why === m.id ? "" : m.id)}>
                        Why it fits
                      </Btn>
                    )}
                    <Btn v="gray" onClick={() => void dismiss(m.id)}>
                      Not relevant
                    </Btn>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {!matches.loading &&
        !matches.error &&
        !rows.length &&
        (all.length ? (
          <EmptyState
            icon="star"
            title="No matches for this filter"
            action={<Btn onClick={() => setFilter("All")}>Show all matches</Btn>}
          />
        ) : (
          <EmptyState
            icon="star"
            title="No matches yet"
            text="Add your skills. New jobs that fit show up here."
            action={<Btn onClick={() => goRoute("onboarding")}>Update job preferences</Btn>}
            secondary={
              <Btn v="gray" onClick={() => goRoute("jobs")}>
                Browse jobs
              </Btn>
            }
          />
        ))}
      <Notice text={notice} onDismiss={() => setNotice("")} />
    </div>
  );
}
