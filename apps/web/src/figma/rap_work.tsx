import { Art } from "@/components/Art";
import { useOutboundApply } from "./useOutboundApply";
import { FreelancerReviews } from "./FreelancerReviews";
import { ReviewTrustNote } from "./review_trust_note";
import { ProposalForm, ProposalList, buckets } from "./WorkProposals";
import { ProfilePages, useProfileDirectory } from "./ProfileDirectory";
import { useEffect, useState } from "react";
import { JobFilterChips, JobFilterPanel } from "./JobFilters";
import { toApiParams, withValue, type Facets, type Filters } from "@/lib/jobFilters";
import api, { extractErrorMessage } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { UpgradeLink, type MyBilling } from "./rap_billing";
import { useApi, toFigmaJob, goRoute, safeHref, isMember, uniqueSkills, displayName, splitRunInHeadings } from "./live";
import {
  Ic,
  Av,
  Lg,
  Btn,
  Card,
  Tag,
  Tabs,
  Modal,
  Bar,
  Bars,
  cx,
  Field,
  inputCls,
  TableScroll,
  RichText,
  Notice,
  PageHeader,
} from "./rap_kit";
import { SectionTabs, LoadingState, ErrorState } from "./rap_workkit";

const LINK = "var(--rap-primary-text)";
/** Two-line card preview: skip a leading heading ("About Acme") so the snippet starts with prose. */
export function cardSnippet(text: string, company?: string): string {
  const lines = splitRunInHeadings(text, company)
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length > 1 && lines[0].length <= 60 && !/[.!?]$/.test(lines[0])) lines.shift();
  return lines.join(" ");
}

