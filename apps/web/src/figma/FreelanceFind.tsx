"use client";
// Find projects: search, cards that lead with the money, the project in a side sheet, a proposal, and what happens next.
import { useState } from "react";
import { Art } from "@/components/Art";
import api, { extractErrorMessage } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { toApiParams, withValue, type Facets, type Filters } from "@/lib/jobFilters";
import { JobFilterChips, JobFilterPanel } from "./JobFilters";
import { JobBody, JobHeading } from "./JobHeading";
import { ProposalForm, bucket, type Submission } from "./WorkProposals";
import { goRoute, isMember, safeHref, toFigmaJob, uniqueSkills, useApi, type ApiJob } from "./live";
import type { MyBilling } from "./rap_billing";
import { Btn, Ic, Lg, Modal, Notice } from "./rap_kit";
import { AI_TAB, WorkTabs, cardSnippet, initialWorkTab } from "./rap_work";
import { EmptyState, ErrorState, LoadingState } from "./States";
import { useOutboundApply } from "./useOutboundApply";

type Project = ApiJob & { timeline?: string | null; applicant_count?: number };
const WORK_TYPES = ["contract", "freelance"];
const isWork = (j: ApiJob) => WORK_TYPES.includes(String(j.job_type).toLowerCase());
type Match = {
  id: string;
  status?: string;
  overall_score: number;
  job?: Project | null;
  matching_skills?: string[];
  missing_skills?: string[];
  reasoning?: string | null;
};
const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

