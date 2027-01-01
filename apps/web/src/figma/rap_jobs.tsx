import { Photo, photoFor } from "@/components/Photo";
import { Art } from "@/components/Art";
import { useOutboundApply } from "./useOutboundApply";
import { jobPlace } from "@/lib/workStyle";
import { createPortal } from "react-dom";
import { usePanelSlot } from "./panel_slot";
import { ApplySuccess, type Applied } from "./ApplySuccess";
import { CoverDraftButton } from "./CoverDraft";
import { ScreeningField, type ScreeningQ } from "./ScreeningField";
import { JobDiscovery, JobOptions, savedFilters, type Search } from "./JobDiscovery";
import { ReviewTrustNote } from "./review_trust_note";
import { ProfileHistory } from "./ProfileHistory";
import { MemberLinks } from "./MemberLinks";
import { track } from "@/lib/analytics";
import { InviteBanner, InviteLink, PeopleYouMayKnow } from "./NetworkColdStart";
import { ErrorState, LoadingState } from "./NetworkStates";
import { FindGoogleContacts } from "./GoogleContacts";
import { JobSource } from "@/components/JobSource";
import { useCallback, useEffect, useRef, useState } from "react";
import api, { extractErrorMessage } from "@/lib/api";
import { resumeParseMessage, waitForResumeParse } from "@/lib/resumeParse";
import { ShareButtons } from "./ShareButtons";
import { JobFilterChips, JobFilterPanel } from "./JobFilters";
import { MyAnalyticsCard, useTrackView } from "./Analytics";
import { NetworkPeople } from "./NetworkPeople";
import { FriendlyEmpty } from "./FriendlyEmpty";
import { CompanySocialTabs, NetworkCatchUpTabs } from "./rap_social";
import { FollowButton, followersLabel, useFollowedCompanies } from "./CompanyFollow";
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
import { UpgradeLink, PromotionChip, PaidPlacements, ApplicationsLeft, paymentRequired } from "./rap_billing";
import { CompanyBranding, OpenToOpportunitiesBanner } from "./rap_billing_extras";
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
  displayName,
  UNNAMED,
  splitRunInHeadings,
} from "./live";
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
  Stars,
  cx,
  Field,
  inputCls,
  RichText,
  Notice,
  PageHeader,
} from "./rap_kit";

