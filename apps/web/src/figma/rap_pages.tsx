import { EmptyState } from "./States";
import { ApplySheet } from "./ApplySheet";
import { JobMatch } from "./JobMatch";
import { Art } from "@/components/Art";
import { useOutboundApply } from "./useOutboundApply";
import { DomainVerificationCard } from "./DomainVerification";
import { ProfilePages, useProfileDirectory } from "./ProfileDirectory";
import { SeatsNote } from "./rap_billing_extras";
import { ApplySuccess, type Applied } from "./ApplySuccess";
import { OrganisationAudit } from "./OrganisationAudit";
import { useTrackView } from "./Analytics";
import { JobHeading, JobBody } from "./JobHeading";
import { AtsCheckCard } from "./AtsCheck";
import { TailorCvCard } from "./TailorCv";
import { JobSource } from "@/components/JobSource";
import { useState, useEffect, useRef } from "react";
import {
  ABOUT,
  CONTACT,
  COOKIES,
  GUIDELINES,
  IMPRESSUM,
  LAST_UPDATED,
  LEGAL_PAGES,
  PRIVACY,
  SECURITY,
  TERMS,
  type Block,
  type Section,
} from "./legal_content";
import api, { extractErrorMessage } from "@/lib/api";
import { ShareButtons } from "./ShareButtons";
import { useAuth } from "@/lib/auth";
import {
  useApi,
  type ApiJob,
  toFigmaJob,
  goRoute,
  rememberReturnTo,
  safeHref,
  isMember,
  displayName,
  statusOf,
} from "./live";
import { ErrorState, LoadingState } from "./NetworkStates";
import { Groups } from "./community/Groups";
import { Ic, Av, Lg, Btn, Card, Tag, Tabs, cx, Field, inputCls, Notice, PageHeader, TitleBand } from "./rap_kit";

const nav = (h: string) => {
  goRoute(h);
};
function Wrap({ children, w }: { children: any; w?: string }) {
  return (
    <div className="bg-slate-100 py-6">
      <div className={cx("mx-auto", w || "max-w-[1240px]")}>{children}</div>
    </div>
  );
}