/** `matched`: the same screen, showing only the projects matched to your profile (#freelancework). */
export function Work({ matched = false }: { matched?: boolean }) {
  const { user } = useAuth();
  const member = isMember(user);
  const [tab, setTab] = useState(() => (matched ? AI_TAB : initialWorkTab()));
  const [q, setQ] = useState("");
  const [term, setTerm] = useState("");
  const [where, setWhere] = useState("");
  const [filters, setFilters] = useState<Filters>({});
  const [panelOpen, setPanelOpen] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const [writing, setWriting] = useState(false);
  const [sentTo, setSentTo] = useState<Project | null>(null);
  const [notice, setNotice] = useState("");
  const { openExternal, prompt } = useOutboundApply(setNotice);
  // Every Jobs filter applies here; the job type is always narrowed to contract and freelance work.
  const picked = (filters.job_type ?? []).filter((t) => WORK_TYPES.includes(t));
  const params = { ...toApiParams(filters), query: term || undefined, job_type: picked.length ? picked : WORK_TYPES };
  const work = useApi<Project[]>("/jobs", { ...params, limit: 50 });
  const facets = useApi<{ total: number; facets: Facets }>("/jobs/facets", params);
  const savedQ = useApi<Project[]>(member ? "/saved-jobs" : null, { limit: 100 });
  const recs = useApi<{ job_id: string; overall_score: number }[]>(member ? "/matching/recommendations" : null, {
    limit: 50,
  });
  const prof = useApi<{ hourly_rate?: number | null; skills?: string[] }>(member ? "/engineers/me" : null);
  const mine = useApi<Submission[]>(member ? "/applications/me" : null, { limit: 100 });
  const billing = useApi<MyBilling>(member ? "/billing/me" : null);
  const credits = billing.data?.balances?.proposals?.available;
  const saved = new Set((savedQ.data ?? []).map((j) => j.id));
  const score = new Map((recs.data ?? []).map((m) => [m.job_id, Math.round(m.overall_score)]));
  const mineRows = Array.isArray(mine.data) ? mine.data : [];
  const proposed = new Set(
    mineRows.filter((r) => !["INVITED", "WITHDRAWN"].includes(r.application.status)).map((r) => r.job.id),
  );
  const inviteCount = mineRows.filter((r) => bucket(r) === "Invitations").length;
  const sentCount = mineRows.filter((r) => ["Submitted proposals", "Active proposals"].includes(bucket(r))).length;
  const savedWork = (savedQ.data ?? []).filter(
    (j) =>
      isWork(j) &&
      (!term || `${j.title} ${j.description ?? ""} ${j.company_name ?? ""}`.toLowerCase().includes(term.toLowerCase())),
  );
  const matches = useApi<Match[]>(matched && member ? "/matching/recommendations" : null, {
    limit: 50,
    kind: "freelance",
  });
  const matchRows = (matches.data ?? []).filter((m) => m.job && m.status !== "dismissed");
  for (const m of matchRows) score.set(m.job!.id, Math.round(m.overall_score));
  const source = matched ? matches : tab === "Saved" ? savedQ : work;
  const rows = matched ? matchRows.map((m) => m.job!) : tab === "Saved" ? savedWork : (work.data ?? []);
  const list = [...new Map(rows.map((j) => [j.id, j])).values()].sort((a, b) =>
    matched || tab === "Best matches"
      ? (score.get(b.id) ?? -1) - (score.get(a.id) ?? -1)
      : tab === "Most recent"
        ? +new Date(b.posted_at ?? 0) - +new Date(a.posted_at ?? 0)
        : 0,
  );
  const cur = list.find((j) => j.id === openId);
  const curMatch = matchRows.find((m) => m.job!.id === openId);
  const noProfile = matched && (matches.error as { response?: { status?: number } } | null)?.response?.status === 404;
  // "Not for me" hides the match and is the feedback that measures match quality (A-10).
  const dismiss = async (id: string) => {
    try {
      await api.patch(`/matching/${id}/status`, { status: "dismissed" });
      setOpenId(null);
      matches.reload();
    } catch (e) {
      setNotice(extractErrorMessage(e, "We couldn’t hide that match. Please try again."));
    }
  };
  const search = (text: string) => {
    setQ(text);
    setTerm(text.trim());
  };
  const save = async (id: string) => {
    if (!member) return goRoute("login");
    try {
      await (saved.has(id) ? api.delete(`/saved-jobs/${id}`) : api.post(`/saved-jobs/${id}`));
      savedQ.reload();
    } catch (e) {
      setNotice(extractErrorMessage(e, "We couldn't update your saved project."));
    }
  };
  const apply = (j: Project) => {
    if (!user) return goRoute("login");
    if (toFigmaJob(j).easy) return setWriting(true);
    const link = safeHref(j.external_url);
    if (link) openExternal(j.id, j.title, link);
  };
  const skills = uniqueSkills(prof.data?.skills ?? []).slice(0, 6);
  return (
    <div className="rap-gig">
      <header className="rap-gig-hero">
        <div>
          <h1>{matched ? "Best matches" : "Find projects"}</h1>
          <p>{matched ? "Projects that fit your skills and price." : "Pick one. Send your price. Start."}</p>
        </div>
        <Art name="salary" className="rap-gig-art" />
        {!matched && (
          <>
            <form
              role="search"
              aria-label="Find projects"
              className="rap-jobs-search-row"
              onSubmit={(e) => {
                e.preventDefault();
                setTerm(q.trim());
                setFilters(withValue(filters, "location", where.trim() || undefined));
              }}
            >
              <div className="rap-search-field">
                <Ic n="search" s={18} />
                <input
                  aria-label="Search for projects"
                  placeholder="Logo, app, translation…"
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                />
              </div>
              <div className="rap-search-field rap-search-where">
                <Ic n="pin" s={18} />
                <input
                  aria-label="Project location"
                  placeholder="Anywhere"
                  value={where}
                  onChange={(e) => setWhere(e.target.value)}
                />
              </div>
              <button className="rap-pill-btn primary">Search</button>
            </form>
            {skills.length > 0 && (
              <div className="rap-gig-skills" role="group" aria-label="Search by your skills">
                {skills.map((s) => (
                  <button key={s} type="button" aria-pressed={term === s} onClick={() => search(term === s ? "" : s)}>
                    {s}
                  </button>
                ))}
              </div>
            )}
          </>
        )}
      </header>

      {member && (
        <nav className="rap-gig-now" aria-label="Your freelance work">
          <button type="button" data-tone="violet" onClick={() => goRoute("taskmarket/you")}>
            <Ic n="inbox" s={24} />
            <b>{inviteCount}</b>
            <span>{inviteCount === 1 ? "Invitation" : "Invitations"}</span>
          </button>
          <button type="button" data-tone="blue" onClick={() => goRoute("taskmarket/sent")}>
            <Ic n="send" s={24} />
            <b>{sentCount}</b>
            <span>{sentCount === 1 ? "Open proposal" : "Open proposals"}</span>
          </button>
          <button type="button" data-tone="green" onClick={() => goRoute("contracts")}>
            <Ic n="file" s={24} />
            <b aria-hidden="true">→</b>
            <span>Contracts</span>
          </button>
          {credits != null && (
            <button type="button" data-tone="amber" onClick={() => goRoute("billing")}>
              <Ic n="spark" s={24} />
              <b>{credits}</b>
              <span>{credits === 1 ? "Proposal left" : "Proposals left"}</span>
            </button>
          )}
        </nav>
      )}

      <section aria-label="Projects" aria-busy={source.loading} className="rap-gig-results">
        <WorkTabs
          items={[
            { key: "Best matches", label: "All" },
            { key: "Most recent", label: "New" },
            { key: "Saved", label: savedWork.length ? `Saved (${savedWork.length})` : "Saved" },
            ...(member ? [{ key: AI_TAB, label: "Best matches" }] : []),
          ]}
          v={tab}
          set={
            matched
              ? undefined
              : (t) => {
                  setTab(t);
                  setOpenId(null);
                }
          }
        />
        {!matched && (
          <>
            <JobFilterChips
              workOnly
              value={filters}
              onChange={(next) => {
                setFilters(next);
                setWhere(next.location ?? "");
              }}
              facets={facets.data?.facets}
              open={panelOpen}
              onOpen={setPanelOpen}
            />
            <JobFilterPanel
              workOnly
              value={filters}
              onChange={(next) => {
                setFilters(next);
                setWhere(next.location ?? "");
              }}
              facets={facets.data?.facets}
              total={facets.data?.total}
              open={panelOpen}
              onClose={() => setPanelOpen(false)}
            />
          </>
        )}
        <p className="sr-only" role="status">
          {source.loading ? "Loading projects" : plural(list.length, "project")}
        </p>
        {source.loading && !source.data ? (
          <LoadingState text="Loading projects…" />
        ) : noProfile || (matched && !list.length && !source.error) ? (
          <EmptyState
            icon="star"
            title={noProfile ? "Create your profile first" : "No matches yet"}
            text={
              noProfile
                ? "Then we can find projects that fit you."
                : "Add skills to your profile. New projects that fit show up here."
            }
            action={
              <Btn onClick={() => goRoute(noProfile ? "onboarding" : "profile")}>
                {noProfile ? "Create my profile" : "Add skills"}
              </Btn>
            }
            secondary={
              <Btn v="gray" onClick={() => goRoute("work")}>
                See all projects
              </Btn>
            }
          />
        ) : source.error ? (
          <ErrorState title="We couldn’t load projects" onRetry={source.reload} />
        ) : list.length ? (
          <ul className="rap-gig-grid" aria-label="Available projects">
            {list.map((j, i) => (
              <ProjectCard
                key={j.id}
                j={j}
                tone={i % 5}
                match={score.get(j.id)}
                sent={proposed.has(j.id)}
                saved={saved.has(j.id)}
                current={cur?.id === j.id}
                onOpen={() => setOpenId(j.id)}
                onSave={member ? () => void save(j.id) : undefined}
              />
            ))}
          </ul>
        ) : tab === "Saved" ? (
          <EmptyState
            icon="star"
            title="Nothing saved yet"
            text="Tap the heart on a project to keep it here."
            action={<Btn onClick={() => setTab("Best matches")}>See projects</Btn>}
          />
        ) : (
          <EmptyState
            icon="star"
            title="No project fits this search"
            text="Try another word, or clear the filters."
            action={
              <Btn
                onClick={() => {
                  search("");
                  setWhere("");
                  setFilters({});
                }}
              >
                Show all projects
              </Btn>
            }
            secondary={
              <Btn v="gray" onClick={() => goRoute("jobs")}>
                See jobs
              </Btn>
            }
          />
        )}
      </section>

      {cur && !writing && (
        <Modal title="Project" open onClose={() => setOpenId(null)} w="work-drawer rap-gig-sheet">
          <JobHeading as="h2" job={cur} />
          <div className="rap-job-actions">
            {proposed.has(cur.id) ? (
              <button type="button" className="rap-pill-btn primary" onClick={() => goRoute("taskmarket/sent")}>
                See your proposal
              </button>
            ) : (
              (!user || member) &&
              (toFigmaJob(cur).easy || safeHref(cur.external_url)) && (
                <button type="button" className="rap-pill-btn primary" onClick={() => apply(cur)}>
                  {!user ? "Sign in to apply" : toFigmaJob(cur).easy ? "Send a proposal" : "Apply on their site"}
                </button>
              )
            )}
            {member && (
              <button
                type="button"
                className="rap-pill-btn soft"
                aria-pressed={saved.has(cur.id)}
                onClick={() => void save(cur.id)}
              >
                <Ic n="heart" s={18} c={saved.has(cur.id) ? "fill-current" : ""} />
                {saved.has(cur.id) ? "Saved" : "Save"}
              </button>
            )}
          </div>
          {score.has(cur.id) && (
            <div className="rap-gig-match" style={{ "--v": score.get(cur.id) } as React.CSSProperties}>
              <b>{score.get(cur.id)}%</b>
              <span>
                <strong>Your match</strong>Skills, experience, rate and availability
              </span>
            </div>
          )}
          {curMatch && (
            <section className="rap-gig-why">
              {!!curMatch.matching_skills?.length && (
                <ul aria-label="Skills you have">
                  {curMatch.matching_skills.slice(0, 6).map((k) => (
                    <li key={k} data-has>
                      <Ic n="check" s={16} />
                      {k}
                    </li>
                  ))}
                </ul>
              )}
              {!!curMatch.missing_skills?.length && (
                <ul aria-label="Skills you could add">
                  {curMatch.missing_skills.slice(0, 6).map((k) => (
                    <li key={k}>
                      <Ic n="plus" s={16} />
                      {k}
                    </li>
                  ))}
                </ul>
              )}
              {curMatch.reasoning && !/doesn.t state an experience level/i.test(curMatch.reasoning) && (
                <p>{curMatch.reasoning}</p>
              )}
              <Btn v="gray" onClick={() => void dismiss(curMatch.id)}>
                Not for me
              </Btn>
            </section>
          )}
          <section className="rap-job-about">
            <h3>The work</h3>
            <JobBody job={cur} />
          </section>
          <section className="rap-job-company">
            <h3>The client</h3>
            <div className="rap-apply-me">
              <Lg name={toFigmaJob(cur).co} s={52} r={14} />
              <div>
                <strong>{toFigmaJob(cur).co}</strong>
                <span>
                  {toFigmaJob(cur).easy ? "Hiring on Remote AI Platform" : cur.source ? `Listed on ${cur.source}` : ""}
                </span>
              </div>
              {cur.company_id && (
                <button
                  type="button"
                  className="rap-link-btn"
                  onClick={() => goRoute(`company/${encodeURIComponent(String(cur.company_id))}`)}
                >
                  View company
                </button>
              )}
            </div>
            <p className="rap-apply-hint">You agree the terms together and the client pays you directly.</p>
          </section>
        </Modal>
      )}
      {cur && writing && (
        <ProposalForm
          job={cur}
          rate={prof.data?.hourly_rate || 0}
          credits={credits}
          close={() => setWriting(false)}
          sent={() => {
            setWriting(false);
            setOpenId(null);
            setSentTo(cur);
            mine.reload();
            billing.reload();
          }}
        />
      )}
      <Modal open={!!sentTo} onClose={() => setSentTo(null)} title="Proposal sent">
        <div className="rap-apply-done" role="status">
          <span className="rap-apply-done-icon rap-celebrate" aria-hidden="true">
            <Ic n="check" s={32} />
          </span>
          <p className="rap-apply-done-title">It’s with {sentTo?.company_name || "the client"} now</p>
          <p className="rap-apply-done-text">
            {sentTo?.title}. We’ll tell you when they read it, shortlist you or choose you.
          </p>
          <Btn full onClick={() => goRoute("taskmarket/sent")}>
            Follow your proposal
          </Btn>
          <Btn v="gray" full onClick={() => setSentTo(null)}>
            Find another project
          </Btn>
        </div>
      </Modal>
      {prompt}
      <Notice text={notice} onDismiss={() => setNotice("")} />
    </div>
  );
}

