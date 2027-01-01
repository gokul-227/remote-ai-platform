"use client";
// Find freelancers: people first (photo, price, skills), then invite, message, hire or keep for later.
import { useState } from "react";
import { Art } from "@/components/Art";
import api, { extractErrorMessage } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { FreelancerReviews } from "./FreelancerReviews";
import { useProfileDirectory } from "./ProfileDirectory";
import { AddToPool } from "./TalentPools";
import { displayName, goRoute, isMember, safeHref, uniqueSkills, useApi } from "./live";
import { Av, Btn, Ic, Modal, Notice } from "./rap_kit";
import { EmptyState, ErrorState, LoadingState } from "./States";

type Pro = {
  id: string;
  user_id: string;
  full_name?: string | null;
  avatar_url?: string | null;
  profile_image_url?: string | null;
  headline?: string | null;
  primary_role?: string | null;
  hourly_rate?: number | null;
  years_of_experience?: number | null;
  location?: string | null;
  is_verified?: boolean;
  skills?: string[];
};
type MyJob = { id: string; title: string; is_active?: boolean; expired_at?: string | null; job_type?: string | null };
const RATES: [band: string, label: string][] = [
  ["listed", "Any price"],
  ["30", "$30 to $60"],
  ["60", "$60 to $100"],
  ["100", "$100 and more"],
];
const LEVELS = ["Entry", "Intermediate", "Expert"];

