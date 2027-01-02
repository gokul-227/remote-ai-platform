import { useEffect, useState } from "react";
import api, { extractErrorMessage } from "@/lib/api";
import { goRoute, splitRunInHeadings, displayName, nameOr } from "./live";
import { Ic, Btn, Modal, cx, Field, inputCls } from "./rap_kit";

/** Two-line card preview: skip a leading heading ("About Acme") so the snippet starts with prose. */
export function cardSnippet(text: string, company?: string): string {
  const lines = splitRunInHeadings(text, company)
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length > 1 && lines[0].length <= 60 && !/[.!?]$/.test(lines[0])) lines.shift();
  return lines.join(" ");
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
  status?: string;
  client_id: string;
  worker_id: string;
  client?: Who | null;
  worker?: Who | null;
};
export type FeedbackTarget = {
  key: string;
  projectId: string;
  /** Set for a finished contract without a project: the review is left on the contract. */
  contractId?: string;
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
  const [tick, setTick] = useState(0);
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
      // Finished contracts that have no project are reviewed on the contract itself.
      const direct = await Promise.all(
        contractsResponse.data
          .filter((c) => c.status === "COMPLETED" && !c.project_id)
          .map(async (c): Promise<FeedbackTarget[]> => {
            try {
              const left = await api.get<{ reviewer_id: string }[]>(`/contracts/${c.id}/reviews`);
              if (left.data.some((r) => r.reviewer_id === userId)) return [];
              const client = c.client_id === userId;
              return [
                {
                  key: c.id,
                  projectId: "",
                  contractId: c.id,
                  revieweeId: client ? c.worker_id : c.client_id,
                  name: nameOr(client ? c.worker : c.client, client ? "the professional" : "the client"),
                  title: c.title,
                },
              ];
            } catch {
              return [];
            }
          }),
      );
      if (active) setSnapshot({ userId, targets: [...groups.flat(), ...direct.flat()] });
    };
    void load().catch(() => {
      if (active) setSnapshot({ userId, targets: [] });
    });
    return () => {
      active = false;
    };
  }, [userId, tick]);
  const targets =
    snapshot && snapshot.userId === userId
      ? snapshot.targets.filter((t) => !sent.includes(`${userId}:${t.contractId ?? t.projectId}:${t.revieweeId}`))
      : [];
  return {
    targets,
    /** Look again, e.g. right after a contract is finished. */
    reload: () => setTick((t) => t + 1),
    markSent: (key: string) => {
      const target = targets.find((t) => t.key === key);
      if (target) setSent((s) => [...s, `${userId}:${target.contractId ?? target.projectId}:${target.revieweeId}`]);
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
      if (target.contractId) await api.post(`/contracts/${target.contractId}/reviews`, { rating, comment: comment.trim() });
      else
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
                data-on={rating >= n}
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
