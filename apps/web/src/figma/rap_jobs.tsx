import { Art } from "@/components/Art";
import { useOutboundApply } from "./useOutboundApply";
import { createPortal } from "react-dom";
import { usePanelSlot } from "./panel_slot";
import { ApplySuccess, type Applied } from "./ApplySuccess";
import { ApplySheet } from "./ApplySheet";
import { JobHeading } from "./JobHeading";
import { JobMatch, type JobMatchData } from "./JobMatch";
import { JobDiscovery, JobOptions, savedFilters, type Search } from "./JobDiscovery";
import { track } from "@/lib/analytics";
import { JobSource } from "@/components/JobSource";
import { useCallback, useEffect, useRef, useState } from "react";
import api, { extractErrorMessage } from "@/lib/api";
import { JobFilterChips, JobFilterPanel } from "./JobFilters";
import { useTrackView } from "./Analytics";
import { FriendlyEmpty } from "./FriendlyEmpty";
import { FollowButton } from "./CompanyFollow";
import {
  describe as describeFilters,
  parseFilters,
  toApiParams,
  toQueryString,
  withValue,
  facetOptions,
  type Facets,
  type Filters,
} from "@/lib/jobFilters";
import { useAuth } from "@/lib/auth";
import { PromotionChip, PaidPlacements, ApplicationsLeft } from "./rap_billing";
import {
  useApi,
  toFigmaJob,
  statusOf,
  type ApiJob,
  isDirectJob,
  goRoute,
  rememberReturnTo,
  safeHref,
  isMember,
  uniqueSkills,
  splitRunInHeadings,
} from "./live";
import { Ic, Av, Lg, Btn, Modal, cx, Field, inputCls, RichText, Notice } from "./rap_kit";

/**
 * The description as shown in "About the job": line breaks kept, common
 * bullet marks (•, *, –) read as list items, and never the job title
 * repeated as its own first line or as the whole description. Display only;
 * the stored text is untouched.
 */
export function jobDescription(text: string | null | undefined, jobTitle: string, company?: string): string {
  const norm = (s: string) => s.trim().replace(/\s+/g, " ").toLowerCase();
  const lines = splitRunInHeadings(String(text ?? ""), company)
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((l) => l.replace(/^\s*[•*–·]\s+/, "- ").trimEnd());
  while (lines.length && !lines[0].trim()) lines.shift();
  if (lines.length && norm(lines[0]) === norm(jobTitle)) lines.shift();
  return lines.join("\n").trim();
}
/** Directly posted roles from the last 14 days: no hiring activity is inferred. */
export function activelyRecruiting(j: ApiJob | undefined, now = Date.now()): boolean {
  if (!j?.posted_at || j.expired_at || !isDirectJob(j)) return false;
  const age = now - new Date(j.posted_at).getTime();
  return age >= 0 && age < 14 * 86400000;
}

