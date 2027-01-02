"use client";
// Notifications: what happened, a clear next step, and repeats of the same thing folded into one line.
import { useState } from "react";
import api from "@/lib/api";
import { goRoute, timeAgo, useApi } from "../live";
import { notificationGroup, notificationTarget } from "../notification_routes";
import { Btn, Ic, cx } from "../rap_kit";
import { EmptyState, ErrorState, LoadingState } from "../States";

export type Notice = {
  id: string;
  kind?: string | null;
  title: string;
  body?: string | null;
  /** The app address of the exact thing it is about, when the server knows it. */
  link?: string | null;
  is_read?: boolean;
  created_at?: string | null;
};
const TONES: Record<string, number> = {
  chat: 0,
  briefcase: 1,
  users: 2,
  calendar: 3,
  file: 4,
  wallet: 5,
  board: 1,
  shield: 2,
};

/** Same kind, title and state next to each other on one day: one line that says how many. */
export function foldRepeats<T extends Notice & { read: boolean }>(rows: T[]): T[][] {
  const out: T[][] = [];
  for (const n of rows) {
    const last = out.at(-1);
    // Only repeats about the same place fold: each task or file keeps its own line to open.
    const same = last && last[0].kind === n.kind && last[0].title === n.title && last[0].read === n.read;
    if (same && (last[0].link ?? "") === (n.link ?? "") && n.title)
      last.push(n);
    else out.push([n]);
  }
  return out;
}

const MEETING = /^meetings\/([0-9a-f-]{36})$/i;
const CHAT = /^messenger\/([0-9a-f-]{36})$/i;

/** Answer where it makes sense without leaving the list: reply to a message, accept or decline a meeting. */
export function Answer({ notice, onDone }: { notice: Notice; onDone: () => void }) {
  const chat = notice.kind === "message" ? CHAT.exec(notice.link ?? "")?.[1] : undefined;
  const meeting = notice.title === "Meeting invitation" ? MEETING.exec(notice.link ?? "")?.[1] : undefined;
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [state, setState] = useState<"" | "busy" | "done" | "error">("");
  const [said, setSaid] = useState("");
  if (!chat && !meeting) return null;
  const finish = async (call: () => Promise<unknown>, done: string) => {
    setState("busy");
    try {
      await call();
      await api.patch(`/notifications/${notice.id}/read`).catch(() => undefined);
      setSaid(done);
      setState("done");
      setText("");
      onDone();
    } catch {
      setState("error");
    }
  };
  if (state === "done")
    return (
      <p className="rap-nt-said" role="status">
        <Ic n="check" s={16} /> {said}
      </p>
    );
  if (meeting)
    return (
      <div className="rap-nt-answer" role="group" aria-label={`Answer: ${notice.body ?? notice.title}`}>
        <Btn
          disabled={state === "busy"}
          onClick={() => void finish(() => api.post(`/meetings/${meeting}/respond`, { response: "ACCEPTED" }), "You accepted")}
        >
          Accept
        </Btn>
        <Btn
          v="gray"
          disabled={state === "busy"}
          onClick={() => void finish(() => api.post(`/meetings/${meeting}/respond`, { response: "DECLINED" }), "You declined")}
        >
          Decline
        </Btn>
        {state === "error" && <span role="alert">Couldn’t answer. Open the meeting and try again.</span>}
      </div>
    );
  if (!open)
    return (
      <div className="rap-nt-answer">
        <Btn v="gray" icon="chat" onClick={() => setOpen(true)}>
          Reply
        </Btn>
      </div>
    );
  return (
    <form
      className="rap-nt-reply"
      onSubmit={(e) => {
        e.preventDefault();
        const body = text.trim();
        if (body) void finish(() => api.post(`/conversations/${chat}/messages`, { content: body }), "Reply sent");
      }}
    >
      <input
        aria-label="Your reply"
        placeholder="Write a reply"
        value={text}
        autoFocus
        maxLength={10000}
        onChange={(e) => setText(e.target.value)}
      />
      <Btn type="submit" disabled={state === "busy" || !text.trim()}>
        Send
      </Btn>
      {/* The typed text stays in the box when sending fails. */}
      {state === "error" && <span role="alert">Couldn’t send. Try again.</span>}
    </form>
  );
}

