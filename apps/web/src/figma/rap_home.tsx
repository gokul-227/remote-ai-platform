import { InterviewPrepPanel } from "./InterviewPrep";
import { MockInterviewPanel } from "./MockInterview";
import { ReferralCard } from "./ReferralCard";
import { JobHeading, JobBody } from "./JobHeading";
import { MemberListSetting } from "./MemberListing";
import { MemberLinks } from "./MemberLinks";
import { ProfileHistory } from "./ProfileHistory";
import { OrgSetup, needsOrganisation } from "./OrgSetup";
import { ProfilePages, useProfileDirectory } from "./ProfileDirectory";
import { useEffect, useRef, useState } from "react";
import { ErrorState, LoadingState } from "./States";
import { MyAnalyticsCard } from "./Analytics";
import { WorkFigures } from "./WorkFigures";
import { GithubConnect } from "./rap_collab";
import { FindGoogleContacts } from "./GoogleContacts";
import { WORKSPACE_APPS } from "./WorkspaceBar";
import { BillingPanel, UpgradeLink } from "./rap_billing";
import api, { extractErrorMessage } from "@/lib/api";
import { resumeParseMessage, waitForResumeParse } from "@/lib/resumeParse";
import { useApi, toFigmaJob, goRoute, isMember, takeReturnTo, displayName, safeHref, statusOf } from "./live";
import { useAuth } from "@/lib/auth";
import { useTheme, type ThemeChoice } from "./theme";
import { downloadCsv } from "@/lib/csv";
import { FollowButton, followersLabel, useFollowedCompanies } from "./CompanyFollow";
import { FriendlyEmpty } from "./FriendlyEmpty";
import { disablePush, enablePush, pushState, type PushState } from "@/lib/push";
const openJob = (id: string) => {
  localStorage.setItem("rap-selected-job", id);
  goRoute("jobs");
};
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
  cx,
  Field,
  inputCls,
  TableScroll,
  Notice,
  PageHeader,
} from "./rap_kit";
import { AI_TAB, WorkTabs } from "./rap_work";

const visit = (page: string) => {
  goRoute(page);
};
function Empty({
  text = "No results yet",
  body = "Browse open roles and save the ones you want to come back to.",
  action = "Explore jobs",
  to = "jobs",
  icon = "bookmark",
  onAction,
}: {
  icon?: string;
  text?: string;
  body?: string;
  action?: string;
  to?: string;
  /** Overrides navigation (e.g. "Show all matches"). */
  onAction?: () => void;
}) {
  return (
    <Card c="rap-jx-state">
      <div className="v2-empty">
        <Ic n={icon} s={28} c="mx-auto" />
        <h2>{text}</h2>
        <p>{body}</p>
        <Btn c="mt-4" onClick={onAction ?? (() => visit(to))}>
          {action}
        </Btn>
      </div>
    </Card>
  );
}

/** Load failure with a retry: the one error state used across the Jobs screens. */
export function LoadError({ what, onRetry, error }: { what: string; onRetry: () => void; error?: unknown }) {
  if (needsOrganisation(error)) return <OrgSetup what="Jobs and applicants" />;
  return <ErrorState title={`We couldn’t load ${what}`} onRetry={onRetry} />;
}

/** Loading state announced to screen readers. */
function Loading({ text }: { text: string }) {
  return <LoadingState text={text} />;
}

function Page({ title, sub, act, children, w }: { title: string; sub?: string; act?: any; children: any; w?: string }) {
  return (
    <div className="rap-jx-page">
      <div className={cx("mx-auto", w || "max-w-[1200px]")}>
        <PageHeader title={title} sub={sub} actions={act} />
        {children}
      </div>
    </div>
  );
}
function Stat({ l, v, d, i }: { l: string; v: string; d?: string; i: string }) {
  return (
    <Card c="rap-kpi rounded-xl">
      <div className="flex items-center justify-between text-slate-500">
        <span className="text-sm">{l}</span>
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brand-soft text-link">
          <Ic n={i} s={16} />
        </span>
      </div>
      <p className="mt-2 text-2xl font-bold text-slate-900">{v}</p>
      {d && <p className="text-xs font-semibold text-emerald-600">{d}</p>}
    </Card>
  );
}

export function Dashboard() {
  /* Live */ const matches = useApi<any[]>("/matching/recommendations", { limit: 20 });
  const apps = useApi<any[]>("/applications/me", { limit: 100 });
  const prof = useApi<any>("/engineers/me");
  const active = (apps.data ?? []).filter((a: any) =>
    ["SUBMITTED", "APPLIED", "REVIEWING", "SHORTLISTED", "INVITED"].includes(a.application.status),
  ).length;
  const stat: Record<string, string> = {
    recs: matches.data ? `${matches.data.length} roles matched to you` : "",
    applications: apps.data ? `${active} active` : "",
    workspace: "",
  };
  return (
    <Page
      title="My career insights"
      sub="Keep your profile, opportunities and current work in one place"
      act={
        <Btn onClick={() => visit("jobs")} icon="search">
          Find jobs
        </Btn>
      }
    >
      <div className="rap-career-grid grid gap-4 md:grid-cols-3">
        {[
          ["My matches", "recs", "target", "Explore roles with a clear explanation of why they fit."],
          ["Applications", "applications", "file", "Follow your applications and invitations."],
          ["Current work", "workspace", "board", "Check your tasks, deliverables and milestones."],
        ].map(([title, path, icon, copy]) => (
          <Card key={path}>
            <Ic n={icon} c="text-link" s={28} />
            <h2 className="mt-4">{title}</h2>
            <p className="my-3 text-sm text-slate-500">{copy}</p>
            {stat[path] && <p className="mb-3 text-sm font-semibold">{stat[path]}</p>}
            <Btn v="outline" onClick={() => visit(path)}>
              Open {title.toLowerCase()}
            </Btn>
          </Card>
        ))}
      </div>
      <Card c="mt-5">
        <h2>{prof.data ? "Make your profile work for you" : "Create your professional profile"}</h2>
        <p className="my-3 text-slate-500">
          Add your experience, skills and work preferences so employers can understand what you bring.
        </p>
        {prof.data?.profile_score != null && (
          <div className="mb-4 max-w-xs">
            <p className="mb-1 text-sm font-semibold">Profile {Math.round(prof.data.profile_score)}% complete</p>
            <Bar v={prof.data.profile_score} />
          </div>
        )}
        <div className="flex flex-wrap gap-2">
          <Btn onClick={() => visit(prof.data ? "profile" : "onboarding")}>
            {prof.data ? "Review my profile" : "Build my profile"}
          </Btn>
          <Btn v="gray" onClick={() => visit("onboarding")}>
            Import a resume
          </Btn>
        </div>
      </Card>
      <Card c="mt-5">
        <h2>Recommended roles</h2>
        {matches.loading ? (
          <Loading text="Finding your best matches…" />
        ) : statusOf(matches.error) === 404 ? (
          <div className="mt-3 flex flex-wrap items-center gap-3 text-slate-500">
            <span>Create your professional profile to get roles matched to you.</span>
            <Btn v="outline" sm onClick={() => goRoute("onboarding")}>
              Create my profile
            </Btn>
          </div>
        ) : matches.error && !matches.data ? (
          <div role="alert" className="mt-3 flex flex-wrap items-center gap-3 text-slate-500">
            <span>We couldn’t load your matches.</span>
            <Btn v="outline" sm onClick={matches.reload}>
              Try again
            </Btn>
          </div>
        ) : !(matches.data ?? []).length ? (
          <p className="mt-3 text-slate-500">
            No matches yet — complete your skills and preferences and we’ll match you as jobs arrive.
          </p>
        ) : (
          (matches.data ?? [])
            .filter((m: any) => m.job)
            .slice(0, 3)
            .map((m: any) => (
              <button
                key={m.id}
                onClick={() => openJob(m.job.id)}
                className="flex w-full items-center gap-4 border-t border-slate-100 py-4 text-left first:mt-3"
              >
                <Lg name={m.job.company_name || m.job.title} />
                <span className="flex-1">
                  <b>{m.job.title}</b>
                  <span className="block text-sm text-slate-500">
                    {m.job.company_name} · {m.job.location || "Remote"}
                  </span>
                </span>
                <Tag t="blue">{Math.round(m.overall_score)}% match</Tag>
                <Ic n="right" c="hidden sm:block" />
              </button>
            ))
        )}
      </Card>
    </Page>
  );
}
export function Recs({ kind = "all" }: { kind?: "all" | "freelance" }) {
  /* Live */ const [filter, setFilter] = useState("All");
  const matches = useApi<any[]>("/matching/recommendations", { limit: 50, kind });
  const jobIds = (matches.data ?? []).flatMap((m) => (m.job?.id ? [m.job.id] : []));
  const savedQ = useApi<any[]>(jobIds.length ? "/saved-jobs" : null, { limit: 100, job_ids: jobIds });
  const saved = new Set((savedQ.data ?? []).map((j: any) => j.id));
  const all = (matches.data ?? []).filter((m: any) => m.job && m.status !== "dismissed");
  const rows = all.filter(
    (m: any) => filter === "All" || (m.job.job_type || "").toLowerCase().includes(filter.toLowerCase()),
  );
  const [notice, setNotice] = useState("");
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
    <Page
      title={kind === "freelance" ? "Best matches" : "Recommended jobs"}
      sub="Compare your skills, experience, role, timezone, availability, rate and remote preferences."
    >
      {!!savedQ.error && <LoadError what="your saved jobs" onRetry={savedQ.reload} />}
      {kind === "freelance" ? (
        <WorkTabs
          items={["Best matches", "Most recent", "Saved", AI_TAB].map((k) => ({ key: k, label: k }))}
          v={AI_TAB}
        />
      ) : (
        <Tabs items={["All", "Contract", "Full-time"]} v={filter} set={setFilter} />
      )}
      <div className="mt-5 space-y-4">
        {matches.loading && (
          <Card>
            <Loading text="Finding your best matches…" />
          </Card>
        )}
        {!matches.loading && statusOf(matches.error) === 404 && (
          <Card>
            <div className="v2-empty">
              <Ic n="star" s={28} c="mx-auto" />
              <h2 className="text-base font-bold">Create your professional profile to see matches</h2>
              <p>
                Matches compare your skills, experience and preferences with every job. Until then, browse all jobs.
              </p>
              <div className="mt-4 flex flex-wrap justify-center gap-2">
                <Btn onClick={() => goRoute("onboarding")}>Create my profile</Btn>
                <Btn v="outline" onClick={() => goRoute("jobs")}>
                  Browse jobs
                </Btn>
              </div>
            </div>
          </Card>
        )}
        {!matches.loading && !!matches.error && statusOf(matches.error) !== 404 && !matches.data && (
          <LoadError what="your matches" onRetry={matches.reload} />
        )}
        {rows.map((m: any) => {
          const j = toFigmaJob(m.job);
          return (
            <Card key={m.id}>
              <div className="flex items-start gap-4">
                <Lg name={j.co} />
                <div className="min-w-0 flex-1">
                  <button
                    onClick={() => goRoute("jobdetail/" + encodeURIComponent(j.id))}
                    className="text-left text-lg font-bold text-link"
                  >
                    {j.t}
                  </button>
                  <p className="mt-1 text-sm text-slate-500">{[j.co, j.loc, j.pay].filter(Boolean).join(" · ")}</p>
                </div>
                <Tag t="blue">{Math.round(m.overall_score)}% match</Tag>
              </div>
              {kind === "freelance" && (
                <p className="mt-2 text-sm">
                  {[j.post && `Posted ${j.post}`, j.type, j.lvl, m.job.timeline].filter(Boolean).join(" · ")}
                </p>
              )}
              {!!m.matching_skills?.length && (
                <p className="mt-2 text-sm">Matched skills · {m.matching_skills.slice(0, 5).join(", ")}</p>
              )}
              {!!m.missing_skills?.length && (
                <p className="mt-1 text-sm">Missing skills · {m.missing_skills.slice(0, 5).join(", ")}</p>
              )}
              {m.reasoning && !/doesn.t state an experience level/i.test(m.reasoning) && (
                <p className="my-4 text-sm text-slate-600">{m.reasoning}</p>
              )}
              <div className="mt-4 flex flex-wrap gap-2">
                <Btn onClick={() => goRoute("jobdetail/" + encodeURIComponent(j.id))}>View match & apply</Btn>
                <Btn
                  v={saved.has(j.id) ? "soft" : "gray"}
                  icon="bookmark"
                  disabled={savedQ.loading || !!savedQ.error}
                  onClick={() => toggle(j.id)}
                >
                  {saved.has(j.id) ? "Saved" : "Save job"}
                </Btn>
                <Btn v="gray" onClick={() => dismiss(m.id)}>
                  Not relevant
                </Btn>
              </div>
            </Card>
          );
        })}
        {!matches.loading &&
          !matches.error &&
          !rows.length &&
          (all.length ? (
            <Empty
              icon="star"
              text="No matches for this filter"
              body="Try another job type to see the rest of your matches."
              action="Show all matches"
              onAction={() => setFilter("All")}
            />
          ) : (
            <Empty
              icon="star"
              text="No matches yet"
              body={
                kind === "freelance"
                  ? "New contract and freelance projects that fit your skills and preferences appear here. You can also browse every open project."
                  : "Add your skills and work preferences and we’ll match you with roles as they’re posted."
              }
              action="Update job preferences"
              to="onboarding"
            />
          ))}
      </div>
      <Notice text={notice} onDismiss={() => setNotice("")} />
    </Page>
  );
}
// Application status as a readable, coloured pill (never the raw enum).
const STATUS_LABEL: Record<string, string> = {
  INVITED: "Invited",
  SUBMITTED: "Applied",
  APPLIED: "Applied",
  REVIEWING: "In review",
  SHORTLISTED: "Interviewing",
  WITHDRAWN: "Withdrawn",
  REJECTED: "Not selected",
  ACCEPTED: "Accepted",
  CANCELLED: "Cancelled",
};
const statusLabel = (s: string) => STATUS_LABEL[s] ?? s.replaceAll("_", " ").toLowerCase();
const statusTone = (s: string) =>
  ["ACCEPTED", "SHORTLISTED"].includes(s)
    ? "green"
    : s === "REJECTED"
      ? "red"
      : ["WITHDRAWN", "CANCELLED"].includes(s)
        ? "gray"
        : s === "INVITED"
          ? "amber"
          : "blue";
