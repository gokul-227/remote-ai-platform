import { Art, artForIcon } from "@/components/Art";
import { FreelancerReviews } from "./FreelancerReviews";
import { ProfilePages, useProfileDirectory } from "./ProfileDirectory";
import { useEffect, useState } from "react";
import api, { extractErrorMessage } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useApi, goRoute, safeHref, isMember, uniqueSkills, displayName, splitRunInHeadings } from "./live";
import {
  Ic,
  Av,
  Btn,
  Card,
  Tag,
  Modal,
  Bars,
  cx,
  Field,
  inputCls,
  Notice,
  PageHeader,
} from "./rap_kit";
import { ErrorState } from "./rap_workkit";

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
      <Art name={artForIcon(icon)} className="rap-empty-art" />
      <h3>{title}</h3>
      <p>{children}</p>
      <Btn c="mt-4" onClick={onAction}>
        {action}
      </Btn>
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
