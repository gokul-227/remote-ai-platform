import { useEffect, useRef, useState } from "react";
import { Ic, cx } from "./rap_kit";
import api, { extractErrorMessage } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { goRoute, useApi } from "./live";

export type FollowState = { company_id: string; following: boolean; followers: number };

/** Ids of the company pages the signed-in member follows (for card buttons). */
export function useFollowedCompanies(): Set<string> | null {
  const { user } = useAuth();
  const q = useApi<{ id: string }[]>(user ? "/companies/following" : null);
  // Follows made on this page since the list loaded (id -> following), so counts and filters keep up.
  const [changes, setChanges] = useState<Record<string, boolean>>({});
  useEffect(() => {
    const on = (e: Event) => {
      const s = (e as CustomEvent<FollowState>).detail;
      setChanges((c) => ({ ...c, [s.company_id]: s.following }));
    };
    window.addEventListener(FOLLOW_EVENT, on);
    return () => window.removeEventListener(FOLLOW_EVENT, on);
  }, []);
  if (!q.data) return null;
  const ids = new Set(q.data.map((c) => c.id));
  for (const [id, following] of Object.entries(changes)) {
    if (following) ids.add(id);
    else ids.delete(id);
  }
  return ids;
}
const FOLLOW_EVENT = "rap-company-follow";

export function followersLabel(n: number): string {
  return `${n.toLocaleString()} follower${n === 1 ? "" : "s"}`;
}

/**
 * LinkedIn-style Follow / Following pill. Pass `initial` when the state is already
 * known (company cards); otherwise it is read from /companies/{id}/follow.
 */
export function FollowButton({
  companyId,
  name,
  initial,
  sm,
  onChange,
}: {
  companyId: string;
  name?: string;
  initial?: boolean;
  sm?: boolean;
  onChange?: (s: FollowState) => void;
}) {
  const { user } = useAuth();
  return (
    <FollowButtonState
      key={JSON.stringify([companyId, user?.id, initial])}
      companyId={companyId}
      name={name}
      initial={initial}
      sm={sm}
      onChange={onChange}
    />
  );
}

function FollowButtonState({
  companyId,
  name,
  initial,
  sm,
  onChange,
}: {
  companyId: string;
  name?: string;
  initial?: boolean;
  sm?: boolean;
  onChange?: (s: FollowState) => void;
}) {
  const { user } = useAuth();
  const [following, setFollowing] = useState<boolean | undefined>(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  useEffect(() => {
    if (initial !== undefined) return;
    let live = true;
    api
      .get<FollowState>(`/companies/${companyId}/follow`)
      .then((r) => {
        if (!live) return;
        setFollowing(r.data.following);
        onChange?.(r.data);
      })
      .catch(() => {
        if (live) setError("Couldn’t load follow status.");
      });
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [companyId, initial, attempt]);

  const toggle = async () => {
    if (!user) {
      goRoute("login");
      return;
    }
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const r = following
        ? await api.delete<FollowState>(`/companies/${companyId}/follow`)
        : await api.put<FollowState>(`/companies/${companyId}/follow`);
      window.dispatchEvent(new CustomEvent<FollowState>(FOLLOW_EVENT, { detail: r.data }));
      if (!mounted.current) return;
      setFollowing(r.data.following);
      onChange?.(r.data);
    } catch (e) {
      if (mounted.current) setError(extractErrorMessage(e, "Couldn't update follow."));
    } finally {
      if (mounted.current) setBusy(false);
    }
  };

  const on = !!following;
  return (
    <span className="inline-flex flex-col items-start">
      <button
        type="button"
        aria-pressed={on}
        aria-label={`${on ? "Unfollow" : "Follow"} ${name || "company"}`}
        disabled={busy || (!!user && following === undefined)}
        onClick={toggle}
        className={cx(
          "rap-follow inline-flex items-center justify-center gap-1.5 rounded-lg font-semibold transition-colors",
          "disabled:cursor-not-allowed disabled:opacity-50",
          sm ? "px-3 py-1.5 text-[13px]" : "px-4 py-2 text-[15px]",
          on
            ? "bg-[var(--rap-surface-3)] text-[var(--rap-text)] hover:bg-[var(--rap-surface-pressed)]"
            : "bg-brand-soft text-link hover:brightness-95",
        )}
      >
        <Ic n={on ? "check" : "plus"} s={sm ? 14 : 16} />
        {user && following === undefined && !error ? "Loading…" : on ? "Following" : "Follow"}
      </button>
      {error && (
        <span role="alert" className="mt-1 text-xs text-[var(--rap-danger-text)]">
          {error}{" "}
          {following === undefined && (
            <button
              type="button"
              className="underline"
              onClick={() => {
                setError("");
                setAttempt((n) => n + 1);
              }}
            >
              Retry
            </button>
          )}
        </span>
      )}
    </span>
  );
}
