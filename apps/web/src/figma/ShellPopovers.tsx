/**
 * Top-bar popovers (Facebook-style): recent chats and recent notifications open in a 360 px panel under
 * their round button; "See all" opens the full page. Lists load only while the panel is open.
 */
import { useState } from "react";
import api from "@/lib/api";
import { Av, Ic, cx } from "./rap_kit";
import { displayName, timeAgo, useApi } from "./live";
import { notificationTarget } from "./notification_routes";
import { navTone } from "./tone";

type Go = (route: string) => void;

function PopoverState({ icon, title, text }: { icon: string; title: string; text: string }) {
  return (
    <div className="rap-pop-empty">
      <Ic n={icon} s={40} />
      <b>{title}</b>
      <p>{text}</p>
    </div>
  );
}

function Skeleton({ label }: { label: string }) {
  return (
    <ul className="rap-pop-list" aria-busy="true" aria-label={label}>
      {[0, 1, 2].map((i) => (
        <li key={i} className="rap-pop-row rap-pop-skel">
          <span className="rap-skel rap-skel-avatar" />
          <span className="flex-1 space-y-2">
            <span className="rap-skel block h-3 w-3/4" />
            <span className="rap-skel block h-3 w-1/2" />
          </span>
        </li>
      ))}
    </ul>
  );
}

type Conv = {
  id: string;
  unread_count?: number;
  other_participant?: { id?: string; full_name?: string; avatar_url?: string | null } | null;
  last_message?: { content?: string | null; created_at?: string | null } | string | null;
  last_message_at?: string | null;
  updated_at?: string | null;
};

/** The inbox holds every way to talk: the doors stay at the top of the panel, above the recent chats. */
const INBOX_DOORS: [route: string, label: string, icon: string][] = [
  ["messenger", "Messages", "chat"],
  ["channels", "Channels", "inbox"],
  ["meetings", "Meetings", "calendar"],
  ["calls", "Calls", "video"],
];

export function MessagesPopover({ go }: { go: Go }) {
  const q = useApi<Conv[]>("/conversations");
  const rows = (q.data ?? []).slice(0, 8);
  const open = (c: Conv) => {
    try {
      if (c.other_participant?.id) sessionStorage.setItem("rap-contact-id", c.other_participant.id);
    } catch {
      /* storage is optional */
    }
    go("messenger");
  };
  return (
    <>
      <nav className="rap-pop-doors" aria-label="Inbox">
        {INBOX_DOORS.map(([route, label, icon]) => (
          <button type="button" key={route} data-door={route} onClick={() => go(route)}>
            <span aria-hidden="true">
              <Ic n={icon} s={22} />
            </span>
            {label}
          </button>
        ))}
      </nav>
      <h3 className="rap-pop-label">Recent chats</h3>
      {q.loading && !q.data && <Skeleton label="Loading chats" />}
      {!!q.error && !q.data && (
        <div role="alert" className="rap-pop-empty">
          <Ic n="chat" s={40} />
          <b>Chats could not be loaded</b>
          <button type="button" className="rap-btn-secondary" onClick={q.reload}>
            Try again
          </button>
        </div>
      )}
      {q.data && !rows.length && (
        <PopoverState icon="chat" title="No chats yet" text="Message someone from their profile or your connections." />
      )}
      {!!rows.length && (
        <ul className="rap-pop-list" aria-label="Recent chats">
          {rows.map((c) => {
            const name = displayName(c.other_participant);
            const last = typeof c.last_message === "string" ? c.last_message : c.last_message?.content;
            const when =
              (typeof c.last_message === "object" && c.last_message?.created_at) || c.last_message_at || c.updated_at;
            const unread = (c.unread_count ?? 0) > 0;
            return (
              <li key={c.id}>
                <button type="button" className={cx("rap-pop-row", unread && "unread")} onClick={() => open(c)}>
                  <Av name={name} s={56} src={c.other_participant?.avatar_url ?? undefined} />
                  <span className="min-w-0 flex-1">
                    <span className="rap-pop-title">{name}</span>
                    <span className="rap-pop-sub">
                      {last || "Say hello"}
                      {when ? ` · ${timeAgo(when)}` : ""}
                    </span>
                  </span>
                  {unread && (
                    <span className="rap-pop-dot">
                      <span className="sr-only">Unread</span>
                    </span>
                  )}
                </button>
              </li>
            );
          })}
        </ul>
      )}
      <div className="rap-pop-foot">
        <button type="button" onClick={() => go("messenger")}>
          See all in Messages
        </button>
      </div>
    </>
  );
}

type Notice = { id: string; kind?: string; link?: string | null; title?: string; body?: string; is_read?: boolean; created_at?: string };

export function NotificationsPopover({ go, onRead }: { go: Go; onRead?: () => void }) {
  const [filter, setFilter] = useState<"All" | "Unread">("All");
  const q = useApi<Notice[]>("/notifications", { limit: 10, unread_only: filter === "Unread" });
  const [read, setRead] = useState<Record<string, boolean>>({});
  const [failed, setFailed] = useState(false);
  const rows = (q.data ?? []).map((n) => ({ ...n, read: n.is_read || read[n.id] }));
  const open = async (n: Notice & { read?: boolean }) => {
    const route = notificationTarget(n).route;
    if (!n.read) {
      setFailed(false);
      try {
        await api.patch(`/notifications/${n.id}/read`);
        setRead((r) => ({ ...r, [n.id]: true }));
        onRead?.();
      } catch {
        setFailed(true);
        return;
      }
    }
    go(route);
  };
  return (
    <>
      <div className="rap-pop-pills" role="group" aria-label="Show">
        {(["All", "Unread"] as const).map((x) => (
          <button key={x} type="button" aria-pressed={filter === x} onClick={() => setFilter(x)}>
            {x}
          </button>
        ))}
      </div>
      {failed && (
        <p role="alert" className="rap-pop-error">
          Could not mark it as read. Try again.
        </p>
      )}
      {q.loading && !q.data && <Skeleton label="Loading notifications" />}
      {!!q.error && !q.data && (
        <div role="alert" className="rap-pop-empty">
          <Ic n="bell" s={40} />
          <b>Notifications could not be loaded</b>
          <button type="button" className="rap-btn-secondary" onClick={q.reload}>
            Try again
          </button>
        </div>
      )}
      {q.data && !rows.length && (
        <PopoverState
          icon="bell"
          title={filter === "Unread" ? "You're all caught up" : "No notifications yet"}
          text="Applications, messages and invitations show up here."
        />
      )}
      {!!rows.length && (
        <ul className="rap-pop-list" aria-label="Recent notifications">
          {rows.map((n) => {
            const t = notificationTarget(n);
            return (
              <li key={n.id}>
                <button type="button" className={cx("rap-pop-row", !n.read && "unread")} onClick={() => open(n)}>
                  <span className="rap-pop-icon" data-tone={navTone(t.icon)} aria-hidden="true">
                    <Ic n={t.icon} s={24} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="rap-pop-text">
                      <b>{n.title}</b> {n.body}
                    </span>
                    <span className="rap-pop-time">{timeAgo(n.created_at)}</span>
                  </span>
                  {!n.read && (
                    <span className="rap-pop-dot">
                      <span className="sr-only">Unread</span>
                    </span>
                  )}
                </button>
              </li>
            );
          })}
        </ul>
      )}
      <div className="rap-pop-foot">
        <button type="button" onClick={() => go("notifications")}>
          See all notifications
        </button>
      </div>
    </>
  );
}
