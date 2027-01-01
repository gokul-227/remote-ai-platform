import { useEffect, useRef, useState } from "react";
import api, { extractErrorMessage } from "@/lib/api";
import { useApi } from "../live";
import { AccountPage } from "../account/parts";
import { ErrorState, LoadingState } from "../States";
import { disablePush, enablePush, pushState, type PushState } from "@/lib/push";
import { Btn, Ic } from "../rap_kit";

type Row = [key: string, label: string, icon: string];
const GROUPS: [title: string, rows: Row[]][] = [
  [
    "Work",
    [
      ["application", "Applications and invitations", "file"],
      ["job", "Job alerts and saved searches", "briefcase"],
      ["project", "Projects and tasks", "board"],
      ["contract", "Contracts and milestones", "shieldcheck"],
    ],
  ],
  [
    "People",
    [
      ["message", "Messages and mentions", "chat"],
      ["meeting", "Meetings", "calendar"],
      ["connection", "Connections", "users"],
      ["group", "Communities", "globe"],
      ["organisation", "Organisation membership", "building"],
    ],
  ],
  [
    "Account",
    [
      ["support", "Support", "question"],
      ["system", "Platform", "spark"],
    ],
  ],
];
const KEYS = GROUPS.flatMap(([, rows]) => rows.map(([k]) => k));
type CatPref = { in_app: boolean; email: "immediate" | "digest" | "off"; push?: boolean };
type Prefs = { categories: Record<string, CatPref>; digest_minutes: number; follow_up_days?: number };
const PRESETS: [id: string, icon: string, title: string, text: string, email: CatPref["email"]][] = [
  ["all", "bell", "Everything", "App and email, right away", "immediate"],
  ["daily", "calendar", "One email a day", "App right away, one summary email", "digest"],
  ["app", "lock", "Only in the app", "No emails", "off"],
];
const emailOf = (c: CatPref | undefined) => c?.email ?? "immediate";