function ProjectCard({
  j,
  tone,
  match,
  sent,
  saved,
  current,
  onOpen,
  onSave,
}: {
  j: Project;
  tone: number;
  match?: number;
  sent: boolean;
  saved: boolean;
  current: boolean;
  onOpen: () => void;
  onSave?: () => void;
}) {
  const f = toFigmaJob(j);
  const text = cardSnippet(j.description || "", f.co);
  return (
    <li className="rap-gig-card" data-tone={tone}>
      <div className="rap-gig-card-top">
        <strong>{f.pay.replace(/ project$/, "") || "Price to agree"}</strong>
        <span>
          {j.salary_period === "hour" ? "By the hour" : j.salary_period === "project" ? "Fixed price" : f.type}
        </span>
        {match != null && <em>{match}% match</em>}
      </div>
      <div className="rap-gig-card-body">
        <div className="rap-gig-card-co">
          <Lg name={f.co} s={36} r={11} />
          <span>{[f.co, f.post].filter(Boolean).join(" · ")}</span>
        </div>
        <h2>
          <button type="button" aria-haspopup="dialog" aria-current={current ? "true" : undefined} onClick={onOpen}>
            {f.t}
          </button>
        </h2>
        {text && <p>{text}</p>}
        {f.tags.length > 0 && (
          <ul aria-label="Skills">
            {uniqueSkills(f.tags)
              .slice(0, 3)
              .map((s) => (
                <li key={s}>{s}</li>
              ))}
          </ul>
        )}
        <div className="rap-gig-card-foot">
          <span>
            {sent ? (
              <b>
                <Ic n="check" s={16} /> Proposal sent
              </b>
            ) : f.easy && j.applicant_count != null ? (
              j.applicant_count ? (
                plural(j.applicant_count, "proposal")
              ) : (
                "Be the first"
              )
            ) : (
              f.loc
            )}
          </span>
          {onSave && (
            <button
              type="button"
              aria-label={saved ? "Unsave project" : "Save project"}
              aria-pressed={saved}
              onClick={onSave}
            >
              <Ic n="heart" s={20} c={saved ? "fill-current" : ""} />
            </button>
          )}
        </div>
      </div>
    </li>
  );
}