export function Notifications() {
  const [filter, setFilter] = useState<"All" | "Unread">("All");
  const [skip, setSkip] = useState(0);
  const q = useApi<Notice[]>("/notifications", { skip, limit: 50, unread_only: filter === "Unread" });
  const [failedRoute, setFailedRoute] = useState("");
  const [busy, setBusy] = useState(false);
  const [read, setRead] = useState<Record<string, boolean>>({});
  const [readAllError, setReadAllError] = useState(false);
  const [unfolded, setUnfolded] = useState<Record<string, boolean>>({});
  // Answered here: keep showing the result after it turns read.
  const [answered, setAnswered] = useState<Record<string, boolean>>({});
  const rows = (Array.isArray(q.data) ? q.data : []).map((n) => ({ ...n, read: !!(n.is_read || read[n.id]) }));
  const visible = rows.filter((n) => filter === "All" || !n.read);
  const unread = rows.filter((n) => !n.read).length;
  const days: [string, typeof rows][] = [];
  for (const n of visible) {
    const day = notificationGroup(n.created_at);
    const last = days.at(-1);
    if (last?.[0] === day) last[1].push(n);
    else days.push([day, [n]]);
  }
  const open = async (pack: typeof rows) => {
    const route = notificationTarget(pack[0]).route;
    const fresh = pack.filter((n) => !n.read);
    if (fresh.length) {
      setBusy(true);
      setFailedRoute("");
      try {
        await Promise.all(fresh.map((n) => api.patch(`/notifications/${n.id}/read`)));
        setRead((r) => ({ ...r, ...Object.fromEntries(fresh.map((n) => [n.id, true])) }));
      } catch {
        setFailedRoute(route);
        return;
      } finally {
        setBusy(false);
      }
    }
    goRoute(route);
  };
  const readAll = async () => {
    setReadAllError(false);
    setFailedRoute("");
    setBusy(true);
    try {
      await api.patch("/notifications/read-all");
      setRead(Object.fromEntries(rows.map((n) => [n.id, true])));
      if (filter === "Unread") setSkip(0);
      q.reload();
    } catch {
      setReadAllError(true);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="rap-ct rap-gig rap-nt">
      <header className="rap-nt-head">
        <h1>Notifications</h1>
        <button
          type="button"
          aria-label="Manage notification settings"
          title="Manage notification settings"
          onClick={() => goRoute("notifysettings")}
        >
          <Ic n="settings" s={24} />
        </button>
      </header>
      <div className="rap-nt-bar">
        <div className="rap-gig-time" role="group" aria-label="Show">
          {(["All", "Unread"] as const).map((x) => (
            <button
              key={x}
              type="button"
              disabled={busy}
              aria-pressed={filter === x}
              onClick={() => {
                setSkip(0);
                setFilter(x);
                setFailedRoute("");
              }}
            >
              {x}
            </button>
          ))}
        </div>
        {unread > 0 && (
          <Btn v="gray" icon="check" disabled={busy} onClick={() => void readAll()}>
            Mark all as read
          </Btn>
        )}
      </div>
      {failedRoute && (
        <p role="alert" className="rap-gig-error">
          Couldn’t mark this as read. Tap it again or{" "}
          <button type="button" className="underline" onClick={() => goRoute(failedRoute)}>
            open anyway
          </button>
          .
        </p>
      )}
      {readAllError && (
        <p role="alert" className="rap-gig-error">
          Could not mark everything as read. Try again.
        </p>
      )}
      {q.loading && !q.data && <LoadingState text="Loading notifications…" />}
      {!!q.error && !q.data && <ErrorState title="Notifications could not be loaded" onRetry={q.reload} />}
      {days.map(([day, items]) => (
        <section key={day} aria-label={day}>
          <h2>{day}</h2>
          <ul>
            {foldRepeats(items).flatMap((pack) => {
              const n = pack[0];
              const show = unfolded[n.id] ? pack.map((x) => [x]) : [pack];
              return show.map((p) => {
                const x = p[0];
                const t = notificationTarget(x);
                return (
                  <li key={x.id} className={cx(!x.read && "is-new")}>
                    <span className="rap-notif-icon rap-ac-ic" data-tone={TONES[t.icon] ?? 0} aria-hidden="true">
                      <Ic n={t.icon} s={28} />
                    </span>
                    <div>
                      <button type="button" disabled={busy} onClick={() => void open(p)}>
                        {!x.read && <span className="sr-only">Unread:</span>}
                        <b>{x.title}</b>
                        {x.body && <span>{x.body}</span>}
                      </button>
                      <small>{timeAgo(x.created_at)}</small>
                      {/* Answering is for what is still new: a read one only opens. */}
                      {p.length === 1 && (!x.read || answered[x.id]) && (
                        <Answer
                          notice={x}
                          onDone={() => {
                            setAnswered((a) => ({ ...a, [x.id]: true }));
                            setRead((r) => ({ ...r, [x.id]: true }));
                          }}
                        />
                      )}
                    </div>
                    {p.length > 1 ? (
                      <button
                        type="button"
                        className="rap-nt-more"
                        aria-label={`Show ${p.length - 1} more: ${x.title}`}
                        onClick={() => setUnfolded((u) => ({ ...u, [n.id]: true }))}
                      >
                        +{p.length - 1}
                      </button>
                    ) : (
                      t.action && (
                        <em aria-hidden="true">
                          {t.action}
                          <Ic n="right" s={18} />
                        </em>
                      )
                    )}
                  </li>
                );
              });
            })}
          </ul>
        </section>
      ))}
      {(skip > 0 || skip + 50 < (q.total ?? 0)) && (
        <nav aria-label="Notification pages" className="rap-gig-acts">
          {skip > 0 && (
            <Btn v="gray" disabled={busy} onClick={() => setSkip(skip - 50)}>
              Newer notifications
            </Btn>
          )}
          {skip + 50 < (q.total ?? 0) && (
            <Btn v="gray" disabled={busy} onClick={() => setSkip(skip + 50)}>
              Older notifications
            </Btn>
          )}
        </nav>
      )}
      {!q.loading && !q.error && visible.length === 0 && (
        <EmptyState
          icon="bell"
          title={filter === "Unread" ? "No unread notifications" : "You’re all caught up"}
          text="New ones show up here."
          action={<Btn onClick={() => goRoute("feed")}>Go to Home</Btn>}
          secondary={
            <Btn v="gray" onClick={() => goRoute("notifysettings")}>
              Notification settings
            </Btn>
          }
        />
      )}
    </div>
  );
}