const BL = "var(--rap-primary)";
const LINK = "var(--rap-primary-text)";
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
  const [step, setStep] = useState(0);
  const [note, setNote] = useState("");
  // Screening answers (question id -> text) and attached file ids for this application.
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [attachIds, setAttachIds] = useState<string[]>([]);
  const myFilesQ = useApi<{ id: string; name: string; kind: string; mime: string | null }[]>(apply ? "/files" : null, {
    view: "mine",
    sort: "updated",
    limit: 50,
  });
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
  const matchQ = useApi<{
    overall_score: number;
    skill_score: number;
    experience_score: number;
    timezone_score: number;
    compensation_score: number;
    matching_skills: string[];
    missing_skills: string[];
  }>(engineer && sel ? `/matching/jobs/${sel.id}` : null);
  const similar = sel
    ? list.filter((j) => j.id !== sel.id && j.tags.some((t) => sel.tags.includes(t))).slice(0, 3)
    : [];
  const applicants = jobsQ.data?.find((j) => j.id === sel?.id)?.applicant_count;
  const steps = ["Contact info", "Resume", "Additional questions", "Review"];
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
    if (!user) {
      goRoute("login");
      return;
    }
    setApply(true);
    setStep(0);
    setNote("");
    setAnswers({});
    setAttachIds([]);
  };
  const questions: ScreeningQ[] = sel?.raw?.screening_questions ?? [];
  const missingRequired = questions.some((q) => q.required !== false && !(answers[q.id] ?? "").trim());
  const submit = async () => {
    if (!sel) return;
    try {
      await api.post(`/applications/jobs/${sel.id}`, {
        cover_note: note.trim() || undefined,
        answers: Object.entries(answers)
          .filter(([, a]) => a.trim())
          .map(([question_id, answer]) => ({ question_id, answer: answer.trim() })),
        attachment_ids: attachIds,
      });
      // A clear success screen with the way to the tracker (flows.md broken #9), not only a notice.
      setAppliedTo({ title: sel.t, company: sel.co });
      appsQ.reload();
      return;
    } catch (e) {
      // The weekly-limit 402 opens the upgrade sheet (rap_upgrade.tsx) instead of a notice.
      const code = (e as { response?: { data?: { code?: string } } })?.response?.data?.code;
      if (code !== "APPLICATION_LIMIT") setNotice(extractErrorMessage(e, "We couldn't submit your application."));
      if (paymentRequired(e)) setApplyLimit(true);
    }
    setApply(false);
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
      <div className="rap-member-heading rap-head-visual rap-head-slim" data-cat="blue">
        <div className="rap-head-copy">
          <h1>Search jobs</h1>
          <p>Remote, hybrid and on-site roles from employers and job boards, refreshed every few hours.</p>
        </div>
        <Art name="jobs" className="rap-head-art" />
      </div>
      {engineer && <PreferenceBar />}
      <div className="rap-jobs-search">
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
        >
          <div className="rap-search-field">
            <Ic n="search" s={18} />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder='Title, skill or company — "exact phrase"'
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
              disabled={saving || recent.loading || !!recent.error}
              onClick={() => saveSearch(true)}
              role="switch"
              aria-checked={!!alertSearch?.alerts}
              className="rap-pill-btn soft"
            >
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
                  <span className="rap-job-row-pic" aria-hidden="true">
                    <Photo name={photoFor(j.t, j.id)} sizes="110px" />
                  </span>
                  <span className="rap-job-row-text">
                    <span className="rap-job-row-title">{j.t}</span>
                    <span className="rap-job-row-co">{j.co}</span>
                    <span className="rap-job-row-loc">
                      {j.loc}
                      {j.type && ` (${j.type})`}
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
            <div className="rap-job-hero" aria-hidden="true">
              <Photo name={photoFor(sel.t, sel.id)} sizes="900px" />
            </div>
            <div className="rap-job-detail-co">
              {safeHref(sel.raw.company_logo) ? (
                <Av name={sel.co} s={56} src={safeHref(sel.raw.company_logo)} />
              ) : (
                <Lg name={sel.co} s={56} r={6} />
              )}
              <span>{sel.co}</span>
            </div>
            <h2 className="rap-job-detail-title">{sel.t}</h2>
            <p className="rap-job-detail-meta">
              {[
                jobPlace(sel.raw),
                sel.easy && applicants != null && applicants + " " + (applicants === 1 ? "applicant" : "applicants"),
                sel.post && `Posted ${sel.post}`,
              ]
                .filter(Boolean)
                .join(" · ")}
            </p>
            <ul className="rap-job-chips" aria-label="Job highlights">
              {[
                sel.type,
                sel.lvl,
                sel.pay,
              ]
                .filter(Boolean)
                .map((l) => (
                  <li key={l} className="rap-job-chip">
                    <Ic n="check" s={14} />
                    {l}
                  </li>
                ))}
            </ul>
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
                <div className="rap-job-match-head">
                  <h3>
                    <Ic n="spark" s={18} />
                    How you match
                  </h3>
                  {m && <span>{Math.round(m.overall_score)}%</span>}
                </div>
                {m ? (
                  <>
                    <div className="mt-3 grid grid-cols-2 gap-3 text-sm">
                      {[
                        ["Skills", m.skill_score],
                        ["Experience", m.experience_score],
                        ["Time zone", m.timezone_score],
                        ["Compensation", m.compensation_score],
                      ].map(([l, v]) => (
                        <div key={String(l)}>
                          <div className="mb-1 flex justify-between text-xs font-semibold text-slate-600">
                            <span>{l}</span>
                            <span>{Math.round(Number(v))}%</span>
                          </div>
                          <Bar v={Number(v)} c="bg-brand" />
                        </div>
                      ))}
                    </div>
                    {m.matching_skills.length > 0 && (
                      <p className="mt-3 text-sm text-emerald-700">
                        Strong: {m.matching_skills.slice(0, 4).join(", ")}.
                      </p>
                    )}
                    {m.missing_skills.length > 0 && (
                      <p className="text-sm text-amber-800">
                        Gap: {m.missing_skills.slice(0, 3).join(", ")} appear in the requirements but not on your
                        profile.
                      </p>
                    )}
                  </>
                ) : (
                  <p className="mt-3 text-sm text-slate-600">
                    {matchQ.loading
                      ? "Calculating your match…"
                      : statusOf(matchQ.error) === 404
                        ? "Complete your professional profile to see how you match this role."
                        : "Your match isn’t available right now."}
                  </p>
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
                    {j.t} · {j.co}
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
      <Modal open={apply && !!sel && !appliedTo} onClose={() => setApply(false)} title={"Apply to " + (sel?.co ?? "")}>
        <div className="mb-4">
          <Bar v={((step + 1) / steps.length) * 100} c="bg-brand" />
          <p className="mt-1 text-xs font-semibold text-slate-500">
            Step {step + 1} of {steps.length} - {steps[step]}
          </p>
        </div>
        {step === 0 && (
          <div className="space-y-3">
            <div className="flex items-center gap-3">
              <Av name={user?.full_name || "You"} s={56} src={user?.avatar_url} />
              <div>
                <p className="font-bold">{displayName(user)}</p>
                <p className="text-sm text-slate-500">{user?.email}</p>
              </div>
            </div>
            <p className="text-sm text-slate-500">The company sees your profile and contact email.</p>
            <ApplicationsLeft />
          </div>
        )}
        {step === 1 && (
          <div className="space-y-3">
            <p className="text-sm text-slate-600">Your application uses the resume and details on your profile.</p>
            <Btn
              v="outline"
              full
              icon="plus"
              onClick={() => {
                setApply(false);
                goRoute("profile");
              }}
            >
              Update my profile or resume
            </Btn>
          </div>
        )}
        {step === 2 && (
          <div className="space-y-3">
            {questions.map((q) => (
              <Field key={q.id} label={`${q.question}${q.required === false ? " (optional)" : ""}`}>
                <ScreeningField
                  q={q}
                  value={answers[q.id] ?? ""}
                  onChange={(v) => setAnswers((a) => ({ ...a, [q.id]: v }))}
                  files={(myFilesQ.data ?? []).filter((f) => f.kind === "file").slice(0, 50)}
                  className={cx(inputCls, q.type && q.type !== "text" ? "" : "h-auto py-2")}
                />
              </Field>
            ))}
            <Field label="Attach files (optional, up to 3)">
              <div className="space-y-1" data-testid="apply-attachments">
                {(myFilesQ.data ?? [])
                  .filter((f) => f.kind === "file")
                  .slice(0, 20)
                  .map((f) => {
                    const on = attachIds.includes(f.id);
                    return (
                      <label key={f.id} className="flex items-center gap-2 text-sm">
                        <input
                          type="checkbox"
                          checked={on}
                          disabled={!on && attachIds.length >= 3}
                          onChange={() => setAttachIds((ids) => (on ? ids.filter((x) => x !== f.id) : [...ids, f.id]))}
                        />
                        <span className="truncate">{f.name}</span>
                      </label>
                    );
                  })}
                {myFilesQ.loading ? (
                  "Loading files…"
                ) : myFilesQ.error ? (
                  <button onClick={myFilesQ.reload}>Couldn’t load files. Retry</button>
                ) : null}
                {!myFilesQ.loading && !myFilesQ.error && !(myFilesQ.data ?? []).some((f) => f.kind === "file") && (
                  <p className="text-sm text-slate-500">Upload a CV or portfolio in Files to attach it here.</p>
                )}
              </div>
            </Field>
            <Field label="Cover note (optional)">
              <textarea
                rows={4}
                maxLength={2000}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                className={cx(inputCls, "h-auto py-2")}
                placeholder="Why you are a strong fit"
              />
              <CoverDraftButton jobId={String(sel.id)} hasText={!!note.trim()} onDraft={setNote} />
            </Field>
          </div>
        )}
        {step === 3 && (
          <div className="space-y-2 text-sm">
            <p className="font-bold">Review your application</p>
            {[
              ["Role", sel?.t ?? ""],
              ["Contact", user?.email ?? ""],
              ["Cover note", note.trim() ? note.trim().slice(0, 60) : "None"],
              [
                "Answers",
                questions.length
                  ? `${questions.filter((q) => (answers[q.id] ?? "").trim()).length} of ${questions.length}`
                  : "None asked",
              ],
              ["Attachments", attachIds.length ? `${attachIds.length} file${attachIds.length > 1 ? "s" : ""}` : "None"],
              ["Match", m ? Math.round(m.overall_score) + "%" : "—"],
            ].map(([k, v]) => (
              <div key={k} className="flex justify-between gap-4 border-b border-slate-100 py-2">
                <span className="shrink-0 text-slate-500">{k}</span>
                <span className="min-w-0 break-words text-right font-semibold">{v}</span>
              </div>
            ))}
          </div>
        )}
        <div className="mt-6 flex justify-between">
          {step > 0 ? (
            <Btn v="outline" onClick={() => setStep(step - 1)}>
              Back
            </Btn>
          ) : (
            <span />
          )}
          {step < 3 ? (
            <Btn onClick={() => setStep(step + 1)} disabled={step === 2 && missingRequired}>
              Next
            </Btn>
          ) : (
            <Btn onClick={submit}>Submit application</Btn>
          )}
        </div>
      </Modal>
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
export function Profile() {
  // Live: the signed-in engineer's profile (/engineers/me) with edit, resume upload, AI review, trust reviews.
  const { user } = useAuth();
  const q = useApi<any>(isMember(user) ? "/engineers/me" : null);
  const conns = useApi<any[]>(user ? "/connections" : null, { status: "ACCEPTED", limit: 200 });
  const reviews = useApi<any[]>(user ? `/trust/reviews/${user.id}` : null);
  // Open invitations in either direction: neither is a person you "may know".
  const pending = useApi<any[]>(user ? "/connections" : null, { status: "PENDING", limit: 200 });
  const people = useApi<any[]>("/engineers", { limit: 8 });
  const aiUse = useApi<{
    calls_used_this_week: number;
    weekly_call_allowance: number | null;
    pack_tokens_remaining: number;
  }>(user ? "/auth/me/ai-usage" : null);
  const [editing, setEditing] = useState(false);
  const [f, setF] = useState<any>({});
  const [busy, setBusy] = useState("");
  const [notice, setNotice] = useState("");
  const p = q.data;
  if (q.loading && !p)
    return (
      <div className="mx-auto max-w-[1200px]">
        <Card c="rounded-lg p-10 text-center text-slate-500">Loading your profile…</Card>
      </div>
    );
  if (!p) {
    const who = user?.full_name || "Your name";
    const build = () => goRoute("onboarding");
    const sections: [title: string, text: string, icon: string][] = [
      ["About", "Write a short summary of your experience and what you want next.", "user"],
      ["Experience", "Add the roles you have held so companies can see your background.", "briefcase"],
      ["Skills", "List the skills you want to be found for.", "spark"],
    ];
    return (
      <div className="rap-li-profile py-2">
        <div className="mx-auto grid max-w-[1128px] grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
          <main className="min-w-0 space-y-3">
            <Card p={false} c="overflow-hidden">
              <div className="rap-li-cover"><Photo name="watercolour" sizes="1128px" /></div>
              <div className="px-6 pb-6">
                <div className="-mt-16 mb-3">
                  <span className="inline-block rounded-full border-4 border-surface bg-surface">
                    <Av name={who} s={136} src={user?.avatar_url} />
                  </span>
                </div>
                <h1 className="!text-2xl">{who}</h1>
                <p className="mt-1 text-slate-500">Add a headline so people know what you do</p>
                <div className="mt-4 flex flex-wrap gap-2">
                  <Btn onClick={build}>Build my profile</Btn>
                  <Btn v="outline" icon="upload" onClick={build}>
                    Import from résumé
                  </Btn>
                </div>
                <div className="mt-5 rounded-lg bg-slate-50 p-4">
                  <div className="flex items-center justify-between gap-3 text-sm">
                    <b>Profile strength</b>
                    <span className="text-slate-500">Not started</span>
                  </div>
                  <progress
                    aria-label="Profile strength"
                    value={0}
                    max={100}
                    className="rap-start-progress mt-2 w-full"
                  />
                  <p className="mt-2 text-[13px] text-slate-500">
                    Members with a headline, experience and five skills get AI-matched jobs and show up in searches.
                  </p>
                </div>
              </div>
            </Card>
            {sections.map(([title, text, icon]) => (
              <Card key={title} c="p-6">
                <div className="rap-profile-section-row flex items-start justify-between gap-4">
                  <div className="flex items-start gap-3">
                    <span className="flex h-10 w-10 flex-none items-center justify-center rounded-full bg-slate-100 text-slate-600">
                      <Ic n={icon} s={20} />
                    </span>
                    <div>
                      <h2 className="!text-xl">{title}</h2>
                      <p className="mt-1 text-sm text-slate-500">{text}</p>
                    </div>
                  </div>
                  <Btn v="outline" sm icon="plus" onClick={build}>
                    Add
                  </Btn>
                </div>
              </Card>
            ))}
          </main>
          <aside className="space-y-3" aria-label="Why complete your profile">
            <Card>
              <h2 className="text-[17px] font-bold">What a complete profile gets you</h2>
              <ul className="mt-3 space-y-3 text-sm">
                {(
                  [
                    ["spark", "Jobs and projects matched to your skills, with the reasons for each match"],
                    ["search", "Found by companies and clients searching for your skills"],
                    ["zap", "Easy Apply with the profile you already have"],
                  ] as const
                ).map(([icon, text]) => (
                  <li key={icon} className="flex gap-3">
                    <span className="flex h-8 w-8 flex-none items-center justify-center rounded-full bg-brand-soft text-link">
                      <Ic n={icon} s={16} />
                    </span>
                    <span className="text-slate-700">{text}</span>
                  </li>
                ))}
              </ul>
            </Card>
            <Card>
              <h2 className="text-[17px] font-bold">Start from your résumé</h2>
              <p className="mt-1 text-sm text-slate-600">
                Upload a PDF or Word résumé and review the details AI fills in. Nothing is published until you save.
              </p>
              <Btn v="gray" full c="mt-3" icon="upload" onClick={build}>
                Upload résumé
              </Btn>
            </Card>
          </aside>
        </div>
      </div>
    );
  }
  const name = p.full_name || user?.full_name || "Your name";
  const startEdit = () => {
    setF({
      headline: p.headline || "",
      primary_role: p.primary_role || "",
      location: p.location || "",
      bio: p.bio || "",
      skills: (p.skills || []).join(", "),
      hourly_rate: p.hourly_rate ?? "",
    });
    setEditing(true);
  };
  const run = async (key: string, fn: () => Promise<unknown>, ok: string) => {
    setBusy(key);
    setNotice("");
    try {
      await fn();
      q.reload();
      setNotice(ok);
    } catch (e) {
      setNotice(extractErrorMessage(e, "That didn't work. Please try again."));
    } finally {
      setBusy("");
    }
  };
  const save = () =>
    run(
      "save",
      () =>
        api
          .put("/engineers/me", {
            headline: f.headline.trim() || null,
            primary_role: f.primary_role.trim() || null,
            location: f.location.trim() || null,
            bio: f.bio.trim() || null,
            skills: f.skills
              .split(",")
              .map((s: string) => s.trim())
              .filter(Boolean),
            hourly_rate: f.hourly_rate === "" ? null : Number(f.hourly_rate),
          })
          .then(() => setEditing(false)),
      "Profile updated",
    );
  const upload = (file: File) => {
    const form = new FormData();
    form.append("file", file);
    setBusy("resume");
    setNotice("");
    return api
      .post("/engineers/me/resume", form, { headers: { "Content-Type": "multipart/form-data" }, timeout: 90_000 })
      .then(async (up) => {
        // A-07: the AI reading runs on the worker; wait for it, then show what happened.
        if (up.data?.ai_parse_status === "processing") {
          setNotice(resumeParseMessage("processing"));
          const { status } = await waitForResumeParse();
          setNotice(resumeParseMessage(status));
        } else {
          setNotice(up.data?.message || resumeParseMessage(up.data?.ai_parse_status));
        }
        q.reload();
      })
      .catch((e) => setNotice(extractErrorMessage(e, "That didn't work. Please try again.")))
      .finally(() => setBusy(""));
  };
  const known = new Set(
    [...(conns.data ?? []), ...(Array.isArray(pending.data) ? pending.data : [])].flatMap((c: any) => [
      c.sender_id,
      c.receiver_id,
    ]),
  );
  const suggest = (people.data ?? [])
    // Never suggest yourself: compare with your own profile too (the sign-in id can differ from the app id).
    .filter(
      (e: any) =>
        e.user_id !== user?.id &&
        e.id !== q.data?.id &&
        e.user_id !== q.data?.user_id &&
        !known.has(e.user_id) &&
        displayName(e) !== UNNAMED,
    )
    .slice(0, 5);
  const openPerson = (id: string) => {
    goRoute(`engineer/${encodeURIComponent(String(id))}`);
  };
  return (
    <div className="rap-li-profile">
      <div className="mx-auto grid max-w-[1200px] gap-4 grid-cols-1 xl:grid-cols-[minmax(0,1fr)_320px]">
        <main className="min-w-0 space-y-3">
          <OpenToOpportunitiesBanner
            open={p.is_open_to_work === true}
            onOptIn={() =>
              run("open", () => api.put("/engineers/me", { is_open_to_work: true }), "You’re now open to opportunities")
            }
          />
          <Card p={false} c="overflow-hidden rounded-lg">
            <div className="rap-li-cover"><Photo name="watercolour" sizes="1128px" /></div>
            <div className="relative px-6 pb-6">
              <div className="-mt-20 flex justify-between">
                <div className="rap-li-avatar self-start rounded-full border-4 border-surface bg-surface">
                  <Av name={name} s={152} src={user?.avatar_url} />
                </div>
                <button
                  aria-label="Edit intro"
                  onClick={startEdit}
                  className="mt-24 rounded-full p-2 hover:bg-slate-100"
                >
                  <Ic n="edit" />
                </button>
              </div>
              <div className="mt-2 grid gap-4 grid-cols-1 md:grid-cols-[1fr_220px]">
                <div>
                  <h1 className="text-2xl font-black">
                    {name}
                    {p.is_verified && (
                      <span className="ml-1 rounded bg-brand-soft px-1.5 py-0.5 align-middle text-xs font-bold text-link">
                        Verified
                      </span>
                    )}
                  </h1>
                  <p className="text-lg">{p.headline || "Add a headline so people know what you do"}</p>
                  <p className="mt-1 text-sm text-slate-500">
                    {p.location || "Location not set"}
                    {user?.email && (
                      <>
                        {" · "}
                        <a className="rap-li-contact" href={`mailto:${user.email}`}>
                          Contact info
                        </a>
                      </>
                    )}
                  </p>
                  <p className="mt-1 text-sm font-bold" style={{ color: LINK }}>
                    {(conns.data ?? []).length} connection{conns.data?.length === 1 ? "" : "s"}
                  </p>
                </div>
                {p.primary_role && (
                  <div className="flex items-start gap-3">
                    <Lg name={p.primary_role} s={40} r={4} />
                    <span className="text-sm font-semibold">
                      {p.primary_role}
                      {p.years_of_experience ? (
                        <span className="block font-normal text-slate-500">{p.years_of_experience} years</span>
                      ) : null}
                    </span>
                  </div>
                )}
              </div>
              <div className="rap-li-actions mt-4 flex flex-wrap gap-2">
                <Btn
                  c="!px-5"
                  onClick={() =>
                    run(
                      "open",
                      () => api.put("/engineers/me", { is_open_to_work: p.is_open_to_work === false }),
                      p.is_open_to_work === false ? "You’re now open to work" : "Open to work turned off",
                    )
                  }
                >
                  {p.is_open_to_work === false ? "Open to work" : "Pause open to work"}
                </Btn>
                <Btn v="outline" onClick={startEdit}>
                  Edit profile
                </Btn>
                <label className="inline-flex h-9 cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-[var(--rap-surface-3)] px-4 text-[15px] font-semibold text-[var(--rap-text)] hover:bg-[var(--rap-surface-pressed)] focus-within:outline-2 focus-within:outline-offset-2">
                  {busy === "resume" ? "Uploading…" : p.resume_url ? "Replace resume" : "Upload resume"}
                  <input
                    type="file"
                    accept=".pdf,.docx"
                    className="sr-only"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) upload(file);
                      e.target.value = "";
                    }}
                  />
                </label>
                {p.resume_url && (
                  <a
                    className="rap-member-resume"
                    href={safeHref(p.resume_url)}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    View resume
                  </a>
                )}
              </div>
              <MemberLinks label="Profile shortcuts" routes={["network", "recs", "settings"]} />
              {p.is_open_to_work !== false && (
                <div className="mt-4 rounded-lg bg-brand-soft p-3 text-sm">
                  <p className="font-bold">Open to work</p>
                  <p>
                    {[p.primary_role, p.remote_preference, p.availability].filter(Boolean).join(" · ") ||
                      "Tell companies what you’re looking for"}
                  </p>
                  <button
                    className="font-bold"
                    style={{ color: LINK }}
                    onClick={() => {
                      goRoute("onboarding");
                    }}
                  >
                    Edit preferences
                  </button>
                </div>
              )}
            </div>
          </Card>
          <MyAnalyticsCard focus="profile" />
          <Card c="rounded-lg">
            <p className="text-xl font-bold">Profile strength</p>
            <p className="flex items-center gap-1 text-xs text-slate-500">
              <Ic n="eye" s={12} />
              Private to you
            </p>
            <div className="mt-3">
              <Bar v={p.profile_score || 0} />
              <p className="mt-1 text-sm text-slate-600">{Math.round(p.profile_score || 0)}% complete</p>
            </div>
          </Card>
          <Card c="rounded-lg">
            <div className="flex items-center justify-between">
              <p className="text-xl font-bold">About</p>
              <button aria-label="Edit about" onClick={startEdit} className="rap-li-pencil">
                <Ic n="edit" c="text-slate-500" />
              </button>
            </div>
            <p className="mt-2 whitespace-pre-line text-[15px] leading-6 text-slate-700">
              {p.bio || "Share a short summary of your background and what you want to work on next."}
            </p>
          </Card>
          <Card c="rounded-lg border-accent/30 bg-accent-soft">
            <div className="flex items-center justify-between">
              <p className="flex items-center gap-2 text-lg font-black text-accent">
                <Ic n="spark" />
                AI profile summary
              </p>
            </div>
            <p className="mt-2 text-sm text-slate-700">
              {p.ai_summary || "Get an AI review of your profile with suggestions that improve your matches."}
            </p>
            {(p.missing_skills || []).length > 0 && (
              <p className="mt-2 text-sm text-slate-700">
                <b>Suggested skills:</b> {p.missing_skills.join(", ")}
              </p>
            )}
            <div className="mt-3 flex gap-2">
              <Btn
                sm
                onClick={() =>
                  run(
                    "ai",
                    async () => {
                      try {
                        await api.post("/engineers/me/ai-enhance");
                      } finally {
                        aiUse.reload();
                      }
                    },
                    "AI review updated",
                  )
                }
              >
                {busy === "ai" ? "Reviewing…" : p.ai_summary ? "Refresh AI review" : "Review my profile with AI"}
              </Btn>
              <Btn sm v="line" onClick={startEdit}>
                Edit profile
              </Btn>
            </div>
            {aiUse.data?.weekly_call_allowance != null && (
              <p className="mt-2 text-xs text-slate-500" data-testid="ai-calls-left">
                AI calls this week: {aiUse.data.calls_used_this_week} of {aiUse.data.weekly_call_allowance} used
                {aiUse.data.pack_tokens_remaining > 0 &&
                  ` · ${aiUse.data.pack_tokens_remaining.toLocaleString()} AI credit tokens left`}
                {aiUse.data.calls_used_this_week >= aiUse.data.weekly_call_allowance && (
                  <>
                    {" "}
                    · <UpgradeLink text="Upgrade to Plus" plan="launch_plus_monthly" />
                  </>
                )}
              </p>
            )}
          </Card>
          <ProfileHistory section="experience" rows={p.experience ?? []} reload={q.reload} />
          <ProfileHistory section="education" rows={p.education ?? []} reload={q.reload} />
          <Card c="rounded-lg">
            <div className="flex items-center justify-between">
              <p className="text-xl font-bold">Skills</p>
              <button aria-label="Edit skills" onClick={startEdit} className="rap-li-pencil">
                <Ic n="edit" c="text-slate-500" />
              </button>
            </div>
            {uniqueSkills(p.skills).map((s: string) => (
              <div key={s} className="mt-3 border-b border-slate-100 pb-3">
                <p className="font-bold">{s}</p>
              </div>
            ))}
            {!(p.skills || []).length && (
              <p className="mt-2 text-sm text-slate-500">Add skills so we can match you to the right roles.</p>
            )}
          </Card>
          <Card c="rounded-lg">
            <p className="text-xl font-bold">Activity</p>
            <p className="text-sm font-semibold" style={{ color: LINK }}>
              {(conns.data ?? []).length} connection{conns.data?.length === 1 ? "" : "s"}
            </p>
            <p className="mt-2 text-sm text-slate-600">Posts you share appear in your network’s feed.</p>
            <Btn sm v="outline" c="mt-3" onClick={() => goRoute("home")}>
              Start a post
            </Btn>
          </Card>
          <Card c="rounded-lg">
            <p className="text-xl font-bold">Recommendations</p>
            {(reviews.data ?? []).slice(0, 5).map((r: any) => (
              <div key={r.id} className="mt-3 flex gap-3">
                <Av name={r.reviewer?.full_name || "Reviewer"} s={48} />
                <div>
                  <p className="font-bold">{r.reviewer?.full_name || "Project partner"}</p>
                  <Stars v={r.rating} />
                  <p className="mt-1 text-sm text-slate-700">{r.comment}</p>
                  <ReviewTrustNote review={r} />
                </div>
              </div>
            ))}
            {!(reviews.data ?? []).length && (
              <p className="mt-2 text-sm text-slate-500">
                Reviews from companies you deliver projects for will appear here.
              </p>
            )}
          </Card>
        </main>
        <aside className="space-y-3">
          <Card c="rounded-lg">
            <p className="font-bold">Public profile and URL</p>
            <button className="text-sm" style={{ color: LINK }} onClick={() => openPerson(p.id)}>
              View as others see it
            </button>
            <div className="my-3 border-t border-slate-100" />
            <p className="font-bold">Rate</p>
            <p className="text-sm text-slate-500">{p.hourly_rate != null ? `$${p.hourly_rate}/hr` : "Not set"}</p>
          </Card>
          {suggest.length > 0 && (
            <Card c="rounded-lg">
              <p className="mb-2 text-lg font-bold">People you may know</p>
              {suggest.map((e: any) => (
                <div key={e.id} className="flex gap-3 border-b border-slate-100 py-3 last:border-0">
                  <Av name={displayName(e)} s={48} />
                  <div className="flex-1">
                    <button onClick={() => openPerson(e.id)} className="font-bold leading-tight hover:underline">
                      {displayName(e)}
                    </button>
                    <p className="text-xs text-slate-500">{e.headline || e.primary_role}</p>
                    <Btn
                      v="line"
                      sm
                      c="mt-2"
                      icon="plus"
                      onClick={() =>
                        run(
                          "c" + e.id,
                          () => api.post("/connections", { receiver_id: e.user_id }),
                          "Connection request sent",
                        ).then(() => pending.reload())
                      }
                    >
                      Connect
                    </Btn>
                  </div>
                </div>
              ))}
            </Card>
          )}
        </aside>
      </div>
      <Modal open={editing} onClose={() => setEditing(false)} title="Edit intro">
        <div className="space-y-3">
          {[
            ["headline", "Headline"],
            ["primary_role", "Primary role"],
            ["location", "Location"],
            ["skills", "Skills, separated by commas"],
            ["hourly_rate", "Hourly rate (USD)"],
          ].map(([k, l]) => (
            <Field key={k} label={l}>
              <input className={inputCls} value={f[k] ?? ""} onChange={(e) => setF({ ...f, [k]: e.target.value })} />
            </Field>
          ))}
          <Field label="About">
            <textarea
              rows={4}
              className={cx(inputCls, "h-auto py-2")}
              value={f.bio ?? ""}
              onChange={(e) => setF({ ...f, bio: e.target.value })}
            />
          </Field>
          <div className="flex justify-end gap-2">
            <Btn v="gray" onClick={() => setEditing(false)}>
              Cancel
            </Btn>
            <Btn onClick={save}>{busy === "save" ? "Saving…" : "Save"}</Btn>
          </div>
        </div>
      </Modal>
      <Notice text={notice} onDismiss={() => setNotice("")} />
    </div>
  );
}

