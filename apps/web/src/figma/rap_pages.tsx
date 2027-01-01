import { Art } from "@/components/Art";
import { useOutboundApply } from "./useOutboundApply";
import { DomainVerificationCard } from "./DomainVerification";
import { CoverDraftButton } from "./CoverDraft";
import { ProfilePages, useProfileDirectory } from "./ProfileDirectory";
import { ReviewTrustNote } from "./review_trust_note";
import { SeatsNote } from "./rap_billing_extras";
import { WORKSPACE_GROUPS, catalog, navTone } from "./rap_shell";
import { ApplySuccess, type Applied } from "./ApplySuccess";
import { ProfileImageControl } from "./ProfileImages";
import { TEMPLATES, previewOf, type TemplateKind } from "./workspace_templates";
import { DocArt } from "./files/art";
import type { DocPreview } from "./files/model";
import { SlideView } from "./office/SlideView";
import { WORKSPACE_APPS } from "./WorkspaceBar";
import { OrganisationAudit } from "./OrganisationAudit";
import { TwoStepCard } from "./TwoStep";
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
import { enabledProviders } from "@/lib/workos";
import {
  useApi,
  type ApiJob,
  toFigmaJob,
  goRoute,
  rememberReturnTo,
  safeHref,
  isMember,
  uniqueSkills,
  displayName,
  statusOf,
} from "./live";
import { ErrorState, LoadingState } from "./NetworkStates";
import { Groups } from "./rap_social";
import { Deliverables, Endorsements } from "./rap_collab";
import {
  Ic,
  Av,
  Lg,
  Btn,
  Card,
  Tag,
  Tabs,
  Bar,
  Stars,
  Modal,
  cx,
  Field,
  inputCls,
  Notice,
  PageHeader,
} from "./rap_kit";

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

