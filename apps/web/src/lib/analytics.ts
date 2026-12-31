/** First-party funnel events (POST /analytics/events, stored in our own database; no third-party tracker). */
// The API client (Supabase + axios) is loaded on the first event, not with the page:
// public pages that only render tracked links stay light for first-time visitors.

export type FunnelEvent =
  | "cta_clicked"
  | "search_performed"
  | "upgrade_prompt_shown"
  | "upgrade_clicked"
  | "checkout_started";

/** Fire-and-forget: analytics never breaks the action it describes. */
export function track(event: FunnelEvent, properties: Record<string, string | number | boolean> = {}): void {
  void import("./api")
    .then(({ default: api }) => api.post("/analytics/events", { event_name: event, properties }))
    .catch(() => undefined);
}

/** Fired by the API client when a free allowance is used up (402 with a known code). */
export const UPGRADE_EVENT = "rap:upgrade";
export type UpgradeReason = "APPLICATION_LIMIT" | "AI_ALLOWANCE_USED" | "HIRE_REQUIRED" | "HIRE_PRO_REQUIRED" | "JOB_LIMIT" | "NO_SEAT";
export type UpgradeDetail = { reason: UpgradeReason; message: string };
