import { useState } from "react";
import { Av, Btn, Card, Tag, Notice, PageHeader, inputCls } from "./rap_kit";
import api, { extractErrorMessage } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { PageInsights } from "./PageInsights";
import { goRoute, useApi, uniqueSkills, displayName, safeHref } from "./live";
import { OrgSetup, needsOrganisation } from "./OrgSetup";
import { EmptyState } from "./States";

/* Talent matching: rank professionals against one of your job postings.
   Scores come from the matching engine (/matching/candidates/{job}); each
   candidate shows the overall score, the factors behind it and the skills
   they have or are missing, so the ranking is explainable. */

interface Posting {
  id: string;
  title: string;
  status?: string;
  location?: string | null;
}
interface Candidate {
  id: string;
  overall_score: number;
  skill_score: number;
  experience_score: number;
  role_score: number;
  timezone_score: number;
  availability_score: number;
  compensation_score: number;
  remote_score: number;
  reasoning: string;
  matching_skills: string[];
  missing_skills: string[];
  engineer?: {
    id: string;
    user_id: string;
    avatar_url?: string | null;
    hourly_rate?: number | null;
    full_name?: string | null;
    headline?: string | null;
    primary_role?: string | null;
    location?: string | null;
    years_of_experience?: number;
    availability?: string | null;
  } | null;
}

const FACTORS: [keyof Candidate, string][] = [
  ["skill_score", "Skills"],
  ["experience_score", "Experience"],
  ["role_score", "Role fit"],
  ["timezone_score", "Time zone"],
  ["availability_score", "Availability"],
  ["compensation_score", "Compensation"],
  ["remote_score", "Remote fit"],
];
const pct = (v: number) => Math.round(v);