type NetworkView = "connections" | "invitations" | "suggestions";
export function Network({ view = "connections" }: { view?: NetworkView } = {}) {
  const header =
    view === "connections" ? (
      <PageHeader art="network" title="My network" sub="Your connections, invitations and the people you may know" />
    ) : view === "suggestions" ? (
      <PageHeader
        art="network"
        title="People you may know"
        sub="Suggested from your skills, location, communities and shared connections"
        actions={
          <Btn v="gray" icon="search" onClick={() => goRoute("engineers")}>
            Browse everyone
          </Btn>
        }
      />
    ) : (
      <PageHeader art="network" title="Invitations" sub="Connection requests you have received and sent" />
    );
  return view === "connections" ? (
    <>
      {header}
      <NetworkCatchUpTabs>
        <NetworkContent view={view} />
      </NetworkCatchUpTabs>
    </>
  ) : (
    <>
      {header}
      <NetworkContent view={view} />
    </>
  );
}

function NetworkContent({ view }: { view: NetworkView }) {
  // Live: real invitations, connections, suggestions (/connections, /engineers).
  const { user } = useAuth();
  const conns = useApi<any[]>(user ? "/connections" : null, { limit: 200 });
  const [notice, setNotice] = useState("");
  const [responding, setResponding] = useState<string | null>(null);
  const all = conns.data ?? [];
  const inv = all.filter((c: any) => c.status === "PENDING" && c.receiver_id === user?.id);
  const accepted = all
    .filter((c: any) => c.status === "ACCEPTED")
    .map((c: any) => (c.sender_id === user?.id ? c.receiver : c.sender))
    .filter((p: any, i: number, list: any[]) => p && list.findIndex((q: any) => q?.id === p.id) === i);
  const pendingOut = new Set(
    all.filter((c: any) => c.status === "PENDING" && c.sender_id === user?.id).map((c: any) => c.receiver_id),
  );
  const suggestionsQuery = useApi<any[]>(user ? "/engineers" : null, { limit: 12 });
  // Anyone you're connected to, or who invited you, is not a suggestion.
  const connectedIds = new Set<string>(
    all
      .filter((c: any) => c.status === "ACCEPTED" || (c.status === "PENDING" && c.receiver_id === user?.id))
      .map((c: any) => (c.sender_id === user?.id ? c.receiver_id : c.sender_id)),
  );
  const respond = async (id: string, status: string) => {
    if (responding) return;
    setResponding(id);
    try {
      await api.patch(`/connections/${id}`, { status });
      conns.reload();
    } catch (e) {
      setNotice(extractErrorMessage(e, "Couldn't update that invitation."));
    } finally {
      setResponding(null);
    }
  };
  const open = (id?: string | null) => {
    if (!id) return;
    goRoute(`engineer/${encodeURIComponent(String(id))}`);
  };
  return (
    <div className="rap-network">
      {/* One navigation per page (D-30): the section rail lists these screens, so the page no longer
          repeats them in a "Manage my network" panel. */}
      <div>
        <section className="min-w-0 space-y-3">
          <InviteBanner onNotice={setNotice} />
          {!!conns.error && !conns.data && <ErrorState text="We couldn’t load your network." retry={conns.reload} />}
          {conns.loading && !conns.data && <LoadingState text="Loading your network…" />}
          {(view === "invitations" || (view === "connections" && inv.length > 0)) && (
            <Card c="rounded-lg" p={false}>
              <div className="flex items-center justify-between p-4">
                <p className="font-bold">Invitations ({inv.length})</p>
              </div>
              {inv.map((c: any) => (
                <div key={c.id} className="rap-invite-row">
                  <Av name={displayName(c.sender)} s={64} />
                  <div className="min-w-0 flex-1">
                    <button onClick={() => open(c.sender?.engineer_profile_id)} className="font-bold hover:underline">
                      {displayName(c.sender)}
                    </button>
                    <p className="text-sm text-slate-500">
                      {c.sender?.headline ||
                        (c.sender?.role === "COMPANY" ? "Hiring on Remote AI Platform" : "Remote AI Platform member")}
                    </p>
                  </div>
                  <div className="rap-invite-actions">
                    <Btn
                      v="ghost"
                      disabled={responding === c.id}
                      aria-label={`Ignore invitation from ${displayName(c.sender)}`}
                      onClick={() => respond(c.id, "REJECTED")}
                    >
                      Ignore
                    </Btn>
                    <Btn
                      v="outline"
                      disabled={responding === c.id}
                      aria-label={`Accept invitation from ${displayName(c.sender)}`}
                      onClick={() => respond(c.id, "ACCEPTED")}
                    >
                      Accept
                    </Btn>
                  </div>
                </div>
              ))}
              {!inv.length && (
                <div className="border-t border-slate-100 p-4">
                  <FriendlyEmpty
                    tone="purple"
                    icon="users"
                    title="You’re all caught up"
                    body="New connection invitations will appear here. Meet professionals who share your interests and grow your network at your own pace."
                    action={<Btn onClick={() => goRoute("suggestions")}>Discover professionals</Btn>}
                  />
                  <div className="border-t border-slate-100 pt-4">
                    <h3 className="font-semibold">Make a meaningful introduction</h3>
                    <p className="mt-1 text-sm text-slate-500">
                      Start with colleagues and people you know, or join a community around the work you care about.
                    </p>
                  </div>
                </div>
              )}
            </Card>
          )}
          {view === "invitations" && <PeopleYouMayKnow onNotice={setNotice} />}
          {view === "invitations" && pendingOut.size > 0 && (
            <p className="text-sm text-slate-500">
              You have {pendingOut.size} sent {pendingOut.size === 1 ? "invitation" : "invitations"} awaiting a
              response.
            </p>
          )}
          {view !== "invitations" && user && (
            <NetworkPeople
              full={view === "suggestions"}
              exclude={connectedIds}
              pendingOut={pendingOut}
              onSent={conns.reload}
              onNotice={setNotice}
            />
          )}
          {view === "connections" && accepted.length > 0 && (
            <Card c="rounded-lg" p={false}>
              <p className="p-4 font-bold">Your connections ({accepted.length})</p>
              {accepted.map((p: any) => (
                <div key={p.id} className="flex items-center gap-3 border-t border-slate-100 p-4">
                  <Av name={displayName(p)} s={48} />
                  <div className="min-w-0 flex-1">
                    <button onClick={() => open(p.engineer_profile_id)} className="font-bold hover:underline">
                      {displayName(p)}
                    </button>
                    {p.headline && <p className="truncate text-sm text-slate-500">{p.headline}</p>}
                  </div>
                  <Btn
                    v="outline"
                    sm
                    icon="chat"
                    aria-label={`Message ${displayName(p)}`}
                    onClick={() => {
                      sessionStorage.setItem("rap-contact-id", p.id);
                      goRoute("messenger");
                    }}
                  >
                    Message
                  </Btn>
                </div>
              ))}
            </Card>
          )}
          {user ? (
            <Card c="overflow-hidden" p={false}>
              <InviteLink onNotice={setNotice} />
              <FindGoogleContacts onNotice={setNotice} />
            </Card>
          ) : null}
        </section>
      </div>
      <Notice text={notice} onDismiss={() => setNotice("")} />
    </div>
  );
}

