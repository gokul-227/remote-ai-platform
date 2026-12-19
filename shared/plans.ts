import catalogue from "../apps/api/app/domains/payments/plans.json";

export type LaunchPlan = (typeof catalogue)[number];
export const plans: readonly LaunchPlan[] = catalogue;
export const contact = "mailto:contact@remoteaiplatform.com";
export const labels = {
  ai_tokens_daily: "AI assistant tokens per day",
  saved_searches: "Saved searches",
  job_alerts: "Job alerts",
  applications_daily: "Applications per day",
  resume_rewrites_monthly: "AI resume rewrites per month",
  profile_boosts_monthly: "Profile boosts per month",
  storage_gb: "Workspace storage (GB)",
  meeting_minutes: "Minutes per meeting",
  meeting_participants: "People per meeting",
  documents: "Documents",
  team_seats: "Team seats",
} satisfies Record<keyof LaunchPlan["limits"], string>;
export const features = Object.keys(labels) as (keyof typeof labels)[];

export function amount(cents: number, yearly: boolean) {
  return ((cents * (yearly ? 10 : 1)) / 100).toFixed(2);
}

export function price(plan: LaunchPlan, yearly: boolean) {
  const cents = plan.monthly_cents;
  if (cents === null) return "Contact us";
  if (!cents) return "€0";
  return "€" + amount(cents, yearly) + (yearly ? "/yr" : "/mo");
}
