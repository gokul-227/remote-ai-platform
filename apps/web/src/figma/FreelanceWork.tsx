"use client";
// After a proposal: answer offers, follow what you sent, hand in work, check work, and collect reviews.
// One account does both sides, so each page puts what waits for this member first.
import { useState } from "react";
import api, { extractErrorMessage } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { bucket, type Submission } from "./WorkProposals";
import { displayName, goRoute, safeHref, useApi } from "./live";
import { ReviewTrustNote } from "./review_trust_note";
import { Av, Btn, Field, Ic, Lg, Modal, Notice, cx, inputCls, TitleBand } from "./rap_kit";
import { FeedbackModal, useFeedbackTargets, type FeedbackTarget } from "./rap_work";
import { EmptyState, ErrorState, LoadingState } from "./States";

type Task = {
  id: string;
  title: string;
  status: string;
  description?: string | null;
  deadline?: string | null;
  estimated_hours?: number | null;
};
type Person = { id: string; full_name?: string | null; avatar_url?: string | null };
type Offer = { id: string; status: string; match_score: number; matched_skills?: string[] | null };
type Work = {
  id: string;
  status: string;
  version: number;
  summary: string;
  artifact_urls?: string[] | null;
  review_note?: string | null;
  ai_feedback?: string | null;
  quality_score?: number | null;
};
type OfferRow = { offer: Offer; task: Task; project_title: string; person?: Person | null };
type CheckRow = { submission: Work; task: Task; project_title: string; person?: Person | null };
type ClientWork = { offers: OfferRow[]; submissions: CheckRow[] };
type TaskRow = { task: Task; project_title: string; latest_submission?: Work | null };

const day = (iso: string) => new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short" });
const facts = (t: Task) =>
  [t.deadline && `Due ${day(t.deadline)}`, t.estimated_hours && `About ${t.estimated_hours} h`]
    .filter(Boolean)
    .join(" · ");
const rows = <T,>(data: T[] | undefined) => (Array.isArray(data) ? data : []);

/** Runs one action, reloads what it changed and says what happened. */
function useAction(reload: () => void) {
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState("");
  const run = async (key: string, fn: () => Promise<unknown>, ok: string) => {
    setBusy(key);
    try {
      await fn();
      reload();
      setNotice(ok);
      return true;
    } catch (e) {
      setNotice(extractErrorMessage(e, "That didn't work. Please try again."));
      return false;
    } finally {
      setBusy("");
    }
  };
  return { run, busy, setNotice, toast: <Notice text={notice} onDismiss={() => setNotice("")} /> };
}

function Path({ steps, at, label }: { steps: string[]; at: number; label: string }) {
  return (
    <ol className="rap-ct-path" aria-label={label}>
      {steps.map((s, i) => (
        <li key={s} data-done={i < at || undefined} aria-current={i === at ? "step" : undefined}>
          {s}
        </li>
      ))}
    </ol>
  );
}

const SENT_STEPS = ["Sent", "Read", "Shortlisted", "Chosen"];
const sentAt = (status: string) => Math.max(0, ["SUBMITTED", "REVIEWING", "SHORTLISTED", "ACCEPTED"].indexOf(status));
const CLOSED: Record<string, string> = {
  INVITED: "Invitation ran out",
  REJECTED: "Not chosen",
  WITHDRAWN: "You withdrew",
  DECLINED: "You declined",
};
const TAB_KEYS = ["you", "sent", "offers", "closed"] as const;
type Tab = (typeof TAB_KEYS)[number];