export function Jobs() {
  // Live: real jobs, saved jobs, applications and AI match (markup is the Figma design).
  const { user } = useAuth();
  const engineer = isMember(user);
  // Filters live in the URL (#jobs?workplace=remote&...): shareable, and the
  // same names as GET /jobs, so "Save this search" stores exactly this.
  const [filters, setFiltersState] = useState<Filters>(() =>
    typeof window === "undefined" ? {} : parseFilters(window.location.hash),
  );
  const [q, setQ] = useState(filters.query ?? "");
  const [where, setWhere] = useState(filters.location ?? "");
  // The panel's City field and chip removal also change the location: keep the bar in step.
  const [whereFor, setWhereFor] = useState(filters.location);
  if (whereFor !== filters.location) {
    setWhereFor(filters.location);
    setWhere(filters.location ?? "");
  }
  const [panelOpen, setPanelOpen] = useState(false);
  // Computers show the filters in the left panel; smaller screens keep the "All filters" sheet.
  const panelSlot = usePanelSlot();
  const [mobileDetail, setMobileDetail] = useState(false);
  const [hidden, setHidden] = useState<string[]>([]);
  const easy = filters.apply === "platform";
  const [selId, setSelId] = useState<string | null>(() => {
    try {
      return localStorage.getItem("rap-selected-job");
    } catch {
      return null;
    }
  });
  const [apply, setApply] = useState(false);
  const [notice, setNotice] = useState("");
  const { openExternal, prompt } = useOutboundApply(setNotice);
  const detailRef = useRef<HTMLElement>(null);
  const resultRefs = useRef(new Map<string, HTMLButtonElement>());
  const selectJob = (id: string) => {
    setSelId(id);
    setMobileDetail(true);
    window.requestAnimationFrame(() => {
      detailRef.current?.focus({ preventScroll: true });
      detailRef.current?.scrollIntoView?.({ block: "start", behavior: "auto" });
    });
  };
  const [applyLimit, setApplyLimit] = useState(false);
  const [appliedTo, setAppliedTo] = useState<Applied | null>(null);
  const PAGE = 25;
  const [page, setPage] = useState(0);
  useEffect(() => {
    const onHash = () => {
      if (!window.location.hash.toLowerCase().startsWith("#jobs")) return;
      const next = parseFilters(window.location.hash);
      setHidden([]);
      setFiltersState(next);
      setQ(next.query ?? "");
      setPage(0);
      setSelId(null);
      setMobileDetail(false);
    };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);
  // Easy Apply = jobs posted directly on the platform; filtered server-side so it covers every page.
  const apiParams = toApiParams(filters);
  const jobsQ = useApi<(ApiJob & { applicant_count?: number; workplace_type?: string })[]>("/jobs", {
    diverse: true,
    ...apiParams,
    skip: page * PAGE,
    limit: PAGE,
  });
  const facetsQ = useApi<{ total: number; total_capped?: boolean; facets: Facets }>("/jobs/facets", apiParams);
  const facets = facetOptions(facetsQ.data?.facets, !!(facetsQ.data?.total_capped || jobsQ.capped));
  const total = jobsQ.total ?? jobsQ.data?.length ?? 0;
  const totalLabel = `${total.toLocaleString()}${jobsQ.capped ? "+" : ""}`;
  const jobIds = (jobsQ.data ?? []).map((j) => j.id);
  const savedQ = useApi<ApiJob[]>(engineer && jobIds.length ? "/saved-jobs" : null, { limit: 100, job_ids: jobIds });
  const appsQ = useApi<{ application: { status: string }; job: { id: string } }[]>(
    engineer ? "/applications/me" : null,
    { limit: 100 },
  );
  const jobs = (jobsQ.data ?? []).map(toFigmaJob);
  const list = jobs.filter((j) => (!easy || j.easy) && !hidden.includes(j.id));
  const recent = useApi<Search[]>(engineer ? "/jobs/saved-searches" : null);
  const alertSearch = recent.data?.find(
    (s) => toQueryString(savedFilters(s.params)) === toQueryString({ ...filters, sort: undefined }),
  );
  const [saving, setSaving] = useState(false);
  const sel = list.find((j) => j.id === selId) ?? list[0];
  useTrackView("job", selId ? sel?.id : null);
  const saved = new Set((savedQ.data ?? []).map((j) => j.id));
  const applied = new Set((appsQ.data ?? []).filter((a) => a.application.status !== "WITHDRAWN").map((a) => a.job.id));
  const matchQ = useApi<JobMatchData>(engineer && sel ? `/matching/jobs/${sel.id}` : null);
  const similar = sel
    ? list.filter((j) => j.id !== sel.id && j.tags.some((t) => sel.tags.includes(t))).slice(0, 3)
    : [];
  const applicants = jobsQ.data?.find((j) => j.id === sel?.id)?.applicant_count;
  const toggleSave = async (id: string) => {
    if (!engineer) return;
    try {
      await (saved.has(id) ? api.delete(`/saved-jobs/${id}`) : api.post(`/saved-jobs/${id}`));
      savedQ.reload();
    } catch (e) {
      setNotice(extractErrorMessage(e, "Couldn’t update saved jobs."));
    }
  };
  const startApply = () => {
    if (!sel) return;
    if (!user) {
      rememberReturnTo(`jobdetail/${sel.id}`);
      goRoute("register");
      return;
    }
    if (!sel.easy) {
      const link = safeHref(sel.raw.external_url);
      if (link) openExternal(sel.id, sel.t, link);
      else
        setNotice(
          "This listing was imported from another job board and has no application link. Apply on the original board.",
        );
      return;
    }
    setApply(true);
  };
  const setFilters = useCallback((next: Filters) => {
    setHidden([]);
    setFiltersState(next);
    setQ(next.query ?? "");
    setMobileDetail(false);
    setPage(0);
    setSelId(null);
    const qs = toQueryString(next);
    try {
      window.history.replaceState(
        null,
        "",
        `${window.location.pathname}${window.location.search}#jobs${qs ? `?${qs}` : ""}`,
      );
    } catch {
      // History unavailable (sandboxed frame): state still applies.
    }
  }, []);
  const saveSearch = async (toggle = false) => {
    if (!user) {
      goRoute("login");
      return;
    }
    try {
      setSaving(true);
      if (alertSearch) {
        const alerts = toggle ? !alertSearch.alerts : true;
        await api.patch("/jobs/saved-searches/" + alertSearch.id, { alerts });
        setNotice(alerts ? "Job alert on." : "Job alert off.");
      } else {
        await api.post("/jobs/saved-searches", { name: describeFilters(filters).slice(0, 120), params: apiParams });
        setNotice("Search saved. We’ll alert you about new matches (change how in Settings › Notifications).");
      }
      recent.reload();
    } catch (e) {
      setNotice(extractErrorMessage(e, "We couldn't save this search."));
    } finally {
      setSaving(false);
    }
  };
  const m = matchQ.data;
  const dismissedPage = !list.length && jobs.some((job) => hidden.includes(job.id));
  const empty = dismissedPage
    ? {
        title: "You dismissed the jobs on this page.",
        body: "Restore dismissed jobs to review them again.",
        action: "Restore jobs",
        run: () => setHidden([]),
      }
    : page > 0
      ? {
          title: "This page has no jobs left.",
          body: "Return to the first page with your current search and filters.",
          action: "Back to first page",
          run: () => setPage(0),
        }
      : Object.keys(apiParams).length
        ? {
            title: "No jobs match your filters.",
            body: "Try changing your search or clear the filters to see more roles.",
            action: "Clear all filters",
            run: () => setFilters({}),
          }
        : {
            title: "No jobs available right now.",
            body: "Refresh to check for new listings.",
            action: "Refresh jobs",
            run: jobsQ.reload,
          };
  return (
    <div className="rap-jobs-page">
      <div className="rap-jobs-search">
        <div className="rap-jobs-top">
          <h1>Find your next job</h1>
          {engineer && <PreferenceBar />}
        </div>
        <Art name="jobs" className="rap-jobs-art" />
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (q.trim() || where.trim())
              track("search_performed", {
                surface: "jobs",
                has_query: !!q.trim(),
                has_location: !!where.trim(),
                filter_count: Object.values(filters).filter((v) => v && v.length > 0).length,
              });
            setFilters(
              withValue(withValue(filters, "query", q.trim() || undefined), "location", where.trim() || undefined),
            );
          }}
          className="rap-jobs-search-row"
          role="search"
          aria-label="Find jobs"
        >
          <div className="rap-search-field">
            <Ic n="search" s={18} />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Title, skill or company"
              aria-label="Search jobs"
            />
          </div>
          <div className="rap-search-field rap-search-where">
            <Ic n="pin" s={18} />
            <input
              value={where}
              onChange={(e) => setWhere(e.target.value)}
              placeholder="City, country or region"
              aria-label="Job location"
            />
          </div>
          <button type="submit" className="rap-pill-btn primary">
            Search
          </button>
          {engineer && (
            <button
              type="button"
              disabled={saving || !!recent.error}
              onClick={() => !recent.loading && saveSearch(true)}
              role="switch"
              aria-checked={!!alertSearch?.alerts}
              className="rap-pill-btn soft"
            >
              <Ic n="bell" s={18} />
              {alertSearch?.alerts ? "Job alert on" : "Job alert off"}
            </button>
          )}
        </form>
        <JobFilterChips
          value={filters}
          onChange={setFilters}
          facets={facets}
          open={panelOpen}
          onOpen={setPanelOpen}
          inPanel={!!panelSlot}
        />
      </div>
      {/* One copy only: two would share the radio groups, and the browser keeps one choice per group. */}
      {panelSlot ? (
        createPortal(
          <JobFilterPanel
            inline
            value={filters}
            onChange={setFilters}
            facets={facets}
            total={total}
            open
            onClose={() => undefined}
            onSave={engineer ? () => saveSearch() : undefined}
          />,
          panelSlot,
        )
      ) : (
        <JobFilterPanel
          value={filters}
          onChange={setFilters}
          facets={facets}
          total={total}
          open={panelOpen}
          onClose={() => setPanelOpen(false)}
          onSave={engineer ? () => saveSearch() : undefined}
        />
      )}
      {!!recent.error && !!Object.keys(apiParams).length && (
        <button className="rap-link-btn" onClick={recent.reload}>
          Couldn’t load job alerts. Retry
        </button>
      )}
      {!!hidden.length && !dismissedPage && (
        <button className="rap-link-btn" onClick={() => setHidden([])}>
          Show dismissed jobs ({hidden.length})
        </button>
      )}
      <div
        className={cx(
          "rap-jobs-split grid min-w-0 grid-cols-1 gap-4 lg:grid-cols-[minmax(320px,42%)_minmax(0,1fr)] 2xl:grid-cols-[520px_minmax(0,1fr)]",
          !sel && "rap-jobs-split-empty",
        )}
      >
        <section
          className={cx("rap-jobs-list", mobileDetail && "hidden lg:block")}
          aria-label="Job results"
          aria-busy={jobsQ.loading}
        >
          <div className="rap-jobs-list-head">
            <h2>{filters.query ? `Jobs matching “${filters.query}”` : "Latest jobs"}</h2>
            <p role="status" aria-live="polite">
              {jobsQ.loading
                ? "Loading…"
                : jobsQ.error
                  ? "Results unavailable. Try again to keep your current search and filters."
                  : `${totalLabel} ${total === 1 ? "result" : "results"} · ${filters.location || (filters.workplace?.length ? filters.workplace.map((v) => (v === "onsite" ? "On-site" : title(v))).join(", ") : "Remote, hybrid and on-site")}`}
            </p>
          </div>
          {!!jobsQ.error && (
            <div className="rap-jobs-empty" role="alert">
              <Ic n="flag" s={32} />
              <p>We couldn’t load jobs.</p>
              <button className="rap-link-btn" onClick={jobsQ.reload}>
                Try again
              </button>
            </div>
          )}
          <PaidPlacements />
          {!jobsQ.loading && !jobsQ.error && list.length === 0 && (
            <FriendlyEmpty
              title={empty.title}
              body={empty.body}
              icon="search"
              action={
                <button className="rap-link-btn" onClick={empty.run}>
                  {empty.action}
                </button>
              }
            />
          )}
          {jobsQ.loading && !list.length && (
            <div className="rap-jobs-wait" aria-hidden="true">
              {[0, 1, 2, 3].map((n) => (
                <div key={n} className="rap-jobs-wait__row">
                  <i className="rap-skeleton" />
                  <span>
                    <i className="rap-skeleton" />
                    <i className="rap-skeleton" />
                    <i className="rap-skeleton" />
                  </span>
                </div>
              ))}
            </div>
          )}
          <div role="list" aria-label="Available jobs">
            {list.map((j) => (
              <div
                key={j.id}
                role="listitem"
                onClick={() => selectJob(j.id)}
                className={cx("rap-job-row", sel?.id === j.id && "active")}
              >
                {/* The row's keyboard/screen-reader control (UX-04). The save
                button stays a sibling, never nested inside it. */}
                <button
                  type="button"
                  onClick={(event) => {
                    event.stopPropagation();
                    selectJob(j.id);
                  }}
                  ref={(node) => {
                    if (node) resultRefs.current.set(j.id, node);
                    else resultRefs.current.delete(j.id);
                  }}
                  aria-controls="jobs-selected-detail"
                  aria-current={sel?.id === j.id ? "true" : undefined}
                  className="rap-job-row-main"
                >
                  {safeHref(j.raw.company_logo) ? (
                    <Av name={j.co} s={48} src={safeHref(j.raw.company_logo)} />
                  ) : (
                    <Lg name={j.co} s={48} r={6} />
                  )}
                  <span className="rap-job-row-text">
                    <span className="rap-job-row-title">{j.t}</span>
                    <span className="rap-job-row-co">{j.co}</span>
                    <span className="rap-job-row-facts">
                      {j.pay && <b>{j.pay}</b>}
                      <span>{[j.loc, j.type].filter(Boolean).join(" · ")}</span>
                    </span>
                    <span className="rap-job-row-meta">
                      <span className="rap-job-row-fresh">{j.post}</span>
                      {(j.raw?.promotions ?? []).map((p) => (
                        <PromotionChip key={p} kind={p} />
                      ))}
                      {j.m != null && <span>{j.m}% match</span>}
                      {j.easy && (
                        <span className="rap-job-row-easy">
                          <Ic n="bolt" s={12} />
                          Easy Apply
                        </span>
                      )}
                    </span>
                  </span>
                </button>
                <button
                  className="rap-icon-btn"
                  aria-label={"Dismiss " + j.t}
                  onClick={(e) => {
                    e.stopPropagation();
                    setHidden((ids) => [...ids, j.id]);
                  }}
                >
                  ×
                </button>
                {engineer && (
                  <button
                    aria-label={saved.has(j.id) ? `Unsave ${j.t}` : `Save ${j.t}`}
                    disabled={savedQ.loading || !!savedQ.error}
                    aria-pressed={saved.has(j.id)}
                    onClick={(e) => {
                      e.stopPropagation();
                      toggleSave(j.id);
                    }}
                    className="rap-icon-btn"
                  >
                    <Ic n="bookmark" s={20} c={saved.has(j.id) ? "fill-current text-link" : ""} />
                  </button>
                )}
              </div>
            ))}
          </div>
          {total > PAGE && page * PAGE < total && (
            <div className="rap-jobs-pager">
              <span>
                {page * PAGE + 1}–{Math.min((page + 1) * PAGE, total)} of {totalLabel}
              </span>
              <div>
                <button
                  className="rap-pill-btn ghost"
                  disabled={page === 0 || jobsQ.loading}
                  onClick={() => {
                    setPage(page - 1);
                    window.scrollTo(0, 0);
                  }}
                >
                  Previous
                </button>
                <button
                  className="rap-pill-btn ghost"
                  disabled={(page + 1) * PAGE >= total || jobsQ.loading}
                  onClick={() => {
                    setPage(page + 1);
                    window.scrollTo(0, 0);
                  }}
                >
                  Next
                </button>
              </div>
            </div>
          )}
        </section>
        <p className="sr-only" aria-live="polite">
          {sel ? `Showing ${sel.t} at ${sel.co}` : ""}
        </p>
        {sel && (
          <section
            ref={detailRef}
            id="jobs-selected-detail"
            tabIndex={-1}
            aria-label="Job details"
            className={cx("rap-job-detail", !mobileDetail && "hidden lg:block")}
          >
            <button
              className="rap-link-btn mb-4 lg:hidden"
              onClick={() => {
                setMobileDetail(false);
                window.requestAnimationFrame(() => resultRefs.current.get(sel.id)?.focus());
              }}
            >
              Back to results
            </button>
            <JobHeading as="h2" job={{ ...sel.raw, applicant_count: applicants }} />
            <div className="rap-job-actions">
              {applied.has(sel.id) ? (
                <span className="rap-pill-btn applied">
                  <Ic n="check" s={16} />
                  Applied
                </span>
              ) : (
                (!user || engineer || !sel.easy) && (
                  <button onClick={startApply} className="rap-pill-btn primary">
                    {sel.easy && <Ic n="bolt" s={16} />}
                    {!user ? "Sign up to apply" : !sel.easy ? "Apply on company site" : "Apply now"}
                  </button>
                )
              )}
              {engineer && (
                <button
                  disabled={savedQ.loading || !!savedQ.error}
                  onClick={() => toggleSave(sel.id)}
                  aria-pressed={saved.has(sel.id)}
                  className="rap-pill-btn soft"
                >
                  <Ic n="bookmark" s={16} c={saved.has(sel.id) ? "fill-current" : ""} />
                  {saved.has(sel.id) ? "Saved" : "Save"}
                </button>
              )}
            </div>
            {!!savedQ.error && (
              <button className="text-sm text-link underline" onClick={savedQ.reload}>
                Couldn’t check your saved jobs. Retry
              </button>
            )}
            <JobOptions key={sel.id} job={sel.raw} member={!!user} />
            {engineer && (
              <div className="rap-job-match">
                <h3>How you match</h3>
                {m ? (
                  <JobMatch m={m} onAddSkills={() => goRoute("profile")} />
                ) : matchQ.loading ? (
                  <p>Calculating your match…</p>
                ) : statusOf(matchQ.error) === 404 ? (
                  <>
                    <p>Complete your professional profile to see how you match this role.</p>
                    <Btn onClick={() => goRoute("onboarding")}>Complete profile</Btn>
                  </>
                ) : (
                  <p>Your match isn’t available right now.</p>
                )}
              </div>
            )}
            <div className="rap-job-about">
              <h3>About the job</h3>
              <RichText
                c="mt-2"
                text={jobDescription(sel.raw.description, sel.t, sel.co) || "No description provided."}
              />
              {sel.tags.length > 0 && (
                <>
                  <h4>Skills</h4>
                  <ul className="rap-job-skills" aria-label="Skills">
                    {uniqueSkills(sel.tags).map((t) => (
                      <li key={t}>{t}</li>
                    ))}
                  </ul>
                </>
              )}
            </div>
            <div className="rap-job-company">
              <h3>About the company</h3>
              {sel.raw.company_id && (
                <FollowButton key={sel.raw.company_id} companyId={sel.raw.company_id} name={sel.co} />
              )}
              <div className="rap-job-company-row">
                <Lg name={sel.co} s={56} r={4} />
                <div>
                  <p className="rap-job-company-name">{sel.co}</p>
                  <p className="rap-job-company-src">
                    <JobSource source={sel.raw.source} url={user ? sel.raw.external_url : undefined} />
                  </p>
                </div>
              </div>
            </div>
            {!!similar.length && (
              <section className="job-related">
                <h3>Similar jobs</h3>
                {similar.map((j) => (
                  <button key={j.id} onClick={() => selectJob(j.id)}>
                    <Lg name={j.co} s={44} r={12} />
                    <span>
                      <strong>{j.t}</strong>
                      <small>{[j.co, j.pay].filter(Boolean).join(" · ")}</small>
                    </span>
                  </button>
                ))}
              </section>
            )}
          </section>
        )}
      </div>
      {!Object.keys(apiParams).length && !mobileDetail && page === 0 && (
        <JobDiscovery
          member={engineer}
          change={setFilters}
          recent={recent.data ?? []}
          loading={recent.loading}
          error={!!recent.error}
          retry={recent.reload}
        />
      )}
      {prompt}
      <ApplySuccess
        applied={appliedTo}
        onClose={() => {
          setAppliedTo(null);
          setApply(false);
        }}
      />
      {apply && sel && !appliedTo && (
        <ApplySheet
          key={sel.id}
          job={sel.raw}
          onClose={() => setApply(false)}
          onSent={(sent) => {
            setAppliedTo(sent);
            appsQ.reload();
          }}
          onLimit={() => setApplyLimit(true)}
        />
      )}
      {applyLimit && (
        <div className="py-2" data-testid="apply-upgrade">
          <ApplicationsLeft />
        </div>
      )}
      <Notice text={notice} onDismiss={() => setNotice("")} />
    </div>
  );
}