export function Work() {
  // Live: contract / freelance roles from /jobs, real saved jobs, proposals submitted as applications.
  const { user } = useAuth();
  const eng = isMember(user);
  const [tab, setTab] = useState(() => initialWorkTab());
  const [q, setQ] = useState("");
  const [term, setTerm] = useState("");
  const [selId, setSelId] = useState<string | null>(null);
  const [revision, refreshSummary] = useState(0);
  const [expanded, setExpanded] = useState<string[]>([]);
  const [prop, setProp] = useState(false);
  const [notice, setNotice] = useState("");
  const { openExternal, prompt } = useOutboundApply(setNotice);
  const [where, setWhere] = useState("");
  const [filters, setFilters] = useState<Filters>({});
  const [panelOpen, setPanelOpen] = useState(false);
  // Every Jobs filter applies here; the job type is always narrowed to contract and freelance work.
  const WORK_TYPES = ["contract", "freelance"];
  const picked = (filters.job_type ?? []).filter((t) => WORK_TYPES.includes(t));
  const workParams = {
    ...toApiParams(filters),
    query: term || undefined,
    job_type: picked.length ? picked : WORK_TYPES,
  };
  const work = useApi<any[]>("/jobs", { ...workParams, limit: 50 });
  const workFacets = useApi<{ total: number; facets: Facets }>("/jobs/facets", workParams);
  const savedQ = useApi<any[]>(eng ? "/saved-jobs" : null, { limit: 100 });
  const recs = useApi<any[]>(eng ? "/matching/recommendations" : null, { limit: 50 });
  const prof = useApi<any>(eng ? "/engineers/me" : null);
  const saved = new Set((savedQ.data ?? []).map((j: any) => j.id));
  const score: Record<string, number> = Object.fromEntries(
    (recs.data ?? []).map((m: any) => [m.job_id, m.overall_score]),
  );
  const savedWork = (savedQ.data ?? []).filter(
    (j) =>
      ["contract", "freelance"].includes(String(j.job_type).toLowerCase()) &&
      (!term || `${j.title} ${j.description ?? ""} ${j.company_name ?? ""}`.toLowerCase().includes(term.toLowerCase())),
  );
  const all = Array.from(new Map((tab === "Saved" ? savedWork : (work.data ?? [])).map((j) => [j.id, j])).values());
  const WORK = all.map((j: any) => {
    const f = toFigmaJob(j);
    return {
      ...f,
      id: j.id,
      tm: f.post ? `Posted ${f.post}` : "",
      kind: [
        j.salary_period === "hour" ? "Hourly" : j.salary_period === "project" ? "Fixed-price" : f.type,
        f.lvl,
        f.pay,
      ]
        .filter(Boolean)
        .join(" · "),
      est: j.timeline ? `Est. time: ${j.timeline}` : "",
      d: cardSnippet(j.description || "", f.co),
      sk: f.tags,
      co: f.co,
      raw: j,
    };
  });
  const list = tab.startsWith("Saved")
    ? WORK.filter((w) => saved.has(w.id))
    : tab === "Most recent"
      ? [...WORK].sort((a, b) => +new Date(b.raw.posted_at) - +new Date(a.raw.posted_at))
      : [...WORK].sort((a, b) => (score[b.id] ?? -1) - (score[a.id] ?? -1));
  const cur = list.find((w) => w.id === selId);
  const toggle = async (id: string) => {
    if (!eng) {
      goRoute("login");
      return;
    }
    try {
      await (saved.has(id) ? api.delete(`/saved-jobs/${id}`) : api.post(`/saved-jobs/${id}`));
      savedQ.reload();
    } catch (e) {
      setNotice(extractErrorMessage(e, "We couldn't update your saved project."));
    }
  };
  const startApply = () => {
    if (!cur) return;
    if (!user) return goRoute("login");
    if (!cur.easy) {
      const link = safeHref(cur.raw.external_url);
      if (link) openExternal(cur.id, cur.t, link);
      return;
    }
    setProp(true);
  };
  const billing = useApi<MyBilling>(eng ? "/billing/me" : null);
  const credits = billing.data?.balances?.proposals;
  const source = tab === "Saved" ? savedQ : work;
  const loading = source.loading;
  return (
    <div className="rap-work-page">
      <div className="rap-work-head">
        <div className="rap-member-heading rap-head-visual rap-head-slim" data-cat="amber">
          <div className="rap-head-copy">
            <h1>Find work</h1>
            <p>Freelance projects you can send a proposal for, with contracts and milestones both sides can see.</p>
          </div>
          <Art name="work" className="rap-head-art" />
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setTerm(q.trim());
            setFilters(withValue(filters, "location", where.trim() || undefined));
          }}
          className="rap-jobs-search-row"
          role="search"
        >
          <div className="rap-search-field">
            <Ic n="search" s={18} />
            <input
              aria-label="Search for projects"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search for projects"
            />
          </div>
          <div className="rap-search-field rap-search-where">
            <Ic n="pin" s={18} />
            <input
              aria-label="Project location"
              value={where}
              onChange={(e) => setWhere(e.target.value)}
              placeholder="City, country or region"
            />
          </div>
          <button className="rap-pill-btn primary">Search</button>
        </form>
        <JobFilterChips
          workOnly
          value={filters}
          onChange={(next) => {
            setFilters(next);
            setWhere(next.location ?? "");
          }}
          facets={workFacets.data?.facets}
          open={panelOpen}
          onOpen={setPanelOpen}
        />
        <JobFilterPanel
          workOnly
          value={filters}
          onChange={(f) => {
            setFilters(f);
            setWhere(f.location ?? "");
          }}
          facets={workFacets.data?.facets}
          total={workFacets.data?.total}
          open={panelOpen}
          onClose={() => setPanelOpen(false)}
        />
      </div>
      <div className="rap-work-grid">
        <div className="min-w-0">
          <section className="rap-work-list" aria-label="Projects" aria-busy={loading}>
            <WorkTabs
              items={[
                { key: "Best matches", label: "Best matches" },
                { key: "Most recent", label: "Most recent" },
                { key: "Saved", label: `Saved jobs (${savedWork.length})` },
                // Short label: the full "AI-matched for you" was cut off in the list column.
                ...(eng ? [{ key: AI_TAB, label: "AI matches" }] : []),
              ]}
              v={tab}
              set={(t) => {
                setTab(t);
                setSelId(null);
              }}
            />
            <p className="rap-work-hint" role="status" aria-live="polite">
              {loading
                ? "Loading…"
                : `${list.length} ${list.length === 1 ? "project" : "projects"} · ${filters.location || "Contract and freelance roles"}`}
              {!loading && eng && list.some((w) => score[w.id] != null) && tab === "Best matches"
                ? ", ordered by how well they match your profile"
                : ""}
            </p>
            {!!source.error && <ErrorState title="We couldn’t load projects" onRetry={source.reload} />}
            <div role="list" aria-label="Available projects">
              {list.map((w) => (
                <div key={w.id} role="listitem" className="work-post" onClick={() => setSelId(w.id)}>
                  <div>
                    {w.tm && <small>{w.tm}</small>}
                    <h2>
                      <button
                        aria-current={cur?.id === w.id ? "true" : undefined}
                        aria-haspopup="dialog"
                        onClick={() => setSelId(w.id)}
                      >
                        {w.t}
                      </button>
                    </h2>
                    <p>{[w.kind, w.est].filter(Boolean).join(" · ")}</p>
                    {w.d && (
                      <p>
                        {expanded.includes(w.id) || w.d.length <= 240 ? w.d : w.d.slice(0, 240) + "…"}{" "}
                        {w.d.length > 240 && (
                          <button
                            aria-expanded={expanded.includes(w.id)}
                            onClick={(e) => {
                              e.stopPropagation();
                              setExpanded(
                                expanded.includes(w.id) ? expanded.filter((x) => x !== w.id) : [...expanded, w.id],
                              );
                            }}
                          >
                            {expanded.includes(w.id) ? "Less" : "More"}
                          </button>
                        )}
                      </p>
                    )}
                    {!!w.sk.length && (
                      <ul className="rap-job-skills">
                        {uniqueSkills(w.sk).map((skill) => (
                          <li key={skill}>{skill}</li>
                        ))}
                      </ul>
                    )}
                    <p>
                      {[
                        w.raw.company_name,
                        w.loc,
                        w.easy ? "Easy Apply" : "",
                        w.easy && w.raw.applicant_count != null ? "Proposals received · " + w.raw.applicant_count : "",
                        score[w.id] != null ? Math.round(score[w.id]) + "% match" : "",
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                  </div>
                  {eng && (
                    <button
                      aria-label={saved.has(w.id) ? "Unsave project" : "Save project"}
                      aria-pressed={saved.has(w.id)}
                      onClick={(e) => {
                        e.stopPropagation();
                        toggle(w.id);
                      }}
                      className="rap-icon-btn"
                    >
                      <Ic n="heart" s={18} c={saved.has(w.id) ? "fill-current text-link" : ""} />
                    </button>
                  )}
                </div>
              ))}
            </div>
            {!loading && !list.length && !source.error && (
              <div className="rap-jobs-empty">
                <Ic n={tab === "Saved" ? "heart" : "briefcase"} s={32} />
                <p>
                  {tab === "Saved"
                    ? "No saved projects yet. Tap the heart on a project to keep it here."
                    : "No contract or freelance roles right now — check back soon or browse all jobs."}
                </p>
                <button
                  className="rap-link-btn"
                  onClick={() => (tab === "Saved" ? setTab("Best matches") : goRoute("jobs"))}
                >
                  {tab === "Saved" ? "Browse projects" : "Browse all jobs"}
                </button>
              </div>
            )}
          </section>
          {cur && !prop && (
            <Modal title="Job details" open onClose={() => setSelId(null)} w="work-drawer">
              {cur.raw.company_name && (
                <div className="rap-job-detail-co">
                  <Lg name={cur.co} s={32} r={4} />
                  <span>{cur.co}</span>
                </div>
              )}
              <h2 className="rap-job-detail-title">{cur.t}</h2>
              <p className="rap-job-detail-meta">{[cur.loc, cur.tm].filter(Boolean).join(" · ")}</p>
              <ul className="rap-job-chips" aria-label="Project highlights">
                {[cur.raw.workplace_type, cur.type, cur.lvl, cur.pay, cur.raw.timeline]
                  .filter(Boolean)
                  .map((l: string) => (
                    <li key={l} className="rap-job-chip">
                      <Ic n="check" s={14} />
                      {l}
                    </li>
                  ))}
              </ul>
              <div className="rap-job-actions">
                {(!user || eng) && (cur.easy || safeHref(cur.raw.external_url)) && (
                  <button onClick={startApply} className="rap-pill-btn primary">
                    {!user ? "Sign in to apply" : cur.easy ? "Submit a proposal" : "Apply on company site"}
                  </button>
                )}
                {eng && (
                  <button onClick={() => toggle(cur.id)} aria-pressed={saved.has(cur.id)} className="rap-pill-btn soft">
                    <Ic n="heart" s={16} c={saved.has(cur.id) ? "fill-current" : ""} />
                    {saved.has(cur.id) ? "Saved" : "Save job"}
                  </button>
                )}
              </div>
              {score[cur.id] != null && (
                <div className="rap-job-match">
                  <div className="rap-job-match-head">
                    <h3>
                      <Ic n="spark" s={18} />
                      How you match
                    </h3>
                    <span>{Math.round(score[cur.id])}%</span>
                  </div>
                  <p className="mt-2 text-sm text-slate-600">
                    Based on your skills, experience, rate and availability.
                  </p>
                </div>
              )}
              <div className="rap-job-about">
                <h3>About the project</h3>
                <dl className="rap-work-facts">
                  {[
                    ["Budget", cur.pay],
                    ["Duration", cur.raw.timeline],
                    ["Experience level", cur.lvl],
                    ["Location", cur.loc],
                  ].map(([label, value]) =>
                    value ? (
                      <div key={label}>
                        <dt>{label}</dt>
                        <dd>{value}</dd>
                      </div>
                    ) : null,
                  )}
                </dl>
                <RichText c="mt-3" text={cur.raw.description || ""} />
                {uniqueSkills(cur.sk).length > 0 && (
                  <>
                    <h4>Skills and expertise</h4>
                    <ul className="rap-job-skills" aria-label="Skills">
                      {uniqueSkills(cur.sk).map((s: string) => (
                        <li key={s}>{s}</li>
                      ))}
                    </ul>
                  </>
                )}
              </div>
              {(cur.tm || (cur.easy && cur.raw.applicant_count != null)) && (
                <section className="job-related">
                  <h3>Activity on this job</h3>
                  {cur.tm && <p>{cur.tm}</p>}
                  {cur.easy && cur.raw.applicant_count != null && <p>Proposals received · {cur.raw.applicant_count}</p>}
                </section>
              )}
              <div className="rap-job-company">
                <h3>About the client</h3>
                <div className="rap-job-company-row">
                  {cur.raw.company_name && <Lg name={cur.co} s={56} r={4} />}
                  <div>
                    {cur.raw.company_name && <p className="rap-job-company-name">{cur.co}</p>}
                    <p className="rap-job-company-src">
                      {cur.easy ? "Hiring on Remote AI Platform" : cur.raw.source ? `Listed on ${cur.raw.source}` : ""}
                    </p>
                    {cur.raw.company_id && (
                      <button
                        className="rap-link-btn mt-1 text-sm"
                        onClick={() => goRoute(`company/${encodeURIComponent(String(cur.raw.company_id))}`)}
                      >
                        View company
                      </button>
                    )}
                  </div>
                </div>
                <p className="mt-3 text-xs text-slate-500">
                  Clients and professionals agree terms and pay each other directly.
                </p>
              </div>
            </Modal>
          )}
        </div>
        <aside className="rap-work-aside">
          {eng && <ProposalList key={revision} />}
          {eng && <ProposalCredits />}
          {eng && prof.data && (
            <Card c="rounded-lg">
              <h2>Your profile</h2>
              <div className="flex items-center gap-3">
                <Av name={user?.full_name || "You"} s={56} src={safeHref(user?.avatar_url)} />
                <div className="min-w-0">
                  <p className="font-semibold">{displayName(user)}</p>
                  <p className="truncate text-sm text-slate-600">{prof.data.headline || prof.data.primary_role}</p>
                </div>
              </div>
              {prof.data.profile_score != null && (
                <div className="mt-4">
                  <div className="mb-1 flex justify-between text-sm">
                    <span className="font-semibold">Your profile completeness</span>
                    <b>{Math.round(prof.data.profile_score)}%</b>
                  </div>
                  <Bar v={prof.data.profile_score} c="bg-brand" />
                </div>
              )}
              <Btn v="outline" full sm c="mt-3" onClick={() => goRoute("profile")}>
                Complete your profile
              </Btn>
            </Card>
          )}
          {eng && prof.data && (
            <Card c="rounded-lg">
              <h2>Preferences</h2>
              <p className="font-semibold">Availability</p>
              <p className="text-sm text-slate-600">{prof.data.availability || "Not set"}</p>
              <p className="mt-3 font-semibold">Rate</p>
              <p className="text-sm text-slate-600">
                {prof.data.hourly_rate != null ? `$${prof.data.hourly_rate}/hr` : "Not set"}
              </p>
            </Card>
          )}
          {eng && (prof.data?.skills ?? []).length > 0 && (
            <Card c="rounded-lg">
              <p className="mb-2 font-semibold">Your skills</p>
              {prof.data.skills.slice(0, 6).map((c: string) => (
                <button
                  key={c}
                  onClick={() => {
                    setQ(c);
                    setTerm(c);
                  }}
                  className="block w-full border-b border-slate-100 py-2 text-left text-sm"
                  style={{ color: LINK }}
                >
                  {c}
                </button>
              ))}
            </Card>
          )}
        </aside>
      </div>
      {prop && cur && (
        <ProposalForm
          job={cur.raw}
          rate={cur.raw.salary_period === "project" ? 0 : prof.data?.hourly_rate || 0}
          credits={credits?.available}
          close={() => setProp(false)}
          sent={() => {
            setProp(false);
            setSelId(null);
            refreshSummary((n) => n + 1);
            billing.reload();
            setNotice("Proposal sent");
          }}
        />
      )}
      {prompt}
      <Notice text={notice} onDismiss={() => setNotice("")} />
    </div>
  );
}