export function Proposals() {
  const { user } = useAuth();
  const [page, setPage] = useState(0);
  const apps = useApi<Submission[]>(user ? "/applications/me" : null, { limit: 100, skip: page * 100 });
  const tasks = useApi<OfferRow[]>(user ? "/projects/my-offers" : null);
  const client = useApi<ClientWork>(user ? "/projects/client-work" : null);
  // "#taskmarket/sent" opens on that list, e.g. right after sending a proposal.
  const [picked, setPicked] = useState<Tab | null>(() => {
    const asked = window.location.hash.split("/")[1] as Tab | undefined;
    return asked && TAB_KEYS.includes(asked) ? asked : null;
  });
  const { run, busy, toast } = useAction(() => {
    apps.reload();
    tasks.reload();
    client.reload();
  });
  const mine = rows(apps.data).filter((r) => bucket(r));
  const invites = mine.filter((r) => bucket(r) === "Invitations");
  const sent = mine.filter((r) => ["Active proposals", "Submitted proposals"].includes(bucket(r)));
  const closed = mine.filter((r) => bucket(r) === "Archived");
  const offers = rows(tasks.data).filter((o) => o.offer.status === "OFFERED");
  const given = rows(client.data?.offers);
  const waiting = invites.length + offers.length;
  const tab: Tab = picked ?? (waiting || !sent.length ? "you" : "sent");
  const tabs: [Tab, string, number][] = [
    ["you", "For you", waiting],
    ["sent", "Your proposals", sent.length],
    ["offers", "Offers you sent", given.length],
    ["closed", "Closed", closed.length],
  ];
  const used = tab === "offers" ? [client] : tab === "you" ? [apps, tasks] : [apps];
  const failed = used.find((q) => q.error && !q.data);
  const loading = used.some((q) => q.loading && !q.data);
  const answer = (id: string, accept: boolean) =>
    run(
      id,
      () => api.patch(`/applications/${id}/respond`, { accept }),
      accept ? "Accepted. The client can talk to you now." : "Invitation declined",
    );
  const answerTask = (id: string, accept: boolean) =>
    run(
      id,
      () => api.patch(`/projects/task-offers/${id}`, { status: accept ? "ACCEPTED" : "DECLINED" }),
      accept ? "It’s yours. Find it under Deliveries." : "Offer declined",
    );
  return (
    <div className="rap-ct rap-gig">
      <TitleBand title="Proposals and offers" tone="violet" art="inbox" />
      <div className="rap-co-tabs" role="group" aria-label="Which proposals">
        {tabs.map(([key, label, n]) => (
          <button key={key} type="button" aria-pressed={key === tab} onClick={() => setPicked(key)}>
            {label}
            {n > 0 && ` ${n}`}
          </button>
        ))}
      </div>
      {loading ? (
        <LoadingState text="Loading…" />
      ) : failed ? (
        <ErrorState
          title={`We couldn't load your ${tab === "sent" ? "proposals" : "offers"}.`}
          onRetry={failed.reload}
        />
      ) : (
        <>
          {tab === "you" &&
            (waiting ? (
              <ul className="rap-gig-list">
                {invites.map(({ job, application: a }) => (
                  <li key={a.id} className="rap-gig-item is-mine">
                    <Lg name={job.company_name || "Client"} s={56} r={12} />
                    <div>
                      <h2>{job.title}</h2>
                      <p>{job.company_name || "A client"} wants you for this project</p>
                      {a.invite_expires_at && <p>Answer by {day(a.invite_expires_at)}</p>}
                    </div>
                    <div className="rap-gig-acts">
                      <Btn
                        aria-label={`Accept invitation: ${job.title}`}
                        disabled={!!busy}
                        onClick={() => void answer(a.id, true)}
                      >
                        {busy === a.id ? "One moment…" : "Accept"}
                      </Btn>
                      <Btn v="gray" onClick={() => goRoute(`jobdetail/${encodeURIComponent(job.id)}`)}>
                        Read more
                      </Btn>
                      <Btn
                        v="gray"
                        aria-label={`Decline invitation: ${job.title}`}
                        disabled={!!busy}
                        onClick={() => void answer(a.id, false)}
                      >
                        Decline
                      </Btn>
                    </div>
                  </li>
                ))}
                {offers.map(({ offer, task, project_title }) => (
                  <li key={offer.id} className="rap-gig-item is-mine">
                    <Lg name={project_title} s={56} r={12} />
                    <div>
                      <h2>{task.title}</h2>
                      <p>{[project_title, facts(task)].filter(Boolean).join(" · ")}</p>
                      {!!offer.matched_skills?.length && <p>Uses your {offer.matched_skills.join(", ")}</p>}
                    </div>
                    <div className="rap-gig-acts">
                      <Btn
                        aria-label={`Accept offer: ${task.title}`}
                        disabled={!!busy}
                        onClick={() => void answerTask(offer.id, true)}
                      >
                        {busy === offer.id ? "One moment…" : "Accept"}
                      </Btn>
                      <Btn
                        v="gray"
                        aria-label={`Decline offer: ${task.title}`}
                        disabled={!!busy}
                        onClick={() => void answerTask(offer.id, false)}
                      >
                        Decline
                      </Btn>
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState
                icon="offers"
                title="No offers waiting"
                text="Send a proposal first. Clients can also invite you from your profile."
                action={<Btn onClick={() => goRoute("work")}>Find projects</Btn>}
                secondary={
                  <Btn v="gray" onClick={() => goRoute("profile")}>
                    Improve your profile
                  </Btn>
                }
              />
            ))}
          {tab === "sent" &&
            (sent.length ? (
              <ul className="rap-gig-list">
                {sent.map(({ job, application: a }) => (
                  <li key={a.id} className={cx("rap-gig-item", a.status === "ACCEPTED" && "is-mine")}>
                    <Lg name={job.company_name || "Client"} s={56} r={12} />
                    <div>
                      <h2>
                        <a href={"#jobdetail/" + encodeURIComponent(job.id)}>{job.title}</a>
                      </h2>
                      <p>{job.company_name}</p>
                    </div>
                    <Path steps={SENT_STEPS} at={sentAt(a.status)} label="Your proposal" />
                    {a.cover_note && (
                      <details>
                        <summary>Read what you sent</summary>
                        <p>{a.cover_note}</p>
                      </details>
                    )}
                    {a.status === "ACCEPTED" && (
                      <div className="rap-gig-acts">
                        <Btn onClick={() => goRoute("contracts")}>Go to contracts</Btn>
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState
                icon="offers"
                title="No open proposals"
                text="Pick a project, name your price, and follow it here."
                action={<Btn onClick={() => goRoute("work")}>Find projects</Btn>}
              />
            ))}
          {tab === "offers" &&
            (given.length ? (
              <ul className="rap-gig-list">
                {given.map(({ offer, task, project_title, person }) => (
                  <li key={offer.id} className="rap-gig-item">
                    <Av name={displayName(person)} src={person?.avatar_url} s={56} />
                    <div>
                      <h2>{task.title}</h2>
                      <p>{[displayName(person), project_title].join(" · ")}</p>
                    </div>
                    <span className="rap-gig-state" data-state={offer.status}>
                      {{
                        OFFERED: "Waiting for an answer",
                        ACCEPTED: "Accepted",
                        DECLINED: "Declined",
                        CANCELLED: "Cancelled",
                      }[offer.status] ?? offer.status}
                    </span>
                    {offer.status === "OFFERED" && (
                      <div className="rap-gig-acts">
                        <Btn
                          v="gray"
                          aria-label={`Cancel offer: ${task.title}`}
                          disabled={!!busy}
                          onClick={() =>
                            void run(
                              offer.id,
                              () => api.patch(`/projects/task-offers/${offer.id}/cancel`),
                              "Offer cancelled",
                            )
                          }
                        >
                          Cancel offer
                        </Btn>
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState
                icon="offers"
                title="You haven’t sent an offer"
                text="Open a task on your board and choose who should do it."
                action={<Btn onClick={() => goRoute("projects")}>Open your board</Btn>}
                secondary={
                  <Btn v="gray" onClick={() => goRoute("talent")}>
                    Find freelancers
                  </Btn>
                }
              />
            ))}
          {tab === "closed" &&
            (closed.length ? (
              <ul className="rap-gig-list">
                {closed.map(({ job, application: a }) => (
                  <li key={a.id} className="rap-gig-item">
                    <Lg name={job.company_name || "Client"} s={56} r={12} />
                    <div>
                      <h2>{job.title}</h2>
                      <p>{job.company_name}</p>
                    </div>
                    <span className="rap-gig-state">{CLOSED[a.status] ?? "Closed"}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState
                icon="star"
                title="Nothing closed"
                action={<Btn onClick={() => goRoute("work")}>Find projects</Btn>}
              />
            ))}
          {tab !== "offers" && (page > 0 || apps.data?.length === 100) && (
            <div className="rap-gig-acts">
              <Btn v="gray" disabled={!page} onClick={() => setPage(page - 1)}>
                Newer
              </Btn>
              <Btn v="gray" disabled={apps.data?.length !== 100} onClick={() => setPage(page + 1)}>
                Older
              </Btn>
            </div>
          )}
        </>
      )}
      {toast}
    </div>
  );
}

const TASK_STEPS = ["To do", "Handed in", "Approved"];

export function Deliveries() {
  const { user } = useAuth();
  const tasksQ = useApi<TaskRow[]>(user ? "/projects/my-tasks" : null);
  const client = useApi<ClientWork>(user ? "/projects/client-work" : null);
  const [handIn, setHandIn] = useState<TaskRow | null>(null);
  const [asking, setAsking] = useState("");
  const [note, setNote] = useState("");
  const { run, busy, setNotice, toast } = useAction(() => {
    tasksQ.reload();
    client.reload();
  });
  const tasks = rows(tasksQ.data);
  const work = rows(client.data?.submissions);
  const check = work.filter((w) => w.submission.status === "SUBMITTED");
  const isDone = (t: TaskRow) => t.task.status === "COMPLETED" || t.latest_submission?.status === "APPROVED";
  const open = tasks.filter((t) => !isDone(t));
  const done = tasks.filter(isDone);
  const checked = work.filter((w) => w.submission.status !== "SUBMITTED");
  const review = async (w: CheckRow, status: "APPROVED" | "CHANGES_REQUESTED") => {
    const ok = await run(
      w.submission.id,
      () => api.patch(`/projects/submissions/${w.submission.id}/review`, { status, review_note: note.trim() || null }),
      status === "APPROVED"
        ? `Approved. ${displayName(w.person)} has been told.`
        : `Sent back to ${displayName(w.person)}`,
    );
    if (ok) {
      setAsking("");
      setNote("");
    }
  };
  const loading = (tasksQ.loading && !tasksQ.data) || (client.loading && !client.data);
  const failed = [tasksQ, client].find((q) => q.error && !q.data);
  return (
    <div className="rap-ct rap-gig">
      <TitleBand title="Deliveries" tone="teal" art="files" />
      {loading && <LoadingState text="Loading your work…" />}
      {failed && !loading && <ErrorState title="We couldn't load your work." onRetry={failed.reload} />}
      {check.length > 0 && (
        <section aria-labelledby="fl-check">
          <h2 id="fl-check">Check this work</h2>
          <ul className="rap-gig-list">
            {check.map((w) => {
              const s = w.submission;
              const key = s.id;
              return (
                <li key={key} className="rap-gig-item is-mine">
                  <Av name={displayName(w.person)} src={w.person?.avatar_url} s={56} />
                  <div>
                    <h3>{w.task.title}</h3>
                    <p>
                      {displayName(w.person)} · {w.project_title}
                      {s.version > 1 && ` · version ${s.version}`}
                    </p>
                  </div>
                  <blockquote>{s.summary}</blockquote>
                  <Links urls={s.artifact_urls} />
                  {s.ai_feedback && (
                    <p className="rap-gig-ai">
                      <Ic n="spark" s={18} />
                      <span>
                        {s.quality_score != null && <b>{Math.round(s.quality_score)} of 100. </b>}
                        {s.ai_feedback}
                      </span>
                    </p>
                  )}
                  {asking === key ? (
                    <form
                      className="rap-gig-ask"
                      onSubmit={(e) => {
                        e.preventDefault();
                        void review(w, "CHANGES_REQUESTED");
                      }}
                    >
                      <Field label="What should change?">
                        <textarea
                          rows={3}
                          className={inputCls}
                          maxLength={4000}
                          value={note}
                          onChange={(e) => setNote(e.target.value)}
                        />
                      </Field>
                      <div className="rap-gig-acts">
                        <Btn disabled={!!busy || !note.trim()}>{busy === key ? "Sending…" : "Send back"}</Btn>
                        <Btn type="button" v="gray" onClick={() => setAsking("")}>
                          Cancel
                        </Btn>
                      </div>
                    </form>
                  ) : (
                    <div className="rap-gig-acts">
                      <Btn
                        aria-label={`Approve: ${w.task.title}`}
                        disabled={!!busy}
                        onClick={() => void review(w, "APPROVED")}
                      >
                        {busy === key ? "One moment…" : "Approve"}
                      </Btn>
                      <Btn
                        v="gray"
                        aria-label={`Ask for changes: ${w.task.title}`}
                        disabled={!!busy}
                        onClick={() => {
                          setNote("");
                          setAsking(key);
                        }}
                      >
                        Ask for changes
                      </Btn>
                      {!s.ai_feedback && (
                        <Btn
                          v="gray"
                          icon="spark"
                          disabled={!!busy}
                          onClick={() =>
                            void run(
                              key + "-ai",
                              () => api.post(`/projects/submissions/${key}/ai-review`),
                              "The AI check is ready. You decide.",
                            )
                          }
                        >
                          {busy === key + "-ai" ? "Checking…" : "AI check"}
                        </Btn>
                      )}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      )}
      {open.length > 0 && (
        <section aria-labelledby="fl-todo">
          <h2 id="fl-todo">Your tasks</h2>
          <ul className="rap-gig-list">
            {open.map((t) => {
              const s = t.latest_submission;
              const review = s?.status === "SUBMITTED";
              const again = s?.status === "CHANGES_REQUESTED";
              return (
                <li key={t.task.id} className={cx("rap-gig-item", !review && "is-mine")}>
                  <Lg name={t.project_title} s={56} r={12} />
                  <div>
                    <h3>{t.task.title}</h3>
                    <p>{[t.project_title, facts(t.task)].filter(Boolean).join(" · ")}</p>
                  </div>
                  <Path steps={TASK_STEPS} at={review ? 1 : 0} label="Progress" />
                  {again && (
                    <blockquote>
                      <b>Please change: </b>
                      {s?.review_note || "The client asked for changes."}
                    </blockquote>
                  )}
                  {review ? (
                    <p>The client is checking it. We’ll tell you.</p>
                  ) : (
                    <div className="rap-gig-acts">
                      <Btn aria-label={`Hand in work for ${t.task.title}`} onClick={() => setHandIn(t)}>
                        {again ? "Hand in again" : "Hand in work"}
                      </Btn>
                      <Btn v="gray" onClick={() => goRoute("worklog")}>
                        Log time
                      </Btn>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      )}
      {!loading && !failed && !open.length && !check.length && (
        <EmptyState
          icon="deliveries"
          title={done.length || checked.length ? "All done" : "No deliveries yet"}
          text={
            done.length || checked.length
              ? "Nothing waits for you right now."
              : "Accept an offer, do the work, hand it in here. Clients check it on the same page."
          }
          action={<Btn onClick={() => goRoute("taskmarket")}>See your offers</Btn>}
          secondary={
            <Btn v="gray" onClick={() => goRoute("work")}>
              Find projects
            </Btn>
          }
        />
      )}
      {done.length + checked.length > 0 && (
        <section aria-labelledby="fl-done">
          <h2 id="fl-done">Finished and answered</h2>
          <ul className="rap-gig-list">
            {done.map((t) => (
              <li key={t.task.id} className="rap-gig-item">
                <Lg name={t.project_title} s={56} r={12} />
                <div>
                  <h3>{t.task.title}</h3>
                  <p>{t.latest_submission?.review_note || t.project_title}</p>
                </div>
                <span className="rap-gig-state" data-state="ACCEPTED">
                  Approved
                </span>
              </li>
            ))}
            {checked.map((w) => (
              <li key={w.submission.id} className="rap-gig-item">
                <Av name={displayName(w.person)} src={w.person?.avatar_url} s={56} />
                <div>
                  <h3>{w.task.title}</h3>
                  <p>{displayName(w.person)}</p>
                </div>
                <span
                  className="rap-gig-state"
                  data-state={w.submission.status === "APPROVED" ? "ACCEPTED" : "OFFERED"}
                >
                  {w.submission.status === "APPROVED" ? "You approved it" : "Waiting for a new version"}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
      {handIn && (
        <HandIn
          row={handIn}
          onClose={() => setHandIn(null)}
          onSent={() => {
            setHandIn(null);
            tasksQ.reload();
            setNotice("Handed in. We’ll tell you when the client answers.");
          }}
        />
      )}
      {toast}
    </div>
  );
}

function Links({ urls }: { urls?: string[] | null }) {
  const safe = (urls ?? []).filter((u) => safeHref(u));
  if (!safe.length) return null;
  return (
    <ul className="rap-gig-links">
      {safe.map((u) => (
        <li key={u}>
          <a href={safeHref(u)} target="_blank" rel="noopener noreferrer nofollow">
            <Ic n="globe" s={18} />
            {u.replace(/^https?:\/\//, "")}
          </a>
        </li>
      ))}
    </ul>
  );
}

function HandIn({ row, onClose, onSent }: { row: TaskRow; onClose: () => void; onSent: () => void }) {
  const [summary, setSummary] = useState("");
  const [links, setLinks] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const send = async () => {
    const urls = links.split(/\s+/).filter(Boolean);
    const wrong = urls.find((u) => !safeHref(u));
    if (wrong) return setError(`“${wrong}” is not a web address. It should start with https://`);
    setBusy(true);
    setError("");
    try {
      await api.post(`/projects/tasks/${row.task.id}/submissions`, { summary: summary.trim(), artifact_urls: urls });
      onSent();
    } catch (e) {
      setError(extractErrorMessage(e, "We couldn’t hand in your work. Your text is still here."));
      setBusy(false);
    }
  };
  return (
    <Modal open onClose={onClose} title="Hand in work" w="max-w-xl rap-apply">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void send();
        }}
      >
        <div className="rap-apply-job">
          <Lg name={row.project_title} s={48} r={12} />
          <div>
            <strong>{row.task.title}</strong>
            <span>{row.project_title}</span>
          </div>
        </div>
        <section className="rap-apply-part">
          <h4>What is finished?</h4>
          <textarea
            aria-label="What is finished?"
            rows={5}
            className={cx(inputCls, "h-auto py-2")}
            placeholder="The booking page works on phones and sends a confirmation."
            value={summary}
            onChange={(e) => setSummary(e.target.value)}
          />
        </section>
        <section className="rap-apply-part">
          <h4>
            Where can they see it? <small>optional, one link per line</small>
          </h4>
          <textarea
            aria-label="Links"
            rows={2}
            className={cx(inputCls, "h-auto py-2")}
            placeholder="https://"
            value={links}
            onChange={(e) => setLinks(e.target.value)}
          />
        </section>
        {error && (
          <p role="alert" className="rap-gig-error">
            {error}
          </p>
        )}
        <div className="rap-apply-foot">
          <div />
          <Btn disabled={busy || !summary.trim()}>{busy ? "Sending…" : "Hand in"}</Btn>
        </div>
      </form>
    </Modal>
  );
}

type Reputation = {
  average_rating: number | null;
  completion_rate: number | null;
  rating_count: number;
  reviews: { id: string; rating: number; comment?: string | null; created_at: string; counts_toward_trust?: boolean }[];
};
const Stars = ({ n }: { n: number }) => (
  <span
    className="rap-gig-stars"
    role="img"
    aria-label={`${n} of 5 stars`}
    style={{ "--n": n } as React.CSSProperties}
  />
);

export function Reviews() {
  const { user } = useAuth();
  const q = useApi<Reputation>(user ? `/projects/reputation/${user.id}` : null);
  const fb = useFeedbackTargets(user?.id);
  const [target, setTarget] = useState<FeedbackTarget | null>(null);
  const [notice, setNotice] = useState("");
  const list = rows(q.data?.reviews);
  return (
    <div className="rap-ct rap-gig">
      <TitleBand title="Reviews" tone="orange" art="trust" />
      {fb.targets.length > 0 && (
        <section aria-labelledby="fl-rate">
          <h2 id="fl-rate">How was it?</h2>
          <ul className="rap-gig-list">
            {fb.targets.map((t) => (
              <li key={t.key} className="rap-gig-item is-mine">
                <Av name={t.name} s={56} />
                <div>
                  <h3>{t.name.charAt(0).toUpperCase() + t.name.slice(1)}</h3>
                  <p>{t.title}</p>
                </div>
                <div className="rap-gig-acts">
                  <Btn icon="star" aria-label={`Rate ${t.name}`} onClick={() => setTarget(t)}>
                    Rate
                  </Btn>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
      {q.loading && !q.data ? (
        <LoadingState text="Loading your reviews…" />
      ) : q.error && !q.data ? (
        <ErrorState title="We couldn't load your reviews." onRetry={q.reload} />
      ) : (
        <>
          {q.data?.average_rating != null && (
            <div className="rap-gig-score">
              <b>{q.data.average_rating.toFixed(1)}</b>
              <div>
                <Stars n={q.data.average_rating} />
                <p>
                  {q.data.rating_count} {q.data.rating_count === 1 ? "review" : "reviews"} from signed contracts
                </p>
              </div>
              {q.data.completion_rate != null && (
                <p>
                  <strong>{q.data.completion_rate}%</strong> of work finished
                </p>
              )}
            </div>
          )}
          {list.length ? (
            <ul className="rap-gig-list">
              {list.map((r) => (
                <li key={r.id} className="rap-gig-review">
                  <Stars n={r.rating} />
                  {r.comment && <blockquote>{r.comment}</blockquote>}
                  <time dateTime={r.created_at}>{day(r.created_at)}</time>
                  <ReviewTrustNote review={r} />
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState
              icon="reviews"
              title="No reviews yet"
              text="Finish a project and your client can rate you. Good reviews show on your profile."
              action={<Btn onClick={() => goRoute("work")}>Find projects</Btn>}
            />
          )}
        </>
      )}
      <FeedbackModal
        target={target}
        onClose={() => setTarget(null)}
        onSent={(m) => {
          if (target) fb.markSent(target.key);
          setTarget(null);
          setNotice(m);
          q.reload();
        }}
      />
      <Notice text={notice} onDismiss={() => setNotice("")} />
    </div>
  );
}