export function Talent() {
  const { user } = useAuth();
  const member = isMember(user);
  const [q, setQ] = useState("");
  const [term, setTerm] = useState("");
  const [rate, setRate] = useState("listed");
  const [levels, setLevels] = useState<string[]>([]);
  const [inviting, setInviting] = useState<Pro | null>(null);
  const [keeping, setKeeping] = useState<Pro | null>(null);
  const [busy, setBusy] = useState("");
  const [notice, setNotice] = useState("");
  const dir = useProfileDirectory(term, undefined, {
    rate_band: rate,
    ...(levels.length ? { levels: levels.join(",") } : {}),
  });
  const jobsQ = useApi<MyJob[]>(member ? "/jobs/company" : null, { limit: 100 });
  const applicants = useApi<{ application: { status: string }; candidate: { id: string } }[]>(
    member ? "/applications/company" : null,
    { limit: 100 },
  );
  const hirable = new Set(
    (Array.isArray(applicants.data) ? applicants.data : [])
      .filter((a) => ["SHORTLISTED", "ACCEPTED"].includes(a.application.status))
      .map((a) => a.candidate.id),
  );
  const people = (dir.data as Pro[]).filter((p) => p.user_id !== user?.id);
  const jobs = (Array.isArray(jobsQ.data) ? jobsQ.data : []).filter((j) => j.is_active && !j.expired_at);
  const invite = async (job: MyJob) => {
    if (!inviting) return;
    setBusy(job.id);
    try {
      await api.post(`/applications/jobs/${job.id}/invite/${inviting.id}`);
      setNotice(`${displayName(inviting)} is invited to ${job.title}`);
      setInviting(null);
    } catch (e) {
      setNotice(extractErrorMessage(e, "Couldn't send that invitation."));
    } finally {
      setBusy("");
    }
  };
  const message = (p: Pro) => {
    if (!user) return goRoute("login");
    sessionStorage.setItem("rap-contact-id", p.user_id);
    goRoute("messenger");
  };
  const clear = () => {
    setQ("");
    setTerm("");
    setRate("listed");
    setLevels([]);
  };
  return (
    <div className="rap-gig">
      <header className="rap-gig-hero" data-tone="violet">
        <div>
          <h1>Find freelancers</h1>
          <p>See their price. Invite them. Hire.</p>
        </div>
        <Art name="people" className="rap-gig-art" />
        <form
          role="search"
          aria-label="Find freelancers"
          className="rap-jobs-search-row"
          onSubmit={(e) => {
            e.preventDefault();
            setTerm(q.trim());
          }}
        >
          <div className="rap-search-field">
            <Ic n="search" s={18} />
            <input
              aria-label="Search talent"
              placeholder="Designer, Python, German…"
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
          </div>
          <button className="rap-pill-btn primary">Search</button>
        </form>
        <div className="rap-gig-skills" role="group" aria-label="Hourly rate">
          {RATES.map(([band, label]) => (
            <button key={band} type="button" aria-pressed={rate === band} onClick={() => setRate(band)}>
              {label}
            </button>
          ))}
        </div>
        <div className="rap-gig-skills" role="group" aria-label="Experience level">
          {LEVELS.map((l) => (
            <button
              key={l}
              type="button"
              aria-pressed={levels.includes(l)}
              onClick={() => setLevels(levels.includes(l) ? levels.filter((x) => x !== l) : [...levels, l])}
            >
              {l}
            </button>
          ))}
        </div>
      </header>
      <section aria-label="Freelancers" aria-busy={dir.loading} className="rap-gig-results">
        {dir.loading && !people.length ? (
          <LoadingState text="Loading people…" />
        ) : dir.error && !people.length ? (
          <ErrorState title="We couldn’t load freelancers" onRetry={dir.reload} />
        ) : people.length ? (
          <ul className="rap-gig-people">
            {people.map((p, i) => (
              <li key={p.id} data-tone={i % 5}>
                <div className="rap-gig-person-top">
                  <Av name={displayName(p)} s={84} src={safeHref(p.avatar_url) ?? safeHref(p.profile_image_url)} />
                  <strong>
                    ${p.hourly_rate}
                    <small>/hour</small>
                  </strong>
                </div>
                <div className="rap-gig-card-body">
                  <h2>
                    <a href={`#engineer/${encodeURIComponent(p.id)}`}>{displayName(p)}</a>
                    {p.is_verified && <Ic n="shieldcheck" s={20} />}
                  </h2>
                  <p>{p.headline || p.primary_role}</p>
                  <small>
                    {[p.location, p.years_of_experience ? `${p.years_of_experience} years` : ""]
                      .filter(Boolean)
                      .join(" · ")}
                  </small>
                  {!!p.skills?.length && (
                    <ul aria-label="Skills">
                      {uniqueSkills(p.skills)
                        .slice(0, 4)
                        .map((s) => (
                          <li key={s}>{s}</li>
                        ))}
                    </ul>
                  )}
                  {user && p.user_id && <FreelancerReviews userId={p.user_id} />}
                  <div className="rap-gig-acts">
                    {member && hirable.has(p.user_id) ? (
                      <Btn
                        aria-label={`Hire ${displayName(p)}`}
                        onClick={() => goRoute("contracts?hire=" + encodeURIComponent(p.user_id))}
                      >
                        Hire
                      </Btn>
                    ) : (
                      member && (
                        <Btn aria-label={`Invite ${displayName(p)}`} onClick={() => setInviting(p)}>
                          Invite
                        </Btn>
                      )
                    )}
                    <Btn v="gray" aria-label={`Message ${displayName(p)}`} onClick={() => message(p)}>
                      Message
                    </Btn>
                    {member && (
                      <Btn
                        v="gray"
                        icon="bookmark"
                        aria-label={`Keep ${displayName(p)} for later`}
                        onClick={() => setKeeping(p)}
                      />
                    )}
                  </div>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState
            icon="users"
            title="Nobody fits yet"
            text="Try another skill or price."
            action={<Btn onClick={clear}>Show everyone</Btn>}
            secondary={
              <Btn v="gray" onClick={() => goRoute("postjob/project")}>
                Post a project
              </Btn>
            }
          />
        )}
        {dir.more && people.length > 0 && (
          <Btn v="gray" disabled={dir.loading} onClick={dir.next}>
            {dir.loading ? "Loading…" : "Show more people"}
          </Btn>
        )}
      </section>
      <Modal
        open={!!inviting}
        onClose={() => setInviting(null)}
        title={`Invite ${displayName(inviting)}`}
        w="max-w-lg rap-apply"
      >
        {jobsQ.loading && !jobsQ.data ? (
          <LoadingState text="Loading your projects…" />
        ) : jobsQ.error &&
          !jobsQ.data &&
          (jobsQ.error as { response?: { status?: number } }).response?.status !== 404 ? (
          <ErrorState title="Couldn’t load your projects" onRetry={jobsQ.reload} />
        ) : jobs.length ? (
          <div className="rap-gig-choose">
            <p>To which project?</p>
            {jobs.map((j) => (
              <button key={j.id} type="button" disabled={!!busy} onClick={() => void invite(j)}>
                <b>{j.title}</b>
                <span>
                  {busy === j.id ? "Sending…" : "Invite"}
                  <Ic n="send" s={18} />
                </span>
              </button>
            ))}
          </div>
        ) : (
          <EmptyState
            icon="star"
            title="Post a project first"
            text="Then you can invite people to it."
            action={<Btn onClick={() => goRoute("postjob/project")}>Post a project</Btn>}
          />
        )}
      </Modal>
      <Modal
        open={!!keeping}
        onClose={() => setKeeping(null)}
        title={`Keep ${displayName(keeping)} for later`}
        w="max-w-lg rap-apply"
      >
        {keeping && <AddToPool userId={keeping.user_id} name={displayName(keeping)} />}
      </Modal>
      <Notice text={notice} onDismiss={() => setNotice("")} />
    </div>
  );
}