export function JobDetail() {
  // Live: the selected job (/jobs/{id}), real match breakdown, save, Easy Apply.
  const { user } = useAuth();
  const eng = isMember(user);
  const [id] = useState(
    () => new URLSearchParams(window.location.search).get("id") || localStorage.getItem("rap-selected-job") || "",
  );
  const jq = useApi<any>(id ? `/jobs/${id}` : null);
  useTrackView("job", id);
  const mq = useApi<any>(eng && id ? `/matching/jobs/${id}` : null);
  const savedQ = useApi<any[]>(eng && id ? "/saved-jobs" : null, { job_ids: [id] });
  const appsQ = useApi<any[]>(eng ? "/applications/me" : null, { limit: 100 });
  const co = useApi<any>(jq.data?.company_id ? `/companies/${jq.data.company_id}` : null);
  const mine = useApi<any>(eng && jq.data?.company_id ? "/companies/me" : null);
  const [savingJob, setSavingJob] = useState(false);
  const [apply, setApply] = useState(false);
  const [tab, setTab] = useState("Overview");
  const [notice, setNotice] = useState("");
  const { openExternal, prompt } = useOutboundApply(setNotice);
  const j = jq.data;
  const [appliedTo, setAppliedTo] = useState<Applied | null>(null);
  const skills: string[] = j?.skills ?? [];
  const related = useApi<ApiJob[]>(skills.length ? "/jobs" : null, { skills: skills.slice(0, 10), limit: 8 });
  const similar = (related.data ?? [])
    .filter(
      (job) =>
        job.id !== id &&
        !job.expired_at &&
        job.skills?.some((skill) => skills.some((s) => s.toLowerCase() === skill.toLowerCase())),
    )
    .slice(0, 3);
  const gone = !id || [404, 410].includes(statusOf(jq.error) ?? 0);
  if (gone || (jq.error && !j))
    return (
      <Wrap>
        <Card c="rap-detail-missing">
          <h1 className="text-2xl font-bold">{gone ? "This job isn’t available" : "We couldn’t load this job"}</h1>
          <p className="mt-2 text-slate-500">
            {gone ? "It may have been filled or removed." : "Check your connection and try again."}
          </p>
          <div className="mt-4 flex flex-wrap justify-center gap-2">
            {!gone && (
              <Btn v="outline" onClick={jq.reload}>
                Try again
              </Btn>
            )}
            <Btn onClick={() => nav("jobs")}>Browse open roles</Btn>
          </div>
        </Card>
      </Wrap>
    );
  if (!j)
    return (
      <Wrap>
        <Card c="rounded-xl p-10 text-center text-slate-500">
          <p role="status">Loading role…</p>
        </Card>
      </Wrap>
    );
  const fj = toFigmaJob(j);
  // People who run the hiring company manage the posting here instead of applying to it.
  const owner = !!j.company_id && mine.data?.id === j.company_id;
  const saved = (savedQ.data ?? []).some((s: any) => s.id === j.id);
  const applied = (appsQ.data ?? []).some((a: any) => a.job.id === j.id && a.application.status !== "WITHDRAWN");
  const m = mq.data;
  const toggleSave = async () => {
    setSavingJob(true);
    setNotice("");
    try {
      await (saved ? api.delete(`/saved-jobs/${j.id}`) : api.post(`/saved-jobs/${j.id}`));
      savedQ.reload();
    } catch (e) {
      setNotice(extractErrorMessage(e, "We couldn’t update your saved jobs. Please try again."));
    } finally {
      setSavingJob(false);
    }
  };
  const startApply = () => {
    if (!user) {
      rememberReturnTo(`jobdetail/${j.id}`);
      nav("register");
      return;
    }
    if (!fj.easy) {
      const link = safeHref(j.external_url);
      if (link) openExternal(j.id, fj.t, link);
      else
        setNotice(
          "This listing was imported from another job board and has no application link. Apply on the original board.",
        );
      return;
    }
    setApply(true);
  };
  return (
    <Wrap w="rap-detail-page max-w-[1160px]">
      <ApplySuccess applied={appliedTo} onClose={() => setAppliedTo(null)} />
      <div className="rap-detail-columns">
        <div className="space-y-4">
          <Card p={false}>
            <div className="p-4">
              <JobHeading job={j} />
              <div className="rap-job-buttons">
                {owner ? (
                  <>
                    <Btn v="primary" icon="users" onClick={() => nav("candidates")}>
                      View applicants
                    </Btn>
                    <Btn v="gray" onClick={() => nav("cojobs")}>
                      Manage posting
                    </Btn>
                  </>
                ) : applied ? (
                  <Btn v="gray" icon="check">
                    Applied
                  </Btn>
                ) : (
                  (!user || eng || !fj.easy) && (
                    <Btn v="primary" icon="send" disabled={eng && fj.easy && appsQ.loading} onClick={startApply}>
                      {!user ? "Sign up to apply" : !fj.easy ? "Apply on company site" : "Apply now"}
                    </Btn>
                  )
                )}
                {eng && !owner && (
                  <Btn
                    v={saved ? "gray" : "outline"}
                    icon="bookmark"
                    disabled={savingJob || savedQ.loading || !!savedQ.error}
                    onClick={toggleSave}
                  >
                    {savingJob ? (saved ? "Removing…" : "Saving…") : saved ? "Saved" : "Save"}
                  </Btn>
                )}
              </div>
              {eng && !!savedQ.error && <ErrorState text="We couldn’t check your saved jobs." retry={savedQ.reload} />}
              {eng && !!appsQ.error && <ErrorState text="We couldn’t check your applications." retry={appsQ.reload} />}
              {eng && !owner && (
                <div className="rap-listing-fit">
                  {mq.error && statusOf(mq.error) !== 404 ? (
                    <ErrorState text="We couldn’t load your match." retry={mq.reload} />
                  ) : m ? (
                    <details>
                      <summary>
                        <strong>{Math.round(m.overall_score)}% match</strong>
                        {m.matching_skills?.slice(0, 3).join(" · ")}
                      </summary>
                      <JobMatch m={m} onAddSkills={() => nav("profile")} />
                    </details>
                  ) : mq.loading ? (
                    <p role="status">Calculating your match…</p>
                  ) : (
                    <button className="rap-link-btn" onClick={() => nav("profile")}>
                      Complete your professional profile to see your match
                    </button>
                  )}
                </div>
              )}
              {j.id && (
                <details className="mt-3">
                  <summary className="cursor-pointer font-semibold">Share job</summary>
                  <ShareButtons
                    url={`${window.location.origin}/jobs/${j.id}`}
                    title={j.title || "Remote job"}
                    label="Send this job to a friend"
                    feature="share_job"
                  />
                </details>
              )}
            </div>
            <div className="flex gap-1 border-t border-slate-200 px-4">
              {["Overview", "Company"].map((x) => (
                <button
                  key={x}
                  onClick={() => setTab(x)}
                  className={cx(
                    "border-b-[3px] px-4 py-3 text-sm font-semibold",
                    tab === x ? "border-brand text-link" : "border-transparent text-slate-600 hover:bg-slate-50",
                  )}
                >
                  {x}
                </button>
              ))}
            </div>
          </Card>
          {tab === "Overview" && (
            <Card c="rounded-xl" p="p-6">
              <h2 className="mb-2 text-xl font-bold">About the job</h2>
              {j.expired_at && (
                <p className="mb-4 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
                  This job is no longer available (its source stopped listing it or it is over 6 months old). Check the
                  original posting before applying.
                </p>
              )}
              <JobBody job={j} />
            </Card>
          )}
          <Card>
            <h2 className="mb-2 text-xl font-bold">About the company</h2>
            <h3>{co.data?.name || fj.co}</h3>
            {co.loading ? (
              <LoadingState text="Loading company…" />
            ) : co.error ? (
              <ErrorState text="We couldn’t load the company." retry={co.reload} />
            ) : (
              <>
                <p className="mb-2 text-sm text-slate-500">
                  {[co.data?.industry, co.data?.company_size, co.data?.location, co.data?.country]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
                <p className="whitespace-pre-line text-slate-700">
                  {co.data?.description ||
                    (fj.easy
                      ? "This company hasn’t added a description yet."
                      : `Listed on ${j.source}. See the original posting for company details.`)}
                </p>
                {co.data && (
                  <Btn
                    v="outline"
                    c="mt-4"
                    onClick={() => {
                      nav(`company/${encodeURIComponent(String(co.data.id))}`);
                    }}
                  >
                    View company page
                  </Btn>
                )}
              </>
            )}
          </Card>
        </div>
        <div className="space-y-4">
          {!user && <p className="text-sm text-slate-600">Members with a resume can see how it matches this job.</p>}
          {eng && !owner && !j.expired_at && <AtsCheckCard jobId={String(j.id || id)} />}
          {eng && !owner && !j.expired_at && <TailorCvCard jobId={String(j.id || id)} />}
          <Card c="rounded-xl" p="p-5">
            <h3>Similar jobs</h3>
            {related.loading ? (
              <LoadingState text="Loading similar jobs…" />
            ) : related.error ? (
              <ErrorState text="We couldn’t load similar jobs." retry={related.reload} />
            ) : similar.length ? (
              similar.map((job) => (
                <button
                  type="button"
                  className="rap-related-job"
                  key={job.id}
                  onClick={() => nav("jobdetail/" + encodeURIComponent(job.id))}
                >
                  <strong className="text-link">{job.title}</strong>
                  <span className="block text-sm text-slate-500">
                    {[job.company_name, job.location, toFigmaJob(job).pay].filter(Boolean).join(" · ")}
                  </span>
                </button>
              ))
            ) : (
              <p className="text-sm text-slate-500">No jobs with shared skills to show.</p>
            )}
            <Btn v="gray" c="mt-2" onClick={() => nav("jobs")}>
              Browse jobs
            </Btn>
          </Card>
          <Card>
            <h3 className="font-bold">Source</h3>
            <p className="mt-1 text-sm text-slate-600">
              <JobSource source={j.source} url={user ? safeHref(j.external_url) : undefined} />
            </p>
          </Card>
        </div>
      </div>
      {apply && !appliedTo && (
        <ApplySheet
          job={j}
          onClose={() => setApply(false)}
          onSent={(sent) => {
            setAppliedTo(sent);
            setApply(false);
            appsQ.reload();
          }}
        />
      )}
      {prompt}
      <Notice text={notice} onDismiss={() => setNotice("")} />
    </Wrap>
  );
}

const SEARCH_KIND_ICON: Record<string, string> = {
  People: "users",
  Jobs: "briefcase",
  Companies: "building",
  Posts: "comment",
  Communities: "globe",
  Events: "calendar",
  Projects: "board",
  Tasks: "check",
  Documents: "file",
  Files: "inbox",
  Channels: "chat",
};

/** Before anything is typed: the newest jobs and some companies, so the page has somewhere to go. Hidden while empty. */
function SearchStart({ tab }: { tab: string }) {
  const jobs = useApi<any[]>(tab === "All" || tab === "Jobs" ? "/jobs" : null, { diverse: true, limit: 4 });
  const companies = useApi<any[]>(tab === "All" || tab === "Companies" ? "/companies/public" : null, { limit: 4 });
  const groups = [
    {
      name: "Newest jobs",
      all: "jobs",
      rows: (Array.isArray(jobs.data) ? jobs.data : []).slice(0, 4).map((j) => ({
        key: String(j.id),
        name: j.title as string,
        logo: (j.company_name as string) || undefined,
        sub: [j.company_name, j.location || "Remote"].filter(Boolean).join(" · "),
        route: `jobdetail/${encodeURIComponent(String(j.id))}`,
      })),
    },
    {
      name: "Companies",
      all: "companies",
      rows: (Array.isArray(companies.data) ? companies.data : []).slice(0, 4).map((c) => ({
        key: String(c.id),
        name: c.name as string,
        logo: undefined,
        sub: [c.industry, c.location].filter(Boolean).join(" · "),
        route: `company/${encodeURIComponent(String(c.id))}`,
      })),
    },
  ].filter((g) => g.rows.length);
  return (
    <>
      {groups.map((g) => (
        <section key={g.all} className="rap-search-group" aria-labelledby={`search-start-${g.all}`}>
          <h2 id={`search-start-${g.all}`}>{g.name}</h2>
          <ul>
            {g.rows.map((h) => (
              <li key={h.key}>
                <button type="button" className="rap-search-hit" onClick={() => nav(h.route)}>
                  <Lg name={h.logo || h.name} s={48} r={8} />
                  <span className="min-w-0 flex-1">
                    <span className="rap-search-name">{h.name}</span>
                    {h.sub && <span className="rap-search-sub">{h.sub}</span>}
                  </span>
                </button>
              </li>
            ))}
          </ul>
          <button type="button" className="rap-search-more" onClick={() => nav(g.all)}>
            See all {g.all}
          </button>
        </section>
      ))}
    </>
  );
}

export function Search() {
  // Live: /search (jobs, people, companies) for the query typed in the top bar.
  const [q0, setQ0] = useState(
    () => new URLSearchParams(window.location.search).get("q") || sessionStorage.getItem("rap-search") || "",
  );
  const [t, setT] = useState(() => sessionStorage.getItem("rap-search-tab") || "All");
  useEffect(() => {
    const f = () => {
      setQ0(sessionStorage.getItem("rap-search") || "");
      setT(sessionStorage.getItem("rap-search-tab") || "All");
    };
    window.addEventListener("rap-search", f);
    return () => window.removeEventListener("rap-search", f);
  }, []);
  const r = useApi<any>(q0.trim().length > 1 ? "/search" : null, { q: q0.trim(), limit: 20 });
  const d = r.data || { jobs: [], engineers: [], companies: [], projects: [], documents: [], channels: [] };
  const people = useProfileDirectory(q0.trim(), { rows: d.engineers ?? [], total: d.total_engineers });
  const show = (x: string) => t === "All" || t === x;
  const mine: [string, string, { id: string; title: string; subtitle?: string | null; route: string }[]][] = [
    ["Posts", "Post", d.posts || []],
    ["Communities", "Community", d.groups || []],
    ["Events", "Event", d.events || []],
    ["Projects", "Project", d.projects || []],
    ["Tasks", "Task", d.tasks || []],
    ["Documents", "Document", d.documents || []],
    ["Files", "File", d.files || []],
    ["Channels", "Channel", d.channels || []],
  ];
  const tabs = [
    "All",
    "People",
    "Jobs",
    "Companies",
    "Posts",
    "Communities",
    "Events",
    ...(d.signed_in ? ["Projects", "Tasks", "Documents", "Files", "Channels"] : []),
  ];
  type Hit = { key: string; name: string; sub?: string | null; logo?: "av" | "lg"; kind: string; open: () => void };
  const groups: [string, Hit[]][] = [
    [
      "People",
      [
        ...people.data.map(
          (p: any): Hit => ({
            key: String(p.id),
            name: displayName(p),
            sub: p.headline || p.primary_role,
            logo: "av",
            kind: "Person",
            open: () => nav(`engineer/${encodeURIComponent(String(p.id))}`),
          }),
        ),
        // Signed in, People also holds members without a public profile, as on the People page.
        ...((d.members || []) as { id: string; title: string; subtitle?: string | null }[]).map(
          (m): Hit => ({
            key: `m-${m.id}`,
            name: m.title,
            sub: m.subtitle,
            logo: "av",
            kind: "Person",
            open: () => nav(`member/${encodeURIComponent(m.id)}`),
          }),
        ),
      ],
    ],
    [
      "Jobs",
      (d.jobs || []).map((j: any) => ({
        key: String(j.id),
        name: j.title,
        sub: `${j.company_name || ""}${j.company_name ? " · " : ""}${j.location || "Remote"}`,
        logo: "lg",
        kind: "Job",
        open: () => nav(`jobdetail/${encodeURIComponent(String(j.id))}`),
      })),
    ],
    [
      "Companies",
      (d.companies || []).map((c: any) => ({
        key: String(c.id),
        name: c.name,
        logo: "lg",
        kind: "Company",
        open: () => nav(`company/${encodeURIComponent(String(c.id))}`),
      })),
    ],
    ...mine.map(
      ([tabName, kind, hits]) =>
        [
          tabName,
          hits.map((h) => ({
            key: h.id,
            name: h.title,
            sub: h.subtitle,
            kind,
            // "#route" opens a screen in the app; "/path" is a public page (e.g. a post).
            open: () =>
              h.route.startsWith("/") ? window.location.assign(h.route) : goRoute(h.route.replace(/^#/, "")),
          })),
        ] as [string, Hit[]],
    ),
  ];
  const visibleGroups = groups.filter(([name, hits]) => show(name) && hits.length);
  // The typed text follows the committed query (top bar or this form) until edited.
  const [edit, setEdit] = useState<{ q: string; v: string }>({ q: q0, v: q0 });
  const draft = edit.q === q0 ? edit.v : q0;
  const setDraft = (v: string) => setEdit({ q: q0, v });
  // Results follow the typing after a short pause; Enter and the button search at once.
  const typing = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(typing.current), []);
  const commit = (text: string) => {
    const next = text.trim();
    try {
      sessionStorage.setItem("rap-search", next);
    } catch {}
    setEdit({ q: next, v: text });
    setQ0(next);
  };
  const submit = (e: { preventDefault: () => void }) => {
    e.preventDefault();
    window.clearTimeout(typing.current);
    commit(draft);
  };
  return (
    <div className="rap-gig rap-ac rap-sr">
      <div className="rap-ac-hero" data-tone="blue">
        <h1>{q0 ? `Results for “${q0}”` : "Search"}</h1>
        <form role="search" onSubmit={submit} className="rap-search-page-form">
          <label htmlFor="rap-search-page-q" className="sr-only">
            Search people, jobs, companies and your work
          </label>
          <input
            id="rap-search-page-q"
            onFocus={(event) => event.currentTarget.select()}
            type="search"
            value={draft}
            onChange={(e) => {
              const v = e.target.value;
              setDraft(v);
              window.clearTimeout(typing.current);
              typing.current = window.setTimeout(() => commit(v), 400);
            }}
            placeholder="Search people, jobs, companies…"
            className={inputCls}
          />
          <Btn icon="search">Search</Btn>
        </form>
        <Tabs items={tabs} v={t} set={setT} label="Search categories" />
      </div>
      <div className="mt-4 space-y-3" aria-live="polite" aria-busy={r.loading || undefined}>
        {r.loading && (
          <Card c="rounded-xl">
            <p className="text-slate-500">Searching…</p>
          </Card>
        )}
        {!!r.error && !r.loading && (
          <Card c="rounded-xl">
            <div role="alert" className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-slate-700">Search is unavailable right now. Please try again.</p>
              <Btn v="outline" sm onClick={r.reload}>
                Try again
              </Btn>
            </div>
          </Card>
        )}
        {q0.trim().length < 2 && (
          <div>
            <ul className="rap-search-kinds">
              {tabs
                .filter((x) => x !== "All")
                .map((x, i) => (
                  <li key={x}>
                    <button
                      type="button"
                      data-tone={i % 6}
                      onClick={() => {
                        setT(x);
                        document.getElementById("rap-search-page-q")?.focus();
                      }}
                    >
                      <Ic n={SEARCH_KIND_ICON[x] ?? "search"} s={30} />
                      <span>{x}</span>
                    </button>
                  </li>
                ))}
            </ul>
          </div>
        )}
        {q0.trim().length < 2 && <SearchStart tab={t} />}
        {visibleGroups.map(([name, hits]) => {
          const list = t === "All" ? hits.slice(0, 3) : hits;
          return (
            <section key={name} className="rap-search-group" aria-labelledby={`search-${name}`}>
              <h2 id={`search-${name}`}>{name}</h2>
              <ul>
                {list.map((h) => (
                  <li key={h.key}>
                    <button type="button" className="rap-search-hit" onClick={h.open}>
                      {h.logo === "av" ? (
                        <Av name={h.name} s={48} />
                      ) : h.logo === "lg" ? (
                        <Lg name={h.name} s={48} r={8} />
                      ) : (
                        <span className="rap-area-icon">
                          <Ic n={SEARCH_KIND_ICON[name] ?? "file"} s={24} />
                        </span>
                      )}
                      <span className="min-w-0 flex-1">
                        <span className="rap-search-name">{h.name}</span>
                        {h.sub && <span className="rap-search-sub">{h.sub}</span>}
                      </span>
                      <Tag t="gray">{h.kind}</Tag>
                    </button>
                  </li>
                ))}
              </ul>
              {name === "People" && t === "People" && <ProfilePages directory={people} />}
              {t === "All" && (hits.length > list.length || (name === "People" && people.more)) && (
                <button type="button" className="rap-search-more" onClick={() => setT(name)}>
                  See all {name.toLowerCase()} results
                </button>
              )}
            </section>
          );
        })}
        {r.data && !groups.some(([, hits]) => hits.length) && (
          <EmptyState
            icon="search"
            title={`No results for “${q0}”`}
            text="Try fewer or simpler words."
            action={<Btn onClick={() => goRoute("jobs")}>Browse all jobs</Btn>}
            secondary={
              <Btn v="gray" onClick={() => goRoute("engineers")}>
                Find people
              </Btn>
            }
          />
        )}
        {r.data && groups.some(([, hits]) => hits.length) && !visibleGroups.length && (
          <Card c="rounded-xl">
            <p className="text-slate-500">
              No {t.toLowerCase()} match “{q0}”.
            </p>
          </Card>
        )}
      </div>
    </div>
  );
}

export function CoProfile() {
  // Live: loads and saves the real company profile (creates it on first save).
  const [f, setF] = useState({
    name: "",
    industry: "",
    company_size: "",
    location: "",
    website: "",
    description: "",
    logo_url: "",
  });
  const [exists, setExists] = useState(false);
  const [orgId, setOrgId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [logoEdit, setLogoEdit] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const set = (k: string, v: string) => setF((c) => ({ ...c, [k]: v }));
  // Only the owner and admins edit the page; a recruiter or member sees it as it is, with their role.
  const memberships = useApi<Membership[]>("/organisations/memberships/me");
  const myRole = (memberships.data ?? []).find((m) => m.organisation.id === orgId && m.status === "active")?.role;
  // An unknown role (still loading, or the list failed) keeps the editor: the server decides who may save.
  const canEdit = !exists || !myRole || myRole === "owner" || myRole === "admin";
  const joined = () => {
    setLoading(true);
    setAttempt((n) => n + 1);
    memberships.reload();
  };
  useEffect(() => {
    api
      .get("/companies/me", { params: { allow_missing: true } })
      .then((r) => {
        if (r.status === 204) return;
        const d = r.data;
        setExists(true);
        setOrgId(d.id);
        setF({
          name: d.name || "",
          industry: d.industry || "",
          company_size: d.company_size || "",
          location: d.location || "",
          website: d.website || "",
          description: d.description || "",
          logo_url: d.logo_url || "",
        });
      })
      .catch((e) => {
        // 404 means no company page yet (first save creates it); anything else is a real load failure,
        // so we must not offer "create" over an existing page.
        if (statusOf(e) !== 404) setLoadFailed(true);
      })
      .finally(() => setLoading(false));
  }, [attempt]);
  const save = async () => {
    if (!f.name.trim()) {
      setMsg({ ok: false, text: "Enter your organisation’s name." });
      return;
    }
    setBusy(true);
    setMsg(null);
    const body = {
      name: f.name.trim(),
      industry: f.industry.trim() || null,
      company_size: f.company_size || null,
      location: f.location.trim() || null,
      website: f.website.trim() || null,
      description: f.description.trim() || null,
      logo_url: f.logo_url.trim() || null,
    };
    try {
      const saved = await (exists ? api.put("/companies/me", body) : api.post("/companies/me", body));
      setExists(true);
      setOrgId(saved.data?.id ?? orgId);
      if (!exists) memberships.reload(); // the new page's owner is now a member of it
      setMsg({ ok: true, text: "Company profile saved." });
      if (window.location.hash === "#coprofile/projects") goRoute("projects");
      if (window.location.hash === "#coprofile/postjob") goRoute("postjob");
    } catch (e) {
      setMsg({ ok: false, text: extractErrorMessage(e, "We couldn't save your company profile.") });
    } finally {
      setBusy(false);
    }
  };
  return (
    <Wrap w="max-w-[900px]">
      <TitleBand
        title={exists ? "Your company page" : "Set up your company page"}
        tone="violet"
        art="companies"
        action={
          exists &&
          orgId && (
            <Btn icon="eye" onClick={() => goRoute(`company/${orgId}`)}>
              See as visitors
            </Btn>
          )
        }
      />
      <OrgInvitations onJoined={joined} />
      {loading ? (
        <Card c="rounded-xl">
          <LoadingState text="Loading your company page…" />
        </Card>
      ) : loadFailed ? (
        <ErrorState
          text="We couldn’t load your company page."
          retry={() => {
            setLoadFailed(false);
            setLoading(true);
            setAttempt((n) => n + 1);
          }}
        />
      ) : !canEdit ? (
        <Card c="company-editor rap-emp-readonly">
          <div className="mb-2 flex flex-wrap items-center gap-4">
            {safeHref(f.logo_url) ? (
              <img src={safeHref(f.logo_url)} alt="" className="h-[72px] w-[72px] rounded-[14px] object-contain" />
            ) : (
              <Lg name={f.name || "Company"} s={72} r={14} />
            )}
            <div className="min-w-0 flex-1">
              <h2>{f.name}</h2>
              <p>{[f.industry, f.location].filter(Boolean).join(" · ")}</p>
            </div>
          </div>
          {f.description && <p className="rap-emp-about">{f.description}</p>}
          <p className="rap-emp-role">
            <Ic n="users" s={20} /> You are {/^[aeiou]/i.test(myRole ?? "") ? "an" : "a"} {ROLE_NAME[myRole ?? "member"]}{" "}
            here. {ROLE_HELP[myRole ?? "member"]}
          </p>
        </Card>
      ) : (
        <Card c="company-editor">
          <div className="company-preview">
            <div className="rap-member-cover" />
            <div className="mb-4 flex flex-wrap items-center gap-4">
              {safeHref(f.logo_url) ? (
                <img src={safeHref(f.logo_url)} alt="" className="h-[72px] w-[72px] rounded-[14px] object-contain" />
              ) : (
                <Lg name={f.name || "Company"} s={72} r={14} />
              )}
              <div className="min-w-0 flex-1">
                <h2>{f.name.trim() || "Company details"}</h2>
                <p>{[f.industry, f.location].filter(Boolean).join(" · ")}</p>
              </div>
              <Btn v="gray" onClick={() => setLogoEdit(!logoEdit)}>
                Change logo
              </Btn>
              {logoEdit && (
                <input
                  aria-label="Logo URL"
                  placeholder="https://… logo image URL"
                  value={f.logo_url}
                  onChange={(e) => set("logo_url", e.target.value)}
                  className={cx(inputCls, "max-w-sm")}
                />
              )}
            </div>
          </div>
          <div className="grid gap-3 grid-cols-1 md:grid-cols-2">
            <Field label="Organisation name">
              <input value={f.name} onChange={(e) => set("name", e.target.value)} className={inputCls} />
            </Field>
            <Field label="Industry">
              <input value={f.industry} onChange={(e) => set("industry", e.target.value)} className={inputCls} />
            </Field>
            <Field label="Size">
              <select value={f.company_size} onChange={(e) => set("company_size", e.target.value)} className={inputCls}>
                <option value="">Choose a size</option>
                {["1-10", "11-50", "51-200", "201-500", "500+"].map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </select>
            </Field>
            <Field label="Location">
              <input value={f.location} onChange={(e) => set("location", e.target.value)} className={inputCls} />
            </Field>
            <Field label="Website">
              <input
                value={f.website}
                onChange={(e) => set("website", e.target.value)}
                placeholder="https://"
                className={inputCls}
              />
            </Field>
          </div>
          <div className="mt-3">
            <Field label="Description">
              <textarea
                rows={4}
                value={f.description}
                onChange={(e) => set("description", e.target.value)}
                className={cx(inputCls, "h-auto py-2")}
              />
            </Field>
          </div>
          {msg && (
            <p
              role={msg.ok ? "status" : "alert"}
              className={cx("mt-3 text-sm", msg.ok ? "text-green-700" : "text-red-600")}
            >
              {msg.text}
            </p>
          )}
          <Btn v="primary" c="mt-4" disabled={busy} onClick={save}>
            {busy ? "Saving…" : exists ? "Save profile" : "Create company profile"}
          </Btn>
        </Card>
      )}
      {exists && (myRole === "owner" || myRole === "admin") && <DomainVerificationCard />}
      {orgId && <OrgTeam orgId={orgId} />}
    </Wrap>
  );
}

type Membership = {
  membership_id: string | null;
  role: string;
  status: string;
  organisation: { id: string; name: string };
};
/** Invitations to join other organisations (accept or decline). */
export function OrgInvitations({ onJoined }: { onJoined?: () => void } = {}) {
  const q = useApi<Membership[]>("/organisations/memberships/me");
  const [busy, setBusy] = useState<string | null>(null);
  const pending = (q.data ?? []).filter((m) => m.status === "invited" && m.membership_id);
  if (!pending.length) return null;
  const act = async (id: string, verb: "accept" | "decline") => {
    setBusy(id);
    try {
      await api.post(`/organisations/invitations/${id}/${verb}`);
      q.reload();
      if (verb === "accept") onJoined?.();
    } finally {
      setBusy(null);
    }
  };
  return (
    <Card c="rap-emp-invite">
      <h2>{pending.length === 1 ? "You are invited to a team" : "You are invited to teams"}</h2>
      <ul className="mt-2 divide-y divide-slate-100">
        {pending.map((m) => (
          <li key={m.membership_id} className="flex flex-wrap items-center justify-between gap-2 py-2">
            <span>
              <b>{m.organisation.name}</b> invited you as {/^[aeiou]/i.test(m.role) ? "an" : "a"} {ROLE_NAME[m.role] ?? m.role}
            </span>
            <span className="flex gap-2">
              <Btn v="primary" onClick={() => act(m.membership_id!, "accept")} disabled={busy === m.membership_id}>
                Accept
              </Btn>
              <Btn v="outline" onClick={() => act(m.membership_id!, "decline")} disabled={busy === m.membership_id}>
                Decline
              </Btn>
            </span>
          </li>
        ))}
      </ul>
    </Card>
  );
}

type Member = { id: string; user_id: string; role: string; status: string; full_name: string; email: string };
const ROLE_NAME: Record<string, string> = { owner: "Owner", admin: "Admin", recruiter: "Recruiter", member: "Member" };
const ROLE_HELP: Record<string, string> = {
  owner: "Owns the organisation page and every permission.",
  admin: "Manages members and the page; can hire.",
  recruiter: "Publishes jobs, reviews applicants, invites candidates.",
  member: "Sees the organisation; cannot hire or manage.",
};
/** Team members and roles. Server-side rules decide who may change what. */
export function OrgTeam({ orgId }: { orgId: string }) {
  const { user } = useAuth();
  const q = useApi<Member[]>(`/organisations/${orgId}/members`);
  const [email, setEmail] = useState("");
  const [role, setRole] = useState("recruiter");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const me = (q.data ?? []).find((m) => m.user_id === user?.id);
  const canManage = me?.role === "owner" || me?.role === "admin";
  const invite = async () => {
    if (!email.trim()) return;
    setBusy(true);
    setMsg(null);
    try {
      await api.post(`/organisations/${orgId}/members`, { email: email.trim(), role });
      setEmail("");
      setMsg({
        ok: true,
        text: "If they have an account, they’ll get an invitation. They can accept it on their organisation page.",
      });
      q.reload();
    } catch (e) {
      setMsg({ ok: false, text: extractErrorMessage(e, "Couldn’t send the invitation.") });
    } finally {
      setBusy(false);
    }
  };
  const change = async (m: Member, next: string) => {
    setMsg(null);
    try {
      await api.patch(`/organisations/${orgId}/members/${m.id}`, { role: next });
      q.reload();
    } catch (e) {
      setMsg({ ok: false, text: extractErrorMessage(e, "Couldn’t change the role.") });
    }
  };
  const remove = async (m: Member) => {
    setMsg(null);
    try {
      await api.delete(`/organisations/${orgId}/members/${m.id}`);
      q.reload();
    } catch (e) {
      setMsg({ ok: false, text: extractErrorMessage(e, "Couldn’t remove the member.") });
    }
  };
  return (
    <Card c="rap-emp-team">
      <h2>Team</h2>
      <p>Roles decide who can post jobs and review applicants.</p>
      {!!q.error && (
        <p role="alert" className="mt-2 text-sm text-red-600">
          Couldn’t load the team.
        </p>
      )}
      <ul className="rap-team-list">
        {(q.data ?? []).map((m) => (
          <li key={m.id} className="rap-team-row">
            <span className="rap-team-who">
              <Av name={m.full_name || m.email} s={44} />
              <span>
                <b>{m.full_name || m.email}</b>
                <small>{m.status === "invited" ? "Invitation sent" : m.email}</small>
              </span>
            </span>
            <span className="rap-team-act">
              {m.role === "owner" || !canManage ? (
                <Tag>{ROLE_NAME[m.role] ?? m.role}</Tag>
              ) : (
                <select
                  aria-label={`Role for ${m.full_name || m.email}`}
                  value={m.role}
                  onChange={(e) => change(m, e.target.value)}
                  className={cx(inputCls, "w-auto")}
                >
                  {["admin", "recruiter", "member"].map((r) => (
                    <option key={r} value={r}>
                      {ROLE_NAME[r]}
                    </option>
                  ))}
                </select>
              )}
              {m.role !== "owner" && (canManage || m.user_id === user?.id) && (
                <Btn v="gray" onClick={() => remove(m)}>
                  {m.user_id === user?.id ? "Leave" : m.status === "invited" ? "Withdraw" : "Remove"}
                </Btn>
              )}
            </span>
          </li>
        ))}
      </ul>
      {canManage && (
        <div className="mt-4 grid gap-3 md:grid-cols-[1fr_auto_auto] md:items-end">
          <Field label="Invite by email (existing account)">
            <input
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className={inputCls}
              placeholder="name@company.com"
            />
          </Field>
          <Field label="Role">
            <select value={role} onChange={(e) => setRole(e.target.value)} className={inputCls}>
              {["admin", "recruiter", "member"].map((r) => (
                <option key={r} value={r}>
                  {ROLE_NAME[r]}
                </option>
              ))}
            </select>
          </Field>
          <Btn v="primary" onClick={invite} disabled={busy || !email.trim()}>
            {busy ? "Inviting…" : "Invite"}
          </Btn>
        </div>
      )}
      <p className="mt-2 text-xs text-slate-500">{ROLE_HELP[role]}</p>
      {canManage && <SeatsNote key={q.data?.length ?? 0} orgId={orgId} />}
      {canManage && (
        <OrganisationAudit
          key={`${orgId}:${q.data?.map((m) => `${m.id}:${m.role}:${m.status}`).join("|")}`}
          orgId={orgId}
        />
      )}
      {msg && (
        <p
          role={msg.ok ? "status" : "alert"}
          className={cx("mt-2 text-sm", msg.ok ? "text-green-700" : "text-red-600")}
        >
          {msg.text}
        </p>
      )}
    </Card>
  );
}

const LEGAL: Record<string, [string, Section[]]> = {
  terms: ["Terms of Service", TERMS],
  privacy: ["Privacy Policy", PRIVACY],
  impressum: ["Contact and legal notice", IMPRESSUM],
  cookies: ["Cookie Policy", COOKIES],
  guidelines: ["Community Guidelines", GUIDELINES],
  trust: ["Trust and Security", SECURITY],
  about: ["About Remote AI Platform", ABOUT],
  contact: ["Contact us", CONTACT],
};
function LegalBlock({ b }: { b: Block }) {
  if (typeof b === "string") return <p className="mt-2 text-slate-600">{b}</p>;
  if (Array.isArray(b))
    return (
      <ul className="mt-2 list-disc space-y-1 pl-5 text-slate-600">
        {b.map((x) => (
          <li key={x}>{x}</li>
        ))}
      </ul>
    );
  // Operator-only facts are never guessed: until supplied they show as pending.
  return b.fact ? (
    <p className="mt-2 text-slate-600">{b.fact}</p>
  ) : (
    <p className="mt-2 rounded-md bg-slate-100 px-3 py-2 text-sm text-slate-700">Coming soon: {b.label}.</p>
  );
}
export function Legal({ kind }: { kind: string }) {
  const [title, sections] = LEGAL[kind] || LEGAL.terms;
  return (
    <Wrap w="max-w-[1040px]">
      <div className="policy-layout">
        <Card c="policy-title">
          <h1>{title}</h1>
          <p className="mt-1 text-sm text-slate-500">Last updated {LAST_UPDATED}</p>
          <nav aria-label="Legal policies" className="mt-4 flex flex-wrap gap-x-4 gap-y-2 text-sm">
            {LEGAL_PAGES.map((page) => (
              <a key={page.href} href={page.href} className="text-link underline">
                {page.title}
              </a>
            ))}
          </nav>
        </Card>
        <Card c="policy-body">
          {sections.map((s, i) => (
            <section key={s.h} className="mt-5">
              <h2>
                {i + 1}. {s.h}
              </h2>
              {s.body.map((b, j) => (
                <LegalBlock key={j} b={b} />
              ))}
            </section>
          ))}
        </Card>
      </div>
    </Wrap>
  );
}
export const Terms = () => <Legal kind="terms" />;
export const Privacy = () => <Legal kind="privacy" />;
export const Impressum = () => <Legal kind="impressum" />;

export function NotFound() {
  return (
    <div className="people-missing">
      <Art name="lost" className="rap-empty-art" />
      <h1 className="mt-2">This page is not available</h1>
      <p className="mt-1 max-w-md">It may have moved. Pick a way on.</p>
      <div className="mt-5 flex flex-wrap justify-center gap-2">
        <Btn v="primary" onClick={() => nav("feed")}>
          Go to feed
        </Btn>
        <Btn v="gray" onClick={() => nav("jobs")}>
          Browse jobs
        </Btn>
        <Btn v="soft" onClick={() => nav("explore")}>
          Explore everything
        </Btn>
        <Btn v="soft" onClick={() => nav("help")}>
          Help center
        </Btn>
      </div>
    </div>
  );
}

export function GroupDetail() {
  // Live: the Figma group view for the group chosen elsewhere (feed, search, links).
  return (
    <Groups initial={new URLSearchParams(window.location.search).get("id") || sessionStorage.getItem("rap-group-id")} />
  );
}