export function Talent() {
  // Live: engineers from /engineers (or /engineers/search) with rate and experience filters; Invite to a job; Message.
  const { user } = useAuth();
  const [q, setQ] = useState("");
  const [term, setTerm] = useState("");
  const [rate, setRate] = useState("Any");
  const [lvl, setLvl] = useState<string[]>([]);
  const [inviting, setInviting] = useState<any>(null);
  const [notice, setNotice] = useState("");
  const q1 = useProfileDirectory(term, undefined, {
    rate_band: rate === "Any" ? "listed" : rate === "$30 - $60" ? "30" : rate === "$60 - $100" ? "60" : "100",
    ...(lvl.length ? { levels: lvl.join(",") } : {}),
  });
  const myJobs = useApi<any[]>(isMember(user) ? "/jobs/company" : null, { limit: 100 });
  const applicants = useApi<{ application: { status: string }; candidate: { id: string } }[]>(
    isMember(user) ? "/applications/company" : null,
    { limit: 100 },
  );
  const eligible = new Set(
    applicants.data
      ?.filter((a) => ["SHORTLISTED", "ACCEPTED"].includes(a.application.status))
      .map((a) => a.candidate.id),
  );
  const tal = q1.data.filter((e) => e.user_id !== user?.id);
  const invite = async (jobId: string) => {
    try {
      await api.post(`/applications/jobs/${jobId}/invite/${inviting.id}`);
      setNotice(`${displayName(inviting)} was invited`);
    } catch (e) {
      setNotice(extractErrorMessage(e, "Couldn't send that invitation."));
    }
    setInviting(null);
  };
  return (
    <div className="rap-talent-page">
      <div>
        <PageHeader
          art="people"
        title="Find freelancers"
          sub="Search professionals and freelancers by skill, rate and experience, then invite them to a job."
        />
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setTerm(q.trim());
          }}
          className="mt-4 flex gap-2"
        >
          <div className="flex h-11 min-w-0 flex-1 items-center gap-2 rounded-full border border-slate-300 px-4">
            <Ic n="search" c="text-slate-500" />
            <input
              aria-label="Search talent"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Skill, role or name"
              className="min-w-0 flex-1 outline-none"
            />
          </div>
          <button className="rap-pill-btn primary">Search</button>
        </form>
        <div className="mt-4 grid items-start gap-4 grid-cols-1 lg:grid-cols-[220px_minmax(0,1fr)]">
          <aside className="space-y-5 text-sm">
            <div>
              <p className="mb-2 font-semibold">Hourly rate</p>
              {["Any", "$30 - $60", "$60 - $100", "$100+"].map((x) => (
                <label key={x} className="flex items-center gap-2 py-1">
                  <input type="radio" name="rate" checked={rate === x} onChange={() => setRate(x)} />
                  {x}
                </label>
              ))}
            </div>
            <div>
              <p className="mb-2 font-semibold">Experience level</p>
              {["Entry", "Intermediate", "Expert"].map((x) => (
                <label key={x} className="flex items-center gap-2 py-1">
                  <input
                    type="checkbox"
                    checked={lvl.includes(x)}
                    onChange={(e) => setLvl(e.target.checked ? [...lvl, x] : lvl.filter((y) => y !== x))}
                  />
                  {x}
                </label>
              ))}
            </div>
          </aside>
          <div>
            <p className="mb-3 text-sm text-slate-500">{q1.loading ? "Loading…" : `${tal.length} freelancers shown`}</p>
            {tal.map((p: any) => (
              <div key={p.id} className="rap-talent-result flex gap-4 border-t border-slate-200 p-5 hover:bg-slate-50">
                <Av name={displayName(p)} s={72} src={safeHref(p.avatar_url) ?? safeHref(p.profile_image_url)} />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    {/* Navigation is a link: it opens in a new tab and says where it goes. */}
                    <a
                      href={`#engineer/${encodeURIComponent(p.id)}`}
                      className="inline-flex min-h-6 items-center text-lg font-semibold hover:underline"
                      style={{ color: LINK }}
                    >
                      {displayName(p)}
                    </a>
                    {p.is_verified && <Tag v="blue">Verified</Tag>}
                  </div>
                  <p className="font-semibold">{p.headline || p.primary_role}</p>
                  <p className="mt-1 text-sm text-slate-600">
                    {[
                      p.hourly_rate != null && "$" + p.hourly_rate + "/hr",
                      p.years_of_experience ? p.years_of_experience + " yrs experience" : "",
                      p.location,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                  {user && p.user_id && <FreelancerReviews userId={p.user_id} />}
                  {p.bio && <p className="mt-2 line-clamp-2 text-sm text-slate-600">{p.bio}</p>}
                  <div className="mt-2 flex flex-wrap gap-2">
                    {uniqueSkills(p.skills)
                      .slice(0, 8)
                      .map((s: string) => (
                        <span
                          key={s}
                          className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-700"
                        >
                          {s}
                        </span>
                      ))}
                  </div>
                </div>
                <div className="flex flex-col items-end gap-2">
                  {isMember(user) && eligible.has(p.user_id) && (
                    <Btn onClick={() => goRoute("contracts?hire=" + encodeURIComponent(p.user_id))}>Hire</Btn>
                  )}
                  {isMember(user) && (
                    <Btn v="primary" onClick={() => setInviting(p)}>
                      Invite to job
                    </Btn>
                  )}
                  <Btn
                    v="outline"
                    sm
                    onClick={() => {
                      if (!user) {
                        goRoute("login");
                        return;
                      }
                      sessionStorage.setItem("rap-contact-id", p.user_id);
                      goRoute("messenger");
                    }}
                  >
                    Message
                  </Btn>
                </div>
              </div>
            ))}
            <ProfilePages directory={q1} />
            {!q1.loading && !q1.error && !q1.more && !tal.length && (
              <p className="border-t border-slate-200 p-6 text-sm text-slate-500">
                No freelancers with a set rate match these filters.
              </p>
            )}
          </div>
        </div>
      </div>
      <Modal open={!!inviting} onClose={() => setInviting(null)} title={`Invite ${inviting?.full_name ?? ""} to apply`}>
        {myJobs.loading ? (
          "Loading jobs…"
        ) : myJobs.error ? (
          <ErrorState title="Couldn’t load jobs" onRetry={myJobs.reload} />
        ) : (myJobs.data ?? []).filter((j: any) => j.is_active && !j.expired_at).length ? (
          <div className="space-y-2">
            {(myJobs.data ?? [])
              .filter((j: any) => j.is_active && !j.expired_at)
              .map((j: any) => (
                <button
                  key={j.id}
                  onClick={() => invite(j.id)}
                  className="flex w-full items-center justify-between rounded-lg border border-slate-200 p-3 text-left hover:bg-slate-50"
                >
                  <b>{j.title}</b>
                  <Ic n="send" s={16} />
                </button>
              ))}
          </div>
        ) : (
          <Btn onClick={() => goRoute("postjob")}>Post a job to invite freelancers</Btn>
        )}
      </Modal>
      <Notice text={notice} onDismiss={() => setNotice("")} />
    </div>
  );
}

const money = (n: number, cur = "USD") => {
  try {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: cur,
      maximumFractionDigits: n % 1 ? 2 : 0,
    }).format(n);
  } catch {
    return `${cur} ${n}`;
  }
};
const CTABS: Record<string, string[]> = {
  All: [],
  Active: ["ACTIVE"],
  "Pending signature": ["DRAFT", "OFFERED", "SIGNED"],
  Ended: ["COMPLETED", "TERMINATED"],
};
const MS_LABEL: Record<string, string> = {
  PENDING: "Not started",
  IN_PROGRESS: "In progress",
  DELIVERED: "In review",
  APPROVED: "Approved",
  PAID: "Marked paid",
};
function WorkEmpty({
  icon,
  title,
  children,
  action,
  onAction,
}: {
  icon: string;
  title: string;
  children: React.ReactNode;
  action: string;
  onAction: () => void;
}) {
  return (
    <div className="v2-empty">
      <Ic n={icon} s={28} c="mx-auto" />
      <h3>{title}</h3>
      <p>{children}</p>
      <Btn c="mt-4" onClick={onAction}>
        {action}
      </Btn>
    </div>
  );
}

const RATE_LABEL: Record<string, string> = { FIXED: "Fixed price", HOURLY: "Hourly", MONTHLY: "Monthly" };
const statusWord = (s: string) => s.charAt(0) + s.slice(1).toLowerCase().replace(/_/g, " ");

