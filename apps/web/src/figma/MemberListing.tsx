import { useState } from "react";
import api, { extractErrorMessage } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { Ic } from "./rap_kit";
import { goRoute, useApi } from "./live";

type Me = { listed_in_directory?: boolean | null };

/** Settings > Privacy: whether signed-in members see you in the member list. Saves at once. */
export function MemberListSetting() {
  const { user } = useAuth();
  const me = useApi<Me>(user ? "/auth/me" : null);
  const [choice, setChoice] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const on = choice ?? me.data?.listed_in_directory ?? null;
  const save = async (next: boolean) => {
    setBusy(true);
    setStatus("");
    try {
      await api.patch("/auth/me", { listed_in_directory: next });
      setChoice(next);
      setStatus(next ? "Saved. Members can see you." : "Saved. You are no longer listed.");
    } catch (e) {
      setStatus(extractErrorMessage(e, "That didn\u2019t save. Please try again."));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="mt-4 border-t border-slate-100 pt-4">
      <label className="flex items-start gap-3">
        <input type="checkbox" checked={!!on} disabled={on === null || busy} onChange={(e) => save(e.target.checked)} />
        <span>
          <b>Show me in the member list</b>
          <p className="mt-1 text-sm font-normal text-slate-500">
            Signed-in members can see your name, photo and when you joined, and send you a connection request. People
            who are not signed in never see the list.
          </p>
        </span>
      </label>
      <p role="status" className="mt-1 text-sm">
        {status}
      </p>
    </div>
  );
}

const KEY = "rap-member-list-notice";

/** Tells every member once that others can now see them, with the way out next to it. */
export function MemberListNotice() {
  const { user } = useAuth();
  const key = `${KEY}:${user?.id ?? ""}`;
  const [seen, setSeen] = useState(() => {
    try {
      return localStorage.getItem(key) === "1";
    } catch {
      return false;
    }
  });
  if (!user || seen) return null;
  const close = () => {
    try {
      localStorage.setItem(key, "1");
    } catch {
      // Storage unavailable: the notice returns on the next visit.
    }
    setSeen(true);
  };
  return (
    <section className="rap-member-notice" aria-label="Member list notice">
      <Ic n="users" s={20} />
      <p>
        <b>Members can now find each other.</b> Signed-in members see your name, photo and the month you joined. You can
        leave the list at any time.
      </p>
      <div>
        <button
          type="button"
          onClick={() => {
            close();
            goRoute("privacydata");
          }}
        >
          Change setting
        </button>
        <button type="button" onClick={close}>
          OK
        </button>
      </div>
    </section>
  );
}