// One job tracker (spec gap 1): saved jobs and every application stage behind status pills.
const TRACKER: Record<string, string[]> = {
  "In progress": ["INVITED"],
  Applied: ["SUBMITTED", "APPLIED", "REVIEWING"],
  Interview: ["SHORTLISTED"],
  Archived: ["WITHDRAWN", "REJECTED", "ACCEPTED", "CANCELLED"],
};
export function Applications({ initial }: { initial?: string } = {}) {
  /* Live */ const [picked, setTab] = useState<string | null>(initial ?? null);
  const apps = useApi<any[]>("/applications/me", { limit: 100 });
  const [skip, setSkip] = useState(0);
  const savedQ = useApi<any[]>("/saved-jobs", { skip, limit: 100 });
  const rows = (apps.data ?? []).map((a: any) => ({
    id: a.application.id,
    jobId: a.job.id,
    title: a.job.title,
    company: a.job.company_name || "Company",
    status: a.application.status,
    note: a.application.cover_note || "",
    expires: a.application.invite_expires_at as string | null,
  }));
  const [declining, setDeclining] = useState<any>(null);
  const [declineReason, setDeclineReason] = useState("NOT_INTERESTED");
  const [revising, setRevising] = useState<any>(null);
  const [revision, setRevision] = useState("");
  // Read the clock once per mount so rendering stays pure.
  const [now] = useState(() => Date.now());
  const expired = (x: any) => !!x.expires && new Date(x.expires).getTime() < now;
  const [selected, setSelected] = useState<any>(null);
  const [withdraw, setWithdraw] = useState<any>(null);
  const [err, setErr] = useState("");
  // Open on the most urgent stage that has something in it (pending invitations first), so the next step is in front.
  const tab =
    picked ??
    ["In progress", "Interview", "Applied"].find((t) => rows.some((x) => TRACKER[t].includes(x.status))) ??
    "Applied";
  const shown = rows.filter((x) => (TRACKER[tab] ?? []).includes(x.status));
  const count = (t: string) =>
    t === "Saved"
      ? (savedQ.total ?? savedQ.data?.length ?? "…")
      : rows.filter((x) => TRACKER[t].includes(x.status)).length;
  const act = async (fn: () => Promise<unknown>) => {
    setErr("");
    try {
      await fn();
      apps.reload();
    } catch (e) {
      setErr(extractErrorMessage(e, "That didn't work. Please try again."));
    }
  };
  return (
    <Page
      title={tab === "Saved" ? "Saved jobs" : "Job tracker"}
      sub="Saved jobs and every application, with a clear next step"
    >
      <div role="tablist" aria-label="Job tracker" className="rap-myjobs-tabs">
        {["Saved", ...Object.keys(TRACKER)].map((t) => (
          <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)}>
            {t} <span className="rap-myjobs-count">{count(t)}</span>
          </button>
        ))}
      </div>
      {tab === "Saved" && (
        <>
          <SavedList
            q={savedQ}
            onRemove={() => {
              if (skip && savedQ.data?.length === 1) setSkip(skip - 100);
              else savedQ.reload();
            }}
          />
          <div className="flex flex-wrap gap-2">
            {skip > 0 && (
              <Btn v="outline" onClick={() => setSkip(skip - 100)}>
                Previous saved jobs
              </Btn>
            )}
            {skip + 100 < (savedQ.total ?? 0) && <Btn onClick={() => setSkip(skip + 100)}>More saved jobs</Btn>}
          </div>
        </>
      )}
      {err && (
        <p role="alert" className="mt-3 text-sm text-red-600">
          {err}
        </p>
      )}
      <div className={cx("rap-myjobs-list", tab === "Saved" && "hidden")}>
        {apps.loading && <Loading text="Loading your applications…" />}
        {!apps.loading && !!apps.error && !apps.data && <LoadError what="your applications" onRetry={apps.reload} />}
        {shown.map((x) => (
          <div key={x.id} className="rap-myjobs-row">
            <div className="flex flex-wrap items-center gap-3">
              <Lg name={x.company} s={56} r={4} />
              <div className="rap-myjobs-main">
                <button className="rap-myjobs-title" onClick={() => openJob(x.jobId)}>
                  {x.title}
                </button>
                <p className="text-sm text-slate-500">{x.company}</p>
              </div>
              <span className={cx("rap-status-pill", statusTone(x.status))}>{statusLabel(x.status)}</span>
              <Btn v="gray" onClick={() => setSelected(x)}>
                View details
              </Btn>
              {!["WITHDRAWN", "REJECTED", "ACCEPTED", "INVITED"].includes(x.status) && (
                <Btn v="outline" onClick={() => setWithdraw(x)}>
                  Withdraw
                </Btn>
              )}
              {["SUBMITTED", "APPLIED"].includes(x.status) && (
                <Btn
                  v="gray"
                  onClick={() => {
                    setRevision(x.note);
                    setRevising(x);
                  }}
                >
                  Edit proposal
                </Btn>
              )}
              {x.status === "INVITED" && expired(x) && <Tag t="gray">Invitation expired</Tag>}
              {x.status === "INVITED" && !expired(x) && (
                <>
                  {x.expires && (
                    <span className="text-xs text-slate-500">
                      Open until {new Date(x.expires).toLocaleDateString()}
                    </span>
                  )}
                  <Btn onClick={() => act(() => api.patch(`/applications/${x.id}/respond`, { accept: true }))}>
                    Accept invitation
                  </Btn>
                  <Btn v="gray" onClick={() => setDeclining(x)}>
                    Decline
                  </Btn>
                </>
              )}
            </div>
          </div>
        ))}
        {tab !== "Saved" && !apps.loading && !(apps.error && !apps.data) && !shown.length && (
          <div className="rap-myjobs-emptycard">
            <div className="v2-empty">
              <Ic n="briefcase" s={36} c="mx-auto text-slate-400" />
              <h2>
                {tab === "Archived"
                  ? "A record of your job search"
                  : tab === "In progress"
                    ? "Your next steps, together"
                    : "Find your next opportunity"}
              </h2>
              <p className="my-3 text-slate-500">
                {tab === "Archived"
                  ? "Withdrawn and completed applications will stay here for reference. Your active search continues in the other tabs."
                  : tab === "In progress"
                    ? "Invitations and applications under review appear here. Explore jobs and apply when you find a role that fits."
                    : "Track each application from your first introduction to the hiring decision. Start by finding a role that fits your skills."}
              </p>
              <Btn onClick={() => visit("jobs")}>Explore jobs</Btn>
            </div>
            <div className="grid gap-3 border-t border-slate-200 pt-4 sm:grid-cols-2">
              <div>
                <h3 className="font-semibold">Build your shortlist</h3>
                <p className="mt-1 text-sm text-slate-500">
                  Save interesting roles while you compare teams and requirements.
                </p>
              </div>
              <div>
                <h3 className="font-semibold">Stay ready to apply</h3>
                <p className="mt-1 text-sm text-slate-500">
                  Keep your professional profile current and tailor your introduction to each opportunity.
                </p>
              </div>
            </div>
          </div>
        )}
      </div>
      <Modal open={!!selected} onClose={() => setSelected(null)} title="Application details">
        {selected && (
          <>
            <h2>{selected.title}</h2>
            <p className="my-2 text-slate-500">{selected.company}</p>
            <span className={cx("rap-status-pill", statusTone(selected.status))}>{statusLabel(selected.status)}</span>
            <h3 className="mt-5">Your cover note</h3>
            <p className="my-3 text-slate-600">{selected.note || "No cover note attached."}</p>
            {selected.status !== "WITHDRAWN" && <InterviewPrepPanel applicationId={String(selected.id)} />}
            {selected.status !== "WITHDRAWN" && <MockInterviewPanel applicationId={String(selected.id)} />}
            <p className="rounded-lg bg-brand-soft p-3 text-sm">
              You will receive a notification when the company updates your application.
            </p>
            <Btn
              c="mt-5"
              onClick={() => {
                setSelected(null);
                openJob(selected.jobId);
              }}
            >
              View job
            </Btn>
          </>
        )}
      </Modal>
      <Modal open={!!declining} onClose={() => setDeclining(null)} title="Decline invitation">
        <Field label="Reason (shared with the organization)">
          <select className={inputCls} value={declineReason} onChange={(e) => setDeclineReason(e.target.value)}>
            <option value="NOT_INTERESTED">Not interested in this role</option>
            <option value="NOT_AVAILABLE">Not available right now</option>
            <option value="RATE_TOO_LOW">The budget doesn’t fit</option>
            <option value="NOT_A_FIT">My skills aren’t a fit</option>
            <option value="OTHER">Other</option>
          </select>
        </Field>
        <p className="mt-3 text-sm text-slate-500">Declining doesn’t stop you from receiving future invitations.</p>
        <div className="mt-5 flex justify-end gap-2">
          <Btn v="gray" onClick={() => setDeclining(null)}>
            Cancel
          </Btn>
          <Btn
            onClick={() => {
              const d = declining;
              setDeclining(null);
              act(() => api.patch(`/applications/${d.id}/respond`, { accept: false, decline_reason: declineReason }));
            }}
          >
            Decline
          </Btn>
        </div>
      </Modal>
      <Modal open={!!revising} onClose={() => setRevising(null)} title="Edit your proposal">
        <Field label="Cover note">
          <textarea
            className={`${inputCls} h-40 py-2`}
            value={revision}
            maxLength={5000}
            onChange={(e) => setRevision(e.target.value)}
          />
        </Field>
        <p className="mt-2 text-sm text-slate-500">You can edit until the organization starts reviewing it.</p>
        <div className="mt-5 flex justify-end gap-2">
          <Btn v="gray" onClick={() => setRevising(null)}>
            Cancel
          </Btn>
          <Btn
            onClick={() => {
              const r = revising;
              setRevising(null);
              act(() => api.patch(`/applications/${r.id}/proposal`, { cover_note: revision }));
            }}
          >
            Save proposal
          </Btn>
        </div>
      </Modal>
      <Modal open={!!withdraw} onClose={() => setWithdraw(null)} title="Withdraw application?">
        <p className="mb-5 text-slate-600">
          This removes your application from the active pipeline. You can review it in Archived.
        </p>
        <div className="flex justify-end gap-2">
          <Btn v="gray" onClick={() => setWithdraw(null)}>
            Keep application
          </Btn>
          <Btn
            v="danger"
            onClick={() => {
              const w = withdraw;
              setWithdraw(null);
              act(() => api.patch(`/applications/${w.id}/withdraw`));
            }}
          >
            Withdraw application
          </Btn>
        </div>
      </Modal>
    </Page>
  );
}
export function Saved() {
  return <Applications initial="Saved" />;
}

function SavedList({
  q,
  onRemove,
}: {
  onRemove: () => void;
  q: { data?: any[] | null; loading: boolean; error?: unknown; reload: () => void };
}) {
  const rows = (q.data ?? []).map(toFigmaJob);
  const [notice, setNotice] = useState("");
  const failed = !q.loading && !!q.error;
  return (
    <>
      <div className="rap-myjobs-list">
        {q.loading && <Loading text="Loading your saved jobs…" />}
        {failed && <LoadError what="your saved jobs" onRetry={q.reload} />}
        {rows.map((j) => (
          <div key={j.id} className="rap-myjobs-row">
            <div className="flex flex-wrap items-center gap-3">
              <Lg name={j.co} s={56} r={4} />
              <div className="rap-myjobs-main">
                <button className="rap-myjobs-title" onClick={() => openJob(j.id)}>
                  {j.t}
                </button>
                <p className="text-sm text-slate-500">{[j.co, j.pay].filter(Boolean).join(" · ")}</p>
              </div>
              <Btn onClick={() => openJob(j.id)}>View job</Btn>
              <Btn
                v="gray"
                onClick={async () => {
                  try {
                    await api.delete(`/saved-jobs/${j.id}`);
                    setNotice("Job removed from saved jobs.");
                    onRemove();
                  } catch (e) {
                    setNotice(extractErrorMessage(e, "We couldn’t remove that job. Please try again."));
                  }
                }}
              >
                Remove
              </Btn>
            </div>
          </div>
        ))}
        {!q.loading && !failed && !rows.length && <Empty text="Your saved jobs will appear here" />}
      </div>
      <Notice text={notice} onDismiss={() => setNotice("")} />
    </>
  );
}

