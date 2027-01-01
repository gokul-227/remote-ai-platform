/**
 * Browser half of the event taxonomy (docs/analytics/EVENTS.md). The API keeps the
 * authoritative allow-list (apps/api/app/domains/analytics/schemas.py) and a backend test
 * fails if this copy drifts. Only interaction events are sent from the browser; sign-up,
 * activation, subscriptions, support, referrals and returning sessions are recorded by
 * the server where they happen.
 */
export const CLIENT_EVENT_PROPERTIES = {
  landing_viewed: ["page", "referrer_type"],
  cta_clicked: ["source", "cta"],
  signup_started: ["method", "source"],
  onboarding_started: ["step"],
  search_performed: ["surface", "has_query", "has_location", "filter_count", "result_bucket"],
  feature_used: ["feature"],
  integration_used: ["integration", "action"],
  upgrade_prompt_shown: ["source"],
  upgrade_clicked: ["source", "plan"],
  checkout_started: ["source", "plan"],
} as const;

export type FunnelEvent = keyof typeof CLIENT_EVENT_PROPERTIES;
export type EventProperty<E extends FunnelEvent> = (typeof CLIENT_EVENT_PROPERTIES)[E][number];
export type EventProperties<E extends FunnelEvent> = Partial<Record<EventProperty<E>, string | number | boolean>>;
