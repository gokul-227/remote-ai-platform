import { useEffect, useState } from "react";
import api, { extractErrorMessage } from "@/lib/api";
import { useApi } from "../live";
import { disablePush, enablePush, pushState, type PushState } from "@/lib/push";
import { Btn } from "../rap_kit";

const NOTIFY_CATEGORIES: [string, string][] = [
  ["application", "Applications and invitations"],
  ["job", "Job alerts and saved searches"],
  ["project", "Projects and tasks"],
  ["contract", "Contracts and milestones"],
  ["message", "Messages and mentions"],
  ["meeting", "Meetings"],
  ["connection", "Connections"],
  ["group", "Communities"],
  ["organisation", "Organisation membership"],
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
