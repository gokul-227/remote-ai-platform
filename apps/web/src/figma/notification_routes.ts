/**
 * Where a notification opens, its icon and its inline action, by `kind`.
 * Kinds come from the API's `notify_user` calls; unknown kinds open the feed.
 */
export type NotificationTarget = { route: string; icon: string; action: string };

const EXACT: Record<string, NotificationTarget> = {
  message: { route: "messenger", icon: "chat", action: "Open chat" },
  meeting: { route: "meetings", icon: "calendar", action: "Open meeting" },
  channel: { route: "channels", icon: "chat", action: "Open channel" },
  document: { route: "docs", icon: "file", action: "Open document" },
  file_shared: { route: "files", icon: "folder", action: "Open Files" },
  event_update: { route: "events", icon: "calendar", action: "See events" },
  group_request: { route: "groups", icon: "users", action: "Open groups" },
  group_welcome: { route: "groups", icon: "users", action: "Open groups" },
  support: { route: "support", icon: "question", action: "View request" },
  job_alert: { route: "jobs", icon: "briefcase", action: "See jobs" },
  organisation_invite: { route: "invitations", icon: "users", action: "View invitation" },
  task_offer: { route: "taskmarket", icon: "briefcase", action: "View offer" },
  task_offer_update: { route: "taskmarket/offers", icon: "briefcase", action: "View offer" },
  work_submission: { route: "submissions", icon: "file", action: "Check work" },
  work_review: { route: "submissions", icon: "file", action: "See the answer" },
  deliverable: { route: "contracts", icon: "file", action: "Open contract" },
  milestone_update: { route: "contracts", icon: "file", action: "Open contract" },
  escrow_funded: { route: "earnings", icon: "wallet", action: "View payment" },
  verification_review: { route: "profile", icon: "shield", action: "View profile" },
  project: { route: "projects", icon: "board", action: "Open project" },
  project_review: { route: "projects", icon: "board", action: "Open project" },
};

const FEED: NotificationTarget = { route: "feed", icon: "bell", action: "" };

/** Where a notification opens: the exact place when the server named one ("projects/<id>?item=<id>"), else its area. */
export function notificationTarget(
  notice: string | null | undefined | { kind?: string | null; link?: string | null },
): NotificationTarget {
  const n = typeof notice === "object" && notice ? notice : { kind: notice as string | null | undefined };
  const area = areaOf(n.kind);
  const link = n.link && /^[a-z][a-z-]*(\/|\?|$)/.test(n.link) ? n.link : "";
  return link ? { ...area, route: link } : area;
}

function areaOf(kind: string | null | undefined): NotificationTarget {
  const k = kind ?? "";
  if (EXACT[k]) return EXACT[k];
  if (k === "connection_request") return { route: "invitations", icon: "users", action: "Answer" };
  if (k.startsWith("connection") || k === "network") return { route: "network", icon: "users", action: "View" };
  if (k.startsWith("application")) return { route: "applications", icon: "briefcase", action: "View application" };
  if (k.includes("contract")) return { route: "contracts", icon: "file", action: "Open contract" };
  if (k.includes("payment")) return { route: "earnings", icon: "wallet", action: "View payment" };
  return FEED;
}

/** "Today", "This week" or "Earlier", in the viewer's local time. */
export function notificationGroup(createdAt: string | null | undefined, now: Date = new Date()): string {
  const t = createdAt ? new Date(createdAt) : null;
  if (!t || Number.isNaN(t.getTime())) return "Earlier";
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (t >= start) return "Today";
  if (now.getTime() - t.getTime() < 7 * 86400000) return "This week";
  return "Earlier";
}