export function Contracts() {
  // Live: /contracts/me with milestone workflow (worker delivers, client approves); companies send offers.
  // No payment is attached to a milestone: PAID is only ever set from a settled payment server-side.
  const { user } = useAuth();
  const q = useApi<any[]>(user ? "/contracts/me" : null);
  const accepted = useApi<any[]>(isMember(user) ? "/applications/company" : null, { limit: 100 });
  const [picked, setTab] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [dt, setDt] = useState("Milestones");
  const [hire] = useState(() =>
    typeof window !== "undefined" && isMember(user)
      ? new URLSearchParams(window.location.hash.split("?")[1]).get("hire")
      : "",
  );
  const [offer, setOffer] = useState(!!hire);
  const [f, setF] = useState<any>({ worker: hire || "", title: "", scope: "", rate_type: "FIXED", amount: "", ms: "" });
  const [notice, setNotice] = useState("");
  const fb = useFeedbackTargets(user?.id);
  const [reviewing, setReviewing] = useState<FeedbackTarget | null>(null);
  const all = q.data ?? [];
  // Open on Active work; with none, on offers waiting for a signature, so the next step is in front.
  const tab =
    picked ??
    (["Active", "Pending signature"].find((t) => all.some((c: any) => CTABS[t].includes(c.status))) || "Active");
  const rows = tab === "All" ? all : all.filter((c: any) => CTABS[tab].includes(c.status));
  const cur = all.find((c: any) => c.id === openId) || rows[0];
  const isClient = cur && cur.client_id === user?.id;
  const total = (c: any) =>
    c.milestones?.length ? c.milestones.reduce((a: number, m: any) => a + m.amount, 0) : c.rate_amount;
  const progress = (c: any) =>
    c.milestones?.length
      ? Math.round(
          (c.milestones.filter((m: any) => ["APPROVED", "PAID"].includes(m.status)).length / c.milestones.length) * 100,
        )
      : c.status === "COMPLETED"
        ? 100
        : 0;
  const act = async (fn: () => Promise<unknown>, ok: string) => {
    try {
      await fn();
      q.reload();
      setNotice(ok);
    } catch (e) {
      setNotice(extractErrorMessage(e, "That didn't work. Please try again."));
    }
  };
  const setMs = (m: any, status: string, ok: string) =>
    act(() => api.patch(`/contracts/${cur.id}/milestones/${m.id}/status`, { status }), ok);
  const candidates = Array.from(
    new Map(
      (accepted.data ?? [])
        .filter((a: any) => ["ACCEPTED", "SHORTLISTED"].includes(a.application.status))
        .map((a: any) => [a.candidate.id, a.candidate]),
    ).values(),
  );
  const sendOffer = () =>
    act(async () => {
      const milestones = f.ms
        .split("\n")
        .map((l: string) => l.trim())
        .filter(Boolean)
        .map((l: string) => {
          const [t, a] = l.split("|").map((x) => x.trim());
          return { title: t, amount: Number(a) || 0 };
        })
        .filter((m: any) => m.title && m.amount > 0);
      await api.post("/contracts", {
        worker_id: f.worker,
        title: f.title.trim(),
        scope_description: f.scope.trim(),
        rate_type: f.rate_type,
        rate_amount: Number(f.amount),
        milestones,
      });
      setOffer(false);
      setTab("Pending signature");
    }, "Offer sent — it will appear in the professional’s contracts to sign.");
  return (
    <div className="rap-work-page">
      <div className="rap-work-stack">
        <PageHeader
          art="work"
        title="Your contracts"
          sub="Track agreements, milestones and the work you deliver together."
          actions={
            isMember(user) && (
              <Btn v="primary" icon="plus" onClick={() => setOffer(true)}>
                Send offer
              </Btn>
            )
          }
        />
        <Card p={false} c="rounded-lg">
          <Tabs
            items={Object.keys(CTABS)}
            v={tab}
            set={(t: string) => {
              setTab(t);
              setOpenId(null);
            }}
            c="px-3"
          />
          {q.loading && <LoadingState label="Loading contracts…" />}
          {!!q.error && !q.loading && <ErrorState title="We couldn't load your contracts." onRetry={q.reload} />}
          {rows.map((c: any) => {
            const other = c.client_id === user?.id ? c.worker : c.client;
            return (
              <div
                key={c.id}
                role="button"
                tabIndex={0}
                aria-current={cur?.id === c.id ? "true" : undefined}
                aria-label={`Open contract: ${c.title}`}
                onClick={() => setOpenId(c.id)}
                onKeyDown={(e) => {
                  if (e.target !== e.currentTarget) return;
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    setOpenId(c.id);
                  }
                }}
                className={cx(
                  "rap-ws-row flex cursor-pointer flex-wrap items-center gap-4 border-b border-slate-100 p-4 hover:bg-slate-50 sm:flex-nowrap",
                  cur?.id === c.id && "bg-slate-50",
                )}
              >
                <Lg name={other ? displayName(other) : c.title} s={44} r={8} />
                <div className="min-w-0 flex-1 basis-3/5 sm:basis-0">
                  <p className="font-semibold sm:truncate" style={{ color: LINK }}>
                    {c.title}
                  </p>
                  <p className="text-sm text-slate-500">{other && displayName(other)}</p>
                  <small>
                    {RATE_LABEL[c.rate_type] ?? "Fixed price"}
                    <span className="md:hidden"> · {progress(c)}% complete</span>
                  </small>
                  {c.status === "ACTIVE" &&
                    c.milestones?.find((m: { status: string }) => !["APPROVED", "PAID"].includes(m.status))?.title && (
                      <p>
                        Next ·{" "}
                        {c.milestones.find((m: { status: string }) => !["APPROVED", "PAID"].includes(m.status)).title}
                      </p>
                    )}
                </div>
                <Tag t={c.status === "ACTIVE" ? "blue" : c.status === "COMPLETED" ? "green" : "gray"}>
                  {statusWord(c.status)}
                </Tag>
                <div className="hidden w-48 md:block">
                  <Bar v={progress(c)} c="bg-brand" />
                  <p className="mt-1 text-xs text-slate-500">{progress(c)}% complete</p>
                </div>
                <p className="w-24 text-right font-semibold">{money(total(c), c.currency)}</p>
                {fb.targets.some((t) => t.key === c.id) && (
                  <span onClick={(e) => e.stopPropagation()}>
                    <Btn
                      v="outline"
                      sm
                      icon="star"
                      onClick={() => setReviewing(fb.targets.find((t) => t.key === c.id) ?? null)}
                    >
                      Leave feedback
                    </Btn>
                  </span>
                )}
              </div>
            );
          })}
          {!q.loading && !q.error && !rows.length && (
            <WorkEmpty
              icon="file"
              title={tab === "All" ? "No contracts yet" : `No ${tab.toLowerCase()} contracts yet`}
              action={isMember(user) && tab !== "Ended" ? "Send offer" : "Find projects"}
              onAction={() => (isMember(user) && tab !== "Ended" ? setOffer(true) : goRoute("work"))}
            >
              1. Agree on the scope, rate and milestones.
              <br />
              2. Review and sign the offer.
              <br />
              3. Submit the work for approval and arrange payment directly.
              <br />
              <a className="rap-link-btn" href="#work">
                Find work
              </a>
            </WorkEmpty>
          )}
        </Card>
        {cur && rows.includes(cur) && (
          <Card c="rap-contract-detail mt-5 overflow-hidden rounded-lg" p={false}>
            <div className="flex flex-wrap items-start justify-between gap-4 p-6">
              <div>
                <Tag v="blue">
                  {statusWord(cur.status)} · {RATE_LABEL[cur.rate_type] ?? "Fixed price"}
                </Tag>
                <h2 className="mt-2 text-2xl font-semibold">{cur.title}</h2>
                <p className="text-sm text-slate-500">
                  {isClient ? `Professional: ${displayName(cur.worker)}` : `Client: ${displayName(cur.client)}`}
                  {cur.start_date
                    ? ` · Started ${new Date(cur.start_date).toLocaleDateString(undefined, { dateStyle: "medium" })}`
                    : ""}
                </p>
              </div>
              <div className="rap-contract-figs">
                {[
                  ["Budget", money(total(cur), cur.currency)],
                  [
                    "Approved",
                    money(
                      (cur.milestones || [])
                        .filter((m: any) => m.status === "APPROVED")
                        .reduce((a: number, m: any) => a + m.amount, 0),
                      cur.currency,
                    ),
                  ],
                  [
                    "Marked paid",
                    money(
                      (cur.milestones || [])
                        .filter((m: any) => m.status === "PAID")
                        .reduce((a: number, m: any) => a + m.amount, 0),
                      cur.currency,
                    ),
                  ],
                ].map((s) => (
                  <div key={s[0]} className="rap-contract-fig" data-k={s[0]}>
                    <p className="text-xs text-slate-500">{s[0]}</p>
                    <p className="text-xl font-semibold">{s[1]}</p>
                  </div>
                ))}
              </div>
            </div>
            <Tabs items={["Overview", "Milestones", "Time", "Messages/Files", "Details"]} v={dt} set={setDt} c="px-4" />
            <div className="p-6">
              {dt === "Overview" ? (
                <>
                  <h3>{progress(cur)}% complete</h3>
                  <Bar v={progress(cur)} />
                  <p>{cur.scope_description}</p>
                  <Btn onClick={() => setDt("Milestones")}>View milestones and signing</Btn>
                </>
              ) : dt === "Time" ? (
                <>
                  <p>Review your hours and add time in your work diary.</p>
                  <Btn onClick={() => goRoute("worklog")}>Work diary</Btn>
                </>
              ) : dt === "Messages/Files" ? (
                <div className="flex flex-wrap gap-2">
                  <Btn
                    onClick={() => {
                      sessionStorage.setItem("rap-contact-id", isClient ? cur.worker_id : cur.client_id);
                      goRoute("messenger");
                    }}
                  >
                    Open chats
                  </Btn>
                  <Btn v="gray" onClick={() => goRoute("files")}>
                    Open Files
                  </Btn>
                </div>
              ) : dt === "Details" ? (
                <>
                  <p className="whitespace-pre-line text-slate-700">{cur.scope_description}</p>
                  {cur.terms && (
                    <>
                      <h3 className="mt-4">Terms</h3>
                      <p className="mt-1 whitespace-pre-line text-slate-700">{cur.terms}</p>
                    </>
                  )}
                </>
              ) : (
                <>
                  {["DRAFT", "OFFERED", "SIGNED"].includes(cur.status) && (
                    <div className="mb-4 flex items-center justify-between rounded-lg bg-amber-50 p-4 text-sm">
                      <span>
                        {(isClient ? cur.client_signed_at : cur.worker_signed_at)
                          ? "You’ve signed — waiting for the other party."
                          : "This contract needs your signature before work starts."}
                      </span>
                      {!(isClient ? cur.client_signed_at : cur.worker_signed_at) && (
                        <Btn
                          sm
                          onClick={() => {
                            goRoute(`contractsign/${encodeURIComponent(String(cur.id))}`);
                          }}
                        >
                          Review and sign
                        </Btn>
                      )}
                    </div>
                  )}
                  <ol className="rap-stepper" aria-label="Milestones">
                    {(cur.milestones || []).map((m: any, i: number) => {
                      const label = MS_LABEL[m.status] || m.status;
                      const pct =
                        { PENDING: 0, IN_PROGRESS: 40, DELIVERED: 70, APPROVED: 90, PAID: 100 }[m.status as string] ??
                        0;
                      const live = cur.status === "ACTIVE";
                      return (
                        <li
                          key={m.id}
                          className={cx(
                            "rap-step mb-3 flex flex-wrap items-center gap-4 rounded-lg border border-slate-200 p-4",
                            `is-${String(m.status).toLowerCase()}`,
                          )}
                        >
                          <span
                            className={cx(
                              "flex h-9 w-9 items-center justify-center rounded-full text-sm font-bold",
                              m.status === "PAID"
                                ? "bg-emerald-100 text-emerald-700"
                                : m.status === "DELIVERED"
                                  ? "bg-amber-100 text-amber-800"
                                  : "bg-slate-100 text-slate-500",
                            )}
                          >
                            {m.status === "PAID" ? <Ic n="check" s={16} /> : i + 1}
                          </span>
                          <div className="min-w-[200px] flex-1">
                            <p className="font-semibold">{m.title}</p>
                            <div className="mt-1 max-w-xs">
                              <Bar v={pct} c={m.status === "PAID" ? "bg-emerald-500" : "bg-amber-500"} />
                            </div>
                            {m.due_date && (
                              <p className="mt-1 text-xs text-slate-500">
                                Due {new Date(m.due_date).toLocaleDateString()}
                              </p>
                            )}
                          </div>
                          <Tag t={m.status === "PAID" ? "primary" : m.status === "DELIVERED" ? "amber" : "gray"}>
                            {label}
                          </Tag>
                          <p className="w-20 text-right font-semibold">{money(m.amount, cur.currency)}</p>
                          {live && !isClient && m.status === "PENDING" && (
                            <Btn v="outline" sm onClick={() => setMs(m, "IN_PROGRESS", "Milestone started")}>
                              Start
                            </Btn>
                          )}
                          {live && !isClient && m.status === "IN_PROGRESS" && (
                            <Btn v="primary" sm onClick={() => setMs(m, "DELIVERED", "Delivered for review")}>
                              Submit for review
                            </Btn>
                          )}
                          {live && isClient && m.status === "DELIVERED" && (
                            <>
                              <Btn v="line" sm onClick={() => setMs(m, "IN_PROGRESS", "Changes requested")}>
                                Request changes
                              </Btn>
                              <Btn v="primary" sm onClick={() => setMs(m, "APPROVED", "Milestone approved")}>
                                Approve
                              </Btn>
                            </>
                          )}
                        </li>
                      );
                    })}
                  </ol>
                  {!(cur.milestones || []).length && (
                    <p className="text-sm text-slate-500">This contract has no milestones.</p>
                  )}
                  {cur.status === "ACTIVE" && (
                    <div className="mt-4 flex flex-wrap items-center gap-3 rounded-lg bg-slate-50 p-4 text-sm">
                      <Ic n="shieldcheck" c="text-link" s={22} />
                      <span className="flex-1">
                        The professional delivers each milestone and the client approves it. Payments are not processed
                        through Remote AI Platform yet, so approving a milestone does not move any money.
                      </span>
                      <button
                        className="font-semibold text-red-700"
                        onClick={() => {
                          if (window.confirm("End this contract? This can't be undone."))
                            act(() => api.post(`/contracts/${cur.id}/terminate`), "Contract ended");
                        }}
                      >
                        End contract
                      </button>
                    </div>
                  )}
                </>
              )}
            </div>
          </Card>
        )}
      </div>
      <Modal open={offer} onClose={() => setOffer(false)} title="Send a contract offer" w="max-w-xl">
        <div className="space-y-3">
          <Field label="Professional">
            <select
              className={inputCls}
              value={candidates.some((c) => c.id === f.worker) ? f.worker : ""}
              onChange={(e) => setF({ ...f, worker: e.target.value })}
            >
              <option value="">Choose a shortlisted or accepted candidate</option>
              {candidates.map((c: any) => (
                <option key={c.id} value={c.id}>
                  {displayName(c)}
                  {c.headline ? ` — ${c.headline}` : ""}
                </option>
              ))}
            </select>
          </Field>
          {accepted.loading ? (
            "Loading candidates…"
          ) : accepted.error ? (
            <ErrorState title="Couldn’t load candidates" onRetry={accepted.reload} />
          ) : (
            !candidates.length && (
              <p className="text-xs text-slate-500">Shortlist or accept a candidate in Applicants first.</p>
            )
          )}
          <Field label="Contract title">
            <input className={inputCls} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} />
          </Field>
          <Field label="Scope of work">
            <textarea
              rows={3}
              className={cx(inputCls, "h-auto py-2")}
              value={f.scope}
              onChange={(e) => setF({ ...f, scope: e.target.value })}
            />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Rate type">
              <select
                className={inputCls}
                value={f.rate_type}
                onChange={(e) => setF({ ...f, rate_type: e.target.value })}
              >
                <option value="FIXED">Fixed price</option>
                <option value="HOURLY">Hourly</option>
                <option value="MONTHLY">Monthly</option>
              </select>
            </Field>
            <Field label="Rate (USD)">
              <input
                type="number"
                min={1}
                className={inputCls}
                value={f.amount}
                onChange={(e) => setF({ ...f, amount: e.target.value })}
              />
            </Field>
          </div>
          <Field label="Milestones (one per line: title | amount)">
            <textarea
              rows={3}
              className={cx(inputCls, "h-auto py-2 font-mono text-xs")}
              placeholder={"Discovery | 2000\nDelivery | 5000"}
              value={f.ms}
              onChange={(e) => setF({ ...f, ms: e.target.value })}
            />
          </Field>
          <Btn
            full
            onClick={() => {
              if (
                !candidates.some((c) => c.id === f.worker) ||
                !f.title.trim() ||
                !f.scope.trim() ||
                !(Number(f.amount) > 0)
              ) {
                setNotice("Choose a professional and add a title, scope and rate.");
                return;
              }
              sendOffer();
            }}
          >
            Send offer
          </Btn>
        </div>
      </Modal>
      <Notice text={notice} onDismiss={() => setNotice("")} />
      <FeedbackModal
        target={reviewing}
        onClose={() => setReviewing(null)}
        onSent={(m) => {
          if (reviewing) fb.markSent(reviewing.key);
          setReviewing(null);
          setNotice(m);
        }}
      />
    </div>
  );
}