export function Engineers() {
  // Live: /engineers (or /engineers/search when searching); Connect and (for companies) Invite to a job are real.
  const { user } = useAuth();
  const [q, setQ] = useState("");
  const [term, setTerm] = useState("");
  const [avail, setAvail] = useState(false);
  const [tz, setTz] = useState("Any");
  const [maxRate, setMaxRate] = useState(0);
  const [sort, setSort] = useState("recent");
  const [notice, setNotice] = useState("");
  const [inviting, setInviting] = useState<any>(null);
  const q1 = useProfileDirectory(term, undefined, {
    ...(sort !== "recent" ? { sort } : {}),
    ...(maxRate > 0 ? { max_rate: maxRate } : {}),
    ...(avail ? { available_now: true } : {}),
    ...(tz !== "Any" ? { timezone_region: tz === "Americas" ? "America" : tz } : {}),
  });
  const conns = useApi<any[]>(user ? "/connections" : null, { limit: 200 });
  const myJobs = useApi<any[]>(isMember(user) ? "/jobs/company" : null, { limit: 100 });
  const known = new Set((conns.data ?? []).flatMap((c: any) => [c.sender_id, c.receiver_id]));
  const region = (t?: string | null) => (t || "").split("/")[0].replace("America", "Americas");
  const ENGS = (q1.data ?? [])
    .filter((e: any) => e.user_id !== user?.id)
    .map((e: any) => ({
      id: e.id,
      uid: e.user_id,
      photo: e.profile_image_url,
      n: displayName(e),
      r: e.headline || e.primary_role || "Professional",
      loc: e.location || "",
      rate: e.hourly_rate ?? 0,
      sk: e.skills || [],
      av: e.availability || (e.is_open_to_work ? "Open to work" : ""),
      exp: e.years_of_experience || 0,
      tz: region(e.timezone),
      verified: e.is_verified,
    }));
  const regions = [
    "Any",
    "Africa",
    "Americas",
    "Asia",
    "Europe",
    "Australia",
    "Pacific",
    "Atlantic",
    "Indian",
    "Antarctica",
    "Arctic",
    "UTC",
  ];
  const list = ENGS;
  const connect = async (uid: string) => {
    if (!user) {
      goRoute("login");
      return;
    }
    try {
      await api.post("/connections", { receiver_id: uid });
      conns.reload();
      setNotice("Connection request sent");
    } catch (e) {
      setNotice(extractErrorMessage(e, "Couldn't send that request."));
    }
  };
  const invite = async (jobId: string) => {
    try {
      await api.post(`/applications/jobs/${jobId}/invite/${inviting.id}`);
      setNotice(`${inviting.n} was invited to apply`);
    } catch (e) {
      setNotice(extractErrorMessage(e, "Couldn't send that invitation."));
    }
    setInviting(null);
  };
  const open = (id: string) => {
    goRoute(`engineer/${encodeURIComponent(String(id))}`);
  };
  return (
    <Page
      title="Find people"
      act={
        <MemberLinks
          label="People and hiring"
          routes={user ? ["network", "invitations", "talent"] : ["talent", "companies"]}
        />
      }
      sub="Discover professionals by skills, availability and experience"
      w="max-w-none"
    >
      <div className="grid gap-4 grid-cols-1 xl:grid-cols-[260px_minmax(0,1fr)]">
        <Card c="min-w-0 h-fit rounded-xl" p="p-3 sm:p-4">
          <form
            role="search"
            aria-label="Professional directory"
            onSubmit={(e) => {
              e.preventDefault();
              setTerm(q.trim());
            }}
          >
            <label htmlFor="directory-keyword" className="mb-2 block text-sm font-semibold">
              Keyword
            </label>
            <div className="flex items-center gap-2">
              <input
                id="directory-keyword"
                type="search"
                value={q}
                onChange={(e) => {
                  setQ(e.target.value);
                  if (!e.target.value) setTerm("");
                }}
                placeholder="Name, role or skill"
                aria-label="Search professionals"
                className="h-11 min-w-0 flex-1 rounded-full bg-slate-100 px-3 text-base focus-visible:ring-2 focus-visible:ring-brand sm:text-sm"
              />
              <button
                type="submit"
                aria-label="Search directory"
                className="grid size-11 shrink-0 place-items-center rounded-full bg-brand text-white"
              >
                <Ic n="search" s={20} />
              </button>
            </div>
          </form>
          {(q || term || avail || tz !== "Any" || maxRate > 0) && (
            <button
              type="button"
              className="min-h-11 text-sm font-semibold text-link"
              onClick={() => {
                setQ("");
                setTerm("");
                setAvail(false);
                setTz("Any");
                setMaxRate(0);
              }}
            >
              Clear search and filters
            </button>
          )}
          <details
            className="mt-2 border-t border-slate-200"
            ref={(el) => {
              if (!el || el.dataset.initialized) return;
              el.dataset.initialized = "true";
              el.open = window.matchMedia?.("(min-width: 80rem)").matches ?? false;
            }}
          >
            <summary className="min-h-11 cursor-pointer py-3 text-sm font-bold">
              Filters{(avail || tz !== "Any" || maxRate > 0) && " applied"}
            </summary>
            <p id="directory-zone" className="mb-2 text-sm font-semibold">
              Timezone
            </p>
            <div role="group" aria-labelledby="directory-zone" className="mb-4 flex flex-wrap gap-2">
              {regions.map((x) => (
                <button
                  key={x}
                  aria-pressed={tz === x}
                  onClick={() => setTz(x)}
                  className={cx(
                    "min-h-11 rounded-full px-3 py-1 text-sm font-semibold",
                    tz === x ? "bg-brand text-white" : "bg-slate-100 text-slate-700 hover:bg-slate-200",
                  )}
                >
                  {x}
                </button>
              ))}
            </div>
            <label htmlFor="directory-rate" className="mb-1 block text-sm font-semibold">
              Maximum hourly rate (USD)
            </label>
            <input
              id="directory-rate"
              type="number"
              inputMode="decimal"
              min={0}
              step="any"
              placeholder="No limit"
              value={maxRate || ""}
              onChange={(e) => setMaxRate(Math.max(0, Number(e.target.value)))}
              className="mb-2 min-h-11 w-full rounded-lg border border-slate-300 px-3 text-base sm:text-sm"
            />
            <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm font-medium">
              <input type="checkbox" checked={avail} onChange={(e) => setAvail(e.target.checked)} />
              Available now only
            </label>
            <div className="mt-4 rounded-lg bg-accent-soft p-3 text-sm">
              <p className="mb-1 flex items-center gap-1 font-bold text-accent">
                <Ic n="spark" s={14} />
                AI tip
              </p>
              <p className="text-slate-700">
                {isMember(user)
                  ? "Open a job’s Candidates view to see professionals ranked by match against that role."
                  : "Keep your own profile complete so companies find you here."}
              </p>
            </div>
          </details>
        </Card>
        <div>
          <Card c="mb-3 rounded-xl" p="p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm font-semibold">
                {q1.loading
                  ? "Loading…"
                  : `Showing ${list.length} professionals${q1.more ? " · more available below" : ""}`}
              </p>
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <span className="text-slate-500">Sort by</span>
                {[
                  ["recent", "Recently updated"],
                  ["rate", "Lowest rate"],
                  ["experience", "Experience"],
                ].map((x) => (
                  <button
                    key={x[0]}
                    aria-pressed={sort === x[0]}
                    onClick={() => setSort(x[0])}
                    className={cx(
                      "rounded-full px-3 py-1.5 font-semibold",
                      sort === x[0] ? "bg-brand-soft text-link" : "bg-slate-100 text-slate-700 hover:bg-slate-200",
                    )}
                  >
                    {x[1]}
                  </button>
                ))}
              </div>
            </div>
          </Card>
          <div className="space-y-3">
            {list.map((e: any) => (
              <Card key={e.id} c="rounded-xl" p="p-4">
                <div className="flex flex-wrap items-start gap-4">
                  <Av name={e.n} s={64} src={e.photo} />
                  <div className="min-w-[220px] flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <button onClick={() => open(e.id)} className="text-[17px] font-bold text-link hover:underline">
                        {e.n}
                      </button>
                      {e.verified && <Tag v="gray">Verified</Tag>}
                    </div>
                    <p className="text-sm text-slate-700">{e.r}</p>
                    <p className="text-sm text-slate-500">
                      {[e.loc, e.exp ? `${e.exp} yrs` : ""].filter(Boolean).join(" · ")}
                      {(e.loc || e.exp) && e.av ? " · " : ""}
                      <span className={/now|open/i.test(e.av) ? "font-semibold text-emerald-700" : ""}>{e.av}</span>
                    </p>
                    <div className="mt-2 flex flex-wrap gap-1">
                      {e.sk.slice(0, 8).map((k: string) => (
                        <Tag key={k} v="gray">
                          {k}
                        </Tag>
                      ))}
                    </div>
                  </div>
                  <div className="text-right">
                    {e.rate > 0 && (
                      <p className="text-xl font-bold">
                        USD {e.rate}
                        <span className="text-sm font-medium text-slate-500">/hr</span>
                      </p>
                    )}
                    <div className="mt-2 flex flex-wrap justify-end gap-2">
                      <Btn
                        v={known.has(e.uid) ? "gray" : "outline"}
                        sm
                        onClick={() => (known.has(e.uid) ? visit("network") : connect(e.uid))}
                      >
                        {known.has(e.uid) ? "View network" : "Connect"}
                      </Btn>
                      {isMember(user) && (
                        <Btn v="primary" sm onClick={() => setInviting(e)}>
                          Invite
                        </Btn>
                      )}
                    </div>
                  </div>
                </div>
              </Card>
            ))}
            {!q1.loading && !!q1.error && !q1.data.length && (
              <Card c="rounded-xl" p="p-10">
                <div role="alert" className="text-center text-slate-500">
                  <p>We couldn’t load professionals.</p>
                  <Btn v="outline" sm c="mt-3" onClick={q1.reload}>
                    Try again
                  </Btn>
                </div>
              </Card>
            )}
            {(!q1.error || q1.data.length > 0) && <ProfilePages directory={q1} />}
            {!q1.loading && !q1.error && !q1.more && list.length === 0 && (
              <Card c="rounded-xl" p="p-10">
                <p className="text-center text-slate-500">
                  No professionals match these filters. Try a broader search.
                </p>
              </Card>
            )}
          </div>
        </div>
      </div>
      <Modal open={!!inviting} onClose={() => setInviting(null)} title={`Invite ${inviting?.n ?? ""} to apply`}>
        {(myJobs.data ?? []).filter((j: any) => j.is_active).length ? (
          <div className="space-y-2">
            {(myJobs.data ?? [])
              .filter((j: any) => j.is_active)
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
          <p className="text-slate-500">
            Post a job first, then invite professionals to apply.{" "}
            <button
              className="font-semibold text-link"
              onClick={() => {
                setInviting(null);
                goRoute("postjob");
              }}
            >
              Post a job
            </button>
          </p>
        )}
      </Modal>
      <Notice text={notice} onDismiss={() => setNotice("")} />
    </Page>
  );
}

/** Directory entries only show facts returned by the listing APIs. */
function CompanyCard({ c, onOpen }: { c: any; onOpen: (id: string) => void }) {
  const [followers, setFollowers] = useState<number | null>(c.followers ?? null);
  return (
    <Card c="rap-company-card" p={false}>
      <div
        className="rap-company-cover"
        data-tone={[...String(c.n ?? "")].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) >>> 0, 5) % 4}
      />
      <button className="rap-company-logo" onClick={() => onOpen(c.id)} aria-label={`Open ${c.n}`}>
        {c.logo ? <img src={c.logo} alt="" loading="lazy" referrerPolicy="no-referrer" /> : <Lg name={c.n} s={64} />}
      </button>
      <div className="rap-company-info">
        <button className="rap-company-name" onClick={() => onOpen(c.id)}>
          {c.n}
        </button>
        {(c.ind || c.size) && (
          <p className="rap-company-meta">
            <Ic n="building" s={14} />
            {[c.ind, c.size && `${c.size} employees`].filter(Boolean).join(" · ")}
          </p>
        )}
        {c.loc && (
          <p className="rap-company-meta">
            <Ic n="pin" s={14} />
            {c.loc}
          </p>
        )}
        {c.tag && (
          <p className="rap-company-meta line-clamp-1">
            <Ic n="spark" s={14} />
            Focus: {c.tag}
          </p>
        )}
        <div className="mt-1 flex flex-wrap justify-center gap-1">
          {c.hiring && <Tag v="blue">Hiring</Tag>}
          {c.verified && <Tag v="gray">Verified</Tag>}
        </div>
        <p className="rap-company-stats rap-company-meta">
          <Ic n="users" s={14} />
          {[
            followers !== null && followersLabel(followers),
            c.jobs > 0 && `${c.jobs} open role${c.jobs === 1 ? "" : "s"}`,
          ]
            .filter(Boolean)
            .join(" · ")}
        </p>
      </div>
      <div className="rap-company-actions">
        <FollowButton
          sm
          companyId={c.id}
          name={c.n}
          initial={c.following}
          onChange={(s) => setFollowers(s.followers)}
        />
        <Btn v="outline" sm onClick={() => onOpen(c.id)}>
          View page
        </Btn>
      </div>
    </Card>
  );
}

export function Companies() {
  // Live: /companies/public with open-role counts from real postings.
  const [q, setQ] = useState("");
  const [hiring, setHiring] = useState(false);
  const [onlyFollowed, setOnlyFollowed] = useState(false);
  const cos = useApi<any[]>("/companies/public", { limit: 100 });
  const followed = useFollowedCompanies();
  const jobs = useApi<any[]>("/jobs", { source: "DIRECT", limit: 100 });
  const roles = (id: string) => (jobs.data ?? []).filter((j: any) => j.company_id === id).length;
  const COS = (cos.data ?? []).map((c: any) => ({
    id: c.id,
    n: c.name,
    ind: c.industry,
    size: c.company_size,
    loc: c.location,
    jobs: jobs.data && !jobs.error ? roles(c.id) : null,
    hiring: c.hiring_status === "actively_hiring" || roles(c.id) > 0,
    tag: (c.tech_stack || []).join(", "),
    verified: c.is_verified,
    logo: safeHref(c.logo_url),
    followers: typeof c.follower_count === "number" ? c.follower_count : null,
    following: typeof c.is_following === "boolean" ? c.is_following : "follower_count" in c ? false : undefined,
  }));
  const list = COS.filter(
    (c: any) =>
      (!onlyFollowed || !!followed?.has(c.id)) &&
      (!hiring || c.hiring) &&
      [c.n, c.ind, c.loc, c.tag].filter(Boolean).join(" ").toLowerCase().includes(q.toLowerCase()),
  );
  const liveRoleCount = COS.reduce((n: number, company: any) => n + (company.jobs ?? 0), 0);
  const open = (id: string) => {
    goRoute(`company/${encodeURIComponent(String(id))}`);
  };
  return (
    <Page title="Companies" sub="Follow teams, explore their work and find open roles" w="max-w-none">
      <header className="rap-discovery-hero">
        <div className="rap-discovery-copy">
          <span className="rap-discovery-kicker">
            <Ic n="building" s={15} /> Teams behind the work
          </span>
          <h2>Find a company that fits.</h2>
          <p>Explore real company pages, follow teams and see the roles they have shared.</p>
          <div className="rap-discovery-stats">
            <span>
              <b>{COS.length}</b> companies
            </span>
            <span>
              <b>{jobs.loading ? "…" : liveRoleCount}</b> open roles
            </span>
            <span>
              <b>{followed?.size ?? 0}</b> followed
            </span>
          </div>
        </div>
        <div className="rap-discovery-art" aria-hidden="true">
          <svg viewBox="0 0 220 160">
            <defs>
              <linearGradient id="company-art" x1="0" x2="1">
                <stop stopColor="#f7b928" />
                <stop offset="1" stopColor="#ff7a00" />
              </linearGradient>
            </defs>
            <rect x="55" y="22" width="110" height="120" rx="18" fill="white" />
            <path
              d="M80 142V52h60v90M94 69h12m18 0h8M94 88h12m18 0h8M94 108h12m18 0h8"
              stroke="#0866ff"
              strokeWidth="7"
              strokeLinecap="round"
            />
            <circle cx="42" cy="42" r="17" fill="#31a24c" />
            <path d="m35 42 5 5 10-11" fill="none" stroke="white" strokeWidth="4" strokeLinecap="round" />
            <circle cx="178" cy="119" r="20" fill="url(#company-art)" />
            <path d="M170 119h16m-8-8v16" stroke="white" strokeWidth="4" strokeLinecap="round" />
          </svg>
        </div>
      </header>
      <Card c="company-tools mb-3" p="p-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex h-10 flex-1 items-center gap-2 rounded-full bg-slate-100 px-3">
            <Ic n="search" s={16} c="text-slate-500" />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search companies, industries or focus"
              aria-label="Search companies"
              className="w-full bg-transparent text-sm outline-none"
            />
          </div>
          <button
            aria-pressed={hiring}
            onClick={() => setHiring(!hiring)}
            className={cx(
              "h-9 rounded-md px-4 text-[15px] font-semibold",
              hiring ? "bg-brand text-white" : "bg-slate-100 text-slate-700 hover:bg-slate-200",
            )}
          >
            Hiring now
          </button>
          {followed && (
            <button
              aria-pressed={onlyFollowed}
              onClick={() => setOnlyFollowed(!onlyFollowed)}
              className={cx(
                "h-9 rounded-md px-4 text-[15px] font-semibold",
                onlyFollowed ? "bg-brand text-white" : "bg-slate-100 text-slate-700 hover:bg-slate-200",
              )}
            >
              Companies you follow ({followed.size})
            </button>
          )}
          <span className="text-sm text-slate-500">
            {cos.error
              ? ""
              : cos.loading
                ? "Loading…"
                : `${list.length} ${list.length === 1 ? "company" : "companies"}`}
          </span>
        </div>
      </Card>
      {!!jobs.error && <LoadError what="open roles" error={jobs.error} onRetry={jobs.reload} />}
      {!!cos.error && <LoadError what="companies" error={cos.error} onRetry={cos.reload} />}
      {cos.loading && !cos.data && <Loading text="Loading companies…" />}
      <div className="rap-company-grid">
        {list.map((c: any) => (
          <CompanyCard key={c.id} c={c} onOpen={open} />
        ))}
        {!cos.loading && !cos.error && list.length === 0 && (
          <Card c="rap-company-empty col-span-full">
            <FriendlyEmpty
              tone="orange"
              icon="building"
              title={q || hiring || onlyFollowed ? "Find a team that fits" : "Discover your next team"}
              body={
                q || hiring || onlyFollowed
                  ? "No companies match these filters. Try a broader search or include teams that are not currently hiring."
                  : "Company pages bring team information and open roles together. Explore jobs while more teams build their presence here."
              }
              action={
                <Btn
                  onClick={() => {
                    if (q || hiring || onlyFollowed) {
                      setQ("");
                      setHiring(false);
                      setOnlyFollowed(false);
                    } else visit("jobs");
                  }}
                >
                  {q || hiring || onlyFollowed ? "Clear filters" : "Explore jobs"}
                </Btn>
              }
            />
            <div className="border-t border-slate-200 pt-4">
              <h3 className="font-semibold">Look beyond the job title</h3>
              <p className="mt-1 text-sm text-slate-500">
                Use company pages to review a team&apos;s focus, location and current opportunities before you apply.
              </p>
            </div>
          </Card>
        )}
      </div>
    </Page>
  );
}