export function EngineerDetail() {
  // Live: /engineers/{id} (id from the directory/network/messenger), trust reviews & score, connect/message/invite.
  const { user } = useAuth();
  const [id] = useState(
    () => new URLSearchParams(window.location.search).get("id") || sessionStorage.getItem("rap-person-id") || "",
  );
  const q = useApi<any>(id ? `/engineers/${id}` : null);
  useTrackView("profile", id);
  const p0 = q.data;
  const reviews = useApi<any[]>(p0?.user_id ? `/trust/reviews/${p0.user_id}` : null);
  const trust = useApi<any>(p0?.user_id ? `/trust/scores/${p0.user_id}` : null);
  const conns = useApi<any[]>(user ? "/connections" : null, { limit: 200 });
  const blocks = useApi<{ user_id: string }[]>(user ? "/blocks" : null);
  const [blockOpen, setBlockOpen] = useState(false);
  const myJobs = useApi<any[]>(isMember(user) ? "/jobs/company" : null, { limit: 100 });
  const applicants = useApi<{ application: { status: string }; candidate: { id: string } }[]>(
    isMember(user) && p0 && p0.user_id !== user?.id ? "/applications/company" : null,
    { limit: 100 },
  );
  const eligible = applicants.data?.some(
    (a) => a.candidate.id === p0?.user_id && ["SHORTLISTED", "ACCEPTED"].includes(a.application.status),
  );
  const [t, setT] = useState("About");
  const [invOpen, setInvOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const moreRef = useRef<HTMLDivElement>(null);
  const moreBtn = useRef<HTMLButtonElement>(null);
  // The More… menu closes on an outside click or Escape; Escape returns focus to its button.
  useEffect(() => {
    if (!moreOpen) return;
    const onDown = (e: MouseEvent) => {
      if (moreRef.current && !moreRef.current.contains(e.target as Node)) setMoreOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setMoreOpen(false);
      moreBtn.current?.focus();
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [moreOpen]);
  const [notice, setNotice] = useState("");
  if (q.error && statusOf(q.error) !== 404)
    return (
      <Wrap>
        <Card>
          <ErrorState text="We couldn’t load this profile." retry={q.reload} />
        </Card>
      </Wrap>
    );
  if (!id || q.error)
    return (
      <Wrap>
        <Card c="rap-detail-missing">
          <h2>Profile not found</h2>
          <p className="mt-2 text-slate-500">This profile isn’t available.</p>
          <Btn
            c="mt-4"
            onClick={() => {
              goRoute("engineers");
            }}
          >
            Browse professionals
          </Btn>
        </Card>
      </Wrap>
    );
  if (!p0)
    return (
      <Wrap>
        <Card c="rounded-xl">
          <LoadingState text="Loading profile…" c="justify-center" />
        </Card>
      </Wrap>
    );
  const p = {
    n: displayName(p0),
    t: p0.headline || p0.primary_role || "Professional",
    loc: p0.location,
    rate: p0.hourly_rate,
    skills: p0.skills || [],
    score: Math.round(p0.profile_score || 0),
  };
  const conn = (conns.data ?? []).find((c: any) => [c.sender_id, c.receiver_id].includes(p0.user_id));
  const connect = async () => {
    if (!user) {
      goRoute("login");
      return;
    }
    try {
      await api.post("/connections", { receiver_id: p0.user_id });
      conns.reload();
      setNotice("Connection request sent");
    } catch (e) {
      setNotice(extractErrorMessage(e, "Couldn't send that request."));
    }
  };
  const message = () => {
    if (!user) {
      goRoute("login");
      return;
    }
    sessionStorage.setItem("rap-contact-id", p0.user_id);
    goRoute("messenger");
  };
  const openJobs = (myJobs.data ?? []).filter((job) => job.is_active && !job.expired_at);
  const invite = async (jobId: string) => {
    try {
      await api.post(`/applications/jobs/${jobId}/invite/${p0.id}`);
      setNotice(`${p.n} was invited to apply`);
    } catch (e) {
      setNotice(extractErrorMessage(e, "Couldn't send that invitation."));
    }
    setInvOpen(false);
  };
  const self = p0.user_id === user?.id;
  const blocked = (blocks.data ?? []).some((b) => b.user_id === p0.user_id);
  const setBlock = async (on: boolean) => {
    try {
      await (on ? api.post("/blocks", { user_id: p0.user_id }) : api.delete(`/blocks/${p0.user_id}`));
      blocks.reload();
      conns.reload();
      setNotice(on ? `${p.n} is blocked. They can't message you or send requests.` : `${p.n} is unblocked.`);
    } catch (e) {
      setNotice(extractErrorMessage(e, "Couldn't update that block."));
    }
    setBlockOpen(false);
  };
  return (
    <Wrap w="rap-detail-page max-w-[1160px]">
      <Card p={false} c="rap-li-profile">
        <div className="rap-profile-cover">
          {safeHref(p0.cover_url) && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={safeHref(p0.cover_url)} alt="" className="absolute inset-0 h-full w-full object-cover" />
          )}
          {self && p0.is_public !== false && (
            <ProfileImageControl
              kind="cover"
              hasImage={!!p0.cover_url}
              className="absolute right-3 top-3 justify-end"
              onChanged={(m) => {
                setNotice(m);
                q.reload();
              }}
            />
          )}
        </div>
        {self && p0.is_public === false && (
          <p className="px-6 pt-2 text-sm text-slate-500">Make your profile public to add a cover image.</p>
        )}
        <div className="px-6 pb-4">
          <div className="-mt-20 flex items-end justify-between gap-3">
            <div className="rap-li-avatar rounded-full border-4 border-surface bg-surface">
              <Av name={p.n} s={152} src={safeHref(p0.avatar_url)} />
            </div>
            {self && (
              <button
                aria-label="Edit intro"
                className="rap-li-pencil rounded-full p-2 hover:bg-slate-100"
                onClick={() => goRoute("profile")}
              >
                <Ic n="edit" />
              </button>
            )}
          </div>
          {self && (
            <ProfileImageControl
              kind="photo"
              hasImage={!!p0.avatar_url}
              className="mt-2"
              onChanged={(m) => {
                setNotice(m);
                q.reload();
              }}
            />
          )}
          <h1 className="mt-3 text-2xl font-black">{p.n}</h1>
          <div className="flex flex-wrap justify-between gap-2 text-lg font-semibold">
            <p>{p.t}</p>
            {p.rate != null && <strong>${p.rate}/hr</strong>}
          </div>
          <p className="mt-1 text-sm text-slate-500">
            {[
              p.loc,
              typeof p0.connection_count === "number"
                ? p0.connection_count >= 500
                  ? "500+ connections"
                  : `${p0.connection_count} connection${p0.connection_count === 1 ? "" : "s"}`
                : null,

              trust.data?.review_count
                ? `${trust.data.rating_avg.toFixed(1)}★ from ${trust.data.review_count} review${trust.data.review_count > 1 ? "s" : ""}`
                : null,
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
          {!self && user && blocked && (
            <div className="profile-actions mt-3 flex gap-2">
              <Btn v="gray" onClick={() => setBlock(false)}>
                Unblock
              </Btn>
            </div>
          )}
          {!self && !blocked && (
            <div className="profile-actions mt-3 flex flex-wrap items-center gap-2">
              <Btn v={conn ? "gray" : "primary"} icon={conn ? "check" : "plus"} onClick={() => !conn && connect()}>
                {conn ? (conn.status === "ACCEPTED" ? "Connected" : "Pending") : "Connect"}
              </Btn>
              <Btn v="outline" icon="chat" onClick={message}>
                Message
              </Btn>
              {isMember(user) && (
                <Btn v="gray" onClick={() => setInvOpen(true)}>
                  Invite to job
                </Btn>
              )}
              {eligible && <Btn onClick={() => goRoute("contracts?hire=" + encodeURIComponent(p0.user_id))}>Hire</Btn>}
              <div className="rap-li-more ml-auto" ref={moreRef}>
                <button
                  ref={moreBtn}
                  type="button"
                  aria-haspopup="menu"
                  aria-expanded={moreOpen}
                  className="inline-flex h-9 items-center rounded-full bg-slate-100 px-4 text-[15px] font-semibold text-slate-800 hover:bg-slate-200"
                  onClick={() => setMoreOpen(!moreOpen)}
                >
                  More…
                </button>
                {moreOpen && (
                  <div role="menu" aria-label="More actions" className="rap-li-menu">
                    {isMember(user) && (
                      <button
                        role="menuitem"
                        onClick={() => {
                          setMoreOpen(false);
                          setInvOpen(true);
                        }}
                      >
                        <Ic n="briefcase" s={16} />
                        Invite to job
                      </button>
                    )}
                    {p0?.id && p0.is_public !== false && (
                      <button
                        role="menuitem"
                        onClick={() => {
                          setMoreOpen(false);
                          setShareOpen(true);
                        }}
                      >
                        <Ic n="link" s={16} />
                        Share profile
                      </button>
                    )}
                    {user && (
                      <button
                        role="menuitem"
                        onClick={() => {
                          setMoreOpen(false);
                          setBlockOpen(true);
                        }}
                      >
                        <Ic n="lock" s={16} />
                        Block
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}
          {self && p0?.id && p0.is_public !== false && (
            <div className="profile-actions mt-3 flex gap-2">
              <Btn v="outline" icon="link" onClick={() => setShareOpen(true)}>
                Share profile
              </Btn>
            </div>
          )}
          {shareOpen && p0?.id && (
            <Modal open onClose={() => setShareOpen(false)} title="Share profile">
              <ShareButtons
                url={`${window.location.origin}/people/${p0.id}`}
                title={`${p.n} on Remote AI Platform`}
                label="Share profile"
              />
            </Modal>
          )}
        </div>
        <Tabs items={["About", "Experience", "Projects", "Reviews"]} v={t} set={setT} c="px-4" />
      </Card>
      <div className="mt-4 rap-detail-columns">
        <Card c="rap-detail-main">
          {t === "About" && (
            <>
              <h3>About</h3>
              <p className="mt-2 whitespace-pre-line text-slate-700">{p0.bio || "No summary yet."}</p>
              <h3 className="mt-5">Skills</h3>
              <div className="mt-2 flex flex-wrap gap-2">
                {uniqueSkills(p.skills).map((s: string) => (
                  <Tag key={s} t="blue">
                    {s}
                  </Tag>
                ))}
                {!p.skills.length && <span className="text-sm text-slate-500">No skills listed.</span>}
              </div>
              {user && p0.user_id && <Endorsements userId={p0.user_id} canEndorse={user.id !== p0.user_id} skills={uniqueSkills(p.skills)} />}
            </>
          )}
          {(t === "Experience" || t === "About") && <h3 className="mt-4">Work history</h3>}
          {(t === "Experience" || t === "About") &&
            ((p0.experience || []).length ? (
              p0.experience.map((e: any, i: number) => (
                <div key={i} className="flex gap-3 border-b border-slate-200 py-3 last:border-0">
                  <Lg name={e.company} s={44} r={8} />
                  <div>
                    <p className="font-semibold">{e.title}</p>
                    <p className="text-sm text-slate-500">
                      {e.company} - {e.start_date} – {e.is_current ? "Present" : e.end_date || ""}
                    </p>
                    {e.description && <p className="mt-1 text-sm text-slate-700">{e.description}</p>}
                  </div>
                </div>
              ))
            ) : (
              <p className="text-sm text-slate-500">No work history listed.</p>
            ))}
          {t === "Projects" &&
            ((p0.projects || []).length ? (
              p0.projects.map((x: any, i: number) => (
                <div key={i} className="border-b border-slate-200 py-3 last:border-0">
                  <p className="font-semibold">
                    {x.url ? (
                      <a
                        href={safeHref(x.url)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-link hover:underline"
                      >
                        {x.title}
                      </a>
                    ) : (
                      x.title
                    )}
                  </p>
                  <p className="text-sm text-slate-500">{x.description}</p>
                  {(x.technologies || []).length > 0 && (
                    <p className="text-xs text-slate-500">{x.technologies.join(", ")}</p>
                  )}
                </div>
              ))
            ) : (
              <p className="text-sm text-slate-500">No projects listed.</p>
            ))}
          {(t === "Reviews" || t === "About") && <h3 className="mt-4">Reviews</h3>}
          {(t === "Reviews" || t === "About") &&
            (reviews.loading ? (
              <LoadingState text="Loading reviews…" />
            ) : reviews.error ? (
              <ErrorState text="We couldn’t load reviews." retry={reviews.reload} />
            ) : (reviews.data ?? []).length ? (
              (reviews.data ?? []).map((r: any) => (
                <div key={r.id} className="border-b border-slate-200 py-3 last:border-0">
                  <Stars v={r.rating} />
                  <p className="mt-1 text-sm text-slate-700">{r.comment}</p>
                  <p className="text-xs text-slate-500">{displayName(r.reviewer)}</p>
                  <ReviewTrustNote review={r} />
                </div>
              ))
            ) : (
              <p className="text-sm text-slate-500">No reviews yet.</p>
            ))}
        </Card>
        <div className="space-y-4">
          {applicants.loading && <LoadingState text="Checking offer options…" />}
          {!!applicants.error && statusOf(applicants.error) !== 404 && (
            <ErrorState text="We couldn’t check offer options." retry={applicants.reload} />
          )}
          {/* ai_summary / profile_score are private to the owner (and admins); other viewers only get the trust score. */}
          {(p0.ai_summary != null || p0.profile_score != null || trust.data) && (
            <Card c="rounded-xl">
              {p0.ai_summary != null && (
                <>
                  <h3>AI profile summary</h3>
                  <p className="mt-2 text-sm text-slate-600">{p0.ai_summary}</p>
                </>
              )}
              {p0.profile_score != null && (
                <div className="mt-3">
                  <Bar v={p.score} c="bg-brand" />
                  <p className="mt-1 text-xs text-slate-500">Profile completeness {p.score}/100</p>
                </div>
              )}
              {trust.data && (
                <div className="flex items-center justify-between gap-3">
                  <h3>Trust score</h3>
                  <b>{Math.round(trust.data.overall_score)} / 100</b>
                </div>
              )}
            </Card>
          )}
          <Card c="rounded-xl">
            <h3>Availability</h3>
            <p className="mt-1 text-sm text-slate-600">
              {[p0.availability, p0.remote_preference, p0.timezone].filter(Boolean).join(" · ") || "Not specified"}
            </p>
          </Card>
        </div>
      </div>
      <Modal open={invOpen} onClose={() => setInvOpen(false)} title={`Invite ${p.n} to apply`}>
        {myJobs.loading ? (
          <LoadingState text="Loading open jobs…" />
        ) : myJobs.error && statusOf(myJobs.error) !== 404 ? (
          <ErrorState text="We couldn’t load your jobs." retry={myJobs.reload} />
        ) : openJobs.length ? (
          <div className="space-y-2">
            {openJobs.map((j: any) => (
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
          <p className="text-slate-500">Post a job first, then invite professionals to apply.</p>
        )}
      </Modal>
      <Modal open={blockOpen} onClose={() => setBlockOpen(false)} title={`Block ${p.n}?`}>
        <p className="text-sm text-slate-600">
          They won’t be able to message you, start a conversation or send you connection requests, and any connection
          between you is removed. They aren’t told. You can unblock them here at any time.
        </p>
        <div className="mt-5 flex justify-end gap-2">
          <Btn v="gray" onClick={() => setBlockOpen(false)}>
            Cancel
          </Btn>
          <Btn onClick={() => setBlock(true)}>Block</Btn>
        </div>
      </Modal>
      <Notice text={notice} onDismiss={() => setNotice("")} />
    </Wrap>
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
  const [apply, setApply] = useState(false);
  const [tab, setTab] = useState("Overview");
  const [cover, setCover] = useState("");
  const [notice, setNotice] = useState("");
  const { openExternal, prompt } = useOutboundApply(setNotice);
  const j = jq.data;
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const questions: NonNullable<ApiJob["screening_questions"]> = j?.screening_questions ?? [];
  const [submitting, setSubmitting] = useState(false);
  const [appliedTo, setAppliedTo] = useState<Applied | null>(null);
  const requiredMissing = questions.some((q) => q.required !== false && !answers[q.id]?.trim());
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
  const fit = m
    ? [
        ["Skills", m.skill_score],
        ["Experience", m.experience_score],
        ["Timezone", m.timezone_score],
        ["Rate", m.compensation_score],
        ["Availability", m.availability_score],
      ]
    : [];
  const toggleSave = async () => {
    try {
      await (saved ? api.delete(`/saved-jobs/${j.id}`) : api.post(`/saved-jobs/${j.id}`));
      savedQ.reload();
    } catch (e) {
      setNotice(extractErrorMessage(e, "We couldn’t update your saved jobs. Please try again."));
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
  const submit = async () => {
    try {
      setSubmitting(true);
      await api.post(`/applications/jobs/${j.id}`, {
        cover_note: cover.trim() || undefined,
        answers: questions
          .filter((q) => answers[q.id]?.trim())
          .map((q) => ({ question_id: q.id, answer: answers[q.id].trim() })),
      });
      setAppliedTo({ title: fj.t, company: fj.co });
      appsQ.reload();
    } catch (e) {
      setNotice(extractErrorMessage(e, "We couldn't submit your application."));
    }
    setSubmitting(false);
    setApply(false);
  };
  return (
    <Wrap w="rap-detail-page max-w-[1160px]">
      <ApplySuccess applied={appliedTo} onClose={() => setAppliedTo(null)} />
      <div className="rap-detail-columns">
        <div className="space-y-4">
          <Card p={false}>
            <div className="p-4">
              <JobHeading job={j} />
              {m && !owner && <Tag v="blue">{Math.round(m.overall_score)}% match</Tag>}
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
                    disabled={savedQ.loading || !!savedQ.error}
                    onClick={toggleSave}
                  >
                    {saved ? "Saved" : "Save"}
                  </Btn>
                )}
              </div>
              {eng && !!savedQ.error && <ErrorState text="We couldn’t check your saved jobs." retry={savedQ.reload} />}
              {eng && !!appsQ.error && <ErrorState text="We couldn’t check your applications." retry={appsQ.reload} />}
              {j.id && (
                <div className="mt-3">
                  <ShareButtons
                    url={`${window.location.origin}/jobs/${j.id}`}
                    title={j.title || "Remote job"}
                    label="Share this job"
                  />
                </div>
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
          {eng && !owner && (
            <Card c="rounded-xl" p="p-5">
              <h3 className="mb-3 font-bold">How you match</h3>
              {mq.error && statusOf(mq.error) !== 404 ? (
                <ErrorState text="We couldn’t load your match." retry={mq.reload} />
              ) : m ? (
                <>
                  {!!m.matching_skills?.length && (
                    <p className="mb-2 text-sm">
                      <b>Matching skills</b> · {m.matching_skills.join(", ")}
                    </p>
                  )}
                  {!!m.missing_skills?.length && (
                    <p className="mb-2 text-sm">
                      <b>Missing from your profile</b> · {m.missing_skills.join(", ")}
                    </p>
                  )}
                  {fit.map(([l, v]: any) => (
                    <div key={l} className="mt-2">
                      <div className="flex justify-between text-xs text-slate-600">
                        <span>{l}</span>
                        <span>{Math.round(v)}%</span>
                      </div>
                      <Bar v={v} c="bg-brand" />
                    </div>
                  ))}
                  {m.reasoning && <p className="mt-3 text-sm text-slate-600">{m.reasoning}</p>}
                </>
              ) : (
                <p className="text-sm text-slate-600">
                  {mq.loading
                    ? "Calculating your match…"
                    : "Complete your professional profile to see how you match this role."}
                </p>
              )}
            </Card>
          )}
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
      <Modal open={apply} onClose={() => setApply(false)} title={"Apply to " + fj.co}>
        {questions.map((q) => (
          <Field key={q.id} label={q.question + (q.required === false ? " (optional)" : "")}>
            <textarea
              rows={2}
              maxLength={2000}
              aria-label={q.question}
              aria-required={q.required !== false}
              className={cx(inputCls, "h-auto py-2")}
              value={answers[q.id] ?? ""}
              onChange={(e) => setAnswers({ ...answers, [q.id]: e.target.value })}
            />
          </Field>
        ))}
        <Field label="Cover note (optional)">
          <textarea
            rows={5}
            maxLength={2000}
            value={cover}
            onChange={(e) => setCover(e.target.value)}
            className={cx(inputCls, "h-auto py-2")}
            placeholder="Why you are a strong fit"
          />
          <CoverDraftButton jobId={String(j.id)} hasText={!!cover.trim()} onDraft={setCover} />
        </Field>
        <p className="mt-2 text-xs text-slate-500">The company can see your profile details and application.</p>
        <div className="mt-5 flex justify-end gap-2">
          <Btn v="gray" onClick={() => setApply(false)}>
            Cancel
          </Btn>
          <Btn disabled={submitting || requiredMissing} onClick={submit}>
            Submit application
          </Btn>
        </div>
      </Modal>
      {prompt}
      <Notice text={notice} onDismiss={() => setNotice("")} />
    </Wrap>
  );
}

export function ContractSign() {
  // Live: review and sign (or decline) a contract offer — /contracts/{id}, /sign, /terminate.
  const { user } = useAuth();
  const [id] = useState(
    () => new URLSearchParams(window.location.search).get("id") || sessionStorage.getItem("rap-contract-id") || "",
  );
  const q = useApi<any>(id ? `/contracts/${id}` : null);
  const [notice, setNotice] = useState("");
  const c = q.data;
  if (!id || q.error)
    return (
      <Wrap w="max-w-[900px]">
        <Card c="rounded-xl p-10 text-center">
          <h1>Contract not found</h1>
          <Btn c="mt-4" onClick={() => nav("contracts")}>
            Go to contracts
          </Btn>
        </Card>
      </Wrap>
    );
  if (!c)
    return (
      <Wrap w="max-w-[900px]">
        <Card c="rounded-xl p-10 text-center text-slate-500">Loading contract…</Card>
      </Wrap>
    );
  const mine = c.client_id === user?.id ? c.client_signed_at : c.worker_signed_at;
  const from = c.client_id === user?.id ? c.worker?.full_name : c.client?.full_name;
  const total = c.milestones?.length ? c.milestones.reduce((a: number, m: any) => a + m.amount, 0) : c.rate_amount;
  const fmt = (n: number) =>
    new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: c.currency || "USD",
      maximumFractionDigits: 0,
    }).format(n);
  const months =
    c.start_date && c.end_date
      ? Math.max(1, Math.round((+new Date(c.end_date) - +new Date(c.start_date)) / 2629800000))
      : 0;
  const dur = months ? `${months} ${months === 1 ? "month" : "months"}` : "Open-ended";
  const act = async (path: string, ok: string) => {
    try {
      await api.post(path);
      q.reload();
      setNotice(ok);
    } catch (e) {
      setNotice(extractErrorMessage(e, "That didn't work. Please try again."));
    }
  };
  const ended = ["COMPLETED", "TERMINATED"].includes(c.status);
  return (
    <Wrap w="max-w-[900px]">
      <Card c="rounded-xl">
        <div className="flex items-center justify-between">
          <div>
            <h1>{c.status === "ACTIVE" || ended ? "Contract" : "Contract offer"}</h1>
            <p className="text-sm text-slate-500">
              {c.title}
              {from ? ` · with ${from}` : ""}
            </p>
          </div>
          <Tag t={c.status === "ACTIVE" ? "green" : ended ? "gray" : "amber"}>
            {c.status === "ACTIVE"
              ? "Active"
              : ended
                ? c.status.charAt(0) + c.status.slice(1).toLowerCase()
                : mine
                  ? "Waiting for the other party"
                  : "Awaiting your signature"}
          </Tag>
        </div>
        <div className="mt-4 grid gap-3 grid-cols-1 md:grid-cols-3">
          {[
            [
              "Type",
              c.rate_type === "FIXED"
                ? "Fixed price"
                : c.rate_type === "HOURLY"
                  ? `Hourly · ${fmt(c.rate_amount)}/hr`
                  : `Monthly · ${fmt(c.rate_amount)}`,
            ],
            ["Total", fmt(total)],
            ["Duration", dur],
          ].map((s) => (
            <div key={s[0]} className="rounded-lg bg-slate-100 p-3">
              <p className="text-xs text-slate-500">{s[0]}</p>
              <p className="font-bold">{s[1]}</p>
            </div>
          ))}
        </div>
        <h3 className="mt-5">Scope</h3>
        <p className="mt-1 whitespace-pre-line text-slate-700">{c.scope_description}</p>
        {c.terms && (
          <>
            <h3 className="mt-5">Terms</h3>
            <p className="mt-1 whitespace-pre-line text-slate-700">{c.terms}</p>
          </>
        )}
        {(c.milestones || []).length > 0 && (
          <>
            <h3 className="mt-5">Milestones</h3>
            {c.milestones.map((m: any, i: number) => (
              <div key={m.id} className="mt-2 flex items-center gap-3 rounded-lg border border-slate-200 p-3">
                <span className="flex h-7 w-7 items-center justify-center rounded-full bg-brand-soft text-sm font-bold text-link">
                  {i + 1}
                </span>
                <span className="flex-1">{m.title}</span>
                <b>{fmt(m.amount)}</b>
              </div>
            ))}
          </>
        )}
        <div className="mt-5 flex items-center gap-2 rounded-lg bg-brand-soft p-3 text-sm text-link">
          <Ic n="shieldcheck" s={18} />
          The client approves each milestone. Payment is made directly between you, outside the platform — approval does
          not move money.
        </div>
        {!ended && (
          <div className="mt-5 flex flex-wrap items-center justify-end gap-2">
            {!mine && (
              <Btn
                v="gray"
                onClick={() => {
                  if (window.confirm("Decline this contract?"))
                    act(`/contracts/${c.id}/terminate`, "Contract declined");
                }}
              >
                Decline
              </Btn>
            )}
            {mine ? (
              <p className="flex items-center gap-2 text-sm font-semibold text-emerald-700">
                <Ic n="check" s={18} />
                You signed on {new Date(mine).toLocaleDateString(undefined, { dateStyle: "medium" })}
              </p>
            ) : (
              <Btn v="primary" onClick={() => act(`/contracts/${c.id}/sign`, "Contract signed")}>
                Sign digitally
              </Btn>
            )}
          </div>
        )}
      </Card>
      <Deliverables
        contractId={c.id}
        party={c.client_id === user?.id ? "client" : c.worker_id === user?.id ? "worker" : null}
        active={c.status === "ACTIVE"}
        milestones={c.milestones || []}
      />
      <Notice text={notice} onDismiss={() => setNotice("")} />
    </Wrap>
  );
}

const greeting = () => {
  const h = new Date().getHours();
  return h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
};
type WsDoc = {
  id: string;
  kind: "DOC" | "SHEET" | "SLIDES";
  title: string;
  owner_id: string;
  updated_at: string;
  my_role: string;
};
const WS_KIND: Record<string, [string, string, string]> = {
  DOC: ["Document", "file", "rap-ws-doc"],
  SHEET: ["Spreadsheet", "grid", "rap-ws-sheet"],
  SLIDES: ["Presentation", "layers", "rap-ws-slides"],
};
const ago = (iso: string) => {
  const m = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (m < 1) return "Just now";
  if (m < 60) return `${m} min ago`;
  if (m < 1440) return `${Math.round(m / 60)} h ago`;
  return new Date(iso).toLocaleDateString();
};

/** One line per Workspace tool for the launcher. A test fails if a tool in the navigation
 * catalog has no description, so the hub always shows every tool the sidebar offers. */
export const WORKSPACE_TOOL_BLURBS: Record<string, string> = {
  projects: "Issues, sprints and Kanban boards for your projects",
  backlog: "Plan sprints and prioritise work",
  timeline: "Milestones and dates on a timeline",
  docs: "Write and edit documents together",
  sheets: "Spreadsheets with formulas and charts",
  slides: "Build and present slide decks",
  files: "Upload, organise and share files",
  repos: "Code, commits, pull requests and issues",
  quality: "Diffs, line comments and AI review for pull requests",
  browser: "Tabs, bookmarks and sandboxed browsing of public sites",
};
export const workspaceTools = () =>
  catalog.Work.groups
    .filter((g) => WORKSPACE_GROUPS.includes(g.label))
    .map((g) => ({ label: g.label, items: g.items.filter(([route]) => route !== "workspace") }))
    .filter((g) => g.items.length);

/* Microsoft 365-style start: quick-create tiles, templates, every tool, recent and shared files. */
function WorkspaceHome({ onError }: { onError: (m: string) => void }) {
  const { user } = useAuth();
  const docsQ = useApi<(WsDoc & { preview?: DocPreview | null })[]>(user ? "/documents" : null, { preview: true });
  const projectsQ = useApi<unknown[]>(user ? "/projects" : null);
  const docs = docsQ.data ?? [];
  const [expanded, setExpanded] = useState(false);
  const openDoc = (id: string, kind: string) => {
    try {
      sessionStorage.setItem("rap-doc-id", id);
    } catch {
      /* storage unavailable */
    }
    nav(`${kind === "SHEET" ? "sheets" : kind === "SLIDES" ? "slides" : "docs"}/${encodeURIComponent(id)}`);
  };
  const create = async (kind: TemplateKind, title?: string, content?: Record<string, unknown>) => {
    try {
      const r = await api.post<WsDoc>("/documents", {
        kind,
        title: title ?? `Untitled ${WS_KIND[kind][0].toLowerCase()}`,
        ...(content ? { content } : {}),
      });
      openDoc(r.data.id, kind);
    } catch (e) {
      onError(extractErrorMessage(e, "Couldn’t create the file."));
    }
  };
  const n = (kind: string) => docs.filter((d) => d.kind === kind).length;
  const plural = (k: number, one: string) => `${k} ${one}${k === 1 ? "" : "s"}`;
  const live: Record<string, string> = {
    projects: projectsQ.data ? plural(projectsQ.data.length, "board") : "",
    docs: docsQ.data ? plural(n("DOC"), "document") : "",
    sheets: docsQ.data ? plural(n("SHEET"), "spreadsheet") : "",
    slides: docsQ.data ? plural(n("SLIDES"), "presentation") : "",
  };
  const tiles: [string, string, string, () => void][] = [
    ["Document", "file", "rap-ws-doc", () => create("DOC")],
    ["Spreadsheet", "grid", "rap-ws-sheet", () => create("SHEET")],
    ["Presentation", "layers", "rap-ws-slides", () => create("SLIDES")],
    ["Board", "columns", "rap-ws-board", () => nav("projects")],
    ["Meeting", "video", "rap-ws-meet", () => nav("meetings")],
  ];
  const shown = docs.slice(0, expanded ? 12 : 4);
  const shared = docs.filter((d) => d.owner_id !== user?.id).slice(0, 6);
  const card = (d: WsDoc & { preview?: DocPreview | null }) => (
    <li key={d.id} data-kind={d.kind}>
      <button type="button" onClick={() => openDoc(d.id, d.kind)} aria-label={`Open ${d.title}`}>
        <span className="rap-apps-thumb">
          <DocArt kind={d.kind} preview={d.preview} name={d.title} />
        </span>
        <span className="rap-apps-name">
          <span className={cx("rap-ws-ficon", WS_KIND[d.kind]?.[2])} aria-hidden>
            <Ic n={WS_KIND[d.kind]?.[1] ?? "file"} s={13} />
          </span>
          <b>{d.title}</b>
        </span>
        <small>
          {d.owner_id === user?.id ? "You" : "Shared with you"} · {ago(d.updated_at)}
        </small>
      </button>
    </li>
  );
  return (
    <>
      <section aria-label="Your apps" className="rap-apps-launch">
        {WORKSPACE_APPS.filter((a) => a.route !== "workspace").map((a) => (
          <button key={a.route} type="button" onClick={() => nav(a.route)}>
            <span className="rap-app-icon rap-apps-icon" data-app={a.tone} aria-hidden>
              <Ic n={a.icon} s={26} />
            </span>
            <b>{a.label}</b>
            <span className="rap-apps-kind">{a.kind}</span>
            <small>{live[a.route] || WORKSPACE_TOOL_BLURBS[a.route]}</small>
          </button>
        ))}
      </section>
      {docs.length > 0 && (
        <section aria-label="Recent work" className="rap-apps-block">
          <div className="rap-apps-head">
            <h2>Recent</h2>
            {docs.length > 4 && (
              <button type="button" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
                {expanded ? "Show fewer files" : `Show all ${Math.min(12, docs.length)} recent files`}
              </button>
            )}
          </div>
          <ul className="rap-apps-files">{shown.map(card)}</ul>
        </section>
      )}
      {!!docsQ.error && (
        <div role="alert" className="rap-apps-alert">
          <span>Couldn’t load your recent and shared files.</span>
          <button type="button" onClick={docsQ.reload}>
            Retry files
          </button>
        </div>
      )}
      {!docsQ.error && !docs.length && (
        <p className="rap-apps-empty">
          {docsQ.loading ? "Loading…" : "Files you create or open appear here. Start one below."}
        </p>
      )}
      <section aria-label="Create new" className="rap-apps-block">
        <div className="rap-apps-head">
          <h2>Create new</h2>
        </div>
        <div className="rap-ws-create">
          {tiles.map(([label, icon, tone, go]) => (
            <button key={label} type="button" onClick={go} aria-label={`New ${label.toLowerCase()}`}>
              <span className={cx("rap-ws-ficon", tone)} aria-hidden>
                <Ic n={icon} s={20} />
              </span>
              <b>{label}</b>
            </button>
          ))}
        </div>
      </section>
      <section aria-labelledby="ws-templates" className="rap-apps-block">
        <div className="rap-apps-head">
          <h2 id="ws-templates">Start from a template</h2>
        </div>
        <ul className="rap-apps-templates">
          {TEMPLATES.map((t) => (
            <li key={t.id} data-kind={t.kind}>
              <button type="button" onClick={() => create(t.kind, t.title, t.content)} title={t.blurb}>
                <span className="rap-apps-thumb">
                  {t.kind === "SLIDES" ? (
                    <SlideView slide={(t.content as any).slides[0]} theme={(t.content as any).theme} />
                  ) : (
                    <DocArt kind={t.kind} preview={previewOf(t)} name={t.title} />
                  )}
                </span>
                <b>{t.title}</b>
                <small>
                  {WS_KIND[t.kind][0]} · {t.blurb}
                </small>
              </button>
            </li>
          ))}
        </ul>
      </section>
      {!docsQ.error && shared.length > 0 && (
        <section aria-label="Shared with you" className="rap-apps-block">
          <div className="rap-apps-head">
            <h2>Shared with you</h2>
          </div>
          <ul className="rap-apps-files">{shared.map(card)}</ul>
        </section>
      )}
      <section aria-labelledby="ws-tools" className="rap-apps-block">
        <div className="rap-apps-head">
          <h2 id="ws-tools">All tools</h2>
        </div>
        <div className="rap-apps-tools">
          {workspaceTools().map((g) => (
            <div key={g.label}>
              <h3>{g.label}</h3>
              <ul>
                {g.items.map(([route, label, icon]) => (
                  <li key={route}>
                    <button type="button" onClick={() => nav(route)}>
                      <span className="rap-nav-icon rap-tool-tile" data-tone={navTone(icon)} aria-hidden>
                        <Ic n={icon} s={18} />
                      </span>
                      <span>
                        <b>{label}</b>
                        <small>{WORKSPACE_TOOL_BLURBS[route]}</small>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </section>
    </>
  );
}

export function Workspace() {
  // Live: my tasks, active contracts, offers, reputation; the timer logs real time to a task's work ledger.
  const { user } = useAuth();
  const eng = isMember(user);
  const tasksQ = useApi<any[]>(eng ? "/projects/my-tasks" : null);
  const offersQ = useApi<any[]>(eng ? "/projects/my-offers" : null);
  const contractsQ = useApi<any[]>(user ? "/contracts/me" : null);
  const repQ = useApi<any>(eng ? `/projects/reputation/${user!.id}` : null);
  const projectsQ = useApi<any[]>(user ? "/projects" : null);
  const [run, setRun] = useState(false);
  const [secs, setSecs] = useState(0);
  const [taskId, setTaskId] = useState("");
  const [note, setNote] = useState("");
  const [notice, setNotice] = useState("");
  useEffect(() => {
    if (!run) return;
    const t = setInterval(() => setSecs((x) => x + 1), 1000);
    return () => clearInterval(t);
  }, [run]);
  const clock =
    String(Math.floor(secs / 3600)).padStart(2, "0") +
    ":" +
    String(Math.floor((secs % 3600) / 60)).padStart(2, "0") +
    ":" +
    String(secs % 60).padStart(2, "0");
  const tasks = (tasksQ.data ?? []).filter((t: any) => t.task.status !== "COMPLETED");
  const active = (contractsQ.data ?? []).filter((c: any) => c.status === "ACTIVE");
  const pendingOffers = (offersQ.data ?? []).filter((o: any) => o.offer.status === "OFFERED").length;
  const prog = (c: any) =>
    c.milestones?.length
      ? Math.round(
          (c.milestones.filter((m: any) => ["APPROVED", "PAID"].includes(m.status)).length / c.milestones.length) * 100,
        )
      : 0;
  const logTime = async () => {
    const minutes = Math.max(1, Math.round(secs / 60));
    if (!taskId) {
      setNotice("Choose the task you worked on.");
      return;
    }
    try {
      await api.post(`/projects/tasks/${taskId}/ledger`, {
        duration_minutes: Math.min(minutes, 1440),
        description: note.trim() || "Tracked with the workspace timer",
      });
      setRun(false);
      setSecs(0);
      setNote("");
      setNotice(`Logged ${minutes} minute${minutes > 1 ? "s" : ""}`);
    } catch (e) {
      setNotice(extractErrorMessage(e, "Couldn't log that time."));
    }
  };
  const stats: any[] = eng
    ? [
        ["Open tasks", String(tasks.length), `${pendingOffers} new offer${pendingOffers === 1 ? "" : "s"}`],
        [
          "Active contracts",
          String(active.length),
          `${(contractsQ.data ?? []).filter((c: any) => ["OFFERED", "SIGNED", "DRAFT"].includes(c.status)).length} awaiting signature`,
        ],
        [
          "Completion rate",
          repQ.data?.completion_rate != null ? `${repQ.data.completion_rate}%` : "—",
          "Assigned tasks done",
        ],
        [
          "Client rating",
          repQ.data?.average_rating != null ? repQ.data.average_rating.toFixed(1) : "—",
          `${repQ.data?.rating_count ?? 0} contract-linked reviews`,
        ],
      ]
    : [
        ["Projects", String((projectsQ.data ?? []).length), "On your boards"],
        ["Active contracts", String(active.length), "With professionals"],
        [
          "Awaiting signature",
          String((contractsQ.data ?? []).filter((c: any) => ["OFFERED", "SIGNED", "DRAFT"].includes(c.status)).length),
          "Offers sent",
        ],
        ["Completed", String((contractsQ.data ?? []).filter((c: any) => c.status === "COMPLETED").length), "Contracts"],
      ];
  return (
    <div className="rap-apps">
      <header className="rap-apps-hero rap-head-tint" data-cat="amber">
        <Art name="projects" className="rap-head-art" />
        <h1>Apps</h1>
        <p>
          {greeting()}
          {user ? `, ${displayName(user as any).split(" ")[0]}` : ""}. Your files, boards, code and work in one place.
        </p>
      </header>
      <div className="rap-apps-cols">
        <div className="rap-apps-main">
          <WorkspaceHome onError={setNotice} />
        </div>
        <aside className="rap-apps-side" aria-label="Your work">
          <Card c="rounded-xl" p="p-4">
            <h2 className="mb-2 text-[17px] font-bold">Your work</h2>
            <div className="rap-apps-stats">
              {stats.map((x) => (
                <div key={x[0]}>
                  <p>{x[0]}</p>
                  <b>{x[1]}</b>
                  <small>{x[2]}</small>
                </div>
              ))}
            </div>
          </Card>
          <>
            <Card c="rounded-xl" p="p-5">
              <div className="mb-3 flex items-center justify-between">
                <h2 className="text-[17px] font-bold">My tasks</h2>
                <button className="text-sm text-link" onClick={() => nav("taskmarket")}>
                  Task offers →
                </button>
              </div>
              {tasks.map((t: any) => (
                <div key={t.task.id} className="flex items-center gap-3 border-t border-slate-100 py-3 text-[15px]">
                  <Ic n="board" s={18} c="text-slate-500" />
                  <span className="flex-1">
                    {t.task.title}
                    <span className="block text-xs text-slate-500">
                      {t.project_title} - {t.task.status.replace(/_/g, " ").toLowerCase()}
                    </span>
                  </span>
                  {t.latest_submission && (
                    <Tag t="gray">{t.latest_submission.status.replace(/_/g, " ").toLowerCase()}</Tag>
                  )}
                </div>
              ))}
              {!tasksQ.loading && !tasks.length && (
                <p className="border-t border-slate-100 pt-3 text-sm text-slate-500">
                  No open tasks. Accept a task offer to get started.
                </p>
              )}
            </Card>

            <Card c="rounded-xl" p="p-5">
              <div className="mb-3 flex items-center justify-between">
                <h2 className="text-[17px] font-bold">Your projects</h2>
                <button className="text-sm text-link" onClick={() => nav("projects")}>
                  Open board →
                </button>
              </div>
              {(projectsQ.data ?? []).map((p: any) => (
                <div key={p.id} className="flex items-center gap-3 border-t border-slate-100 py-3">
                  <Lg name={p.title || p.name || "Project"} s={36} />
                  <span className="flex-1 font-semibold">{p.title || p.name}</span>
                  <Tag t="gray">{(p.status || "").toLowerCase()}</Tag>
                </div>
              ))}
              {!projectsQ.loading && !(projectsQ.data ?? []).length && (
                <p className="border-t border-slate-100 pt-3 text-sm text-slate-500">No projects yet.</p>
              )}
            </Card>
          </>
          <Card c="rounded-xl" p="p-5">
            <h2 className="mb-3 text-[17px] font-bold">Active contracts</h2>
            {active.map((c: any) => {
              const other = c.client_id === user?.id ? c.worker : c.client;
              return (
                <div key={c.id} className="flex items-center gap-4 border-t border-slate-100 py-3">
                  <Lg name={other?.full_name || c.title} s={44} />
                  <div className="min-w-0 flex-1">
                    <button
                      onClick={() => nav("contracts")}
                      className="text-[15px] font-semibold text-link hover:underline"
                    >
                      {c.title}
                    </button>
                    <p className="text-sm text-slate-500">{other?.full_name || ""}</p>
                    <div className="mt-1 h-2 rounded-full bg-slate-100">
                      <div className="h-2 rounded-full bg-brand" style={{ width: prog(c) + "%" }} />
                    </div>
                  </div>
                  <span className="text-sm font-semibold">{prog(c)}%</span>
                </div>
              );
            })}
            {!contractsQ.loading && !active.length && (
              <p className="border-t border-slate-100 pt-3 text-sm text-slate-500">No active contracts.</p>
            )}
          </Card>
          {eng && (
            <Card c="rounded-xl" p="p-5">
              <h2 className="mb-2 text-[17px] font-bold">Time tracker</h2>
              <p className="text-4xl font-bold tabular-nums">{clock}</p>
              <select
                aria-label="Task"
                className={cx(inputCls, "my-3")}
                value={taskId}
                onChange={(e) => setTaskId(e.target.value)}
              >
                <option value="">Choose a task…</option>
                {tasks.map((t: any) => (
                  <option key={t.task.id} value={t.task.id}>
                    {t.task.title}
                  </option>
                ))}
              </select>
              <input
                aria-label="What did you work on?"
                placeholder="What did you work on?"
                className={cx(inputCls, "mb-3")}
                value={note}
                onChange={(e) => setNote(e.target.value)}
              />
              <div className="flex gap-2">
                <Btn v={run ? "danger" : "primary"} icon={run ? "clock" : "play"} full onClick={() => setRun(!run)}>
                  {run ? "Pause" : secs ? "Resume" : "Start timer"}
                </Btn>
                {secs > 0 && (
                  <Btn v="gray" onClick={logTime}>
                    Log time
                  </Btn>
                )}
              </div>
            </Card>
          )}
          <Card c="rounded-xl" p="p-5">
            <h2 className="mb-2 text-[17px] font-bold">Upcoming</h2>
            {[
              ...(tasksQ.data ?? [])
                .filter((t: any) => t.task.deadline)
                .map((t: any) => [t.task.title, new Date(t.task.deadline), "check"]),
              ...active.flatMap((c: any) =>
                (c.milestones || [])
                  .filter((m: any) => m.due_date && !["APPROVED", "PAID"].includes(m.status))
                  .map((m: any) => [`${m.title} · ${c.title}`, new Date(m.due_date), "calendar"]),
              ),
            ]
              .sort((a: any, b: any) => a[1] - b[1])
              .slice(0, 5)
              .map((x: any) => (
                <div key={x[0]} className="flex items-center gap-3 py-2">
                  <span className="flex h-9 w-9 items-center justify-center rounded-full bg-brand-soft text-link">
                    <Ic n={x[2]} s={18} />
                  </span>
                  <div>
                    <p className="text-sm font-semibold">{x[0]}</p>
                    <p className="text-xs text-slate-500">{x[1].toLocaleDateString()}</p>
                  </div>
                </div>
              ))}
            {![...(tasksQ.data ?? []).filter((t: any) => t.task.deadline), ...active].length && (
              <p className="text-sm text-slate-500">No upcoming deadlines.</p>
            )}
          </Card>
        </aside>
      </div>
      <Notice text={notice} onDismiss={() => setNotice("")} />
    </div>
  );
}

export function Security() {
  // Live: trust score, verifications (request + status), sign out everywhere. Controls with no backend are not shown.
  const { user, logout } = useAuth();
  const trust = useApi<any>(user ? `/trust/scores/${user.id}` : null);
  const ver = useApi<any[]>(user ? `/trust/verifications/${user.id}` : null);
  const [notice, setNotice] = useState("");
  const [find, setFind] = useState("");
  const [methods, setMethods] = useState<string[] | null>(null);
  useEffect(() => {
    let live = true;
    void enabledProviders().then((p) => live && setMethods(p));
    return () => {
      live = false;
    };
  }, []);
  const TYPES = [
    ["EMAIL", "Email", "Confirm your email with your sign-in provider, then request a check"],
    ["GITHUB", "GitHub", "Sign in with GitHub, then request a check"],
    ["LINKEDIN", "LinkedIn", "Sign in with LinkedIn, then request a check"],
    ["SKILL_ASSESSMENT", "Skill assessment", "Have your key skills assessed"],
  ].filter(
    // A check that needs a sign-in method we don't offer could never finish.
    ([k]) => !(k === "GITHUB" || k === "LINKEDIN") || !methods || (methods as string[]).includes(k.toLowerCase()),
  );
  const proof = (t: string) => (ver.data ?? []).find((v: any) => v.verification_type === t);
  const request = async (t: string) => {
    try {
      const result = await api.post<{ status: string }>("/trust/verifications", { verification_type: t });
      ver.reload();
      trust.reload();
      setNotice(result.data.status === "VERIFIED" ? "Check complete."
          : t === "GITHUB" || t === "LINKEDIN"
            ? `Almost done: sign in with ${t === "GITHUB" ? "GitHub" : "LinkedIn"} once, and this check completes by itself.`
            : "Requested for staff review.");
    } catch (e) {
      setNotice(extractErrorMessage(e, "Couldn't request that verification."));
    }
  };
  const signOutAll = async () => {
    try {
      await api.post("/auth/logout-all");
    } catch {}
    await logout({ everywhere: true });
    nav("login");
  };
  const verified = (ver.data ?? []).filter((v: any) => v.status === "VERIFIED").length;
  if (!user)
    return (
      <Wrap>
        <Card c="rounded-xl p-10 text-center">
          <h2>Sign in to manage your security</h2>
          <Btn c="mt-4" onClick={() => nav("login")}>
            Sign in
          </Btn>
        </Card>
      </Wrap>
    );
  return (
    <Wrap w="max-w-none">
      <PageHeader
        art="trust"
        title="Security & verification"
        sub="Protect your account and build trust with verified credentials"
      />
      <Card c="mb-4">
        <h2>Find a security setting</h2>
        <p className="mb-3 mt-1 text-sm text-slate-500">
          Manage verification, review account protection and end active sessions.
        </p>
        <input
          type="search"
          aria-label="Search security settings"
          placeholder="Search security settings"
          value={find}
          onChange={(e) => setFind(e.target.value)}
          className="h-10 w-full rounded-full bg-slate-100 px-4 text-sm"
        />
        <div className="rap-setting-tiles">
          {(
            [
              ["verifications", "shieldcheck", "Verifications", "Identity, GitHub and skills checks"],
              ["signed in", "lock", "Active sessions", "Where you are signed in"],
              ["", "settings", "All security settings", "Show every security section"],
            ] as const
          ).map(([f, icon, label, desc]) => (
            <button key={label} type="button" onClick={() => setFind(f)}>
              <span className="rap-fb-chip" aria-hidden>
                <Ic n={icon} s={18} />
              </span>
              <span>
                {label}
                <small className="rap-fb-desc">{desc}</small>
              </span>
              <Ic n="right" s={16} />
            </button>
          ))}
        </div>
      </Card>
      <div className="mb-4 grid grid-cols-2 gap-3 xl:grid-cols-4">
        {[
          ["Trust score", trust.data ? `${Math.round(trust.data.overall_score)} / 100` : "—", "shieldcheck"],
          ["Verifications", `${verified} of ${TYPES.length}`, "check"],
          ["Reviews", String(trust.data?.review_count ?? 0), "star"],
          ["Sign-in", "Email code or account provider", "lock"],
        ].map((x: any) => (
          <Card key={x[0]} c="rap-kpi min-w-0 rounded-xl" p="p-4">
            <div className="flex items-center justify-between gap-2 text-slate-500">
              <span className="text-sm">{x[0]}</span>
              <Ic n={x[2]} s={18} c="shrink-0 text-link" />
            </div>
            <p className="rap-sec-stat mt-1 font-bold">{x[1]}</p>
          </Card>
        ))}
      </div>
      {!!find &&
        ![
          "verifications email identity github linkedin skills",
          "where you are signed in sessions device logout",
          "how trust is calculated score reviews",
          "how we protect you protection payments audit password",
        ].some((section) => section.includes(find.toLowerCase())) && (
          <Card c="mb-4">
            <h2>No matching settings</h2>
            <p className="mt-1 text-sm text-slate-500">Try verification, sessions or trust.</p>
            <Btn c="mt-3" onClick={() => setFind("")}>
              Clear search
            </Btn>
          </Card>
        )}
      <div className="grid gap-4 grid-cols-1 xl:grid-cols-2">
        <div hidden={!!find && !"verifications email identity github linkedin skills".includes(find.toLowerCase())}>
          <Card p="p-4">
            <h2 className="mb-2 text-[17px] font-bold">Verifications</h2>
            {TYPES.map(([k, l, d]) => {
              const row = proof(k);
              const st = row?.status;
              return (
                <div key={k} className="flex flex-wrap items-center gap-3 border-t border-slate-100 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold">{l}</p>
                    <p className="text-sm text-slate-500">{d}</p>
                  </div>
                  {st === "VERIFIED" ? (
                    <Tag v="green">
                      {l} confirmed {row.verified_at && new Date(row.verified_at).toLocaleDateString()}
                    </Tag>
                  ) : st && st !== "REJECTED" && (k === "GITHUB" || k === "LINKEDIN") ? (
                    <Tag v="blue">Sign in with {l} to finish</Tag>
                  ) : st && (st === "REJECTED" || k === "SKILL_ASSESSMENT") ? (
                    <Tag v="gray">{st === "REJECTED" ? "Contact support" : "Awaiting review"}</Tag>
                  ) : (
                    <Btn v="outline" sm onClick={() => request(k)}>
                      Request<span className="sr-only"> {l} verification</span>
                    </Btn>
                  )}
                </div>
              );
            })}
          </Card>
        </div>
        <div hidden={!!find && !"two-step sign-in 2fa mfa authenticator code".includes(find.toLowerCase())}>
          <TwoStepCard />
        </div>
        <div hidden={!!find && !"where you are signed in sessions device logout".includes(find.toLowerCase())}>
          <Card p="p-4">
            <h2 className="mb-2 text-[17px] font-bold">Where you are signed in</h2>
            <div className="flex items-center gap-3 border-t border-slate-100 py-3">
              <span className="flex h-10 w-10 items-center justify-center rounded-full bg-brand-soft text-link">
                <Ic n="lock" s={18} />
              </span>
              <div className="min-w-0 flex-1">
                <p className="font-semibold">This browser</p>
                <p className="truncate text-sm text-slate-500">{user.email}</p>
              </div>
              <Tag v="blue">This device</Tag>
            </div>
            <p className="border-t border-slate-100 pt-3 text-sm text-slate-500">
              Signed in somewhere you don’t recognise? End every session at once.
            </p>
            <Btn v="outline" c="mt-3" onClick={signOutAll}>
              Sign out everywhere
            </Btn>
          </Card>
        </div>
        <div hidden={!!find && !"how trust is calculated score reviews".includes(find.toLowerCase())}>
          <Card p="p-4">
            <h2 className="mb-2 text-[17px] font-bold">How trust is calculated</h2>
            {(trust.data?.score_breakdown?.factors ?? []).map((f: any) => (
              <div key={f.category} className="flex justify-between border-t border-slate-100 py-3 text-sm">
                <span className="font-medium">
                  {f.category}
                  <span className="block text-xs font-normal text-slate-500">{f.detail}</span>
                </span>
                <span className="text-slate-500">
                  {f.points} / {f.max}
                </span>
              </div>
            ))}
            {!(trust.data?.score_breakdown?.factors ?? []).length && (
              <p className="text-sm text-slate-500">
                Your trust score builds as you complete verifications and deliver reviewed work.
              </p>
            )}
          </Card>
        </div>
        <div hidden={!!find && !"how we protect you protection payments audit password".includes(find.toLowerCase())}>
          <Card p="p-4">
            <h2 className="mb-2 text-[17px] font-bold">How we protect you</h2>
            {[
              [
                "No payments through the platform yet",
                "Remote AI doesn’t hold or transfer money. Agree terms in a signed contract before any work or payment.",
                "wallet",
              ],
              ["Audit logging", "Sensitive admin actions are recorded.", "history"],
              ["Verified profiles", "Request identity and skill verification above.", "shieldcheck"],
              ["Passwordless sign-in", "Email codes or a trusted account provider — no password to leak.", "lock"],
            ].map((x: any) => (
              <div key={x[0]} className="flex items-start gap-3 border-t border-slate-100 py-3">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand-soft text-link">
                  <Ic n={x[2]} s={18} />
                </span>
                <div>
                  <p className="font-semibold">{x[0]}</p>
                  <p className="text-sm text-slate-500">{x[1]}</p>
                </div>
              </div>
            ))}
          </Card>
        </div>
      </div>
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
    ...(d.signed_in ? ["Projects", "Documents", "Files", "Channels"] : []),
  ];
  type Hit = { key: string; name: string; sub?: string | null; logo?: "av" | "lg"; kind: string; open: () => void };
  const groups: [string, Hit[]][] = [
    [
      "People",
      people.data.map((p: any) => ({
        key: String(p.id),
        name: displayName(p),
        sub: p.headline || p.primary_role,
        logo: "av",
        kind: "Person",
        open: () => nav(`engineer/${encodeURIComponent(String(p.id))}`),
      })),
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
  const submit = (e: { preventDefault: () => void }) => {
    e.preventDefault();
    const next = draft.trim();
    try {
      sessionStorage.setItem("rap-search", next);
    } catch {}
    setQ0(next);
  };
  return (
    <Wrap w="max-w-[900px]">
      <div className="rap-search-head">
        <h1>{q0 ? `Results for “${q0}”` : "Search"}</h1>
        <form role="search" onSubmit={submit} className="rap-search-page-form">
          <label htmlFor="rap-search-page-q" className="sr-only">
            Search people, jobs, companies and your work
          </label>
          <input
            id="rap-search-page-q"
            type="search"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="Search people, jobs, companies…"
            className={inputCls}
          />
          <Btn icon="search">Search</Btn>
        </form>
        <Tabs items={tabs} v={t} set={setT} label="Search categories" />
        <label className="rap-search-category">
          Search in
          <select value={t} onChange={(event) => setT(event.target.value)}>
            {tabs.map((name) => (
              <option key={name}>{name}</option>
            ))}
          </select>
        </label>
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
          <Card c="rap-search-start rounded-xl">
            <p className="text-slate-500">Type at least two characters to search people, jobs and companies.</p>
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
                      <Ic n={SEARCH_KIND_ICON[x] ?? "search"} s={20} />
                      <span>{x}</span>
                    </button>
                  </li>
                ))}
            </ul>
          </Card>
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
                          <Ic n="file" s={20} />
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
          <Card c="rounded-xl">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-slate-500">No results for “{q0}”. Try a broader keyword.</p>
              <Btn v="outline" sm onClick={() => goRoute("jobs")}>
                Browse all jobs
              </Btn>
            </div>
          </Card>
        )}
        {r.data && groups.some(([, hits]) => hits.length) && !visibleGroups.length && (
          <Card c="rounded-xl">
            <p className="text-slate-500">
              No {t.toLowerCase()} match “{q0}”.
            </p>
          </Card>
        )}
      </div>
    </Wrap>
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
      <PageHeader
        art="companies"
        title="Your organisation page"
        sub={
          exists
            ? "This is how candidates see your organisation"
            : "Set up your organisation so candidates can learn about your team"
        }
      />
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
      {exists && <DomainVerificationCard />}
      <OrgInvitations />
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
export function OrgInvitations() {
  const q = useApi<Membership[]>("/organisations/memberships/me");
  const [busy, setBusy] = useState<string | null>(null);
  const pending = (q.data ?? []).filter((m) => m.status === "invited" && m.membership_id);
  if (!pending.length) return null;
  const act = async (id: string, verb: "accept" | "decline") => {
    setBusy(id);
    try {
      await api.post(`/organisations/invitations/${id}/${verb}`);
      q.reload();
    } finally {
      setBusy(null);
    }
  };
  return (
    <Card c="rounded-xl mt-4">
      <h3>Organisation invitations</h3>
      <ul className="mt-2 divide-y divide-slate-100">
        {pending.map((m) => (
          <li key={m.membership_id} className="flex flex-wrap items-center justify-between gap-2 py-2">
            <span>
              <b>{m.organisation.name}</b> invited you as <Tag>{m.role}</Tag>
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
    <Card c="rounded-xl mt-4">
      <h3>Team</h3>
      <p className="text-sm text-slate-500">
        Roles decide who can publish jobs and review applicants. Changes apply immediately.
      </p>
      {!!q.error && (
        <p role="alert" className="mt-2 text-sm text-red-600">
          Couldn’t load the team.
        </p>
      )}
      <ul className="mt-3 divide-y divide-slate-100">
        {(q.data ?? []).map((m) => (
          <li key={m.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
            <span className="flex items-center gap-3">
              <Av name={m.full_name || m.email} s={32} />
              <span>
                <b>{m.full_name || m.email}</b> <span className="text-xs text-slate-500">{m.email}</span>
                {m.status === "invited" && <Tag>invited</Tag>}
              </span>
            </span>
            <span className="flex items-center gap-2">
              {m.role === "owner" || !canManage ? (
                <Tag>{m.role}</Tag>
              ) : (
                <select
                  aria-label={`Role for ${m.full_name || m.email}`}
                  value={m.role}
                  onChange={(e) => change(m, e.target.value)}
                  className={cx(inputCls, "w-auto")}
                >
                  {["admin", "recruiter", "member"].map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              )}
              {m.role !== "owner" && (canManage || m.user_id === user?.id) && (
                <Btn v="outline" onClick={() => remove(m)}>
                  {m.user_id === user?.id ? "Leave" : "Remove"}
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
                  {r}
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
      <Art name="lost" className="rap-notfound-pic" />
      <h1 className="mt-2">This page is not available</h1>
      <p className="mt-1 max-w-md text-slate-500">The link may be broken or the page may have been removed.</p>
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
