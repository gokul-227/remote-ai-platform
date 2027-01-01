"use client";
// The door of a meeting with a waiting room or passcode: guests ask here, the host lets them in here.
import { useEffect, useState } from "react";
import api, { extractErrorMessage } from "@/lib/api";
import { Av, Ic } from "../rap_kit";
import { displayName } from "../live";
import type { Meeting } from "../collab_meetings";

export const isGated = (m: Meeting) => !!(m.waiting_room || m.passcode_required);
/** A guest who still has to be let in can't join yet. */
export const mustAsk = (m: Meeting, me: string) =>
  isGated(m) && m.organizer_id !== me && m.participants.find((p) => p.user_id === me)?.admission !== "ADMITTED";

export function Door({ m, me, reload }: { m: Meeting; me: string; reload: () => void }) {
  const host = m.organizer_id === me;
  const mine = m.participants.find((p) => p.user_id === me);
  const [passcode, setPasscode] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const waiting = mine?.admission === "WAITING";
  const watch = m.phase === "JOINABLE" && isGated(m) && (host || waiting);
  // While somebody is at the door, both sides see changes without pressing anything.
  useEffect(() => {
    if (!watch) return;
    const t = setInterval(reload, 6000);
    return () => clearInterval(t);
  }, [watch, reload]);
  if (m.phase !== "JOINABLE" || !isGated(m)) return null;
  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    setNote("");
    try {
      await fn();
      reload();
    } catch (e) {
      setNote(extractErrorMessage(e, "That didn’t work. Please try again."));
    } finally {
      setBusy(false);
    }
  };
  if (host) {
    const queue = m.participants.filter((p) => p.admission === "WAITING");
    if (!queue.length && !note) return null;
    const decide = (id: string, admission: "ADMITTED" | "DENIED") =>
      run(() => api.post(`/meetings/${m.id}/admission/${id}`, { admission }));
    return (
      <section className="rap-mt-door" aria-label="Waiting to join" aria-live="polite">
        {queue.map((p) => (
          <div key={p.user_id}>
            <Av name={displayName(p)} s={44} />
            <b>{displayName(p)} wants to join</b>
            <button
              className="rap-mt-join"
              aria-label={`Let in ${displayName(p)}`}
              disabled={busy}
              onClick={() => decide(p.user_id, "ADMITTED")}
            >
              Let in
            </button>
            <button
              className="rap-mt-second"
              aria-label={`Don’t let in ${displayName(p)}`}
              disabled={busy}
              onClick={() => decide(p.user_id, "DENIED")}
            >
              No
            </button>
          </div>
        ))}
        {note && <p role="alert">{note}</p>}
      </section>
    );
  }
  if (!mine || mine.response === "DECLINED" || mine.admission === "ADMITTED") return null;
  if (mine.admission === "DENIED")
    return (
      <section className="rap-mt-door" aria-label="Joining">
        <b>The host didn’t let you in.</b>
      </section>
    );
  return (
    <section className="rap-mt-door" aria-label="Joining" aria-live="polite">
      {waiting ? (
        <div>
          <span className="rap-mt-pulse" aria-hidden="true" />
          <b>Waiting for the host to let you in…</b>
        </div>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void run(async () => {
              await api.post(`/meetings/${m.id}/admission`, {
                passcode: passcode || null,
              });
              setPasscode("");
            });
          }}
        >
          {m.passcode_required && (
            <input
              type="password"
              aria-label="Meeting passcode"
              placeholder="Passcode"
              autoComplete="off"
              maxLength={64}
              required
              value={passcode}
              onChange={(e) => setPasscode(e.target.value)}
            />
          )}
          <button className="rap-mt-join" disabled={busy}>
            <Ic n="users" s={18} /> Ask to join
          </button>
        </form>
      )}
      {note && <p role="alert">{note}</p>}
    </section>
  );
}