function AppearancePanel() {
  const [theme, setTheme] = useTheme();
  const opts: [ThemeChoice, string, string][] = [
    ["light", "Light", "White surfaces and dark text."],
    ["dark", "Dark", "Dark surfaces that are easier on the eyes at night."],
    ["system", "Device default", "Follow your device's light or dark setting."],
  ];
  return (
    <>
      <h2>Appearance</h2>
      <p className="mt-1 text-sm text-slate-500">Saved in this browser.</p>
      <div role="radiogroup" aria-label="Theme" className="mt-4 grid gap-3 sm:grid-cols-3">
        {opts.map(([k, l, d]) => (
          <button
            key={k}
            role="radio"
            aria-checked={theme === k}
            onClick={() => setTheme(k)}
            className={cx(
              "rounded-xl border-2 p-4 text-left",
              theme === k ? "border-brand bg-brand-soft" : "border-slate-200 hover:bg-slate-50",
            )}
          >
            <span
              className={cx(
                "mb-3 block h-12 rounded-lg border border-slate-200",
                k === "dark"
                  ? "bg-[#242526]"
                  : k === "light"
                    ? "bg-[#ffffff]"
                    : "bg-[linear-gradient(90deg,#ffffff_50%,#242526_50%)]",
              )}
              aria-hidden
            />
            <b className="block">
              {l}
              {theme === k && <span aria-hidden="true"> ✓</span>}
            </b>
            <span className="text-sm text-slate-500">{d}</span>
          </button>
        ))}
      </div>
    </>
  );
}