export function TalentMatching() {
  const { user } = useAuth();
  const postings = useApi<Posting[]>(user ? "/jobs/company" : null, { limit: 100 });
  const [jobId, setJobId] = useState("");
  const selected = jobId || postings.data?.[0]?.id || "";
  const matches = useApi<Candidate[]>(selected ? `/matching/candidates/${selected}` : null, { limit: 25 });
  const [open, setOpen] = useState<string | null>(null);
  const [notice, setNotice] = useState("");
  const message = async (c: Candidate) => {
    if (!c.engineer) return;
    try {
      await api.post("/conversations", { participant_id: c.engineer.user_id });
      sessionStorage.setItem("rap-contact-id", c.engineer.user_id);
      goRoute("messenger");
    } catch (e) {
      setNotice(extractErrorMessage(e, "Couldn’t start a conversation."));
    }
  };
  const rows = matches.data ?? [];
  const noPostings = !postings.loading && !postings.error && !postings.data?.length;
  return (
    <div className="v2-page talent-matches">
      <PageHeader
        title="Recommended talent"
        sub="Professionals ranked against your job posting by skills, experience, role, time zone, availability, compensation and remote fit."
        actions={
          // The empty state carries its own "Post a job" call to action; never show two.
          noPostings ? undefined : (
            <Btn icon="plus" onClick={() => goRoute("postjob")}>
              Post a job
            </Btn>
          )
        }
      />
      <PageInsights title="Talent matching" note="Candidates and roles shown here come from your live postings." stats={[
        { label: "Your postings", value: postings.data?.length ?? 0, icon: "briefcase", tone: "blue" },
        { label: "Matches shown", value: rows.length, icon: "users", tone: "green" },
        { label: "Selected role", value: selected ? "Ready" : "None", icon: "target", tone: "purple" },
      ]} links={[
        { label: "Create a posting", detail: "Match professionals to a role", icon: "plus", route: "postjob", tone: "blue" },
        { label: "Messages", detail: "Continue candidate conversations", icon: "message", route: "messenger", tone: "green" },
      ]} />
      {postings.loading && !postings.data ? (
        <p role="status" className="text-slate-500">
          Loading your postings…
        </p>
      ) : postings.error && !postings.data && needsOrganisation(postings.error) ? (
        <OrgSetup what="Job postings and talent matching" />
      ) : postings.error && !postings.data ? (
        <Card c="rounded-xl p-6">
          <p role="alert" className="text-sm text-slate-600">
            We couldn’t load your job postings.
          </p>
          <Btn v="outline" sm c="mt-3" onClick={postings.reload}>
            Try again
          </Btn>
        </Card>
      ) : !postings.data?.length ? (
        <Card c="rounded-xl p-8 text-center">
          <h2 className="text-lg font-bold">Post a job to see matched talent</h2>
          <p className="mt-2 text-sm text-slate-500">
            Matching ranks professionals against a specific role. Create a posting and the best fits appear here.
          </p>
          <Btn c="mt-4" onClick={() => goRoute("postjob")}>
            Post a job
          </Btn>
        </Card>
      ) : (
        <>
          <div className="v2-toolbar">
            <label className="text-sm font-semibold" htmlFor="tm-job">
              Job posting
            </label>
            <select
              id="tm-job"
              className={`${inputCls} max-w-md`}
              value={selected}
              onChange={(e) => setJobId(e.target.value)}
            >
              {postings.data.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.title}
                  {p.status && p.status !== "ACTIVE" ? ` (${p.status.toLowerCase()})` : ""}
                </option>
              ))}
            </select>
            <span className="text-sm text-slate-500" aria-live="polite">
              {rows.length ? `${rows.length} ${rows.length === 1 ? "candidate" : "candidates"}` : ""}
            </span>
          </div>
          {matches.loading && !matches.data ? (
            <p role="status" className="text-slate-500">
              Ranking candidates…
            </p>
          ) : matches.error && !matches.data ? (
            <Card c="rounded-xl p-6">
              <p role="alert" className="text-sm text-slate-600">
                Matches aren’t available for this posting right now.
              </p>
              <Btn v="outline" sm c="mt-3" onClick={matches.reload}>
                Try again
              </Btn>
            </Card>
          ) : !rows.length ? (
            <EmptyState
              c="rap-st-fill"
              icon="target"
              title="No matches yet"
              text="Add required skills to the posting, or check back as more professionals complete their profiles."
              action={
                <Btn v="outline" onClick={() => goRoute("cojobs")}>
                  Manage postings
                </Btn>
              }
            />
          ) : (
            <div className="v2-list">
              {rows.map((c, i) => {
                const e = c.engineer;
                const name = displayName(e);
                const expanded = open === c.id;
                return (
                  <div key={c.id} className="v2-row talent-match">
                    <span className="w-6 pt-3 text-sm font-semibold text-slate-400">{i + 1}</span>
                    <Av name={name} s={52} src={safeHref(e?.avatar_url)} />
                    <div className="v2-row-main">
                      <div className="flex flex-wrap items-center gap-2">
                        {e ? (
                          <button
                            className="font-bold hover:underline"
                            onClick={() => e && goRoute(`engineer/${encodeURIComponent(e.id)}`)}
                          >
                            {name}
                          </button>
                        ) : (
                          <strong>Profile unavailable</strong>
                        )}
                        <Tag t="blue">{pct(c.overall_score)}% match</Tag>
                      </div>
                      <p>
                        {[
                          e?.headline || e?.primary_role,
                          e?.location,
                          e?.hourly_rate != null ? "$" + e.hourly_rate + "/hr" : "",
                          e?.availability,
                          e?.years_of_experience ? `${e.years_of_experience} yrs` : "",
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </p>
                      {!!(c.matching_skills.length || c.missing_skills.length) && (
                        <div className="mt-2 flex flex-wrap gap-1">
                          {uniqueSkills(c.matching_skills)
                            .slice(0, 8)
                            .map((s) => (
                              <Tag key={s} t="green">
                                {s}
                              </Tag>
                            ))}
                          {uniqueSkills(c.missing_skills)
                            .slice(0, 4)
                            .map((s) => (
                              <Tag key={s} t="gray">
                                Missing: {s}
                              </Tag>
                            ))}
                        </div>
                      )}
                      {expanded && (
                        <div id={`tm-why-${c.id}`} className="mt-3 grid gap-2 sm:grid-cols-2">
                          {FACTORS.map(([k, label]) => (
                            <div key={k} className="text-xs">
                              <div className="flex justify-between text-slate-500">
                                <span>{label}</span>
                                <span>{pct(c[k] as number)}%</span>
                              </div>
                              <div
                                className="mt-1 h-1.5 rounded bg-slate-100"
                                role="meter"
                                aria-label={label}
                                aria-valuemin={0}
                                aria-valuemax={100}
                                aria-valuenow={Math.min(100, pct(c[k] as number))}
                              >
                                <div
                                  className="h-1.5 rounded bg-brand"
                                  style={{ width: `${Math.min(100, pct(c[k] as number))}%` }}
                                />
                              </div>
                            </div>
                          ))}
                          {c.reasoning && <p className="text-sm text-slate-600 sm:col-span-2">{c.reasoning}</p>}
                        </div>
                      )}
                    </div>
                    <div className="flex flex-col gap-2">
                      <button
                        type="button"
                        aria-expanded={expanded}
                        aria-controls={expanded ? `tm-why-${c.id}` : undefined}
                        onClick={() => setOpen(expanded ? null : c.id)}
                        className="rap-pill-btn soft"
                      >
                        {expanded ? "Hide breakdown" : "Why this match"}
                      </button>
                      {e?.user_id && (
                        <Btn sm icon="chat" onClick={() => message(c)}>
                          Message
                        </Btn>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}
      <Notice text={notice} onDismiss={() => setNotice("")} />
    </div>
  );
}