const title = (s?: string | null) =>
  (s || "")
    .replace(/_/g, " ")
    .toLowerCase()
    .replace(/\b\w/g, (c) => c.toUpperCase());
type JobPref = {
  titles: string[];
  job_types: string[];
  remote_scope: "remote" | "hybrid" | "any";
  locations: string[];
  min_salary: number | null;
  currency: string;
  notify_new_matches: boolean;
};
const EMPTY_PREF: JobPref = {
  titles: [],
  job_types: [],
  remote_scope: "remote",
  locations: [],
  min_salary: null,
  currency: "USD",
  notify_new_matches: true,
};
/** Live: /jobs/preferences/me — the editable sentence that drives recommendations. */
export function PreferenceBar() {
  const summary = useApi<{ summary: string; configured: boolean }>("/jobs/preferences/me/summary");
  const [open, setOpen] = useState(false);
  const [f, setF] = useState<JobPref>(EMPTY_PREF);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const edit = async () => {
    setErr("");
    try {
      const r = await api.get<JobPref | null>("/jobs/preferences/me");
      setF(r.data ?? EMPTY_PREF);
    } catch {
      setF(EMPTY_PREF);
    }
    setOpen(true);
  };
  const list = (v: string) =>
    v
      .split(",")
      .map((x) => x.trim())
      .filter(Boolean);
  const save = async () => {
    setBusy(true);
    setErr("");
    try {
      await api.put("/jobs/preferences/me", f);
      setOpen(false);
      summary.reload();
    } catch (e) {
      setErr(extractErrorMessage(e, "Couldn’t save your preferences."));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="rap-pref-bar">
      <div className="rap-pref-bar-row">
        <Ic n="settings" s={16} c="text-slate-500" />
        <span className="text-slate-700">{summary.data?.summary ?? "Jobs based on your preferences"}</span>
        <button type="button" className="font-semibold text-link" onClick={edit}>
          {summary.data?.configured ? "Edit preferences" : "Set preferences"}
        </button>
      </div>
      <Modal open={open} onClose={() => setOpen(false)} title="Job preferences">
        <div className="grid gap-3 md:grid-cols-2">
          <Field label="Job titles (comma separated)">
            <input
              className={inputCls}
              value={f.titles.join(", ")}
              onChange={(e) => setF({ ...f, titles: list(e.target.value) })}
            />
          </Field>
          <Field label="Locations (comma separated)">
            <input
              className={inputCls}
              value={f.locations.join(", ")}
              onChange={(e) => setF({ ...f, locations: list(e.target.value) })}
            />
          </Field>
          <Field label="Workplace">
            <select
              className={inputCls}
              value={f.remote_scope}
              onChange={(e) => setF({ ...f, remote_scope: e.target.value as JobPref["remote_scope"] })}
            >
              <option value="remote">Remote only</option>
              <option value="hybrid">Hybrid or remote</option>
              <option value="any">Any</option>
            </select>
          </Field>
          <Field label="Minimum salary">
            <div className="flex gap-2">
              <input
                className={inputCls}
                type="number"
                min={0}
                value={f.min_salary ?? ""}
                onChange={(e) => setF({ ...f, min_salary: e.target.value ? Number(e.target.value) : null })}
              />
              <input
                className={cx(inputCls, "w-24")}
                value={f.currency}
                onChange={(e) => setF({ ...f, currency: e.target.value.toUpperCase() })}
              />
            </div>
          </Field>
        </div>
        <fieldset className="mt-3">
          <legend className="text-sm font-semibold text-slate-700">Job types</legend>
          <div className="mt-1 flex flex-wrap gap-3 text-sm">
            {["full-time", "part-time", "contract", "freelance", "internship", "temporary"].map((t) => (
              <label key={t} className="flex items-center gap-1">
                <input
                  type="checkbox"
                  checked={f.job_types.includes(t)}
                  onChange={(e) =>
                    setF({
                      ...f,
                      job_types: e.target.checked ? [...f.job_types, t] : f.job_types.filter((x) => x !== t),
                    })
                  }
                />
                {t.charAt(0).toUpperCase() + t.slice(1)}
              </label>
            ))}
          </div>
        </fieldset>
        <label className="mt-3 flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={f.notify_new_matches}
            onChange={(e) => setF({ ...f, notify_new_matches: e.target.checked })}
          />
          Tell me about new matching jobs
        </label>
        {err && (
          <p role="alert" className="mt-2 text-sm text-red-600">
            {err}
          </p>
        )}
        <div className="mt-4 flex justify-end gap-2">
          <Btn v="gray" onClick={() => setOpen(false)}>
            Cancel
          </Btn>
          <Btn v="primary" onClick={save} disabled={busy}>
            {busy ? "Saving…" : "Save preferences"}
          </Btn>
        </div>
      </Modal>
    </div>
  );
}
