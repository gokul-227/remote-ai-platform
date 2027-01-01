/**
 * Working-hours pages: remote jobs on one region's hours that are open to people in
 * another country. Same values as apps/api/app/domains/jobs/work_hours.py (a backend
 * test compares them). A job only matches when the ad itself names its hours.
 */
export const HOURS_JSON = {
  "hours": {
    "europe": { "name": "European", "window": [-1, 3] },
    "north-america": { "name": "North American", "window": [-10, -4] }
  },
  "pairs": [
    { "hours": "europe", "country": "IN", "slug": "india", "name": "India" },
    { "hours": "europe", "country": "PK", "slug": "pakistan", "name": "Pakistan" },
    { "hours": "europe", "country": "PH", "slug": "philippines", "name": "the Philippines" },
    { "hours": "europe", "country": "BR", "slug": "brazil", "name": "Brazil" },
    { "hours": "europe", "country": "AR", "slug": "argentina", "name": "Argentina" },
    { "hours": "europe", "country": "MX", "slug": "mexico", "name": "Mexico" },
    { "hours": "north-america", "country": "IN", "slug": "india", "name": "India" },
    { "hours": "north-america", "country": "PH", "slug": "philippines", "name": "the Philippines" },
    { "hours": "north-america", "country": "AR", "slug": "argentina", "name": "Argentina" }
  ]
} as const;

export type HoursSlug = keyof typeof HOURS_JSON.hours;
export type HoursPair = (typeof HOURS_JSON.pairs)[number];
export const HOURS_PAIRS: readonly HoursPair[] = HOURS_JSON.pairs;
export const VISA_PATH = "/remote-jobs/visa-sponsorship";
export const HOURS_HUB = "/remote-jobs/hours";

export const hoursName = (hours: string) => HOURS_JSON.hours[hours as HoursSlug]?.name;
export const pairPath = (p: Pick<HoursPair, "hours" | "slug">) => `${HOURS_HUB}/${p.hours}/${p.slug}`;
export const pairHeading = (p: HoursPair) => `Remote jobs on ${hoursName(p.hours)} hours, open to ${p.name}`;
export const findPair = (hours: string, slug: string) =>
  HOURS_PAIRS.find((p) => p.hours === hours && p.slug === slug);
/** The window in plain words, e.g. "UTC-1 to UTC+3". */
export function windowLabel(hours: string): string {
  const w = HOURS_JSON.hours[hours as HoursSlug]?.window;
  if (!w) return "";
  const utc = (n: number) => (n === 0 ? "UTC" : `UTC${n > 0 ? "+" : ""}${n}`);
  return `${utc(w[0])} to ${utc(w[1])}`;
}