/** Live: /notifications/preferences. Pick one of three styles, or fine-tune each kind. Every change saves at once. */
export function NotificationPreferences() {
  const q = useApi<Prefs & { configured: boolean }>("/notifications/preferences");
  const [edited, setEdited] = useState<Prefs | null>(null);
  const [status, setStatus] = useState("");
  // Saves run one after another, so an older change can never overwrite a newer one.
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const latest = useRef(0);
  // Push choices only show where this browser and server can deliver a push.
  const [push, setPush] = useState<PushState | null>(null);
  useEffect(() => {
    let live = true;
    pushState().then((s) => live && setPush(s));
    return () => {
      live = false;
    };
  }, []);
  const prefs = edited ?? q.data;
  const pushWorks = push === "on" || push === "off" || push === "denied";
  if (!prefs?.categories)
    return (
      <AccountPage tone="pink" title="Notifications" art="notifications">
        {q.error ? (
          <ErrorState title="Couldn’t load your notification settings." onRetry={q.reload} />
        ) : (
          <LoadingState />
        )}
      </AccountPage>
    );
  const save = (next: Prefs) => {
    const before = prefs;
    const turn = ++latest.current;
    setEdited(next);
    setStatus("Saving…");
    queue.current = queue.current
      .then(() =>
        api.put("/notifications/preferences", {
          categories: next.categories,
          digest_minutes: next.digest_minutes,
          follow_up_days: next.follow_up_days ?? 7,
        }),
      )
      .then(() => turn === latest.current && setStatus("Saved"))
      .catch((e) => {
        if (turn !== latest.current) return;
        setEdited(before);
        setStatus(extractErrorMessage(e, "Couldn’t save notification settings."));
      });
  };
  const set = (k: string, patch: Partial<CatPref>) => {
    const now: CatPref = prefs.categories[k] ?? { in_app: true, email: "immediate" };
    save({ ...prefs, categories: { ...prefs.categories, [k]: { ...now, ...patch } } });
  };
  const choose = (email: CatPref["email"]) =>
    save({
      ...prefs,
      digest_minutes: email === "digest" ? 1440 : prefs.digest_minutes,
      categories: {
        ...prefs.categories,
        ...Object.fromEntries(KEYS.map((k) => [k, { ...prefs.categories[k], in_app: true, email }])),
      },
    });
  const style = PRESETS.find(
    ([, , , , email]) =>
      KEYS.every((k) => (prefs.categories[k]?.in_app ?? true) && emailOf(prefs.categories[k]) === email) &&
      (email !== "digest" || prefs.digest_minutes === 1440),
  )?.[0];
  const digests = KEYS.some((k) => emailOf(prefs.categories[k]) === "digest");
  return (
    <AccountPage tone="pink" title="Notifications" sub="How much should reach you?" art="notifications">
      <div className="rap-ac-presets" role="group" aria-label="How much should reach you?">
        {PRESETS.map(([id, icon, title, text, email]) => (
          <button key={id} type="button" aria-pressed={style === id} onClick={() => choose(email)}>
            <Ic n={icon} s={30} />
            <b>{title}</b>
            <span>{text}</span>
          </button>
        ))}
      </div>
      <PushToggle state={push} setState={setPush} />
      {GROUPS.map(([title, rows]) => (
        <section key={title} aria-label={title}>
          <h2>{title}</h2>
          <ul className="rap-ac-notify">
            {rows.map(([k, label, icon], i) => (
              <li key={k}>
                <span className="rap-ac-ic" data-tone={i} aria-hidden="true">
                  <Ic n={icon} s={24} />
                </span>
                <b>{label}</b>
                <div>
                  <label>
                    <input
                      type="checkbox"
                      aria-label={`In app for ${label}`}
                      checked={prefs.categories[k]?.in_app ?? true}
                      onChange={(e) => set(k, { in_app: e.target.checked })}
                    />
                    App
                  </label>
                  {pushWorks && (
                    <label>
                      <input
                        type="checkbox"
                        aria-label={`Push for ${label}`}
                        checked={prefs.categories[k]?.push ?? true}
                        onChange={(e) => set(k, { push: e.target.checked })}
                      />
                      Device
                    </label>
                  )}
                  <select
                    aria-label={`Email for ${label}`}
                    value={emailOf(prefs.categories[k])}
                    onChange={(e) => set(k, { email: e.target.value as CatPref["email"] })}
                  >
                    <option value="immediate">Email now</option>
                    <option value="digest">In a summary</option>
                    <option value="off">No email</option>
                  </select>
                </div>
              </li>
            ))}
          </ul>
        </section>
      ))}
      <section aria-label="Timing">
        <h2>Timing</h2>
        <ul className="rap-ac-notify">
          {digests && (
            <li>
              <span className="rap-ac-ic" data-tone={4} aria-hidden="true">
                <Ic n="clock" s={24} />
              </span>
              <b>Summary email</b>
              <div>
                <select
                  aria-label="Digest frequency"
                  value={prefs.digest_minutes}
                  onChange={(e) => save({ ...prefs, digest_minutes: Number(e.target.value) })}
                >
                  {[15, 30, 60, 240, 1440].map((m) => (
                    <option key={m} value={m}>
                      {m < 60
                        ? `Every ${m} minutes`
                        : m === 60
                          ? "Every hour"
                          : m < 1440
                            ? `Every ${m / 60} hours`
                            : "Every day"}
                    </option>
                  ))}
                </select>
              </div>
            </li>
          )}
          <li>
            <span className="rap-ac-ic" data-tone={2} aria-hidden="true">
              <Ic n="history" s={24} />
            </span>
            <b>No reply to my application? Remind me</b>
            <div>
              <select
                aria-label="Follow-up reminders"
                value={prefs.follow_up_days ?? 7}
                onChange={(e) => save({ ...prefs, follow_up_days: Number(e.target.value) })}
              >
                {[3, 5, 7, 14].map((d) => (
                  <option key={d} value={d}>
                    After {d} days
                  </option>
                ))}
                <option value={0}>Never</option>
              </select>
            </div>
          </li>
        </ul>
      </section>
      <p role="status" className="rap-ac-saved" data-show={status ? "" : undefined}>
        {status}
      </p>
    </AccountPage>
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
    <div className="rap-ac-switch rap-ac-push" data-on={state === "on" ? "" : undefined}>
      <span className="rap-ac-ic" data-tone={3} aria-hidden="true">
        <Ic n="bell" s={26} />
      </span>
      <div>
        <b>On this device</b>
        <span role="status">{PUSH_TEXT[state]}</span>
        {err && <span role="alert">{err}</span>}
      </div>
      {(state === "on" || state === "off") && (
        <Btn v={state === "on" ? "gray" : "primary"} onClick={toggle} disabled={busy}>
          {busy ? "Working…" : state === "on" ? "Turn off" : "Turn on"}
        </Btn>
      )}
    </div>
  );
}
