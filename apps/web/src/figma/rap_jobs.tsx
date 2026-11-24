import { InviteBanner, InviteLink, PeopleYouMayKnow } from "./NetworkColdStart";
import { FindGoogleContacts } from "./GoogleContacts";
import { JobSource } from "@/components/JobSource";
import { useCallback, useEffect, useState } from "react";
import api, { extractErrorMessage } from "@/lib/api";
import { ShareButtons } from "./ShareButtons";
import { JobFilterChips, JobFilterPanel } from "./JobFilters";
import { PeopleCarousel } from "./FeedCards";
import { CompanySocialTabs, NetworkCatchUpTabs } from "./rap_social";
import { FollowButton, followersLabel, useFollowedCompanies } from "./CompanyFollow";
import {
  describe as describeFilters,
  parseFilters,
  toApiParams,
  toQueryString,
  withValue,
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
  goRoute,
  rememberReturnTo,
  safeHref,
  isMember,
  uniqueSkills,
  displayName,
} from "./live";
import { Ic, Av, Lg, Btn, Card, Tag, Tabs, Modal, Bar, Stars, cx, Field, inputCls, RichText, Notice } from "./rap_kit";

const BL = "var(--rap-primary)";
const LINK = "var(--rap-primary-text)";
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
  const [panelOpen, setPanelOpen] = useState(false);
  useEffect(() => {
    const onHash = () => {
      if (!window.location.hash.toLowerCase().startsWith("#jobs")) return;
      const next = parseFilters(window.location.hash);
      setFiltersState(next);
      setQ(next.query ?? "");
    };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);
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
  const [applyLimit, setApplyLimit] = useState(false);
  const PAGE = 25;
  const [page, setPage] = useState(0);
  // Easy Apply = jobs posted directly on the platform; filtered server-side so it covers every page.
  const apiParams = toApiParams(filters);
  const jobsQ = useApi<ApiJob[]>("/jobs", { ...apiParams, skip: page * PAGE, limit: PAGE });
  const facetsQ = useApi<{ total: number; facets: Facets }>("/jobs/facets", apiParams);
  const total = jobsQ.total ?? jobsQ.data?.length ?? 0;
  const totalLabel = `${total.toLocaleString()}${jobsQ.capped ? "+" : ""}`;
  const savedQ = useApi<ApiJob[]>(engineer ? "/saved-jobs" : null, { limit: 100 });
  const appsQ = useApi<{ application: { status: string }; job: { id: string } }[]>(
    engineer ? "/applications/me" : null,
    { limit: 100 },
  );
  const jobs = (jobsQ.data ?? []).map(toFigmaJob);
  const list = jobs.filter((j) => !easy || j.easy);
  const sel = list.find((j) => j.id === selId) ?? list[0];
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
  const steps = ["Contact info", "Resume", "Questions", "Review"];
  const toggleSave = async (id: string) => {
    if (!engineer) return;
    await (saved.has(id) ? api.delete(`/saved-jobs/${id}`) : api.post(`/saved-jobs/${id}`));
    savedQ.reload();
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
      if (link) window.open(link, "_blank", "noopener");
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
  const questions: { id: string; question: string; required?: boolean }[] = sel?.raw?.screening_questions ?? [];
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
      setNotice("Application sent to " + sel.co);
      appsQ.reload();
    } catch (e) {
      // The weekly-limit 402 opens the upgrade sheet (rap_upgrade.tsx) instead of a notice.
      const code = (e as { response?: { data?: { code?: string } } })?.response?.data?.code;
      if (code !== "APPLICATION_LIMIT") setNotice(extractErrorMessage(e, "We couldn't submit your application."));
      if (paymentRequired(e)) setApplyLimit(true);
    }
    setApply(false);
  };
  const setFilters = useCallback((next: Filters) => {
    setFiltersState(next);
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
  const saveSearch = async () => {
    if (!user) {
      goRoute("login");
      return;
    }
    try {
      await api.post("/jobs/saved-searches", { name: describeFilters(filters), params: apiParams });
      setNotice("Search saved. We’ll alert you about new matches (change how in Settings › Notifications).");
    } catch (e) {
      setNotice(extractErrorMessage(e, "We couldn't save this search."));
    }
  };
  const m = matchQ.data;
  return (
    <div className="bg-slate-100">
      {engineer && <PreferenceBar />}
      <div className="border-b border-slate-200 bg-surface">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setFilters(withValue(filters, "query", q.trim() || undefined));
          }}
          className="mx-auto flex max-w-[1400px] flex-wrap items-center gap-2 px-4 py-2.5"
          role="search"
        >
          <div className="flex h-10 min-w-0 flex-1 basis-60 items-center gap-2 rounded-md bg-brand-soft px-3">
            <Ic n="search" s={18} c="text-slate-500" />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder='Title, skill or company — "exact phrase"'
              aria-label="Search jobs"
              className="min-w-0 flex-1 bg-transparent text-sm outline-none"
            />
          </div>
          <button
            type="submit"
            className="h-10 rounded-full px-6 text-sm font-bold text-white"
            style={{ background: BL }}
          >
            Search
          </button>
          {engineer && (
            <button
              type="button"
              onClick={saveSearch}
              className="h-10 rounded-full border border-brand px-4 text-sm font-bold text-link"
            >
              Save this search
            </button>
          )}
        </form>
        <div className="mx-auto max-w-[1400px] px-4 pb-2.5">
          <JobFilterChips
            value={filters}
            onChange={setFilters}
            facets={facetsQ.data?.facets}
            open={panelOpen}
            onOpen={setPanelOpen}
          />
        </div>
      </div>
      <div className="mx-auto flex max-w-[1400px] items-start gap-4 px-4 py-4">
        <div>
          <JobFilterPanel
            value={filters}
            onChange={setFilters}
            facets={facetsQ.data?.facets}
            total={total}
            open={panelOpen}
            onClose={() => setPanelOpen(false)}
            onSave={engineer ? saveSearch : undefined}
          />
        </div>
        <div className="rap-jobs-split grid min-w-0 flex-1 grid-cols-1 gap-4 lg:grid-cols-[400px_minmax(0,1fr)]">
          <section className="overflow-hidden rounded-lg border border-slate-200 bg-surface">
            <div className="border-b border-slate-200 p-4">
              <p className="text-lg font-bold">{filters.query ? `Jobs matching “${filters.query}”` : "Latest jobs"}</p>
              <p className="text-sm text-slate-500">
                Live remote roles - {jobsQ.loading ? "loading…" : `${totalLabel} results`}
              </p>
            </div>
            {!!jobsQ.error && (
              <div className="p-10 text-center text-slate-500">
                <Ic n="flag" s={32} c="mx-auto mb-2" />
                We couldn’t load jobs.{" "}
                <button className="font-bold" style={{ color: LINK }} onClick={jobsQ.reload}>
                  Try again
                </button>
              </div>
            )}
            <PaidPlacements />
            {!jobsQ.loading && !jobsQ.error && list.length === 0 && (
              <div className="p-10 text-center text-slate-500">
                <Ic n="search" s={32} c="mx-auto mb-2" />
                No jobs match your filters.
              </div>
            )}
            {list.map((j) => (
              <div
                key={j.id}
                onClick={() => setSelId(j.id)}
                className={cx(
                  "flex cursor-pointer gap-3 border-b border-slate-100 p-4 hover:bg-slate-50",
                  sel?.id === j.id && "border-l-4 bg-brand-soft",
                )}
                style={sel?.id === j.id ? { borderLeftColor: BL } : {}}
              >
                {/* The row's keyboard/screen-reader control (UX-04). The save
                  button stays a sibling, never nested inside it. */}
                <button
                  type="button"
                  onClick={() => setSelId(j.id)}
                  aria-current={sel?.id === j.id ? "true" : undefined}
                  className="flex min-w-0 flex-1 gap-3 rounded text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
                >
                  <Lg name={j.co} s={56} r={4} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-bold" style={{ color: LINK }}>
                      {j.t}
                    </p>
                    <p className="text-sm">{j.co}</p>
                    <p className="text-sm text-slate-500">
                      {j.loc}
                      {j.type && ` (${j.type})`}
                    </p>
                    <p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                      <span className="font-semibold text-emerald-700">{j.post}</span>
                      {(j.raw?.promotions ?? []).map((p) => (
                        <PromotionChip key={p} kind={p} />
                      ))}
                      {j.m != null && <Tag t="indigo">{j.m}% match</Tag>}
                      {j.easy && (
                        <span className="flex items-center gap-1 font-semibold">
                          <Ic n="bolt" s={12} c="text-link" />
                          Easy Apply
                        </span>
                      )}
                    </p>
                  </div>
                </button>
                {engineer && (
                  <button
                    aria-label={saved.has(j.id) ? `Unsave ${j.t}` : `Save ${j.t}`}
                    aria-pressed={saved.has(j.id)}
                    onClick={(e) => {
                      e.stopPropagation();
                      toggleSave(j.id);
                    }}
                    className="self-start p-1 text-slate-500"
                  >
                    <Ic n="bookmark" s={20} c={saved.has(j.id) ? "fill-current text-link" : ""} />
                  </button>
                )}
              </div>
            ))}
            {total > PAGE && (
              <div className="flex items-center justify-between border-t border-slate-200 p-3 text-sm text-slate-600">
                <span>
                  {page * PAGE + 1}–{Math.min((page + 1) * PAGE, total)} of {totalLabel}
                </span>
                <div className="flex gap-2">
                  <button
                    className="rounded-full px-3 py-1 font-semibold hover:bg-slate-100 disabled:opacity-40"
                    disabled={page === 0 || jobsQ.loading}
                    onClick={() => {
                      setPage(page - 1);
                      window.scrollTo(0, 0);
                    }}
                  >
                    Previous
                  </button>
                  <button
                    className="rounded-full px-3 py-1 font-semibold hover:bg-slate-100 disabled:opacity-40"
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
              aria-label="Job details"
              className="mt-4 max-h-[calc(100vh-190px)] self-start overflow-y-auto rounded-lg border border-slate-200 bg-surface lg:mt-0 lg:sticky lg:top-40 lg:block"
            >
              <div className="p-6">
                <div className="flex items-start gap-4">
                  <Lg name={sel.co} s={64} r={4} />
                  <div className="flex-1">
                    <p className="text-sm font-semibold text-slate-600">{sel.co}</p>
                    <h2 className="text-2xl font-black leading-tight">{sel.t}</h2>
                    <p className="mt-1 text-sm text-slate-500">
                      {sel.loc} - {sel.post}
                    </p>
                  </div>
                </div>
                <div className="mt-3 flex flex-wrap gap-2">
                  {[
                    ["briefcase", sel.type],
                    ["globe", sel.raw.is_remote === false ? "On-site" : "Remote"],
                    ["award", sel.lvl],
                    ["dollar", sel.pay],
                  ]
                    .filter(([, l]) => l)
                    .map(([i, l]) => (
                      <span
                        key={i}
                        className="flex items-center gap-1.5 rounded bg-slate-100 px-2.5 py-1 text-sm font-semibold text-slate-700"
                      >
                        <Ic n={i} s={14} />
                        {l}
                      </span>
                    ))}
                </div>
                <div className="mt-4 flex gap-2">
                  {applied.has(sel.id) ? (
                    <span className="flex items-center gap-1.5 rounded-full bg-emerald-50 px-6 py-2 text-sm font-bold text-emerald-700">
                      <Ic n="check" s={16} />
                      Applied
                    </span>
                  ) : (
                    (!user || engineer || !sel.easy) && (
                      <button
                        onClick={startApply}
                        className="flex items-center gap-1.5 rounded-full px-6 py-2 text-sm font-bold text-white"
                        style={{ background: BL }}
                      >
                        {sel.easy && <Ic n="bolt" s={16} />}
                        {!user ? "Sign up to apply" : !sel.easy ? "Apply on original site" : "Easy Apply"}
                      </button>
                    )
                  )}
                  {engineer && (
                    <button
                      onClick={() => toggleSave(sel.id)}
                      className="rounded-full border px-6 py-2 text-sm font-bold"
                      style={{ borderColor: LINK, color: LINK }}
                    >
                      {saved.has(sel.id) ? "Saved" : "Save"}
                    </button>
                  )}
                </div>
                {engineer && (
                  <div className="mt-5 rounded-xl border border-accent/25 bg-accent-soft p-4">
                    <div className="flex items-center justify-between">
                      <p className="flex items-center gap-2 font-black text-accent">
                        <Ic n="spark" s={18} />
                        How you match
                      </p>
                      {m && <span className="text-2xl font-black text-accent">{Math.round(m.overall_score)}%</span>}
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
                              <Bar v={Number(v)} c="bg-accent" />
                            </div>
                          ))}
                        </div>
                        {m.matching_skills.length > 0 && (
                          <p className="mt-3 text-sm text-emerald-700">
                            Strong: {m.matching_skills.slice(0, 4).join(", ")}.
                          </p>
                        )}
                        {m.missing_skills.length > 0 && (
                          <p className="text-sm text-amber-700">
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
                <h3 className="mt-6 text-lg font-bold">About the job</h3>
                <RichText c="mt-2" text={sel.raw.description || "No description provided."} />
                {sel.tags.length > 0 && (
                  <>
                    <p className="mt-4 font-bold">Skills</p>
                    <div className="mt-2 flex flex-wrap gap-2">
                      {sel.tags.map((t) => (
                        <Tag key={t} t="blue">
                          {t}
                        </Tag>
                      ))}
                    </div>
                  </>
                )}
                <div className="mt-4 rounded-xl border border-slate-200 p-4">
                  <div className="flex items-center gap-3">
                    <Lg name={sel.co} s={48} r={4} />
                    <div className="flex-1">
                      <p className="font-bold">About {sel.co}</p>
                      <p className="text-sm text-slate-500">
                        <JobSource source={sel.raw.source} url={user ? sel.raw.external_url : undefined} />
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            </section>
          )}
        </div>
      </div>
      <Modal open={apply && !!sel} onClose={() => setApply(false)} title={"Apply to " + (sel?.co ?? "")}>
        <div className="mb-4">
          <Bar v={((step + 1) / steps.length) * 100} c="bg-brand" />
          <p className="mt-1 text-xs font-semibold text-slate-500">
            Step {step + 1} of {steps.length} - {steps[step]}
          </p>
        </div>
        {step === 0 && (
          <div className="space-y-3">
            <div className="flex items-center gap-3">
              <Av name={user?.full_name || "You"} s={56} />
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
                <textarea
                  rows={2}
                  maxLength={2000}
                  value={answers[q.id] ?? ""}
                  onChange={(e) => setAnswers((a) => ({ ...a, [q.id]: e.target.value }))}
                  className={cx(inputCls, "h-auto py-2")}
                  aria-required={q.required !== false}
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
                {!myFilesQ.loading && !(myFilesQ.data ?? []).some((f) => f.kind === "file") && (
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
              <div key={k} className="flex justify-between border-b border-slate-100 py-2">
                <span className="text-slate-500">{k}</span>
                <span className="font-semibold">{v}</span>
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
        <div className="mx-auto max-w-[1400px] px-4 py-2" data-testid="apply-upgrade">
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
      <div className="mx-auto max-w-[1200px] px-4 py-10">
        <Card c="rounded-lg p-10 text-center text-slate-500">Loading your profile…</Card>
      </div>
    );
  if (!p) {
    const who = user?.full_name || "Your name";
    const build = () => goRoute("onboarding");
    return (
      <div className="mx-auto max-w-[880px] space-y-3 py-2">
        <Card p={false} c="overflow-hidden">
          <div className="h-[120px] bg-gradient-to-r from-[var(--rap-primary)] to-[var(--rap-primary-hover)]" />
          <div className="px-6 pb-6">
            <div className="-mt-14 mb-3">
              <span className="inline-block rounded-full border-4 border-surface">
                <Av name={who} s={120} />
              </span>
            </div>
            <h1 className="!text-2xl">{who}</h1>
            <p className="mt-1 text-slate-500">Add a headline so people know what you do</p>
            <div className="mt-4 flex flex-wrap gap-2">
              <Btn onClick={build}>Build my profile</Btn>
              <Btn v="outline" onClick={build}>
                Import from résumé
              </Btn>
            </div>
          </div>
        </Card>
        {[
          ["About", "Write a short summary of your experience and what you want next."],
          ["Experience", "Add the roles you have held so companies can see your background."],
          ["Skills", "List the skills you want to be found for."],
        ].map(([title, text]) => (
          <Card key={title} c="p-6">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 className="!text-xl">{title}</h2>
                <p className="mt-1 text-sm text-slate-500">{text}</p>
              </div>
              <Btn v="outline" sm icon="plus" onClick={build}>
                Add
              </Btn>
            </div>
          </Card>
        ))}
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
    return run(
      "resume",
      () => api.post("/engineers/me/resume", form, { headers: { "Content-Type": "multipart/form-data" } }),
      "Resume uploaded — we updated your profile with what we found.",
    );
  };
  const known = new Set((conns.data ?? []).flatMap((c: any) => [c.sender_id, c.receiver_id]));
  const suggest = (people.data ?? []).filter((e: any) => e.user_id !== user?.id && !known.has(e.user_id)).slice(0, 5);
  const openPerson = (id: string) => {
    goRoute(`engineer/${encodeURIComponent(String(id))}`);
  };
  return (
    <div className="rap-li-profile bg-slate-100 py-5">
      <div className="mx-auto grid max-w-[1200px] gap-5 px-4 grid-cols-1 lg:grid-cols-[minmax(0,1fr)_320px]">
        <main className="min-w-0 space-y-3">
          <OpenToOpportunitiesBanner
            open={p.is_open_to_work === true}
            onOptIn={() =>
              run("open", () => api.put("/engineers/me", { is_open_to_work: true }), "You’re now open to opportunities")
            }
          />
          <Card p={false} c="overflow-hidden rounded-lg">
            <div className="rap-li-cover h-48 bg-gradient-to-r from-[var(--rap-primary-pressed)] via-brand to-accent" />
            <div className="relative px-6 pb-6">
              <div className="-mt-20 flex justify-between">
                <div className="rap-li-avatar rounded-full border-4 border-surface bg-surface">
                  <Av name={name} s={152} />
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
                    {(conns.data ?? []).length} connections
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
                <label className="inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-slate-300 px-4 py-2 text-[15px] font-semibold text-slate-700 hover:bg-slate-50">
                  {busy === "resume" ? "Uploading…" : p.resume_url ? "Replace resume" : "Upload resume"}
                  <input
                    type="file"
                    accept=".pdf,.docx"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) upload(file);
                      e.target.value = "";
                    }}
                  />
                </label>
                {p.resume_url && (
                  <a href={safeHref(p.resume_url)} target="_blank" rel="noopener noreferrer">
                    <Btn v="line">View resume</Btn>
                  </a>
                )}
              </div>
              {p.is_open_to_work !== false && (
                <div className="mt-4 rounded-lg bg-brand-soft p-3 text-sm">
                  <p className="font-bold">Open to work</p>
                  <p>
                    {[p.primary_role, p.remote_preference, p.availability].filter(Boolean).join(" - ") ||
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
                    · <UpgradeLink text="Upgrade to Premium" plan="premium_monthly" /> ·{" "}
                    <UpgradeLink text="Buy AI credits" plan="ai_pack_5" />
                  </>
                )}
              </p>
            )}
          </Card>
          <Card c="rounded-lg">
            <div className="flex items-center justify-between">
              <p className="text-xl font-bold">Experience</p>
              <button aria-label="Edit experience" onClick={startEdit} className="rap-li-pencil">
                <Ic n="edit" c="text-slate-500" />
              </button>
            </div>
            {(p.experience || []).map((e: any, i: number) => (
              <div key={i} className="mt-4 flex gap-3">
                <Lg name={e.company} s={48} r={4} />
                <div className={cx("flex-1 pb-4", i < p.experience.length - 1 && "border-b border-slate-100")}>
                  <p className="font-bold">{e.title}</p>
                  <p className="text-sm">{e.company}</p>
                  <p className="text-sm text-slate-500">
                    {e.start_date} – {e.is_current ? "Present" : e.end_date || "Present"}
                  </p>
                  {e.description && <p className="mt-1 text-sm text-slate-700">{e.description}</p>}
                </div>
              </div>
            ))}
            {!(p.experience || []).length && (
              <p className="mt-2 text-sm text-slate-500">Upload your resume to import your work history.</p>
            )}
          </Card>
          {(p.education || []).length > 0 && (
            <Card c="rounded-lg">
              <p className="text-xl font-bold">Education</p>
              {p.education.map((e: any, i: number) => (
                <div key={i} className="mt-3 flex gap-3">
                  <Lg name={e.institution} s={48} r={4} />
                  <div>
                    <p className="font-bold">
                      {e.degree}
                      {e.field_of_study ? `, ${e.field_of_study}` : ""}
                    </p>
                    <p className="text-sm text-slate-500">
                      {e.institution}
                      {e.start_year ? ` - ${e.start_year} – ${e.end_year ?? ""}` : ""}
                    </p>
                  </div>
                </div>
              ))}
            </Card>
          )}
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
              {(conns.data ?? []).length} connections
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
                        ).then(() => conns.reload())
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

export function Network({ view = "connections" }: { view?: "connections" | "invitations" } = {}) {
  return view === "connections" ? (
    <NetworkCatchUpTabs>
      <NetworkContent view={view} />
    </NetworkCatchUpTabs>
  ) : (
    <NetworkContent view={view} />
  );
}

function NetworkContent({ view }: { view: "connections" | "invitations" }) {
  // Live: real invitations, connections, suggestions (/connections, /engineers).
  const { user } = useAuth();
  const conns = useApi<any[]>(user ? "/connections" : null, { limit: 200 });
  const groups = useApi<any[]>(user ? "/groups/me/joined" : null);
  const followed = useFollowedCompanies();
  const [notice, setNotice] = useState("");
  const all = conns.data ?? [];
  const inv = all.filter((c: any) => c.status === "PENDING" && c.receiver_id === user?.id);
  const accepted = all
    .filter((c: any) => c.status === "ACCEPTED")
    .map((c: any) => (c.sender_id === user?.id ? c.receiver : c.sender))
    .filter((p: any, i: number, list: any[]) => p && list.findIndex((q: any) => q?.id === p.id) === i);
  const pendingOut = new Set(
    all.filter((c: any) => c.status === "PENDING" && c.sender_id === user?.id).map((c: any) => c.receiver_id),
  );
  const respond = async (id: string, status: string) => {
    try {
      await api.patch(`/connections/${id}`, { status });
      conns.reload();
    } catch (e) {
      setNotice(extractErrorMessage(e, "Couldn't update that invitation."));
    }
  };
  const open = (id?: string | null) => {
    if (!id) return;
    goRoute(`engineer/${encodeURIComponent(String(id))}`);
  };
  return (
    <div className="rap-network py-5">
      <div className="mx-auto grid max-w-[1200px] grid-cols-1 gap-5 px-4 lg:grid-cols-[260px_minmax(0,1fr)]">
        <div className="space-y-3 self-start">
          <Card c="rap-network-manage" p={false}>
            <p className="rap-network-manage-title">Manage my network</p>
            {(
              [
                ["users", "Connections", accepted.length, "network"],
                ["mail", "Invitations", inv.length, "invitations"],
                ["building", "Companies you follow", followed?.size, "companies"],
                ["users", "Groups", groups.data?.length, "groups"],
                ["calendar", "Events", undefined, "events"],
                ["chat", "Messages", undefined, "messenger"],
              ] as [string, string, number | undefined, string][]
            ).map(([icon, label, count, route]) => (
              <button key={label} onClick={() => goRoute(route)} className="rap-network-manage-row">
                <Ic n={icon} s={20} />
                <span className="flex-1">{label}</span>
                {count !== undefined && <span className="rap-network-count">{count}</span>}
              </button>
            ))}
          </Card>
          {user ? (
            <Card c="overflow-hidden" p={false}>
              <InviteLink onNotice={setNotice} />
              <FindGoogleContacts onNotice={setNotice} />
            </Card>
          ) : null}
        </div>
        <section className="min-w-0 space-y-3">
          <InviteBanner onNotice={setNotice} />
          {(view === "invitations" || inv.length > 0) && (
            <Card c="rounded-lg" p={false}>
              <div className="flex items-center justify-between p-4">
                <p className="font-bold">Invitations ({inv.length})</p>
              </div>
              {inv.map((c: any) => (
                <div key={c.id} className="rap-invite-row">
                  <Av name={displayName(c.sender)} s={64} />
                  <div className="flex-1">
                    <button onClick={() => open(c.sender?.engineer_profile_id)} className="font-bold hover:underline">
                      {displayName(c.sender)}
                    </button>
                    <p className="text-sm text-slate-500">
                      {c.sender?.headline ||
                        (c.sender?.role === "COMPANY" ? "Hiring on Remote AI Platform" : "Remote AI Platform member")}
                    </p>
                  </div>
                  <Btn v="ghost" onClick={() => respond(c.id, "REJECTED")}>
                    Ignore
                  </Btn>
                  <Btn v="outline" onClick={() => respond(c.id, "ACCEPTED")}>
                    Accept
                  </Btn>
                </div>
              ))}
              {!inv.length && (
                <div className="border-t border-slate-100 p-4">
                  <div className="v2-empty">
                    <Ic n="users" s={36} c="mx-auto text-slate-400" />
                    <h2>You&apos;re all caught up</h2>
                    <p className="my-3 text-sm text-slate-500">
                      New connection invitations will appear here. Meet professionals who share your interests and grow
                      your network at your own pace.
                    </p>
                    <Btn onClick={() => goRoute("suggestions")}>Discover professionals</Btn>
                  </div>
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
          <PeopleYouMayKnow onNotice={setNotice} />
          {view === "invitations" && pendingOut.size > 0 && (
            <p className="text-sm text-slate-500">You have {pendingOut.size} sent invitation(s) awaiting a response.</p>
          )}
          {view === "connections" && !accepted.length && (
            <Card c="rounded-lg">
              <p className="font-bold">Start your network</p>
              <p className="mt-1 text-sm text-slate-500">
                Connect with people you know from your organisation and communities, join groups that match your work,
                or invite colleagues with a personal link.
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <Btn v="outline" sm onClick={() => goRoute("engineers")}>
                  Browse professionals
                </Btn>
                <Btn v="outline" sm onClick={() => goRoute("groups")}>
                  Join a community
                </Btn>
                <Btn v="outline" sm onClick={() => goRoute("companies")}>
                  Browse companies
                </Btn>
              </div>
            </Card>
          )}
          {view === "connections" && user && <PeopleCarousel grid limit={12} onNotice={setNotice} />}
          {view === "connections" && accepted.length > 0 && (
            <Card c="rounded-lg" p={false}>
              <p className="p-4 font-bold">Your connections ({accepted.length})</p>
              {accepted.map((p: any) => (
                <div key={p.id} className="flex items-center gap-3 border-t border-slate-100 p-4">
                  <Av name={displayName(p)} s={48} />
                  <div className="flex-1">
                    <button onClick={() => open(p.engineer_profile_id)} className="font-bold hover:underline">
                      {displayName(p)}
                    </button>
                    <p className="text-sm text-slate-500">{p.headline || ""}</p>
                  </div>
                  <Btn
                    v="outline"
                    sm
                    icon="chat"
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
      <div className="mx-auto max-w-[1200px] px-4 py-10">
        <Card c="rounded-lg p-10 text-center">
          <h2>Company not found</h2>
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
      <div className="mx-auto max-w-[1200px] px-4 py-10">
        <Card c="rounded-lg p-10 text-center text-slate-500">Loading…</Card>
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
      <div className="mt-3">
        <ShareButtons
          url={`${window.location.origin}/companies/${c.id}`}
          title={`${c.name} on Remote AI Platform`}
          label="Share company"
        />
      </div>
      <div className="mt-4 grid grid-cols-3 gap-3 text-center">
        {[
          [c.is_verified ? "Verified" : "Unverified", "Company"],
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
            <p className="text-sm text-slate-500">{[j.loc, j.pay].filter(Boolean).join(" - ")}</p>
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
      <div className="mx-auto grid max-w-[1200px] gap-5 px-4 grid-cols-1 lg:grid-cols-[minmax(0,1fr)_300px]">
        <main className="min-w-0 space-y-3">
          <Card p={false} c="overflow-hidden rounded-lg">
            <div className="h-40 bg-gradient-to-r from-[var(--rap-primary-pressed)] via-brand to-cyan-500" />
            <div className="px-6 pb-2">
              <div className="-mt-12 rounded-lg border-4 border-surface bg-surface inline-block">
                <Lg name={c.name} s={96} r={6} />
              </div>
              <h1 className="mt-2 text-2xl font-black">{c.name}</h1>
              <p className="text-slate-700">{c.industry || ""}</p>
              <p className="mt-1 text-sm text-slate-500">
                {[c.industry, c.location, c.company_size ? `${c.company_size} employees` : null]
                  .filter(Boolean)
                  .join(" - ")}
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
    <div className="border-b border-slate-200 bg-surface">
      <div className="mx-auto flex max-w-[1400px] flex-wrap items-center gap-2 px-4 py-2 text-sm">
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
                {t}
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
          <Btn v="outline" onClick={() => setOpen(false)}>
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