export function Company() {
  // Live: /companies/{id} and its real postings (/jobs/company/{id}).
  const [id] = useState(
    () => new URLSearchParams(window.location.search).get("id") || sessionStorage.getItem("rap-company-id") || "",
  );
  const q = useApi<any>(id ? `/companies/${id}` : null);
  const jobs = useApi<any[]>(id ? `/jobs/company/${id}` : null, { limit: 50 });
  const others = useApi<any[]>("/companies/public", { limit: 6 });
  const [tab, setTab] = useState("Home");
  const [followers, setFollowers] = useState<number | null>(null);
  const followed = useFollowedCompanies();
  const c = q.data;
  if (!id || q.error)
    return (
      <div className="mx-auto max-w-[1200px]">
        <Card c="rounded-lg p-10 text-center">
          <h2>Company not found</h2>
          <p className="mt-2 text-slate-500">This company page isn’t available or may have been removed.</p>
          <Btn
            c="mt-4"
            onClick={() => {
              goRoute("companies");
            }}
          >
            Browse companies
          </Btn>
        </Card>
      </div>
    );
  if (!c)
    return (
      <div className="mx-auto max-w-[1200px]">
        <Card c="rounded-lg">
          <LoadingState text="Loading company…" c="justify-center" />
        </Card>
      </div>
    );
  const open = (jobs.data ?? []).filter((j: any) => j.is_active !== false).map(toFigmaJob);
  const visit = (cid: string) => {
    sessionStorage.setItem("rap-company-id", cid);
    window.location.reload();
  };
  const overview = (
    <Card c="rounded-lg">
      <p className="text-xl font-bold">Overview</p>
      <p className="mt-2 whitespace-pre-line text-[15px] leading-6 text-slate-700">
        {c.description || "This company hasn’t added a description yet."}
      </p>
      {c.verified_domain && (
        <p className="mt-3 flex flex-wrap items-center gap-2 text-sm">
          <Tag v="green">{c.domain_method === "email" ? "Company email confirmed" : "Domain confirmed"}</Tag>
          <span>
            <b>{c.verified_domain}</b> {c.domain_verified_at && new Date(c.domain_verified_at).toLocaleDateString()}
          </span>
        </p>
      )}
      <div className="mt-3">
        <ShareButtons
          url={`${window.location.origin}/companies/${c.id}`}
          title={`${c.name} on Remote AI Platform`}
          label="Share company"
        />
      </div>
      <div className="mt-4 grid auto-cols-fr grid-flow-col gap-3 text-center">
        {[
          ...(c.is_verified ? [["Verified", "Company"]] : []),
          [c.company_size || "—", "Employees"],
          [String(open.length), "Open roles"],
        ].map((s) => (
          <div key={s[1]} className="rounded-lg bg-slate-50 p-3">
            <p className="text-xl font-black">{s[0]}</p>
            <p className="text-xs text-slate-500">{s[1]}</p>
          </div>
        ))}
      </div>
      {(c.tech_stack || []).length > 0 && (
        <div className="mt-4 flex flex-wrap gap-2">
          {c.tech_stack.map((t: string) => (
            <Tag key={t} t="blue">
              {t}
            </Tag>
          ))}
        </div>
      )}
    </Card>
  );
  const jobsCard = (
    <Card c="rounded-lg" p={false}>
      <p className="p-4 text-xl font-bold">Recently posted jobs</p>
      {open.map((j) => (
        <div key={j.id} className="flex items-center gap-3 border-t border-slate-100 p-4">
          <Lg name={j.co} s={48} r={4} />
          <div className="flex-1">
            <p className="font-bold" style={{ color: LINK }}>
              {j.t}
            </p>
            <p className="text-sm text-slate-500">{[j.loc, j.pay].filter(Boolean).join(" · ")}</p>
          </div>
          <Btn
            v="outline"
            sm
            onClick={() => {
              localStorage.setItem("rap-selected-job", j.id);
              goRoute("jobs");
            }}
          >
            Apply
          </Btn>
        </div>
      ))}
      {!open.length && <p className="border-t border-slate-100 p-4 text-sm text-slate-500">No open roles right now.</p>}
    </Card>
  );
  return (
    <div className="bg-slate-100 py-5">
      <div className="mx-auto grid max-w-[1200px] gap-4 grid-cols-1 xl:grid-cols-[minmax(0,1fr)_300px]">
        <main className="min-w-0 space-y-3">
          <Card p={false} c="overflow-hidden rounded-lg">
            <div className="rap-company-cover h-40"><Photo name={photoFor([c.industry, c.name].join(" "), c.name)} sizes="860px" /></div>
            <div className="px-6 pb-2">
              <div className="-mt-12 rounded-lg border-4 border-surface bg-surface inline-block">
                <Lg name={c.name} s={96} r={6} />
              </div>
              <h1 className="mt-2 text-2xl font-black">{c.name}</h1>
              <p className="mt-1 text-sm text-slate-500">
                {[c.industry, c.location, c.company_size ? `${c.company_size} employees` : null]
                  .filter(Boolean)
                  .join(" · ")}
                {followers !== null && <> · {followersLabel(followers)}</>}
              </p>
              <div className="my-3 flex flex-wrap gap-2">
                <FollowButton companyId={c.id} name={c.name} onChange={(s) => setFollowers(s.followers)} />
                {c.website && (
                  <a href={safeHref(c.website)} target="_blank" rel="noopener noreferrer">
                    <Btn v="outline" icon="external">
                      Visit website
                    </Btn>
                  </a>
                )}
                {open.length > 0 && <Btn onClick={() => setTab("Jobs")}>See open roles</Btn>}
              </div>
            </div>
            <Tabs items={["Home", "About", "Jobs", "Posts", "Life", "Insights"]} v={tab} set={setTab} c="px-4" />
          </Card>
          {tab === "Home" && (
            <>
              {overview}
              <CompanyBranding companyId={id} />
              {jobsCard}
            </>
          )}
          {tab === "About" && overview}
          {tab === "Jobs" && jobsCard}
          {(tab === "Posts" || tab === "Life" || tab === "Insights") && (
            <CompanySocialTabs company={c} activeTab={tab} />
          )}
        </main>
        <aside className="space-y-3">
          <Card c="rounded-lg">
            <p className="mb-2 font-bold">Other companies hiring</p>
            {(others.data ?? [])
              .filter((o: any) => o.id !== c.id)
              .slice(0, 4)
              .map((o: any) => (
                <div key={o.id} className="flex items-center gap-3 border-b border-slate-100 py-3 last:border-0">
                  <Lg name={o.name} s={44} r={4} />
                  <div className="flex-1">
                    <p className="font-bold leading-tight">{o.name}</p>
                    <div className="mt-1 flex flex-wrap gap-2">
                      <FollowButton
                        sm
                        companyId={o.id}
                        name={o.name}
                        initial={followed ? followed.has(o.id) : undefined}
                      />
                      <Btn v="line" sm onClick={() => visit(o.id)}>
                        View
                      </Btn>
                    </div>
                  </div>
                </div>
              ))}
          </Card>
        </aside>
      </div>
    </div>
  );
}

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