function PaymentsView({ company }: { company: boolean }) {
  // Live: /payments/wallet + /payments/transactions. Withdrawals are not available yet (no payout rail), so none are offered.
  const { user } = useAuth();
  const w = useApi<any>(user ? "/payments/wallet" : null);
  const tq = useApi<any[]>(user ? "/payments/transactions" : null);
  const [release, setRelease] = useState<string>("");
  const [notice, setNotice] = useState("");
  const tx = tq.data ?? [];
  // Amounts in different currencies are never added together (PAY-02).
  const balances: { currency: string; [k: string]: number | string }[] = w.data?.by_currency ?? [];
  const mixed = balances.length > 1;
  const cur = w.data?.currency || balances[0]?.currency || "USD";
  // Money movement is gated server-side until the payout side exists; never offer or describe a release otherwise.
  const live = w.data?.payments_enabled === true;
  const byMonth = Array.from({ length: 9 }, (_, i) => {
    const d = new Date();
    d.setMonth(d.getMonth() - 8 + i);
    return d;
  });
  const monthly = byMonth.map((d) =>
    tx
      .filter(
        (t: any) =>
          t.status === "RELEASED" &&
          (t.currency || "USD") === cur &&
          (company ? t.payer_id : t.payee_id) === user?.id &&
          new Date(t.released_at || t.created_at).getMonth() === d.getMonth() &&
          new Date(t.released_at || t.created_at).getFullYear() === d.getFullYear(),
      )
      .reduce((a: number, t: any) => a + t.amount, 0),
  );
  const act = async (path: string, ok: string) => {
    try {
      await api.post(path);
      tq.reload();
      w.reload();
      setNotice(ok);
    } catch (e) {
      setNotice(extractErrorMessage(e, "That didn't work. Please try again."));
    }
    setRelease("");
  };
  const stats = company
    ? [
        ["Recorded, not yet released", "escrow_held", "lock"],
        ["Released to professionals", "total_released", "check"],
        ["Total spent", "total_spent", "wallet"],
        ["Transactions", null, "history"],
      ]
    : [
        ["Earned (released)", "total_earned", "wallet"],
        ["Recorded, not yet released", "escrow_held", "lock"],
        ["Released", "total_released", "check"],
        ["Transactions", null, "history"],
      ];
  return (
    <div className="rap-work-page">
      <div className="rap-work-stack">
        <PageHeader
          art="work"
        title={company ? "Payments to freelancers" : "Payment records"}
          sub={
            company
              ? "Payments you made directly to freelancers, recorded against your contracts. The platform does not hold or move the money."
              : "Payments clients made to you directly, recorded here with your delivery activity. The platform does not hold or move the money."
          }
        />
        {!!(w.error || tq.error) && !w.loading && !tq.loading && (
          <ErrorState
            title="We couldn't load your payment records."
            onRetry={() => {
              w.reload();
              tq.reload();
            }}
          />
        )}
        <div className="grid gap-3 grid-cols-2 md:grid-cols-4 md:gap-4">
          {stats.map((s: any) => (
            <Card key={s[0]} c="rap-kpi rounded-lg">
              <div className="flex items-center justify-between text-slate-500">
                <span className="text-sm">{s[0]}</span>
                <Ic n={s[2]} s={18} />
              </div>
              <p className="mt-2 text-2xl font-semibold" aria-busy={w.loading || tq.loading}>
                {w.loading || tq.loading
                  ? "–"
                  : s[1] == null
                    ? tx.length
                    : mixed
                      ? balances.map((b) => money(Number(b[s[1]]), b.currency)).join(" · ")
                      : money(Number(w.data?.[s[1]] ?? 0), cur)}
              </p>
            </Card>
          ))}
        </div>
        <div className="mt-4 grid gap-4 grid-cols-1 lg:grid-cols-[minmax(0,1fr)_340px]">
          <Card c="rounded-lg">
            <p className="font-semibold">
              {company ? "Released by month" : "Earnings by month"}
              {mixed ? ` (${cur} only)` : ""}
            </p>
            <div className="mt-4">
              {monthly.some((v) => Number(v) > 0) ? (
                <Bars d={monthly} c="var(--rap-chart-1)" h={180} />
              ) : (
                <div className="flex h-[180px] items-center justify-center rounded-lg bg-slate-50 text-sm text-slate-500">
                  Nothing recorded in the last nine months
                </div>
              )}
            </div>
            <div className="mt-2 flex justify-between text-xs text-slate-500">
              {byMonth.map((d) => (
                <span key={d.toISOString()}>{d.toLocaleString("en-US", { month: "short" })}</span>
              ))}
            </div>
          </Card>
          <Card c="rounded-lg">
            <p className="font-semibold">
              {live ? (company ? "Payment records" : "Payouts") : "Payments aren’t live yet"}
            </p>
            <p className="mt-3 text-sm text-slate-600">
              {!live
                ? "Payments are not processed through Remote AI Platform yet: no card is charged, no funds are held and nothing is paid out through the platform. The figures on this page are platform records, not a statement of money received."
                : company
                  ? "Funds are held on your payment method until you approve the delivered work. Releasing captures the held funds; it is not a payout to the professional’s bank account."
                  : "Withdrawals to a bank or PayPal account aren’t available yet, so no money is paid out to you through the platform."}
            </p>
          </Card>
        </div>
        <Card c="mt-4 rounded-lg" p={false}>
          <p className="p-4 font-semibold">Transaction history</p>
          <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Transactions">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-left text-xs uppercase text-slate-500">
                <tr>
                  {["Date", company ? "Professional" : "Client", "Reference", "Amount", "Status", ""].map((h) => (
                    <th key={h} className="px-4 py-2">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {tx.map((t: any) => {
                  const mine = t.payee_id === user?.id;
                  return (
                    <tr key={t.id} className="border-t border-slate-100">
                      <td className="px-4 py-3">{new Date(t.created_at).toLocaleDateString()}</td>
                      <td className="px-4 py-3">{(mine ? t.payer : t.payee)?.full_name || "—"}</td>
                      <td className="px-4 py-3 font-mono text-xs text-slate-500">
                        {t.provider_reference?.slice(0, 18) || t.id.slice(0, 8)}
                      </td>
                      <td className={cx("px-4 py-3 font-semibold", mine && "text-emerald-700")}>
                        {mine ? "+" : "-"}
                        {money(t.amount, t.currency)}
                      </td>
                      <td className="px-4 py-3">
                        <Tag t={t.status === "RELEASED" ? "primary" : "gray"}>
                          {t.status.charAt(0) + t.status.slice(1).toLowerCase()}
                        </Tag>
                      </td>
                      <td className="px-4 py-3 text-right">
                        {company && t.payer_id === user?.id && t.status === "ESCROWED" && (
                          <>
                            <Btn v="line" sm onClick={() => act(`/payments/${t.id}/refund`, "Refund recorded")}>
                              Refund
                            </Btn>{" "}
                            {live && (
                              <Btn sm onClick={() => setRelease(t.id)}>
                                Release
                              </Btn>
                            )}
                          </>
                        )}
                      </td>
                    </tr>
                  );
                })}
                {tq.loading && !tx.length && (
                  <tr>
                    <td colSpan={6} role="status" className="px-4 py-8 text-center text-slate-500">
                      Loading payment records…
                    </td>
                  </tr>
                )}
                {!tq.loading && !tq.error && !tx.length && (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                      <WorkEmpty
                        icon="wallet"
                        title="Your transaction history starts here"
                        action="View contracts"
                        onAction={() => goRoute("contracts")}
                      >
                        Transactions linked to your work will appear here. Review your contracts and milestones while
                        payments are unavailable.
                      </WorkEmpty>
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </Card>
      </div>
      <Modal open={!!release} onClose={() => setRelease("")} title="Capture held funds?">
        <p className="text-sm text-slate-500">
          This captures the funds held on your payment method. It does not pay the professional’s bank account: payouts
          aren’t available yet. This can’t be undone.
        </p>
        <div className="mt-5 flex justify-end gap-2">
          <Btn v="gray" onClick={() => setRelease("")}>
            Cancel
          </Btn>
          <Btn onClick={() => act(`/payments/${release}/release`, "Held funds captured")}>Capture funds</Btn>
        </div>
      </Modal>
      <Notice text={notice} onDismiss={() => setNotice("")} />
    </div>
  );
}
export function Earnings() {
  return <PaymentsView company={false} />;
}
export function CoPayments() {
  return <PaymentsView company />;
}

const TASK_HEADS: Record<string, { title: string; sub: string; what: string }> = {
  offers: {
    title: "Proposals and offers",
    sub: "Respond to task offers, track the ones you've sent and manage your assigned work.",
    what: "your offers",
  },
  sent: {
    title: "Proposals and offers",
    sub: "Respond to task offers, track the ones you've sent and manage your assigned work.",
    what: "offers you've sent",
  },
  tasks: {
    title: "Proposals and offers",
    sub: "Respond to task offers, track the ones you've sent and manage your assigned work.",
    what: "your tasks",
  },
  submissions: {
    title: "Submitted work",
    sub: "Work you've submitted for review, with reviewer feedback and requested changes.",
    what: "your deliverables",
  },
  reviews: {
    title: "Reviews",
    sub: "Your rating, completion rate and feedback from completed projects.",
    what: "your reviews",
  },
};

export function TaskMarketplace({ initial }: { initial?: string } = {}) {
  // Live: engineers — /projects/my-offers, /my-tasks (+ submit work), submissions with AI review, /reputation;
  // companies — offers they sent (/projects/task-offers) with cancel.
  const { user } = useAuth();
  // One account does both sides: offers received, work submitted and offers sent.
  const offersQ = useApi<any[]>(user ? "/projects/my-offers" : null);
  const tasksQ = useApi<any[]>(user ? "/projects/my-tasks" : null);
  const repQ = useApi<any>(user ? `/projects/reputation/${user.id}` : null);
  const sentQ = useApi<any[]>(user ? "/projects/task-offers" : null);
  const [tab, setTab] = useState(initial || "offers");
  const fb = useFeedbackTargets(user?.id);
  const [reviewing, setReviewing] = useState<FeedbackTarget | null>(null);
  const [submit, setSubmit] = useState<any>(null);
  const [summary, setSummary] = useState("");
  const [links, setLinks] = useState("");
  const [notice, setNotice] = useState("");
  const act = async (fn: () => Promise<unknown>, ok: string) => {
    try {
      await fn();
      offersQ.reload();
      tasksQ.reload();
      sentQ.reload();
      setNotice(ok);
    } catch (e) {
      setNotice(extractErrorMessage(e, "That didn't work. Please try again."));
    }
  };
  const pending = (offersQ.data ?? []).filter((o: any) => o.offer.status === "OFFERED");
  const tasks = tasksQ.data ?? [];
  const subs = tasks.filter((t: any) => t.latest_submission);
  const subLabel: Record<string, string> = {
    SUBMITTED: "In review",
    CHANGES_REQUESTED: "Changes requested",
    APPROVED: "Approved",
  };
  const TABS: [string, string][] = [
    ["offers", `Offers received${pending.length ? ` (${pending.length})` : ""}`],
    ...buckets.map((name): [string, string] => [name, name]),
    ["sent", "Offers sent"],
    ["tasks", "My tasks"],
    ["submissions", "Submitted work"],
    ["reviews", "Reviews"],
  ];
  // Each nav entry (#taskmarket, #submissions, #reviews) gets its own heading (ISS-05).
  const head = TASK_HEADS[tab] ?? TASK_HEADS.offers;
  const failed =
    tab === "reviews" ? repQ.error : tab === "sent" ? sentQ.error : tab === "offers" ? offersQ.error : tasksQ.error;
  const loadingTab =
    tab === "reviews"
      ? repQ.loading
      : tab === "sent"
        ? sentQ.loading
        : tab === "offers"
          ? offersQ.loading
          : tasksQ.loading;
  const retry = () =>
    (tab === "reviews" ? repQ : tab === "sent" ? sentQ : tab === "offers" ? offersQ : tasksQ).reload();
  return (
    <div className="rap-work-page">
      <div className="rap-work-stack">
        <PageHeader art="work" title={head.title} sub={head.sub} />
        <SectionTabs label="Engagements" items={TABS} v={tab} set={setTab} c="mb-4" />
        {buckets.includes(tab) && <ProposalList key={tab} tab={tab} />}
        {!buckets.includes(tab) && !!failed && !loadingTab && (
          <ErrorState title={`We couldn't load ${head.what}.`} onRetry={retry} />
        )}
        {!buckets.includes(tab) && loadingTab && <LoadingState label={`Loading ${head.what}…`} />}

        {tab === "offers" && (
          <div className="space-y-3">
            {pending.map((o: any) => (
              <Card key={o.offer.id} c="rounded-lg">
                <div className="flex flex-wrap items-center gap-4">
                  <div className="flex-1">
                    <p className="font-semibold">{o.task.title}</p>
                    <p className="text-sm text-slate-500">
                      {o.project_title}
                      {o.task.deadline ? ` - due ${new Date(o.task.deadline).toLocaleDateString()}` : ""}
                      {o.task.estimated_hours ? ` - ~${o.task.estimated_hours}h` : ""}
                    </p>
                    {o.offer.matched_skills?.length > 0 && (
                      <p className="mt-1 text-xs text-slate-500">Matched skills: {o.offer.matched_skills.join(", ")}</p>
                    )}
                  </div>
                  <Tag t="blue">{Math.round(o.offer.match_score)}% match</Tag>
                  <Btn
                    v="gray"
                    sm
                    aria-label={`Decline offer: ${o.task.title}`}
                    onClick={() =>
                      act(
                        () => api.patch(`/projects/task-offers/${o.offer.id}`, { status: "DECLINED" }),
                        "Offer declined",
                      )
                    }
                  >
                    Decline
                  </Btn>
                  <Btn
                    v="primary"
                    sm
                    aria-label={`Accept offer: ${o.task.title}`}
                    onClick={() =>
                      act(
                        () => api.patch(`/projects/task-offers/${o.offer.id}`, { status: "ACCEPTED" }),
                        "Offer accepted — the task is now in My tasks",
                      )
                    }
                  >
                    Accept
                  </Btn>
                </div>
              </Card>
            ))}
            {!offersQ.loading && !offersQ.error && !pending.length && (
              <Card c="rounded-lg">
                <WorkEmpty
                  icon="file"
                  title="Ready for your next opportunity"
                  action="Find projects"
                  onAction={() => goRoute("work")}
                >
                  No open task offers right now. Keep your skills and availability up to date so teams can understand
                  the work you do.
                </WorkEmpty>
              </Card>
            )}
          </div>
        )}

        {tab === "tasks" && (
          <Card c="rounded-lg" p={false}>
            <TableScroll label="My tasks">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 text-left text-xs uppercase text-slate-500">
                  <tr>
                    {["Task", "Project", "Status", ""].map((h) => (
                      <th key={h} className="px-4 py-2">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {tasks.map((t: any) => (
                    <tr key={t.task.id} className="border-t border-slate-100">
                      <td className="px-4 py-3 font-semibold">{t.task.title}</td>
                      <td className="px-4 py-3">{t.project_title}</td>
                      <td className="px-4 py-3">
                        <Tag t={t.task.status === "COMPLETED" ? "green" : "amber"}>
                          {t.task.status.replace(/_/g, " ").toLowerCase()}
                        </Tag>
                      </td>
                      <td className="px-4 py-3 text-right">
                        {t.task.status !== "COMPLETED" && t.latest_submission?.status !== "SUBMITTED" && (
                          <Btn
                            v="primary"
                            sm
                            aria-label={`Submit work for ${t.task.title}`}
                            onClick={() => {
                              setSubmit(t);
                              setSummary("");
                              setLinks("");
                            }}
                          >
                            Submit work
                          </Btn>
                        )}
                      </td>
                    </tr>
                  ))}
                  {!tasksQ.loading && !tasksQ.error && !tasks.length && (
                    <tr>
                      <td colSpan={4} className="px-4 py-8 text-center text-slate-500">
                        <WorkEmpty
                          icon="check"
                          title="Keep your delivery on track"
                          action="View offers"
                          onAction={() => setTab("offers")}
                        >
                          Accept a task offer to see your assigned work, status and submission actions here.
                        </WorkEmpty>
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </TableScroll>
          </Card>
        )}

        {tab === "submissions" && (
          <div className="space-y-3">
            {subs.map((t: any) => {
              const s = t.latest_submission;
              const label = subLabel[s.status] || s.status;
              return (
                <Card key={s.id} c="rounded-lg">
                  <div className="flex items-start gap-4">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-brand-soft text-link">
                      <Ic n="code" s={20} />
                    </div>
                    <div className="flex-1">
                      <p className="font-semibold">
                        {t.task.title} <span className="text-xs font-normal text-slate-500">v{s.version}</span>
                      </p>
                      <p className="mt-1 text-sm text-slate-500">{s.review_note || s.ai_feedback || s.summary}</p>
                    </div>
                    <div className="text-right">
                      <Tag t={s.status === "APPROVED" ? "green" : s.status === "CHANGES_REQUESTED" ? "red" : "amber"}>
                        {label}
                      </Tag>
                      {s.quality_score != null && (
                        <p className="mt-1 text-xs text-slate-500">
                          AI quality score: <b className="text-slate-800">{Math.round(s.quality_score)}/100</b>
                        </p>
                      )}
                    </div>
                  </div>
                </Card>
              );
            })}
            {!tasksQ.loading && !tasksQ.error && !subs.length && (
              <Card c="rounded-lg">
                <WorkEmpty
                  icon="file"
                  title="Share work for review"
                  action="View my tasks"
                  onAction={() => setTab("tasks")}
                >
                  Submit your assigned work with a summary and supporting links. Review feedback and requested changes
                  will appear here.
                </WorkEmpty>
              </Card>
            )}
          </div>
        )}

        {tab === "reviews" && (
          <>
            {fb.targets.length > 0 && (
              <Card c="mb-4 rounded-lg">
                <p className="font-semibold">Waiting for your feedback</p>
                <p className="text-sm text-slate-500">Rate the people you worked with on completed projects.</p>
                {fb.targets.map((t) => (
                  <div
                    key={t.key}
                    className="flex min-h-12 items-center gap-3 border-t border-slate-100 py-2 first:mt-3"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-semibold">{t.title}</p>
                      <p className="text-sm text-slate-500">{t.name}</p>
                    </div>
                    <Btn v="outline" sm icon="star" onClick={() => setReviewing(t)}>
                      Leave feedback
                    </Btn>
                  </div>
                ))}
              </Card>
            )}
            <div className="mb-4 grid gap-3 grid-cols-2 md:grid-cols-3 md:gap-4">
              {[
                [
                  "Average rating",
                  repQ.data?.average_rating != null ? repQ.data.average_rating.toFixed(1) : "—",
                  "star",
                ],
                [
                  "Completion rate",
                  repQ.data?.completion_rate != null ? `${repQ.data.completion_rate}%` : "—",
                  "check",
                ],
                ["Contract-linked reviews", String(repQ.data?.rating_count ?? 0), "users"],
              ].map((k) => (
                <Card key={k[0]} c="rap-kpi rounded-lg">
                  <div className="flex items-center justify-between text-slate-500">
                    <span className="text-sm">{k[0]}</span>
                    <Ic n={k[2]} s={18} />
                  </div>
                  <p className="mt-2 text-2xl font-semibold">{k[1]}</p>
                </Card>
              ))}
            </div>
            <div className="space-y-3">
              {(repQ.data?.reviews ?? []).map((r: any) => (
                <Card key={r.id} c="rounded-lg">
                  <div className="mb-1 flex items-center justify-between">
                    <p className="font-semibold">Project review</p>
                    <span className="text-amber-500">
                      {"★".repeat(r.rating)}
                      {"☆".repeat(5 - r.rating)}
                    </span>
                  </div>
                  <p className="text-sm text-slate-600">{r.comment}</p>
                  <ReviewTrustNote review={r} />
                  <p className="mt-1 text-xs text-slate-400">{new Date(r.created_at).toLocaleDateString()}</p>
                </Card>
              ))}
              {!repQ.loading && !repQ.error && !(repQ.data?.reviews ?? []).length && (
                <Card c="rounded-lg">
                  <WorkEmpty
                    icon="star"
                    title="Build your professional reputation"
                    action="View my tasks"
                    onAction={() => setTab("tasks")}
                  >
                    Reviews from completed projects will appear here. Deliver work, respond to feedback and complete
                    your project milestones to build a record of collaboration.
                  </WorkEmpty>
                </Card>
              )}
            </div>
          </>
        )}

        {tab === "sent" && (
          <Card c="rounded-lg" p={false}>
            <TableScroll label="Offers sent">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 text-left text-xs uppercase text-slate-500">
                  <tr>
                    {["Task", "Project", "Match", "Status", ""].map((h) => (
                      <th key={h} className="px-4 py-2">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {(sentQ.data ?? []).map((o: any) => (
                    <tr key={o.offer.id} className="border-t border-slate-100">
                      <td className="px-4 py-3 font-semibold">{o.task.title}</td>
                      <td className="px-4 py-3">{o.project_title}</td>
                      <td className="px-4 py-3">{Math.round(o.offer.match_score)}%</td>
                      <td className="px-4 py-3">
                        <Tag
                          t={o.offer.status === "ACCEPTED" ? "green" : o.offer.status === "DECLINED" ? "red" : "amber"}
                        >
                          {o.offer.status.toLowerCase()}
                        </Tag>
                      </td>
                      <td className="px-4 py-3 text-right">
                        {o.offer.status === "OFFERED" && (
                          <Btn
                            v="gray"
                            sm
                            aria-label={`Cancel offer: ${o.task.title}`}
                            onClick={() =>
                              act(() => api.patch(`/projects/task-offers/${o.offer.id}/cancel`), "Offer cancelled")
                            }
                          >
                            Cancel
                          </Btn>
                        )}
                      </td>
                    </tr>
                  ))}
                  {!sentQ.loading && !sentQ.error && !(sentQ.data ?? []).length && (
                    <tr>
                      <td colSpan={5} className="px-4 py-8 text-center text-slate-500">
                        <WorkEmpty
                          icon="users"
                          title="Bring the right professional into your project"
                          action="Open boards"
                          onAction={() => goRoute("projects")}
                        >
                          Offer tasks from a project board. Track responses and manage your sent offers here.
                        </WorkEmpty>
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </TableScroll>
          </Card>
        )}
      </div>
      <Modal open={!!submit} onClose={() => setSubmit(null)} title="Submit work for review">
        <p className="text-sm text-slate-600">{submit?.task.title}</p>
        <div className="mt-3 space-y-3">
          <Field label="Summary of what you delivered">
            <textarea
              rows={4}
              className={cx(inputCls, "h-auto py-2")}
              value={summary}
              onChange={(e) => setSummary(e.target.value)}
            />
          </Field>
          <Field label="Links (PRs, docs), one per line">
            <textarea
              rows={2}
              className={cx(inputCls, "h-auto py-2")}
              value={links}
              onChange={(e) => setLinks(e.target.value)}
            />
          </Field>
        </div>
        <div className="mt-4 flex justify-end gap-2">
          <Btn v="gray" onClick={() => setSubmit(null)}>
            Cancel
          </Btn>
          <Btn
            v="primary"
            onClick={() => {
              if (!summary.trim()) {
                setNotice("Describe what you delivered.");
                return;
              }
              const t = submit;
              setSubmit(null);
              act(
                () =>
                  api.post(`/projects/tasks/${t.task.id}/submissions`, {
                    summary: summary.trim(),
                    artifact_urls: links
                      .split("\n")
                      .map((l) => l.trim())
                      .filter(Boolean),
                  }),
                "Work submitted for review",
              );
            }}
          >
            Submit
          </Btn>
        </div>
      </Modal>
      <Notice text={notice} onDismiss={() => setNotice("")} />
      <FeedbackModal
        target={reviewing}
        onClose={() => setReviewing(null)}
        onSent={(m) => {
          if (reviewing) fb.markSent(reviewing.key);
          setReviewing(null);
          setNotice(m);
          repQ.reload();
        }}
      />
    </div>
  );
}

/** Upwork-style credits card: proposals left this month, from /billing/me. */
function ProposalCredits() {
  const me = useApi<MyBilling>("/billing/me");
  const p = me.data?.balances?.proposals;
  if (!p) return null;
  const used = Math.max(0, p.included_monthly - p.monthly_remaining);
  return (
    <Card c="rounded-lg">
      <p className="text-sm text-slate-500">Proposal credits</p>
      <p className="text-2xl font-bold tabular-nums">{p.available}</p>
      <p className="text-xs text-slate-500">
        {p.monthly_remaining} of {p.included_monthly} monthly left
        {p.pack_remaining ? ` · ${p.pack_remaining} from packs` : ""}
      </p>
      <div className="mt-2">
        <Bar v={p.included_monthly ? (used / p.included_monthly) * 100 : 0} c="bg-brand" />
      </div>
      <div className="mt-3 flex gap-3 text-sm font-semibold">
        <button className="text-link" onClick={() => goRoute("billing")}>
          View details
        </button>
        <UpgradeLink text="More proposals with Pro" plan="launch_pro_monthly" />
      </div>
    </Card>
  );
}

export const AI_TAB = "AI-matched for you";
const KEY = "rap-work-tab";

/** The tab to open #work on (a tab picked from #freelancework). */
export function initialWorkTab(fallback = "Best matches"): string {
  try {
    const t = sessionStorage.getItem(KEY);
    sessionStorage.removeItem(KEY);
    return t || fallback;
  } catch {
    return fallback;
  }
}

/**
 * One tab row for freelance work: the list views of #work plus the
 * AI-matched view (#freelancework), replacing the shell's separate toggle.
 */
export function WorkTabs({
  items,
  v,
  set,
}: {
  items: { key: string; label: string }[];
  v: string;
  set?: (k: string) => void;
}) {
  const pick = (k: string) => {
    if (k === AI_TAB) {
      if (v !== AI_TAB) goRoute("freelancework");
      return;
    }
    if (set) {
      set(k);
      return;
    }
    try {
      sessionStorage.setItem(KEY, k);
    } catch {}
    goRoute("work");
  };
  return (
    <div className="rap-work-tabs" role="tablist" aria-label="Projects">
      {items.map((t) => (
        <button key={t.key} role="tab" aria-selected={v === t.key} onClick={() => pick(t.key)}>
          {t.label}
        </button>
      ))}
    </div>
  );
}

type Who = { id: string; full_name?: string | null; email?: string | null };
type ContractLite = {
  id: string;
  title: string;
  project_id?: string | null;
  client_id: string;
  worker_id: string;
  client?: Who | null;
  worker?: Who | null;
};
export type FeedbackTarget = {
  key: string;
  projectId: string;
  revieweeId: string;
  name: string;
  title: string;
};

/**
 * Offer feedback only between actual participants of completed projects,
 * excluding reviews already stored by the backend. Contracts supply display context.
 */
export function useFeedbackTargets(userId: string | undefined) {
  const [snapshot, setSnapshot] = useState<{ userId: string; targets: FeedbackTarget[] } | null>(null);
  const [sent, setSent] = useState<string[]>([]);
  useEffect(() => {
    let active = true;
    if (!userId) return;
    const load = async () => {
      const [contractsResponse, projects] = await Promise.all([
        api.get<ContractLite[]>("/contracts/me"),
        (async () => {
          const rows: { id: string; status: string }[] = [];
          for (let skip = 0; ; skip += 100) {
            const page = await api.get<{ id: string; status: string }[]>("/projects", { params: { skip, limit: 100 } });
            rows.push(...page.data);
            if (page.data.length < 100) return rows;
          }
        })(),
      ]);
      const groups = await Promise.all(
        projects
          .filter((p) => p.status === "COMPLETED")
          .map(async (p) => {
            try {
              const [detail, reviews] = await Promise.all([
                api.get(`/projects/${p.id}`),
                api.get(`/projects/${p.id}/reviews`),
              ]);
              const { project, member_ids, people } = detail.data;
              if (project.status !== "COMPLETED") return [];
              const owner = (await api.get(`/companies/${project.company_id}`)).data;
              const participants = new Set<string>([...(member_ids ?? []), owner.user_id]);
              if (!participants.has(userId)) return [];
              return [...participants]
                .filter(
                  (id) =>
                    id !== userId &&
                    !reviews.data.some(
                      (r: { reviewer_id: string; reviewee_id: string }) =>
                        r.reviewer_id === userId && r.reviewee_id === id,
                    ),
                )
                .map((revieweeId): FeedbackTarget => {
                  const contract = contractsResponse.data.find(
                    (c) =>
                      c.project_id === p.id &&
                      ((c.client_id === userId && c.worker_id === revieweeId) ||
                        (c.worker_id === userId && c.client_id === revieweeId)),
                  );
                  const other = contract && (contract.client_id === userId ? contract.worker : contract.client);
                  return {
                    key: contract?.id ?? `${p.id}:${revieweeId}`,
                    projectId: p.id,
                    revieweeId,
                    name: other
                      ? displayName(other)
                      : revieweeId === owner.user_id
                        ? owner.name
                        : people?.[revieweeId]
                          ? displayName(people[revieweeId])
                          : "the professional",
                    title: project.title,
                  };
                });
            } catch {
              // Inaccessible projects and failed permission reads must never offer a review.
              return [];
            }
          }),
      );
      if (active) setSnapshot({ userId, targets: groups.flat() });
    };
    void load().catch(() => {
      if (active) setSnapshot({ userId, targets: [] });
    });
    return () => {
      active = false;
    };
  }, [userId]);
  const targets =
    snapshot && snapshot.userId === userId
      ? snapshot.targets.filter((t) => !sent.includes(`${userId}:${t.projectId}:${t.revieweeId}`))
      : [];
  return {
    targets,
    markSent: (key: string) => {
      const target = targets.find((t) => t.key === key);
      if (target) setSent((s) => [...s, `${userId}:${target.projectId}:${target.revieweeId}`]);
    },
  };
}

/** Upwork-style feedback: a 1–5 star rating and a written review. */
export function FeedbackModal({
  target,
  onClose,
  onSent,
}: {
  target: FeedbackTarget | null;
  onClose: () => void;
  onSent: (message: string) => void;
}) {
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const close = () => {
    setRating(0);
    setComment("");
    setErr("");
    onClose();
  };
  const send = async () => {
    if (!target || busy || rating < 1 || rating > 5 || !comment.trim()) return;
    setBusy(true);
    setErr("");
    try {
      await api.post(`/projects/${target.projectId}/reviews`, {
        reviewee_id: target.revieweeId,
        rating,
        comment: comment.trim(),
      });
      setRating(0);
      setComment("");
      onSent(`Feedback sent to ${target.name}`);
    } catch (e) {
      setErr(extractErrorMessage(e, "We couldn't send your feedback."));
    }
    setBusy(false);
  };
  return (
    <Modal
      open={!!target}
      onClose={() => {
        if (!busy) close();
      }}
      title="Leave feedback"
    >
      {target && (
        <>
          <p className="text-sm text-slate-500">
            {target.title} · Feedback for {target.name}
          </p>
          <p className="mt-4 font-semibold" id="feedback-rating">
            Rating
          </p>
          <div className="rap-star-pick mt-1" role="radiogroup" aria-labelledby="feedback-rating">
            {[1, 2, 3, 4, 5].map((n) => (
              <button
                key={n}
                type="button"
                role="radio"
                aria-checked={rating === n}
                aria-label={`${n} star${n > 1 ? "s" : ""}`}
                onClick={() => setRating(n)}
              >
                <Ic n="star" s={28} c={cx(rating >= n && "fill-current")} />
              </button>
            ))}
          </div>
          <div className="mt-4">
            <Field label="Share your experience">
              <textarea
                rows={5}
                maxLength={10000}
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                className={cx(inputCls, "mt-2 h-auto py-2")}
                placeholder="What went well? What could be better?"
              />
            </Field>
          </div>
          <p className="mt-2 text-xs text-slate-500">Your feedback appears on their profile under Reviews.</p>
          {err && (
            <p role="alert" className="mt-3 text-sm text-red-600">
              {err}
            </p>
          )}
          <div className="mt-5 flex justify-end gap-2">
            <Btn v="gray" onClick={close} disabled={busy}>
              Cancel
            </Btn>
            <Btn onClick={send} disabled={busy || rating < 1 || !comment.trim()}>
              Submit feedback
            </Btn>
          </div>
        </>
      )}
    </Modal>
  );
}
