import { useState } from "react";
import { Av, Btn, Card, Ic, Modal, Notice, TitleBand, } from "./rap_kit";
import { JobMatch } from "./JobMatch";
import api, { extractErrorMessage } from "@/lib/api";
import { useAuth } from "@/lib/auth";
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

const HAS: Record<string, string> = {
  SUBMITTED: "Applied",
  APPLIED: "Applied",
  INVITED: "Invited",
  REVIEWING: "In review",
  SHORTLISTED: "Interview",
  ACCEPTED: "Hired",
};

export function TalentMatching() {
  const { user } = useAuth();
  const postings = useApi<Posting[]>(user ? "/jobs/company" : null, { limit: 100 });
  const [jobId, setJobId] = useState(() =>
    typeof window === "undefined"
      ? ""
      : (new URLSearchParams(window.location.hash.split("?")[1] ?? "").get("job") ?? ""),
  );
  const selected = jobId || postings.data?.[0]?.id || "";
  const matches = useApi<Candidate[]>(selected ? `/matching/candidates/${selected}` : null, { limit: 25 });
  const [open, setOpen] = useState<string | null>(null);
  const [notice, setNotice] = useState("");
  const [invited, setInvited] = useState<string[]>([]);
  // Who already has an application here: they are opened on the board, not invited a second time.
  const apps = useApi<{ application: { status: string }; candidate: { id?: string } }[]>(
    selected ? "/applications/company" : null,
    { limit: 100, job_id: selected },
  );
  const standing = new Map(
    (Array.isArray(apps.data) ? apps.data : []).map((a) => [String(a.candidate?.id), a.application?.status]),
  );
  const invite = async (c: Candidate) => {
    if (!c.engineer) return;
    const key = `${selected}:${c.engineer.id}`;
    try {
      await api.post(`/applications/jobs/${selected}/invite/${c.engineer.id}`);
      setInvited((x) => [...x, key]);
      setNotice(`${displayName(c.engineer)} is invited. Their answer appears under Applicants.`);
    } catch (e) {
      setNotice(extractErrorMessage(e, "Couldn’t send the invitation."));
    }
  };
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
  const why = rows.find((c) => c.id === open) ?? null;
  const noPostings = !postings.loading && !postings.error && !postings.data?.length;
  return (
    <div className="v2-page talent-matches">
      <TitleBand
        title="Suggested people"
        tone="pink"
        art="people"
        action={
          // The empty state carries its own "Post a job" call to action; never show two.
          noPostings ? undefined : (
            <Btn icon="plus" onClick={() => goRoute("postjob")}>
              Post a job
            </Btn>
          )
        }
      />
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
          <div className="rap-hire-jobs" role="group" aria-label="Job">
            {postings.data.map((p) => (
              <button key={p.id} type="button" aria-pressed={p.id === selected} onClick={() => setJobId(p.id)}>
                {p.title}
                {p.status && p.status !== "ACTIVE" ? ` (${p.status.toLowerCase()})` : ""}
              </button>
            ))}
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
              title="No match for this job yet"
              text="Search everyone and invite who you like, or come back when more people have joined."
              action={<Btn onClick={() => goRoute("engineers")}>Find people</Btn>}
            />
          ) : (
            <ul className="rap-tm">
              {rows.map((c) => {
                const e = c.engineer;
                const name = e ? displayName(e) : "Profile unavailable";
                const at = HAS[standing.get(String(e?.user_id)) ?? ""];
                const sent = !!e && invited.includes(`${selected}:${e.id}`);
                return (
                  <li key={c.id}>
                    <div>
                      <div className="rap-tm-top">
                        <Av name={name} s={60} src={safeHref(e?.avatar_url)} />
                        <div>
                          <h2>
                            {e ? (
                              <button
                                className="text-left hover:underline"
                                onClick={() => goRoute(`engineer/${encodeURIComponent(e.id)}`)}
                              >
                                {name}
                              </button>
                            ) : (
                              name
                            )}
                          </h2>
                          <p>{e?.headline || e?.primary_role}</p>
                          <p>
                            {[
                              e?.location,
                              e?.years_of_experience ? `${e.years_of_experience} yrs` : "",
                              e?.hourly_rate != null ? "$" + e.hourly_rate + "/hr" : "",
                              e?.availability,
                            ]
                              .filter(Boolean)
                              .join(" · ")}
                          </p>
                        </div>
                        <button
                          type="button"
                          className="rap-hire-score"
                          data-good={c.overall_score >= 70}
                          aria-label={`${Math.round(c.overall_score)}% match: why ${name}`}
                          onClick={() => setOpen(c.id)}
                        >
                          {Math.round(c.overall_score)}%
                        </button>
                      </div>
                      <div className="rap-tm-skills">
                        {uniqueSkills(c.matching_skills)
                          .slice(0, 6)
                          .map((s) => (
                            <span key={s}>
                              <Ic n="check" s={13} /> {s}
                            </span>
                          ))}
                        {uniqueSkills(c.missing_skills)
                          .slice(0, 3)
                          .map((s) => (
                            <span key={s} className="no">
                              No {s}
                            </span>
                          ))}
                      </div>
                    </div>
                    {e && (
                      <div className="rap-tm-act">
                        {at ? (
                          <Btn v="soft" onClick={() => goRoute(`candidates?job=${encodeURIComponent(selected)}`)}>
                            {at} · open
                          </Btn>
                        ) : (
                          <Btn disabled={sent} icon={sent ? "check" : undefined} onClick={() => void invite(c)}>
                            {sent ? "Invited" : "Invite"}
                          </Btn>
                        )}
                        {e.user_id && (
                          <Btn v="gray" icon="chat" onClick={() => message(c)}>
                            Message
                          </Btn>
                        )}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </>
      )}
      {why && (
        <Modal open onClose={() => setOpen(null)} title={`Why ${displayName(why.engineer)}`}>
          <JobMatch m={why} missingLabel="Not on their profile" />
          {why.reasoning && <p className="mt-4">{why.reasoning}</p>}
        </Modal>
      )}
      <Notice text={notice} onDismiss={() => setNotice("")} />
    </div>
  );
}
