/**
 * Product analytics from the browser (docs/analytics/EVENTS.md).
 *
 * Events go to our own API (POST /analytics/events), which stores them for the staff Growth
 * screen and, when a PostHog key is configured on the server, forwards them to PostHog EU.
 * No third-party script, no cookies, no identifiers in the browser.
 * - Do Not Track or Global Privacy Control: nothing is sent at all.
 * - Only allow-listed properties leave the page (analytics_taxonomy.ts); never names,
 *   messages, profile text or search terms.
 * - Fire-and-forget: analytics never breaks or delays the action it describes.
 */
import { CLIENT_EVENT_PROPERTIES, type EventProperties, type FunnelEvent } from "./analytics_taxonomy";

export type { FunnelEvent, EventProperties } from "./analytics_taxonomy";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";
const TOKEN = /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,63}$/;

/** False when the browser asks not to be tracked (DNT) or sends Global Privacy Control. */
export function analyticsAllowed(): boolean {
  if (typeof navigator === "undefined" || typeof window === "undefined") return false;
  const nav = navigator as Navigator & { globalPrivacyControl?: boolean; msDoNotTrack?: string };
  const win = window as Window & { doNotTrack?: string };
  if (nav.globalPrivacyControl === true) return false;
  return ![nav.doNotTrack, win.doNotTrack, nav.msDoNotTrack].some((v) => v === "1" || v === "yes");
}

/** Keep only the event's allow-listed keys with short-token, number or boolean values. */
export function allowedProperties<E extends FunnelEvent>(
  event: E,
  properties: Record<string, unknown>,
): EventProperties<E> {
  const allowed: readonly string[] = CLIENT_EVENT_PROPERTIES[event] ?? [];
  const out: Record<string, string | number | boolean> = {};
  for (const [key, value] of Object.entries(properties)) {
    if (!allowed.includes(key)) continue;
    if (typeof value === "boolean" || (typeof value === "number" && Number.isFinite(value))) out[key] = value;
    else if (typeof value === "string" && TOKEN.test(value)) out[key] = value;
  }
  return out as EventProperties<E>;
}

/** Signed-in or not, through the app's API client (attaches the session when there is one). */
export function track<E extends FunnelEvent>(event: E, properties: EventProperties<E> = {}): void {
  if (!analyticsAllowed()) return;
  const clean = allowedProperties(event, properties);
  // The API client (Supabase + axios) is loaded on the first event, not with the page.
  void import("./api")
    .then(({ default: api }) => api.post("/analytics/events", { event_name: event, properties: clean }))
    .catch(() => undefined);
}

/** Anonymous beacon for public pages: no API client, no session, no credentials. */
export function trackAnonymous<E extends FunnelEvent>(event: E, properties: EventProperties<E> = {}): void {
  if (!analyticsAllowed() || typeof fetch === "undefined") return;
  try {
    void fetch(`${API_URL}/api/v1/analytics/events`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ event_name: event, properties: allowedProperties(event, properties) }),
      credentials: "omit",
      keepalive: true,
    }).catch(() => undefined);
  } catch {
    /* analytics is optional */
  }
}

/** Once per browser tab session per key (e.g. one feature_used per feature), so volume stays small. */
export function trackOnce<E extends FunnelEvent>(key: string, event: E, properties: EventProperties<E> = {}): void {
  try {
    const seen = `rap-a:${key}`;
    if (sessionStorage.getItem(seen)) return;
    sessionStorage.setItem(seen, "1");
  } catch {
    return; // storage blocked: skip rather than over-count
  }
  track(event, properties);
}

/** Fired by the API client when a free allowance is used up (402 with a known code). */
export const UPGRADE_EVENT = "rap:upgrade";
export type UpgradeReason = "APPLICATION_LIMIT" | "AI_ALLOWANCE_USED" | "HIRE_REQUIRED" | "HIRE_PRO_REQUIRED" | "JOB_LIMIT" | "NO_SEAT";
export type UpgradeDetail = { reason: UpgradeReason; message: string };
