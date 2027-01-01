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

/** "A, B and C": plan names in running text. */
export function listNames(names: readonly string[]) {
  return names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

/** Every plan's name, in price-list order (Free first). The one source for copy that names plans. */
export const planNames = plans.map((p) => p.name);
/** Plans with a list price, Free included (the pricing table's columns). */
export const pricedPlanNames = plans.filter((p) => p.monthly_cents !== null).map((p) => p.name);
/** Plans sold by subscription (a monthly price above zero). */
export const paidPlanNames = plans.filter((p) => (p.monthly_cents ?? 0) > 0).map((p) => p.name);
/** Plans agreed by contact (no list price), such as Business. */
export const contactPlanNames = plans.filter((p) => p.monthly_cents === null).map((p) => p.name);

export function amount(cents: number, yearly: boolean) {
  return ((cents * (yearly ? 10 : 1)) / 100).toFixed(2);
}

export function price(plan: LaunchPlan, yearly: boolean) {
  const cents = plan.monthly_cents;
  if (cents === null) return "Contact us";
  if (!cents) return "€0";
  return "€" + amount(cents, yearly) + (yearly ? "/yr" : "/mo");
}

/** The checkout slug of a launch plan (the API builds the same in billing/catalog.py `launch_slug`). */
export function slug(plan: Pick<LaunchPlan, "name">, yearly: boolean) {
  return `launch_${plan.name.toLowerCase()}_${yearly ? "yearly" : "monthly"}`;
}