// Settings search (inventory gap 13): each section with the words people look for.
const SETTINGS_TITLES: Record<string, [title: string, sub: string]> = {
  Account: ["Account settings", "Your name, sign-in email and appearance"],
  Notifications: ["Notification settings", "Choose what reaches you, and how often"],
  Privacy: ["Privacy & data", "Who can see your profile, and your copy of your data"],
  Billing: ["Billing & plans", "Your plan and what each plan includes"],
  "Connected accounts": ["Connected apps", "Services linked to your account"],
};
/** Connected apps: outside services linked to the account, then the apps built into Remote AI. */
function ConnectedApps({ onNotice }: { onNotice: (m: string) => void }) {
  return (
    <div className="rap-connected">
      <h2>Outside services</h2>
      <GithubConnect />
      <p className="rap-connected-note">
        Public repositories work without signing in: <a href="#repos">browse GitHub</a> or{" "}
        <a href="#quality">review a pull request</a>.
      </p>
      <FindGoogleContacts onNotice={onNotice} />
      <h2>Built into Remote AI</h2>
      <p className="rap-connected-note">These apps come with your account. Nothing to connect.</p>
      <ul className="rap-connected-apps">
        {WORKSPACE_APPS.filter((a) => a.route !== "workspace").map((a) => (
          <li key={a.route}>
            <a href={`#${a.route}`}>
              <span className="rap-app-icon" data-app={a.tone} aria-hidden>
                <Ic n={a.icon} s={20} />
              </span>
              {a.label}
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function Settings({ initial }: { initial?: string } = {}) {
  /* Live: /auth/me, /engineers/me (open to work), /auth/logout-all */ const { user, updateUser, logout } = useAuth();
  const [tab] = useState(() =>
    typeof window !== "undefined" && window.location.hash.includes("github=")
      ? "Connected accounts"
      : initial || "Account",
  );
  const [name, setName] = useState(user?.full_name || "");
  const [open, setOpen] = useState<boolean | null>(null);
  const [pub, setPub] = useState<boolean | null>(null);
  const [missingProfile, setNoProfile] = useState(false);
  // From /auth/me: no profile, so don't ask for one just to receive a 404 (A-13).
  const knownNoProfile = user?.has_professional_profile === false;
  const noProfile = missingProfile || knownNoProfile;
  const [profileFailed, setProfileFailed] = useState(false);
  const [profileTry, setProfileTry] = useState(0);
  const [delErr, setDelErr] = useState("");
  const [deleting, setDeleting] = useState(false);
  const [delOpen, setDelOpen] = useState(false);
  const [delText, setDelText] = useState("");
  const [notice, setNotice] = useState("");
  const eng = isMember(user);
  useEffect(() => {
    if (!eng) return;
    if (knownNoProfile) return;
    api
      .get("/engineers/me")
      .then((r) => {
        setOpen(r.data.is_open_to_work !== false);
        setPub(r.data.is_public !== false);
      })
      // 404: no professional profile yet, so there is nothing to make public or private.
      // Anything else is a failure to load, not a missing profile.
      .catch((e) => (statusOf(e) === 404 ? setNoProfile(true) : setProfileFailed(true)));
  }, [eng, profileTry, knownNoProfile]);
  const run = async (fn: () => Promise<unknown>, ok: string) => {
    setNotice("");
    try {
      await fn();
      setNotice(ok);
    } catch (e) {
      setNotice(extractErrorMessage(e, "That didn't work. Please try again."));
    }
  };
  return (
    <Page title={SETTINGS_TITLES[tab][0]} sub={SETTINGS_TITLES[tab][1]} w="max-w-[880px]">
      {/* One navigation per page (D-30): the Account rail opens each settings screen, so the page shows
          only the panel for its route instead of repeating the categories. */}
      <div className="rap-fb-settings">
        <section aria-label={`${tab} settings`} className="rap-settings-panel min-w-0">
          <Card>
            {tab === "Connected accounts" ? (
              <ConnectedApps onNotice={setNotice} />
            ) : tab === "Billing" ? (
              <BillingPanel />
            ) : tab === "Notifications" ? (
              <NotificationPreferences />
            ) : tab === "Account" ? (
              <>
                <h2>Account details</h2>
                <Field label="Full name">
                  <input className={inputCls + " mt-3"} value={name} onChange={(e) => setName(e.target.value)} />
                </Field>
                <p className="my-4 text-sm text-slate-500">
                  Signed in as <b>{user?.email}</b>. Your email is managed by your sign-in provider.
                </p>
                <Btn
                  onClick={() => {
                    if (!name.trim()) {
                      setNotice("Enter your full name.");
                      return;
                    }
                    run(async () => {
                      await api.patch("/auth/me", { full_name: name.trim() });
                      updateUser({ full_name: name.trim() });
                    }, "Account changes saved.");
                  }}
                >
                  Save changes
                </Btn>
                {/* Appearance has no screen of its own; it belongs with the account. */}
                <div className="mt-8 border-t border-slate-100 pt-6">
                  <AppearancePanel />
                </div>
              </>
            ) : tab === "Privacy" ? (
              <>
                <h2>Profile visibility</h2>
                {eng ? (
                  <label className="mt-5 flex items-start gap-3 border-t border-slate-100 pt-4">
                    <input
                      type="checkbox"
                      checked={!!open}
                      disabled={open === null}
                      onChange={(e) => setOpen(e.target.checked)}
                    />
                    <span>
                      <b>Open to work</b>
                      <p className="mt-1 text-sm font-normal text-slate-500">
                        Let hiring companies know you are exploring opportunities.
                      </p>
                    </span>
                  </label>
                ) : (
                  <p className="mt-4 text-sm text-slate-500">
                    Your company profile is public so professionals can learn about your team.
                  </p>
                )}
                {eng && (
                  <label className="mt-4 flex items-start gap-3 border-t border-slate-100 pt-4">
                    <input
                      type="checkbox"
                      checked={!!pub}
                      disabled={pub === null}
                      onChange={(e) => setPub(e.target.checked)}
                    />
                    <span>
                      <b>Show my profile publicly</b>
                      <p className="mt-1 text-sm font-normal text-slate-500">
                        When off, your profile is hidden from the directory, search, candidate matching and shared
                        links. Organizations you apply to can still see it, and the member list shows only your name and
                        photo.
                      </p>
                    </span>
                  </label>
                )}
                <MemberListSetting />
                {eng && noProfile && (
                  <div className="mt-4 rounded-lg bg-slate-50 p-4 text-sm">
                    <p>Create your professional profile to choose whether it’s public and open to work.</p>
                    <Btn sm c="mt-3" onClick={() => goRoute("onboarding")}>
                      Create my profile
                    </Btn>
                  </div>
                )}
                {eng && profileFailed && (
                  <ErrorState
                    title="We couldn’t load your profile settings"
                    onRetry={() => {
                      setProfileFailed(false);
                      setProfileTry((n) => n + 1);
                    }}
                  />
                )}
                {eng && !noProfile && !profileFailed && (
                  <Btn
                    c="mt-5"
                    onClick={() => {
                      /* Never save before the current values load: that would hide the profile. */ if (
                        open === null ||
                        pub === null
                      )
                        return;
                      run(
                        () => api.put("/engineers/me", { is_open_to_work: open, is_public: pub }),
                        "Privacy preferences saved.",
                      );
                    }}
                  >
                    {open === null || pub === null ? "Loading…" : "Save preferences"}
                  </Btn>
                )}
                <div className="mt-8 border-t border-slate-100 pt-5">
                  <h2>Your data</h2>
                  <p className="mt-2 text-sm text-slate-500">
                    Download a copy of everything stored about you, or delete your account.
                  </p>
                  <div className="mt-4 flex flex-wrap gap-2">
                    <Btn
                      v="outline"
                      onClick={() =>
                        run(async () => {
                          const r = await api.get("/auth/me/export");
                          const url = URL.createObjectURL(
                            new Blob([JSON.stringify(r.data, null, 2)], { type: "application/json" }),
                          );
                          const a = document.createElement("a");
                          a.href = url;
                          a.download = "remote-ai-platform-data.json";
                          a.click();
                          URL.revokeObjectURL(url);
                        }, "Your data was downloaded.")
                      }
                    >
                      Download my data
                    </Btn>
                  </div>
                </div>
                {user?.role !== "ADMIN" && (
                  <div className="rap-danger-card mt-6">
                    <h3>Delete account</h3>
                    <p className="mt-1 text-sm text-slate-500">
                      Permanently delete your account and everything in it. This can’t be undone.
                    </p>
                    <Btn
                      v="danger"
                      c="mt-3"
                      onClick={() => {
                        setDelText("");
                        setDelErr("");
                        setDelOpen(true);
                      }}
                    >
                      Delete my account
                    </Btn>
                  </div>
                )}
                <Modal open={delOpen} onClose={() => setDelOpen(false)} title="Delete your account?">
                  <p className="text-sm text-slate-600">
                    This permanently deletes your account, profile, resume, applications, posts and messages you sent.
                    It can’t be undone.
                  </p>
                  <label className="mt-4 block text-sm font-semibold">
                    Type DELETE to confirm
                    <input
                      className={inputCls + " mt-2"}
                      value={delText}
                      onChange={(e) => setDelText(e.target.value)}
                    />
                  </label>
                  {delErr && (
                    <p role="alert" className="mt-3 rounded-lg bg-red-50 p-3 text-sm text-red-800">
                      {delErr}
                    </p>
                  )}
                  <div className="mt-5 flex flex-wrap justify-end gap-2">
                    <Btn v="gray" onClick={() => setDelOpen(false)}>
                      Cancel
                    </Btn>
                    <Btn
                      v="danger"
                      disabled={delText !== "DELETE" || deleting}
                      onClick={async () => {
                        if (delText !== "DELETE" || deleting) return;
                        setDelErr("");
                        setDeleting(true);
                        try {
                          await api.delete("/auth/me", { data: { confirm: "DELETE" } });
                        } catch (e) {
                          // Shown in the dialog: e.g. signed contracts or payments must be settled first.
                          setDelErr(extractErrorMessage(e, "Your account could not be deleted. Please try again."));
                          setDeleting(false);
                          return;
                        }
                        setDelOpen(false);
                        // End the sign-in on every device, not just this one.
                        await logout({ everywhere: true }).catch(() => {});
                        visit("login/deleted");
                      }}
                    >
                      {deleting ? "Deleting…" : delText === "DELETE" ? "Delete my account" : "Type DELETE to continue"}
                    </Btn>
                  </div>
                </Modal>
              </>
            ) : (
              <>
                <h2>Sign-in & security</h2>
                <p className="my-4 text-slate-500">Sign in with an email code or your connected identity provider.</p>
                <div className="flex flex-wrap gap-2">
                  <Btn v="outline" onClick={() => visit("forgot")}>
                    Account recovery
                  </Btn>
                  <Btn
                    v="gray"
                    onClick={() =>
                      run(async () => {
                        await api.post("/auth/logout-all");
                        await logout({ everywhere: true });
                        visit("login");
                      }, "Signed out of all sessions.")
                    }
                  >
                    Sign out all sessions
                  </Btn>
                </div>
              </>
            )}
            {notice && (
              <p role="status" className="mt-5 rounded-lg bg-brand-soft p-3 text-sm text-link">
                {notice}
              </p>
            )}
          </Card>
        </section>
      </div>
    </Page>
  );
}
export function Onboarding({ resume = false }: { resume?: boolean } = {}) {
  /* Live: loads/saves the real engineer profile; resume import uses the real upload + AI parse. */ const [
    step,
    setStep,
  ] = useState(resume ? 1 : 0);
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [data, setData] = useState<any>({
    headline: "",
    role: "",
    location: "",
    skills: "",
    rate: "",
    availability: "Not available",
    isPublic: false,
    timezone: (() => {
      try {
        return Intl.DateTimeFormat().resolvedOptions().timeZone;
      } catch {
        return "";
      }
    })(),
    bio: "",
  });
  const [error, setError] = useState("");
  const [imported, setImported] = useState("");
  const [exists, setExists] = useState(false);
  const { user, updateUser } = useAuth();
  const [knownNoProfile] = useState(user?.has_professional_profile === false);
  // A stale account flag or another setup tab must never trigger the legacy replacement POST.
  const createProfile = async (fields: object) => {
    try {
      await api.post("/engineers/me", fields, { headers: { "If-None-Match": "*" } });
      return true;
    } catch (e) {
      if (statusOf(e) !== 412) throw e;
      updateUser({ has_professional_profile: true });
      setError("A profile already exists. Reload this page to review it before continuing. Nothing was overwritten.");
      return false;
    }
  };
  const [load, setLoad] = useState(knownNoProfile ? "ready" : "loading");
  const [retry, setRetry] = useState(0);
  const [availabilityChanged, setAvailabilityChanged] = useState(false);
  const rateInput = useRef<HTMLInputElement>(null);
  const [manual, setManual] = useState(false);
  const steps = manual
    ? ["Start", "Profile", "Preferences", "Ready"]
    : ["Start", "Resume", "Profile", "Preferences", "Ready"];
  const position = manual && step >= 2 ? step - 1 : step;
  const progress = Math.round((position / (steps.length - 1)) * 100);
  const update = (k: string, v: string) => setData({ ...data, [k]: v });
  const fill = (p: any) =>
    setData((d: any) => ({
      ...d,
      headline: p.headline || d.headline,
      role: p.primary_role || d.role,
      experience: p.experience,
      education: p.education,
      location: p.location || d.location,
      skills: (p.skills || []).length ? p.skills.join(", ") : d.skills,
      bio: p.bio || d.bio,
      rate: p.hourly_rate != null ? String(p.hourly_rate) : d.rate,
      availability: p.availability || d.availability,
      timezone: p.timezone || d.timezone,
    }));
  useEffect(() => {
    // No profile yet (from /auth/me): nothing to prefill, and no 404 to provoke (A-13).
    if (knownNoProfile) return;
    let active = true;
    api
      .get("/engineers/me")
      .then((r) => {
        if (!active) return;
        setExists(true);
        fill(r.data);
        setData((d: any) => ({ ...d, timezone: r.data.timezone ?? "", isPublic: !!r.data.is_public }));
        setLoad("ready");
      })
      .catch((e) => {
        if (active) setLoad(statusOf(e) === 404 ? "ready" : "error");
      });
    return () => {
      active = false;
    };
  }, [knownNoProfile, retry]);
  const importResume = async () => {
    if (!file) return;
    setBusy(true);
    setError("");
    try {
      if (!exists) {
        if (!(await createProfile({ is_public: false, is_open_to_work: false }))) return;
        setExists(true);
        updateUser({ has_professional_profile: true });
      }
      const form = new FormData();
      form.append("file", file);
      /* The upload stores the file; the AI reading runs on the worker ("processing") and the
         profile fills in when it's done, so poll it (A-07). Inline parsing (older servers) answers
         with the final status straight away. */
      const up = await api.post("/engineers/me/resume", form, {
        headers: { "Content-Type": "multipart/form-data" },
        timeout: 90_000,
      });
      if (up.data?.ai_parse_status === "processing") {
        setImported(resumeParseMessage("processing"));
        const { status, profile } = await waitForResumeParse();
        fill(profile);
        setImported(resumeParseMessage(status));
      } else {
        const r = await api.get("/engineers/me");
        fill(r.data);
        setImported(up.data?.message || "Resume uploaded.");
      }
    } catch (e) {
      setError(extractErrorMessage(e, "We couldn't read that file. You can still build your profile by hand."));
    } finally {
      setBusy(false);
    }
  };
  const save = async () => {
    setBusy(true);
    setError("");
    try {
      // An omitted property leaves the previous value in place on PUT.
      const blank = exists ? null : undefined;
      const rate = data.rate === "" ? blank : Number(data.rate);
      if (rateInput.current?.validity.badInput || (rate != null && (!Number.isFinite(rate) || rate < 0))) {
        setError("Enter a nonnegative hourly rate or leave it blank.");
        return;
      }
      const fields = {
        headline: data.headline.trim() || blank,
        primary_role: data.role.trim() || blank,
        location: data.location.trim() || blank,
        bio: data.bio.trim() || blank,
        skills: data.skills
          .split(",")
          .map((s: string) => s.trim())
          .filter(Boolean),
        hourly_rate: rate,
        timezone: data.timezone.trim() || blank,
        ...(availabilityChanged || !exists
          ? {
              availability: data.availability,
              is_open_to_work: data.availability !== "Not available",
            }
          : {}),
        is_public: data.isPublic,
      };
      if (exists) await api.put("/engineers/me", fields);
      else if (!(await createProfile(fields))) return;
      updateUser({ has_professional_profile: true });
      setStep(4);
    } catch (e) {
      setError(extractErrorMessage(e, "We couldn't save your profile. Check your entries and try again."));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Page
      title="Build your professional profile"
      sub="A few details help the right opportunities find you"
      w="max-w-[900px]"
    >
      {step === 4 && <ReferralCard />}
      {step < 4 && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm">Profile setup is optional. You can return from Settings.</p>
          <Btn v="outline" disabled={busy} onClick={() => visit("home")}>
            Set up later
          </Btn>
        </div>
      )}
      {load === "loading" ? (
        <p role="status">Loading your profile…</p>
      ) : load === "error" ? (
        <Card>
          <p role="alert">We couldn’t load your profile. Retry before making changes.</p>
          <Btn
            onClick={() => {
              setLoad("loading");
              setRetry((n) => n + 1);
            }}
          >
            Retry
          </Btn>
        </Card>
      ) : (
        <Card>
          <div className="rap-steps">
            <div className="rap-steps-head">
              <span>
                Step {position + 1} of {steps.length}: <b>{steps[position]}</b>
              </span>
              <span>{progress}%</span>
            </div>
            <div
              className="rap-steps-bar"
              role="progressbar"
              aria-label="Profile setup progress"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={progress}
            >
              <span style={{ width: `${progress}%` }} />
            </div>
            <ol className="rap-steps-list">
              {steps.map((label, i) => (
                <li
                  key={label}
                  aria-current={i === position ? "step" : undefined}
                  className={cx(i < position && "done", i === position && "current")}
                >
                  <span className="rap-steps-dot">{i < position ? <Ic n="check" s={14} /> : i + 1}</span>
                  <span>{label}</span>
                </li>
              ))}
            </ol>
          </div>
          {step === 0 ? (
            <>
              <h2>Let’s get to know your work</h2>
              <p className="my-4 text-slate-500">
                Import a resume or build your profile by hand. You can edit these details later.
              </p>
              <div className="grid gap-3 md:grid-cols-2">
                <button
                  onClick={() => setStep(1)}
                  className="rounded-xl border border-brand-soft bg-brand-soft p-6 text-left"
                >
                  <Ic n="file" c="text-link" />
                  <h3 className="mt-3">Start with your resume</h3>
                  <p className="mt-2 text-sm text-slate-500">PDF or DOCX, with a review step.</p>
                </button>
                <button
                  onClick={() => {
                    setManual(true);
                    setStep(2);
                  }}
                  className="rounded-xl border border-slate-200 p-6 text-left"
                >
                  <Ic n="edit" />
                  <h3 className="mt-3">Build it myself</h3>
                  <p className="mt-2 text-sm text-slate-500">Add your skills and experience.</p>
                </button>
              </div>
            </>
          ) : step === 1 ? (
            <>
              <h2>Import your resume</h2>
              <p className="my-3 text-sm text-slate-500">
                AI imports details into your saved profile. New profiles start private. Existing public profiles may
                show changes immediately.
              </p>
              <label className="mt-4 block rounded-xl border-2 border-dashed border-slate-300 p-8 text-center">
                <Ic n="file" s={32} c="mx-auto mb-3 text-link" />
                <span className="block">Choose a PDF or DOCX</span>
                <input
                  aria-label="Resume file"
                  type="file"
                  accept=".pdf,.docx"
                  className="mt-4 max-w-full text-sm"
                  onChange={(e) => {
                    setFile(e.target.files?.[0] || null);
                    setImported("");
                  }}
                />
              </label>
              {file && <p className="mt-3 text-sm">Selected: {file.name}</p>}
              {imported && (
                <p role="status" className="mt-3 text-sm text-green-700">
                  {imported}
                </p>
              )}
              <p className="mt-3 text-sm">Resume import doesn’t use your weekly AI allowance.</p>
            </>
          ) : step === 2 ? (
            <>
              <h2>Review your profile</h2>
              {!!data.experience?.length && <ProfileHistory section="experience" rows={data.experience} />}
              {!!data.education?.length && <ProfileHistory section="education" rows={data.education} />}
              <p className="my-3 text-sm text-slate-500">All fields are optional. Add what you want to share now.</p>
              <div className="space-y-4">
                {[
                  ["headline", "Professional headline"],
                  ["role", "Primary role"],
                  ["location", "Location"],
                  ["skills", "Skills, separated by commas"],
                ].map(([key, label]) => (
                  <Field key={key} label={label}>
                    <input
                      className={inputCls}
                      maxLength={key === "skills" ? undefined : 255}
                      value={data[key]}
                      onChange={(e) => update(key, e.target.value)}
                    />
                  </Field>
                ))}
                <Field label="About you">
                  <textarea
                    className={inputCls + " !h-24 py-2"}
                    maxLength={10000}
                    value={data.bio}
                    onChange={(e) => update("bio", e.target.value)}
                  />
                </Field>
              </div>
            </>
          ) : step === 3 ? (
            <>
              <h2>Your work preferences</h2>
              <div className="mt-4 space-y-4">
                <label className="flex items-center gap-3">
                  <input
                    type="checkbox"
                    checked={data.isPublic}
                    onChange={(e) => setData({ ...data, isPublic: e.target.checked })}
                  />
                  Show my profile in the public directory
                </label>
                <Field label="Hourly rate (USD)">
                  <input
                    type="number"
                    min="0"
                    step="any"
                    ref={rateInput}
                    className={inputCls}
                    value={data.rate}
                    onChange={(e) => update("rate", e.target.value)}
                  />
                </Field>
                <Field label="Timezone">
                  <input
                    className={inputCls}
                    maxLength={50}
                    value={data.timezone}
                    onChange={(e) => update("timezone", e.target.value)}
                  />
                </Field>
                <Field label="Availability">
                  <select
                    className={inputCls}
                    value={data.availability}
                    onChange={(e) => {
                      setAvailabilityChanged(true);
                      update("availability", e.target.value);
                    }}
                  >
                    {["Available now", "In 2 weeks", "In 1 month", "Not available"].map((v) => (
                      <option key={v}>{v}</option>
                    ))}
                  </select>
                </Field>
              </div>
            </>
          ) : (
            <div className="py-8 text-center">
              <Ic n="check" s={40} c="mx-auto text-green-600" />
              <h2 className="mt-4">You’re ready to explore</h2>
              <p className="my-3 text-slate-500">
                Your profile is saved. Discover roles and refine your profile at any time.
              </p>
              <Btn onClick={() => visit(takeReturnTo("dash"))}>Go to my dashboard</Btn>
            </div>
          )}
          {error && (
            <p role="alert" className="mt-4 text-sm text-red-600">
              {error}
            </p>
          )}
          {step > 0 && step < 4 && (
            <div className="mt-6 flex flex-wrap gap-2 border-t border-slate-200 pt-4">
              <Btn
                disabled={busy}
                v="gray"
                onClick={() => {
                  setError("");
                  if (manual && step === 2) {
                    setManual(false);
                    setStep(0);
                  } else {
                    setStep(step - 1);
                  }
                }}
              >
                Back
              </Btn>
              <span className="flex-1" />
              {step === 1 && !imported && (
                <Btn
                  disabled={busy}
                  v="gray"
                  onClick={() => {
                    setError("");
                    setStep(2);
                  }}
                >
                  Skip for now
                </Btn>
              )}
              <Btn
                disabled={busy || (step === 1 && !file && !imported)}
                onClick={() => {
                  setError("");
                  if (step === 1 && !imported) {
                    void importResume();
                    return;
                  }
                  if (step === 3) {
                    save();
                    return;
                  }
                  setStep(step + 1);
                }}
              >
                {step === 1
                  ? busy
                    ? "Reading your resume…"
                    : imported
                      ? "Review profile"
                      : "Import with AI"
                  : step === 3
                    ? busy
                      ? "Saving…"
                      : "Save profile"
                    : "Continue"}
              </Btn>
            </div>
          )}
        </Card>
      )}
    </Page>
  );
}
export function CoDash() {
  const hiring = useApi<{
    organisation: { id: string; name: string } | null;
    open_jobs: number;
    new_applicants: number;
  }>("/companies/me/hiring-summary");
  const h = hiring.data;
  return (
    <Page
      title="Hiring overview"
      sub="Find the right people and keep hiring moving"
      act={
        <Btn icon="plus" onClick={() => visit("postjob")}>
          Post a job
        </Btn>
      }
    >
      {h && (
        <WorkFigures
          label="Hiring at a glance"
          items={[
            {
              icon: "building",
              label: "Organization",
              value: h.organisation?.name ?? "Not set up",
              tone: 7,
              onClick: () => visit("coprofile"),
            },
            { icon: "briefcase", label: "Open jobs", value: h.open_jobs, tone: 0, onClick: () => visit("cojobs") },
            {
              icon: "users",
              label: "New applicants",
              value: h.new_applicants,
              tone: 1,
              onClick: () => visit("candidates"),
            },
          ]}
        />
      )}
      <div className="mb-4">
        <MyAnalyticsCard focus="jobs" />
      </div>
      <div className="grid gap-4 md:grid-cols-3">
        {[
          ["Job postings", "cojobs", "briefcase", "Manage active and paused roles.", 0],
          ["Candidates", "candidates", "users", "Review applications and explainable matches.", 1],
          ["Contracts & delivery", "contracts", "file", "Turn an accepted application into a clear agreement.", 4],
        ].map(([title, path, icon, copy, tone]) => (
          <Card key={path as string} c="rap-codash-card">
            <span className="rap-nav-icon rap-codash-icon" data-tone={tone} aria-hidden>
              <Ic n={icon as string} s={24} />
            </span>
            <h2 className="mt-4">{title}</h2>
            <p className="my-3 text-sm text-slate-500">{copy}</p>
            <Btn v="outline" onClick={() => visit(path as string)}>
              Open {(title as string).toLowerCase()}
            </Btn>
          </Card>
        ))}
      </div>
      <Card c="mt-5">
        <h2>A clear path from hiring to delivery</h2>
        <ol className="rap-codash-path mt-4 grid gap-3 md:grid-cols-4">
          {[
            ["1", "Post a role", "postjob", "Describe the work and publish it."],
            ["2", "Review candidates", "candidates", "Compare applicants by match score."],
            ["3", "Agree on a contract", "contracts", "Send an offer with scope and rate."],
            ["4", "Start the project", "workspace", "Plan tasks and deliver together."],
          ].map(([n, title, path, copy]) => (
            <li key={n}>
              <button onClick={() => visit(path)} className="rap-codash-step">
                <span className="rap-codash-num" data-n={n} aria-hidden>
                  {n}
                </span>
                <b className="mt-3 block">{title}</b>
                <span className="mt-1 block text-sm text-slate-500">{copy}</span>
              </button>
            </li>
          ))}
        </ol>
      </Card>
      <Card p={false} c="rap-codash-company mt-5 overflow-hidden">
        <div className="rap-codash-company-art" aria-hidden />
        <div className="p-5">
          <h2>Your company profile</h2>
          <p className="my-3 text-slate-500">
            Give professionals a clear picture of your team, mission and working style.
          </p>
          <Btn onClick={() => visit("coprofile")}>Edit company profile</Btn>
        </div>
      </Card>
    </Page>
  );
}

const STAGES = ["Applied", "In review", "Shortlisted", "Invited", "Accepted", "Cancelled"];
export function PostJob() {
  const steps = ["Basics", "Details", "Skills", "Screening", "Review"];
  const [step, setStep] = useState(0);
  const [title, setTitle] = useState("");
  const [kind, setKind] = useState("Contract");
  const [level, setLevel] = useState("Senior");
  const [desc, setDesc] = useState("");
  const [skills, setSkills] = useState<string[]>([]);
  const [skill, setSkill] = useState("");
  const [rate, setRate] = useState("");
  const [hours, setHours] = useState("40");
  const [tz, setTz] = useState("Europe (CET +/- 3h)");
  // Up to 5 screening questions every applicant answers.
  const [questions, setQuestions] = useState<{ question: string; required: boolean }[]>([]);
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const company = useApi<any>("/companies/me");
  const coName = company.data?.name || "Your company";
  const r = rate ? Number(rate) : undefined;
  const posting = {
    title: title.trim(),
    description: desc.trim(),
    job_type: ({ Contract: "contract", "Full-time": "full-time", "Fixed price project": "freelance" } as any)[kind],
    experience_level: ({ Mid: "mid", Senior: "senior", Staff: "lead", Principal: "lead" } as any)[level],
    skills,
    remote_preference: tz,
    salary_min: r,
    salary_max: r,
    salary_period: r ? "hour" : undefined,
    currency: "USD",
    timeline: hours ? `${hours} hrs/week` : undefined,
    is_remote: true,
    location: "Remote",
    screening_questions: questions
      .filter((q) => q.question.trim().length >= 3)
      .map((q, i) => ({ id: `q${i + 1}`, question: q.question.trim(), required: q.required })),
  };
  const preview = toFigmaJob({ ...posting, id: "", company_name: coName, company_logo: company.data?.logo_url });
  const publish = async () => {
    if (title.trim().length < 2 || !desc.trim()) {
      setErr("Add a job title and description before publishing.");
      setStep(0);
      return;
    }
    setBusy(true);
    setErr("");
    try {
      await api.post("/jobs", posting);
      setDone(true);
    } catch (e) {
      setErr(
        extractErrorMessage(
          e,
          company.data ? "We couldn't publish this job." : "Create your company profile before posting a job.",
        ),
      );
    } finally {
      setBusy(false);
    }
  };
  const lbl = "mb-1 block text-sm font-semibold";
  if (company.loading) return <Loading text="Loading your company…" />;
  if (company.error && statusOf(company.error) !== 404)
    return <LoadError what="your company" error={company.error} onRetry={company.reload} />;
  if (!company.data) return <OrgSetup what="Job postings" />;
  return (
    <Page
      title="Post a job"
      sub="Describe the role, set the budget and publish. Applicants are ranked by match score."
      w="max-w-none"
    >
      <div className="hiring-guide">
        <Card c="hiring-steps" p="p-2">
          {steps.map((x, i) => (
            <button
              key={x}
              aria-current={i === step ? "step" : undefined}
              disabled={done || busy}
              onClick={() => setStep(i)}
              className={cx(
                "flex items-center gap-2  rounded-lg px-3 py-2 text-left text-sm font-semibold",
                i === step ? "bg-brand-soft text-link" : "text-slate-700 hover:bg-slate-100",
              )}
            >
              <span
                className={cx(
                  "flex h-7 w-7 items-center justify-center rounded-full text-xs font-bold",
                  i < step
                    ? "bg-brand text-white"
                    : i === step
                      ? "border-2 border-brand text-link"
                      : "bg-slate-200 text-slate-600",
                )}
              >
                {i < step ? <Ic n="check" s={14} /> : i + 1}
              </span>
              {x}
            </button>
          ))}
        </Card>
        <Card c="rounded-xl" p="p-4">
          {done ? (
            <div className="py-10 text-center">
              <span className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-full bg-brand-soft text-link">
                <Ic n="check" s={28} />
              </span>
              <h2 className="text-xl font-bold">Job published</h2>
              <p className="mt-1 text-sm text-slate-500">
                Your role is live. Candidates are ranked by explainable match as they apply.
              </p>
              <p className="mt-2 text-sm text-slate-600">
                Want more visibility? Ultra lets you feature it or mark it Urgent (always labelled).{" "}
                <UpgradeLink text="See Ultra" plan="launch_ultra_monthly" />
              </p>
              <div className="mt-4 flex flex-wrap justify-center gap-2">
                <Btn v="primary" icon="users" onClick={() => visit("candidates")}>
                  View candidates
                </Btn>
                <Btn
                  v="outline"
                  onClick={() => {
                    setDone(false);
                    setStep(0);
                    setTitle("");
                    setDesc("");
                    setSkills([]);
                    setSkill("");
                    setQuestions([]);
                    setRate("");
                    setHours("40");
                    setTz("Europe (CET +/- 3h)");
                    setLevel("Senior");
                    setKind("Contract");
                  }}
                >
                  Post another
                </Btn>
              </div>
            </div>
          ) : (
            <>
              <h2 className="mb-4 text-xl font-bold">{steps[step]}</h2>
              {step === 0 && (
                <div className="space-y-4">
                  <div>
                    <label className={lbl} htmlFor="pj-job-title">
                      Job title
                    </label>
                    <input
                      id="pj-job-title"
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      className={inputCls}
                    />
                  </div>
                  <div className="grid gap-4 grid-cols-1 xl:grid-cols-2">
                    <label className="block">
                      <span className={lbl}>Engagement</span>
                      <select value={kind} onChange={(e) => setKind(e.target.value)} className={inputCls}>
                        <option>Contract</option>
                        <option>Full-time</option>
                        <option>Fixed price project</option>
                      </select>
                    </label>
                    <label className="block">
                      <span className={lbl}>Seniority</span>
                      <select value={level} onChange={(e) => setLevel(e.target.value)} className={inputCls}>
                        <option>Mid</option>
                        <option>Senior</option>
                        <option>Staff</option>
                        <option>Principal</option>
                      </select>
                    </label>
                  </div>
                  <div>
                    <label className={lbl} htmlFor="pj-description">
                      Description
                    </label>
                    <textarea
                      id="pj-description"
                      value={desc}
                      onChange={(e) => setDesc(e.target.value)}
                      rows={8}
                      className={cx(inputCls, "h-auto py-2")}
                    />
                  </div>
                </div>
              )}
              {step === 1 && (
                <div className="space-y-4">
                  <div className="grid gap-4 grid-cols-1 xl:grid-cols-2">
                    <label className="block">
                      <span className={lbl}>Timezone overlap</span>
                      <select value={tz} onChange={(e) => setTz(e.target.value)} className={inputCls}>
                        <option>Europe (CET +/- 3h)</option>
                        <option>US East (+/- 3h)</option>
                        <option>Asia Pacific</option>
                        <option>Any</option>
                      </select>
                    </label>
                  </div>
                  <div className="grid gap-4 grid-cols-1 xl:grid-cols-2">
                    <div>
                      <label className={lbl} htmlFor="pj-hourly-rate-usd">
                        Hourly rate (USD)
                      </label>
                      <input
                        id="pj-hourly-rate-usd"
                        value={rate}
                        onChange={(e) => setRate(e.target.value)}
                        className={inputCls}
                      />
                    </div>
                    <div>
                      <label className={lbl} htmlFor="pj-hours-per-week">
                        Hours per week
                      </label>
                      <input
                        id="pj-hours-per-week"
                        value={hours}
                        onChange={(e) => setHours(e.target.value)}
                        className={inputCls}
                      />
                    </div>
                  </div>
                  {Number(rate) > 0 && Number(hours) > 0 && Number.isFinite(Number(rate) * Number(hours)) && (
                    <div className="rounded-lg bg-brand-soft p-4 text-sm">
                      <p className="font-semibold text-link">Estimated monthly spend</p>
                      <p className="mt-1 text-2xl font-bold">
                        USD {(Number(rate) * Number(hours) * 4).toLocaleString()}
                      </p>
                      <p className="text-slate-600">
                        {hours} hrs x 4 weeks at USD {rate}/hr + 5% platform fee on release
                      </p>
                    </div>
                  )}
                </div>
              )}
              {step === 2 && (
                <div className="space-y-4">
                  <div>
                    <label className={lbl}>Required skills</label>
                    <div className="flex flex-wrap gap-2">
                      {skills.map((k) => (
                        <button
                          key={k}
                          onClick={() => setSkills(skills.filter((x) => x !== k))}
                          className="flex items-center gap-1 rounded-full bg-brand-soft px-3 py-1 text-sm font-semibold text-link"
                        >
                          {k}
                          <Ic n="x" s={12} />
                        </button>
                      ))}
                    </div>
                    <div className="mt-2 flex gap-2">
                      <input
                        value={skill}
                        onChange={(e) => setSkill(e.target.value)}
                        placeholder="Add a skill"
                        aria-label="Add a required skill"
                        className={inputCls}
                      />
                      <Btn
                        v="outline"
                        onClick={() => {
                          if (skill.trim()) {
                            setSkills([...skills, skill.trim()]);
                            setSkill("");
                          }
                        }}
                      >
                        Add
                      </Btn>
                    </div>
                  </div>
                </div>
              )}
              {step === 3 && (
                <div className="space-y-4">
                  {" "}
                  <div data-testid="screening-questions">
                    <label className={lbl}>Screening questions (optional, up to 5)</label>
                    <div className="space-y-2">
                      {questions.map((q, i) => (
                        <div key={i} className="flex flex-wrap items-center gap-2">
                          <input
                            value={q.question}
                            maxLength={300}
                            onChange={(e) =>
                              setQuestions(questions.map((x, j) => (j === i ? { ...x, question: e.target.value } : x)))
                            }
                            placeholder="e.g. How many years have you worked with Python?"
                            aria-label={`Screening question ${i + 1}`}
                            className={inputCls}
                          />
                          <label className="flex shrink-0 items-center gap-1 text-sm">
                            <input
                              type="checkbox"
                              checked={q.required}
                              onChange={() =>
                                setQuestions(questions.map((x, j) => (j === i ? { ...x, required: !x.required } : x)))
                              }
                            />
                            Required
                          </label>
                          <button
                            aria-label={`Remove question ${i + 1}`}
                            onClick={() => setQuestions(questions.filter((_, j) => j !== i))}
                          >
                            <Ic n="x" s={14} />
                          </button>
                        </div>
                      ))}
                      {questions.length < 5 && (
                        <Btn
                          v="outline"
                          icon="plus"
                          onClick={() => setQuestions([...questions, { question: "", required: true }])}
                        >
                          Add a question
                        </Btn>
                      )}
                    </div>
                  </div>
                </div>
              )}
              {step === 4 && (
                <div className="space-y-3 text-sm">
                  {[
                    ["Title", title],
                    ["Engagement", kind + " · " + level],
                    ["Skills", skills.join(", ")],
                    ["Timezone", tz],
                    ["Budget", [preview.pay, posting.timeline].filter(Boolean).join(" · ")],
                    [
                      "Screening",
                      posting.screening_questions
                        .map((q) => q.question + (q.required ? " (required)" : ""))
                        .join(" · "),
                    ],
                  ].map((x) => (
                    <div key={x[0]} className="flex justify-between gap-3 border-b border-slate-100 pb-2">
                      <span className="text-slate-500">{x[0]}</span>
                      <span className="font-semibold">{x[1] || "—"}</span>
                    </div>
                  ))}
                </div>
              )}
              {err && (
                <p role="alert" className="mt-4 text-sm text-red-600">
                  {err}
                </p>
              )}
              <div className="mt-6 flex justify-between border-t border-slate-200 pt-4">
                <Btn disabled={!step || busy} v="gray" onClick={() => setStep(Math.max(0, step - 1))}>
                  Back
                </Btn>
                {step < 4 ? (
                  <Btn v="primary" onClick={() => setStep(step + 1)}>
                    Continue
                  </Btn>
                ) : (
                  <Btn v="primary" icon="send" disabled={busy} onClick={publish}>
                    {busy ? "Publishing…" : "Publish job"}
                  </Btn>
                )}
              </div>
            </>
          )}
        </Card>
        <div className="hiring-preview space-y-4">
          <Card c="rounded-xl" p="p-4">
            <p className="mb-2 text-xs font-semibold text-slate-500">Live preview</p>
            <JobHeading as="h2" job={{ ...preview.raw, ...posting, title: preview.t || "Job title" }} />
            <h2 className="mb-2 mt-3 text-xl font-bold">About the job</h2>
            <JobBody job={preview.raw} />
          </Card>
          <Card c="rounded-xl bg-accent-soft" p="p-4">
            <p className="mb-1 flex items-center gap-2 font-bold text-accent">
              <Ic n="spark" s={16} />
              How matching works
            </p>
            <p className="text-sm text-slate-700">
              Applicants are scored on skills, experience, role fit, timezone, availability and rate against this brief
              — with the reasoning shown for every candidate.
            </p>
          </Card>
        </div>
      </div>
    </Page>
  );
}

export function Candidates() {
  const [q, setQ] = useState("");
  const [min, setMin] = useState(0);
  // Live: real applications for this company's jobs; pipeline moves are real status changes.
  const appsQ = useApi<any[]>("/applications/company", { limit: 100 });
  const [err, setErr] = useState("");
  const stageOf = (st: string) =>
    st === "REVIEWING"
      ? 1
      : st === "SHORTLISTED"
        ? 2
        : st === "ACCEPTED"
          ? 4
          : st === "INVITED"
            ? 3
            : st === "CANCELLED"
              ? 5
              : 0;
  const NEXT: Record<string, string> = {
    SUBMITTED: "REVIEWING",
    APPLIED: "REVIEWING",
    INVITED: "REVIEWING",
    REVIEWING: "SHORTLISTED",
    SHORTLISTED: "ACCEPTED",
  };
  const list = (appsQ.data ?? [])
    .filter((a: any) => !["REJECTED", "WITHDRAWN"].includes(a.application.status))
    .map((a: any) => ({
      id: a.application.id,
      application: a.application,
      questions: a.job.screening_questions ?? [],
      userId: a.candidate.id,
      status: a.application.status,
      job: a.job.title,
      n: displayName(a.candidate),
      r: a.candidate.headline || a.candidate.primary_role || "Professional",
      sc: a.match ? Math.round(a.match.overall_score) : null,
      m: a.match,
      sk: a.candidate.skills || [],
      st: stageOf(a.application.status),
      ex: a.candidate.years_of_experience != null ? `${a.candidate.years_of_experience} yrs` : "—",
      loc: a.candidate.location || "—",
      rate: a.candidate.hourly_rate != null ? `USD ${a.candidate.hourly_rate}/hr` : "—",
      why: a.match?.reasoning || "Match details appear once the candidate's match for this role has been calculated.",
    }))
    .sort((a, b) => (b.sc ?? -1) - (a.sc ?? -1));
  const setStatus = async (id: string, status: string) => {
    setErr("");
    try {
      await api.patch(`/applications/${id}/status`, { status });
      appsQ.reload();
    } catch (e) {
      setErr(extractErrorMessage(e, "That move isn't allowed for this application."));
    }
  };
  const message = async (userId: string) => {
    try {
      await api.post("/conversations", { participant_id: userId });
    } catch {}
    visit("messenger");
  };
  const exportCsv = () =>
    downloadCsv("candidates", [
      ["Name", "Role", "Job", "Status", "Match", "Skills", "Location"],
      ...shown.map((c: any) => [c.n, c.r, c.job, c.status, c.sc ?? "", c.sk.join("; "), c.loc]),
    ]);
  const [sel, setSel] = useState<string | null>();
  const detail = useRef<HTMLDivElement>(null);
  // Narrow screens stack the details under the list, so bring them into view.
  const choose = (id: string) => {
    setSel(id);
    if (window.matchMedia?.("(max-width: 999px)")?.matches)
      requestAnimationFrame(() => detail.current?.scrollIntoView?.({ block: "start" }));
  };
  const [saved, setSaved] = useState<string[]>([]);
  const toggleSaved = (id: string) => setSaved((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));
  const [savedOnly, setSavedOnly] = useState(false);
  const move = (id: string) => {
    const c = list.find((x: any) => x.id === id);
    if (!c) return;
    const next = NEXT[c.status];
    if (next) setStatus(id, next);
  };
  const shown = list.filter(
    (c: any) =>
      (c.sc ?? 0) >= min &&
      (!savedOnly || saved.includes(c.id)) &&
      (c.n + c.r + c.sk.join(" ")).toLowerCase().includes(q.toLowerCase()),
  );
  const cur = sel === null ? null : (shown.find((c) => c.id === sel) ?? shown[0]);
  const attachment = async (id: string, file: string) => {
    setErr("");
    try {
      const { data } = await api.get(
        "/applications/" + encodeURIComponent(id) + "/attachments/" + encodeURIComponent(file),
      );
      const url = safeHref(data.url);
      if (!url) throw new Error();
      window.location.assign(url);
    } catch (e) {
      setErr(extractErrorMessage(e, "We couldn’t open this attachment."));
    }
  };
  return (
    <Page
      title="Applicants"
      sub="Applications and invitations ranked by match score"
      w="max-w-none"
      act={
        <>
          <Btn v="outline" icon="download" onClick={exportCsv}>
            Export
          </Btn>
          <Btn v="primary" icon="users" onClick={() => visit("engineers")}>
            Invite candidates
          </Btn>
        </>
      }
    >
      {appsQ.data && (
        <>
          {appsQ.data.length === 100 && (
            <p className="mb-2 text-sm">Showing results from the latest 100 applications and invitations.</p>
          )}
          <div className="grid gap-3 grid-cols-2 xl:grid-cols-4">
            <Stat l="Applications and invites" v={String(list.length)} i="users" />
            <Stat
              l="Avg match score"
              v={(() => {
                const s2 = list.filter((c: any) => c.sc != null);
                return s2.length ? Math.round(s2.reduce((a: number, c: any) => a + c.sc, 0) / s2.length) + "%" : "—";
              })()}
              i="target"
            />
            <Stat l="Shortlisted" v={String(list.filter((c: any) => c.st === 2).length)} i="star" />
            <Stat l="Accepted" v={String(list.filter((c: any) => c.st === 4).length)} i="check" />
          </div>
          <Card c="mt-4 rounded-xl" p="p-3">
            <div className="flex flex-wrap items-center gap-2">
              <div
                className="flex h-10 flex-1 items-center gap-2 rounded-full bg-slate-100 px-3"
                style={{ minWidth: 220 }}
              >
                <Ic n="search" s={16} c="text-slate-500" />
                <input
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  placeholder="Search name, role or skill"
                  aria-label="Search candidates"
                  className="w-full bg-transparent text-sm outline-none"
                />
              </div>
              {[
                ["All", 0],
                ["90+", 90],
                ["95+", 95],
              ].map((x: any) => (
                <button
                  key={x[0]}
                  onClick={() => setMin(x[1])}
                  className={cx(
                    "h-10 rounded-full px-4 text-sm font-semibold",
                    min === x[1] ? "bg-brand-soft text-link" : "bg-slate-100 text-slate-700 hover:bg-slate-200",
                  )}
                >
                  Match {x[0]}
                </button>
              ))}
              <button
                onClick={() => setSavedOnly(!savedOnly)}
                className={cx(
                  "flex h-10 items-center gap-1.5 rounded-full px-4 text-sm font-semibold",
                  savedOnly ? "bg-brand-soft text-link" : "bg-slate-100 text-slate-700 hover:bg-slate-200",
                )}
              >
                <Ic n="bookmark" s={14} />
                {saved.length > 0 ? `Saved (${saved.length})` : "Saved"}
              </button>
              <span className="ml-auto text-sm text-slate-500" aria-live="polite">
                {shown.length} {shown.length === 1 ? "candidate" : "candidates"}
              </span>
            </div>
          </Card>
        </>
      )}
      {err && (
        <p role="alert" className="mt-3 text-sm text-red-600">
          {err}
        </p>
      )}
      {appsQ.loading && <Loading text="Loading candidates…" />}
      {!appsQ.loading && !!appsQ.error && (
        <LoadError what="your applicants" onRetry={appsQ.reload} error={appsQ.error} />
      )}
      {!appsQ.loading && !appsQ.error && !list.length && (
        <div className="mt-4">
          <Empty
            icon="users"
            text="No applicants yet"
            body="Applications to your job postings appear here, ranked by match score. Invite professionals to apply."
            action="Find professionals"
            to="engineers"
          />
        </div>
      )}
      {!!list.length && !shown.length && (
        <div className="mt-4">
          <Empty
            text="No matching applicants"
            body="Try another search or clear the filters."
            action="Clear filters"
            onAction={() => {
              setQ("");
              setMin(0);
              setSavedOnly(false);
              setSel(undefined);
            }}
          />
        </div>
      )}
      {!!shown.length && (
        <div className="hiring-split">
          <Card c="hiring-list" p="p-2">
            <div role="group" aria-label="Candidate pipeline">
              {STAGES.map((stage, i) => (
                <span className="inline-block px-2 py-1 text-xs" key={stage}>
                  {stage} ({shown.filter((c) => c.st === i).length})
                </span>
              ))}
            </div>
            {shown.map((c, index) => (
              <div key={c.id} className="hiring-row" data-current={cur?.id === c.id}>
                <button
                  aria-label={[c.n, c.job, STAGES[c.st], c.sc != null ? c.sc + "%" : ""].filter(Boolean).join(", ")}
                  aria-pressed={cur?.id === c.id}
                  onClick={() => choose(c.id)}
                  onKeyDown={(e) => {
                    if (!["ArrowUp", "ArrowDown"].includes(e.key)) return;
                    e.preventDefault();
                    const next = index + (e.key === "ArrowUp" ? -1 : 1);
                    if (!shown[next]) return;
                    setSel(shown[next].id);
                    e.currentTarget.parentElement?.parentElement
                      ?.querySelectorAll<HTMLButtonElement>(".hiring-row > button:first-child")
                      [next]?.focus();
                  }}
                >
                  <Av name={c.n} s={36} />
                  <span className="min-w-0 flex-1">
                    <strong>{c.n}</strong>
                    <span className="block text-sm">{c.r}</span>
                    <span className="block text-sm">
                      {c.job} · {STAGES[c.st]}
                    </span>
                    {c.sc != null && <span className="font-semibold text-sm text-link">Match {c.sc}%</span>}
                  </span>
                </button>
                <button
                  aria-label={"Save " + c.n}
                  aria-pressed={saved.includes(c.id)}
                  onClick={() => toggleSaved(c.id)}
                  className={saved.includes(c.id) ? "text-link" : "text-slate-500"}
                >
                  <Ic n="bookmark" s={18} />
                </button>
              </div>
            ))}
          </Card>
          {cur && (
            <div ref={detail} className="hiring-detail">
              <Card c="h-fit rounded-xl" p="p-4">
                <div className="flex items-start justify-between">
                  <div className="flex items-center gap-3">
                    <Av name={cur.n} s={56} />
                    <div>
                      <p className="text-lg font-bold">{cur.n}</p>
                      <p className="text-sm text-slate-500">{cur.r}</p>
                    </div>
                  </div>
                  <button
                    aria-label="Close applicant"
                    onClick={() => setSel(null)}
                    className="rounded-full p-1 hover:bg-slate-100"
                  >
                    <Ic n="x" s={16} />
                  </button>
                </div>
                <section className="my-4 space-y-2">
                  <h2 className="text-lg font-bold">Application for {cur.job}</h2>
                  <p className="whitespace-pre-wrap">{cur.application.cover_note || "No cover note provided."}</p>
                  {cur.application.answers?.map((a: { question_id: string; answer: string }, i: number) => (
                    <div key={a.question_id}>
                      <strong>
                        {cur.questions.find((q: { id: string }) => q.id === a.question_id)?.question ||
                          "Question " + (i + 1)}
                      </strong>
                      <p className="whitespace-pre-wrap">{a.answer}</p>
                    </div>
                  ))}
                  {cur.application.attachment_ids?.map((file: string, i: number) => (
                    <Btn key={file} v="gray" onClick={() => attachment(cur.id, file)}>
                      Attachment {i + 1}
                    </Btn>
                  ))}
                </section>
                <div className="mt-3 rounded-lg bg-brand-soft p-3">
                  <p className="text-sm font-bold text-link">
                    {cur.m ? `Match ${cur.sc}%` : "Match not calculated yet"}
                  </p>
                  {(cur.m
                    ? [
                        ["Skills", Math.round(cur.m.skill_score)],
                        ["Experience", Math.round(cur.m.experience_score)],
                        ["Timezone", Math.round(cur.m.timezone_score)],
                        ["Availability", Math.round(cur.m.availability_score)],
                      ]
                    : []
                  )
                    .filter((x) => Number.isFinite(x[1]))
                    .map((x: any) => (
                      <div key={x[0]} className="mt-2">
                        <div className="flex justify-between text-xs text-slate-600">
                          <span>{x[0]}</span>
                          <span>{x[1]}%</span>
                        </div>
                        <div className="h-1.5 rounded-full bg-surface">
                          <div className="h-1.5 rounded-full bg-brand" style={{ width: x[1] + "%" }} />
                        </div>
                      </div>
                    ))}
                </div>
                <div className="mt-3 rounded-lg bg-accent-soft p-3 text-sm">
                  <p className="mb-1 flex items-center gap-1 font-bold text-accent">
                    <Ic n="spark" s={14} />
                    Why this match
                  </p>
                  <p className="text-slate-700">{cur.why}</p>
                  {!!cur.m?.matching_skills?.length && <p>Matched skills · {cur.m.matching_skills.join(", ")}</p>}
                  {!!cur.m?.missing_skills?.length && <p>Missing skills · {cur.m.missing_skills.join(", ")}</p>}
                </div>
                <div className="mt-3 flex flex-wrap gap-1">
                  {cur.sk.map((k: string) => (
                    <Tag key={k} v="gray">
                      {k}
                    </Tag>
                  ))}
                </div>
                <div className="mt-3 grid grid-cols-2 gap-2 text-sm">
                  <div>
                    <p className="text-slate-500">Rate</p>
                    <p className="font-semibold">{cur.rate}</p>
                  </div>
                  <div>
                    <p className="text-slate-500">Location</p>
                    <p className="font-semibold">{cur.loc}</p>
                  </div>
                  <div>
                    <p className="text-slate-500">Experience</p>
                    <p className="font-semibold">{cur.ex}</p>
                  </div>
                  <div>
                    <p className="text-slate-500">Stage</p>
                    <p className="font-semibold">{STAGES[cur.st]}</p>
                  </div>
                </div>
                <div className="mt-4 grid grid-cols-2 gap-2">
                  <Btn v="primary" icon="chat" full onClick={() => message(cur.userId)}>
                    Message
                  </Btn>
                  <Btn
                    v="outline"
                    icon="calendar"
                    full
                    onClick={() =>
                      cur.status === "REVIEWING"
                        ? setStatus(cur.id, "SHORTLISTED")
                        : setErr("Move the application to review first.")
                    }
                  >
                    Shortlist
                  </Btn>
                  <Btn v="gray" disabled={!NEXT[cur.status]} full onClick={() => move(cur.id)}>
                    Advance
                  </Btn>
                  <Btn
                    v="danger"
                    disabled={!["REVIEWING", "SHORTLISTED", "INVITED"].includes(cur.status)}
                    full
                    onClick={() => setStatus(cur.id, "REJECTED")}
                  >
                    Reject
                  </Btn>
                </div>
              </Card>
            </div>
          )}
        </div>
      )}
    </Page>
  );
}

// RAP-F-046: a posting held by the scam check, or taken down after review; only staff can publish it.
const REVIEW_LABEL: Record<string, string> = { HELD: "Under review", REMOVED: "Removed after review" };
const REVIEW_NOTE: Record<string, string> = {
  HELD: "Our team is checking this posting before it is shown; it moves to Open once approved.",
  REMOVED: "Our team reviewed this posting and it will not be shown. Contact support if you think this is a mistake.",
};

export function CoJobs() {
  // Live: the company's real postings with applicant counts; pause / reactivate.
  const jobs = useApi<any[]>("/jobs/company", { limit: 100 });
  const apps = useApi<any[]>("/applications/company", { limit: 100 });
  const [err, setErr] = useState("");
  const count = (id: string, st?: string[]) =>
    (apps.data ?? []).filter((a: any) => a.job.id === id && (!st || st.includes(a.application.status))).length;
  const toggle = async (j: any) => {
    setErr("");
    try {
      await api.patch(`/jobs/${j.id}`, { is_active: !j.is_active });
      jobs.reload();
    } catch (e) {
      setErr(extractErrorMessage(e, "We couldn't update that job."));
    }
  };
  const rows = jobs.data ?? [];
  const [tab, setTab] = useState("Open");
  const group = (r: any) => (r.expired_at ? "Closed" : r.is_active ? "Open" : "Paused");
  const visible = rows.filter((r) => group(r) === tab);
  const hasCounts = Array.isArray(apps.data) && !apps.error;
  const applicants = (r: any) => r.applicant_count ?? (hasCounts ? count(r.id) : "—");
  return (
    <Page
      title="Job postings"
      sub="Manage your roles and see how many people applied."
      act={
        <Btn v="primary" icon="plus" onClick={() => visit("postjob")}>
          Post a job
        </Btn>
      }
    >
      {err && (
        <p role="alert" className="mb-3 text-sm text-red-600">
          {err}
        </p>
      )}
      {rows.length === 100 && <p className="mb-2 text-sm">Showing the latest 100 postings.</p>}
      {rows.length > 0 && (
        <WorkFigures
          label="Postings at a glance"
          items={[
            { icon: "briefcase", label: "Postings", value: rows.length, tone: 0 },
            { icon: "check", label: "Active", value: rows.filter((r: any) => group(r) === "Open").length, tone: 1 },
            {
              icon: "users",
              label: "Applicants",
              value: rows.every((r) => typeof r.applicant_count === "number")
                ? rows.reduce((total, r) => total + r.applicant_count, 0)
                : hasCounts
                  ? apps.data!.length
                  : "—",
              tone: 4,
            },
            {
              icon: "star",
              label: "Shortlisted",
              value: !hasCounts
                ? "—"
                : (apps.data ?? []).filter((a: any) => ["SHORTLISTED", "ACCEPTED"].includes(a.application.status))
                    .length,
              tone: 2,
            },
          ]}
        />
      )}
      {!jobs.error && !!apps.error && <LoadError what="shortlist counts" onRetry={apps.reload} />}
      {apps.loading && <Loading text="Loading shortlist counts…" />}
      {apps.data?.length === 100 && (
        <p className="mb-2 text-sm">Shortlist counts include accepted applications and use the latest 100 records.</p>
      )}
      <Card p={false} c="hiring-postings">
        <Tabs items={["Open", "Paused", "Closed"]} label="Posting status" v={tab} set={setTab} />
        <TableScroll label="Job postings">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-left text-xs uppercase text-slate-500">
              <tr>
                {["Job", "Status", "Applicants", "Shortlisted", "Actions"].map((h) => (
                  <th key={h} scope="col" className={cx("px-4 py-3", h === "Actions" && "text-right")}>
                    {h === "Actions" ? <span className="sr-only">Actions</span> : h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {visible.map((r: any) => (
                <tr key={r.id} className="border-t border-slate-100">
                  <td className="px-4 py-3 font-semibold">
                    {r.title}
                    {r.risk_status && (
                      <p className="mt-1 max-w-sm text-xs font-normal text-slate-600">{REVIEW_NOTE[r.risk_status]}</p>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    {r.risk_status ? (
                      <Tag t={r.risk_status === "HELD" ? "amber" : "gray"}>{REVIEW_LABEL[r.risk_status]}</Tag>
                    ) : (
                      <Tag t={group(r) === "Open" ? "green" : group(r) === "Paused" ? "amber" : "gray"}>{group(r)}</Tag>
                    )}
                  </td>
                  <td className="px-4 py-3">{applicants(r)}</td>
                  <td className="px-4 py-3">{!hasCounts ? "—" : count(r.id, ["SHORTLISTED", "ACCEPTED"])}</td>
                  <td className="px-4 py-3 text-right">
                    <span className="inline-flex flex-wrap justify-end gap-2">
                      <Btn v="gray" sm onClick={() => visit("jobdetail/" + encodeURIComponent(r.id))}>
                        View
                      </Btn>
                      {!r.risk_status && (
                        <Btn v="outline" sm onClick={() => toggle(r)}>
                          {r.is_active ? "Pause" : "Reactivate"}
                        </Btn>
                      )}
                    </span>
                  </td>
                </tr>
              ))}
              {!jobs.loading && !!jobs.error && !jobs.data && (
                <tr>
                  <td colSpan={5} className="px-4 py-10 text-center text-slate-500">
                    {needsOrganisation(jobs.error) ? (
                      <OrgSetup what="Job postings" />
                    ) : (
                      <>
                        <span role="alert">We couldn’t load your job postings.</span>{" "}
                        <button className="font-semibold text-link" onClick={jobs.reload}>
                          Try again
                        </button>
                      </>
                    )}
                  </td>
                </tr>
              )}
              {!jobs.loading && !jobs.error && !!rows.length && !visible.length && (
                <tr>
                  <td colSpan={5} className="py-10 text-center">
                    No {tab.toLowerCase()} job postings.
                  </td>
                </tr>
              )}
              {!jobs.loading && !jobs.error && !rows.length && (
                <tr>
                  <td colSpan={5} className="px-4 py-10 text-center text-slate-500">
                    No job postings yet. Use <b>Post a job</b> to publish your first role.
                  </td>
                </tr>
              )}
              {jobs.loading && (
                <tr>
                  <td colSpan={5} className="px-4 py-10 text-center text-slate-500" role="status">
                    Loading your job postings…
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </TableScroll>
      </Card>
    </Page>
  );
}

const NOTIFY_CATEGORIES: [string, string][] = [
  ["application", "Applications and invitations"],
  ["job", "Job alerts and saved searches"],
  ["project", "Projects and tasks"],
  ["contract", "Contracts and milestones"],
  ["message", "Messages and mentions"],
  ["meeting", "Meetings"],
  ["connection", "Connections"],
  ["group", "Communities"],
  ["organisation", "Organization membership"],
  ["support", "Support"],
  ["system", "Platform"],
];
type CatPref = { in_app: boolean; email: "immediate" | "digest" | "off"; push?: boolean };
/** Live: /notifications/preferences. In-app on/off and email timing per category. */
export function NotificationPreferences() {
  const q = useApi<{
    categories: Record<string, CatPref>;
    digest_minutes: number;
    configured: boolean;
    follow_up_days?: number;
  }>("/notifications/preferences");
  const [edited, setEdited] = useState<Record<string, CatPref> | null>(null);
  const [digestEdited, setDigestEdited] = useState<number | null>(null);
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  // Push choices only show where this browser and server can deliver a push.
  const [push, setPush] = useState<PushState | null>(null);
  useEffect(() => {
    let live = true;
    pushState().then((s) => live && setPush(s));
    return () => {
      live = false;
    };
  }, []);
  // Edits start from the loaded values; no state is copied inside an effect.
  const cats = edited ?? q.data?.categories ?? null;
  const digest = digestEdited ?? q.data?.digest_minutes ?? 15;
  const setDigest = (m: number) => setDigestEdited(m);
  const [followUpEdited, setFollowUp] = useState<number | null>(null);
  const followUp = followUpEdited ?? q.data?.follow_up_days ?? 7;
  if (!cats)
    return q.error ? (
      <div role="alert" className="space-y-3">
        <h2>Notifications</h2>
        <p className="text-slate-500">Couldn’t load your notification settings.</p>
        <Btn v="outline" onClick={q.reload}>
          Try again
        </Btn>
      </div>
    ) : (
      <p className="text-slate-500" aria-busy="true">
        Loading…
      </p>
    );
  const set = (k: string, patch: Partial<CatPref>) =>
    setEdited((c) => ({ ...(c ?? cats), [k]: { ...(c ?? cats)[k], ...patch } }));
  const pushWorks = push === "on" || push === "off" || push === "denied";
  const save = async () => {
    setBusy(true);
    setNotice("");
    try {
      await api.put("/notifications/preferences", {
        categories: cats,
        digest_minutes: digest,
        follow_up_days: followUp,
      });
      setNotice("Notification settings saved.");
    } catch (e) {
      setNotice(extractErrorMessage(e, "Couldn’t save notification settings."));
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <h2>Notifications</h2>
      <p className="mb-3 text-sm text-slate-500">
        Choose what reaches you in the app and by email. “Digest” bundles emails into one every{" "}
        <select
          aria-label="Digest frequency"
          value={digest}
          onChange={(e) => setDigest(Number(e.target.value))}
          className="rounded border border-slate-300 bg-surface px-1"
        >
          {[15, 30, 60, 240, 1440].map((m) => (
            <option key={m} value={m}>
              {m < 60 ? `${m} minutes` : m === 60 ? "hour" : m < 1440 ? `${m / 60} hours` : "day"}
            </option>
          ))}
        </select>
        .
      </p>
      <div className="divide-y divide-slate-100">
        {NOTIFY_CATEGORIES.map(([k, label]) => (
          <div key={k} className="flex flex-wrap items-center justify-between gap-3 py-2">
            <span className="font-medium">{label}</span>
            <span className="flex flex-wrap items-center gap-4 text-sm">
              <label className="flex items-center gap-1">
                <input
                  type="checkbox"
                  aria-label={`In app for ${label}`}
                  checked={cats[k]?.in_app ?? true}
                  onChange={(e) => set(k, { in_app: e.target.checked })}
                />
                In app
              </label>
              <label className="flex items-center gap-1">
                Email
                <select
                  aria-label={`Email for ${label}`}
                  value={cats[k]?.email ?? "immediate"}
                  onChange={(e) => set(k, { email: e.target.value as CatPref["email"] })}
                  className="rounded border border-slate-300 bg-surface px-1"
                >
                  <option value="immediate">Immediately</option>
                  <option value="digest">Digest</option>
                  <option value="off">Off</option>
                </select>
              </label>
              {pushWorks && (
                <label className="flex items-center gap-1">
                  <input
                    type="checkbox"
                    aria-label={`Push for ${label}`}
                    checked={cats[k]?.push ?? true}
                    onChange={(e) => set(k, { push: e.target.checked })}
                  />
                  Push
                </label>
              )}
            </span>
          </div>
        ))}
      </div>
      <label className="mt-3 flex flex-wrap items-center gap-2 text-sm">
        Remind me to follow up on an application with no reply
        <select
          aria-label="Follow-up reminders"
          value={followUp}
          onChange={(e) => setFollowUp(Number(e.target.value))}
          className="rounded border border-slate-300 bg-surface px-1"
        >
          {[3, 5, 7, 14].map((d) => (
            <option key={d} value={d}>
              after {d} days
            </option>
          ))}
          <option value={0}>never</option>
        </select>
      </label>
      <PushToggle state={push} setState={setPush} />
      {notice && (
        <p role="status" className="mt-3 text-sm text-slate-700">
          {notice}
        </p>
      )}
      <Btn v="primary" c="mt-4" onClick={save} disabled={busy}>
        {busy ? "Saving…" : "Save notification settings"}
      </Btn>
    </>
  );
}

const PUSH_TEXT: Record<PushState, string> = {
  unsupported: "This browser does not support push notifications.",
  unconfigured: "Push notifications are not available yet.",
  denied: "Notifications are blocked for this site in your browser settings.",
  off: "Push notifications are off on this browser.",
  on: "Push notifications are on for this browser.",
};
/** Browser push on/off for this device. Only important events (the ones that also send email) are pushed. */
function PushToggle({ state, setState }: { state: PushState | null; setState: (s: PushState) => void }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  if (!state) return null;
  const toggle = async () => {
    setBusy(true);
    setErr("");
    try {
      setState(state === "on" ? await disablePush() : await enablePush());
    } catch {
      setErr("Couldn’t change push notifications. Try again.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 p-3 text-sm">
      <span role="status">{PUSH_TEXT[state]}</span>
      {(state === "on" || state === "off") && (
        <Btn v={state === "on" ? "line" : "primary"} onClick={toggle} disabled={busy}>
          {busy ? "Working…" : state === "on" ? "Turn off on this browser" : "Turn on for this browser"}
        </Btn>
      )}
      {err && (
        <span role="alert" className="text-red-600">
          {err}
        </span>
      )}
    </div>
  );
}
