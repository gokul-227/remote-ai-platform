import { internalPublicReadHeaders } from "./internalPublicRead";
/**
 * Programmatic landing pages (role, skill, place, employer and combinations).
 * Every number in their intro text comes from the API's landing-stats
 * aggregate over live jobs; nothing is invented. Pages with fewer than
 * MIN_INDEXABLE_JOBS roles answer noindex and are left out of the sitemap.
 */
import { API_URL } from "./site";
import type { PublicJob } from "./site";
import { PLACES, TOPICS, type Place, type Topic } from "./seo";
import { HOURS_PAIRS, VISA_PATH, pairPath, type HoursPair } from "./workHours";

export const PAGE_SIZE = 27;
export const visaFilter: LandingFilter = { remote: true, visa: true };
export const pairFilter = (p: HoursPair): LandingFilter => ({ remote: true, hours: p.hours, openTo: p.country });
export const MIN_INDEXABLE_JOBS = 5;

export type LandingFilter = {
  query?: string;
  jobType?: string;
  location?: string;
  employer?: string;
  /** Only remote jobs (the visa and working-hours pages). */
  remote?: boolean;
  /** Only jobs whose ad mentions visa sponsorship. */
  visa?: boolean;
  /** Working hours the ad names (lib/workHours.ts) and the country the job is open to. */
  hours?: string;
  openTo?: string;
  /** Language the ad is written in (two letters). */
  language?: string;
};
export type LandingStats = {
  total: number;
  /** `total` is the API's count cap: "at least this many", never an exact figure. */
  total_capped?: boolean;
  /** Only the remote jobs in `total`: the number a "Remote ... jobs" title may claim. */
  remote_total?: number | null;
  remote_total_capped?: boolean;
  new_last_7_days: number;
  new_last_7_days_capped?: boolean;
  top_companies: { name: string; count: number }[];
  salary?: SalaryBand | null;
  /** Published pay per seniority level, same currency/period as `salary` (>= 3 each). */
  salary_by_seniority?: (SalaryBand & { seniority: string })[];
  top_skills?: { name: string; count: number }[];
  /** Matching jobs posted in each of the last four weeks, oldest first. */
  weekly_new?: number[];
  /** Newest posting date in the matching set (ISO timestamp). */
  latest_posted_at?: string | null;
  /** Most frequent non-empty locations and UTC time-zone bands in the sample. */
  top_locations?: { name: string; count: number }[];
  top_timezones?: { name: string; count: number }[];
  /** Jobs with positive pay + currency + period inside the inspected sample. */
  salary_listed_count?: number;
  salary_sample_size?: number;
};
export type SalaryBand = {
  currency: string;
  period: string;
  count: number;
  low: number;
  median: number;
  high: number;
};
export type Employer = { slug: string; name: string; count: number; latest_posted_at?: string | null };

/** `list`: the /jobs search spells "remote only" as is_remote; the landing aggregates as remote. */
export function params(filter: LandingFilter, list = false): URLSearchParams {
  const p = new URLSearchParams();
  if (filter.query) p.set("query", filter.query);
  if (filter.jobType) p.set("job_type", filter.jobType);
  if (filter.location) p.set("location", filter.location);
  if (filter.employer) p.set("employer", filter.employer);
  if (filter.remote) p.set(list ? "is_remote" : "remote", "true");
  if (filter.visa) p.set("visa_sponsorship", "true");
  if (filter.hours) p.set("hours", filter.hours);
  if (filter.openTo) p.set("open_to", filter.openTo);
  if (filter.language) p.set("language", filter.language);
  return p;
}

/** A count as the API reports it: "10,000", or "10,000+" when it reached the count cap. */
export function countLabel(n: number, capped?: boolean): string {
  return `${n.toLocaleString("en-US")}${capped ? "+" : ""}`;
}
export const totalLabel = (s: Pick<LandingStats, "total" | "total_capped">) => countLabel(s.total, s.total_capped);
export const newLabel = (s: Pick<LandingStats, "new_last_7_days" | "new_last_7_days_capped">) =>
  countLabel(s.new_last_7_days, s.new_last_7_days_capped);
/** X-Total-Count-Capped: the list's X-Total-Count is the cap, not the exact number. */
export const cappedHeader = (res: Response) => res.headers.get("x-total-count-capped") === "true";

/** One page of live jobs and the reported count. */
export async function fetchLandingJobs(
  filter: LandingFilter,
  page = 1,
  sort: "remote_first" | "all" = "remote_first",
): Promise<{ jobs: PublicJob[]; total: number; capped?: boolean; unavailable?: true }> {
  const p = params(filter, true);
  p.set("sort", sort);
  p.set("limit", String(PAGE_SIZE));
  p.set("skip", String((page - 1) * PAGE_SIZE));
  try {
    const res = await fetch(`${API_URL}/api/v1/jobs?${p}`, {
      headers: internalPublicReadHeaders(),
      next: { revalidate: 1800 },
      // A slow list must not hold the whole page past a crawler's patience.
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return { jobs: [], total: 0, unavailable: true };
    const jobs: PublicJob[] = await res.json();
    return {
      jobs: jobs.filter((j) => !j.expired_at),
      total: Number(res.headers.get("x-total-count")) || jobs.length,
      capped: cappedHeader(res),
    };
  } catch {
    return { jobs: [], total: 0, unavailable: true };
  }
}

/** Hub navigation needs counts only, not dozens of full salary/skill aggregates. */
export async function fetchLandingCount(filter: LandingFilter): Promise<{ total: number; capped?: boolean } | null> {
  try {
    const res = await fetch(`${API_URL}/api/v1/jobs/landing-count?${params(filter)}`, {
      headers: internalPublicReadHeaders(),
      next: { revalidate: 21600 },
      signal: AbortSignal.timeout(10000),
    });
    return res.ok ? ((await res.json()) as { total: number; capped?: boolean }) : null;
  } catch {
    return null;
  }
}

export async function fetchLandingStats(filter: LandingFilter, signal?: AbortSignal): Promise<LandingStats | null> {
  try {
    const res = await fetch(`${API_URL}/api/v1/jobs/landing-stats?${params(filter)}`, {
      headers: internalPublicReadHeaders(),
      next: { revalidate: 21600 },
      signal: signal ?? AbortSignal.timeout(10000),
    });
    return res.ok ? ((await res.json()) as LandingStats) : null;
  } catch {
    return null;
  }
}

export async function fetchEmployers(
  minJobs = MIN_INDEXABLE_JOBS,
  limit = 2000,
  signal?: AbortSignal,
): Promise<Employer[]> {
  try {
    const res = await fetch(`${API_URL}/api/v1/jobs/employers?min_jobs=${minJobs}&limit=${limit}`, {
      headers: internalPublicReadHeaders(),
      next: { revalidate: 3600 },
      signal: signal ?? AbortSignal.timeout(10000),
    });
    return res.ok ? res.json() : [];
  } catch {
    return [];
  }
}

export async function fetchEmployer(slug: string): Promise<Employer | null> {
  if (!/^[a-z0-9-]{1,80}$/.test(slug)) return null;
  try {
    const res = await fetch(`${API_URL}/api/v1/jobs/employers/${slug}`, {
      headers: internalPublicReadHeaders(),
      next: { revalidate: 1800 },
    });
    return res.ok ? res.json() : null;
  } catch {
    return null;
  }
}

/** ?page=N as a positive integer, or null for anything else (the page 404s). */
export function parsePage(raw: string | string[] | undefined): number | null {
  if (raw === undefined) return 1;
  if (typeof raw !== "string" || !/^[1-9]\d{0,3}$/.test(raw)) return null;
  return Number(raw);
}

export const pageHref = (path: string, page: number) => (page <= 1 ? path : `${path}?page=${page}`);
export const lastPage = (total: number) => Math.max(1, Math.ceil(total / PAGE_SIZE));

export const money = (value: number, currency: string) => {
  try {
    return new Intl.NumberFormat("en-US", { style: "currency", currency, maximumFractionDigits: 0 }).format(value);
  } catch {
    return `${Math.round(value)} ${currency}`;
  }
};

export const perPeriod = (period: string) =>
  ({ year: "a year", month: "a month", week: "a week", day: "a day", hour: "an hour" })[period] ?? period;

/**
 * Live job count for a landing filter: the aggregate when it answers, else the
 * job list's count, else null. null means the count is unconfirmed.
 * Keep that distinct from an empty result in the UI.
 */
export async function landingTotal(
  filter: LandingFilter,
): Promise<{ total: number | null; capped: boolean; stats: LandingStats | null }> {
  const stats = await fetchLandingStats(filter);
  if (stats && stats.remote_total != null && !filter.employer)
    return { total: stats.remote_total, capped: !!stats.remote_total_capped, stats };
  if (stats) return { total: stats.total, capped: !!stats.total_capped, stats };
  const list = await fetchLandingJobs(filter);
  return { total: list.unavailable ? null : list.total || list.jobs.length, capped: !!list.capped, stats: null };
}

/** A factual sentence about new listings over the last four weeks, or null. */
export function trendSentence(weekly?: number[]): string | null {
  if (!weekly || weekly.length < 4 || weekly.every((n) => !n)) return null;
  const f = (n: number) => n.toLocaleString("en-US");
  const [a, b, c, d] = weekly;
  return `New listings per 7-day period over the last four weeks, oldest first: ${f(a)}, ${f(b)}, ${f(c)} and ${f(d)}.`;
}

/** Intro paragraphs built only from real aggregates; empty when there are none. */
export function landingIntro(subject: string, stats: LandingStats | null): string[] {
  if (!stats || !stats.total) return [];
  const latest =
    stats.latest_posted_at && Number.isFinite(new Date(stats.latest_posted_at).getTime())
      ? new Date(stats.latest_posted_at).toLocaleDateString("en-US", {
          month: "short",
          day: "numeric",
          year: "numeric",
          timeZone: "UTC",
        })
      : null;
  const out = [
    `There ${stats.total === 1 ? "is" : "are"} ${totalLabel(stats)} open ${subject} right now` +
      (stats.new_last_7_days ? `, ${newLabel(stats)} of them posted in the last 7 days` : "") +
      (latest ? ` (newest posted ${latest}).` : "."),
  ];
  const top = stats.top_companies.slice(0, 3);
  if (top.length > 1)
    out.push(`Employers with the most openings: ${top.map((c) => `${c.name} (${c.count})`).join(", ")}.`);
  const locs = (stats.top_locations ?? []).slice(0, 3);
  const tzs = (stats.top_timezones ?? []).slice(0, 2);
  if (locs.length || tzs.length) {
    const bits: string[] = [];
    if (locs.length) bits.push(`Common locations: ${locs.map((l) => `${l.name} (${l.count})`).join(", ")}`);
    if (tzs.length) bits.push(`time zones: ${tzs.map((t) => `${t.name} (${t.count})`).join(", ")}`);
    out.push(`${bits.join("; ")}.`);
  }
  const s = stats.salary;
  const hasCoverage = (stats.salary_sample_size ?? 0) > 0 && (stats.salary_listed_count ?? 0) > 0;
  if (hasCoverage) {
    const sample = stats.salary_sample_size!;
    const listed = Math.min(stats.salary_listed_count!, sample);
    const pct = Math.round((listed / sample) * 100);
    const isSample = !!stats.total_capped || sample < stats.total;
    const scope = isSample
      ? `${pct}% of the ${sample.toLocaleString("en-US")} newest listings (${listed.toLocaleString("en-US")})`
      : `${pct}% of open listings (${listed.toLocaleString("en-US")} of ${sample.toLocaleString("en-US")})`;
    if (s && s.count >= MIN_INDEXABLE_JOBS) {
      const per = perPeriod(s.period);
      out.push(
        `${scope} publish pay. Among ${s.count} listings in ${s.currency}: typically ${money(s.low, s.currency)} to ${money(s.high, s.currency)} ${per}, with a median of ${money(s.median, s.currency)}. Many employers don't publish pay, so treat this as a guide.`,
      );
    } else {
      out.push(`${scope} publish pay.`);
    }
  } else if (s && s.count >= MIN_INDEXABLE_JOBS) {
    const per = perPeriod(s.period);
    out.push(
      `${s.count} of these listings publish pay in ${s.currency}: typically ${money(s.low, s.currency)} to ${money(s.high, s.currency)} ${per}, with a median of ${money(s.median, s.currency)}. Many employers don't publish pay, so treat this as a guide.`,
    );
  }
  return out;
}

/** Role × skill pairs (/remote-jobs/<role>/<skill>). */
export const ROLES = [
  "frontend",
  "backend",
  "full-stack",
  "mobile",
  "devops",
  "cloud",
  "security",
  "qa",
  "data-engineer",
  "data-science",
  "machine-learning",
  "technical-writer",
  "account-executive",
  "business-analyst",
  "recruiter",
  "product-designer",
];
export const SKILLS = [
  "python",
  "javascript",
  "typescript",
  "react",
  "node",
  "java",
  "golang",
  "rust",
  "sql",
  "aws",
  "kubernetes",
  "docker",
  "postgresql",
  "figma",
  "salesforce",
];
const bySlug = (slug: string) => TOPICS.find((t) => t.slug === slug);

export function roleSkill(role: string, skill: string): { role: Topic; skill: Topic } | null {
  const r = ROLES.includes(role) ? bySlug(role) : undefined;
  const s = SKILLS.includes(skill) ? bySlug(skill) : undefined;
  return r && s ? { role: r, skill: s } : null;
}

export const topicFilter = (t: Topic): LandingFilter => (t.jobType ? { jobType: t.jobType } : { query: t.query });
export const topicHeading = (t: Topic) => (t.jobType ? `${t.name} remote jobs` : `Remote ${t.name} jobs`);
export const placeFilter = (p: Place): LandingFilter => ({ location: p.match });

/** Every programmatic landing path with the filter that defines it (for the sitemap). */
export function landingCandidates(employers: Employer[]): { path: string; filter: LandingFilter }[] {
  const out: { path: string; filter: LandingFilter }[] = [];
  for (const t of TOPICS) out.push({ path: `/remote-jobs/${t.slug}`, filter: topicFilter(t) });
  for (const p of PLACES) out.push({ path: `/remote-jobs/in/${p.slug}`, filter: placeFilter(p) });
  for (const t of TOPICS)
    for (const p of PLACES)
      out.push({ path: `/remote-jobs/${t.slug}/in/${p.slug}`, filter: { ...topicFilter(t), ...placeFilter(p) } });
  for (const r of ROLES)
    for (const s of SKILLS) {
      const pair = roleSkill(r, s)!;
      out.push({ path: `/remote-jobs/${r}/${s}`, filter: { query: `${pair.role.query} ${pair.skill.query}` } });
    }
  out.push({ path: VISA_PATH, filter: visaFilter });
  for (const p of HOURS_PAIRS) out.push({ path: pairPath(p), filter: pairFilter(p) });
  for (const e of employers) out.push({ path: `/remote-jobs/at/${e.slug}`, filter: { employer: e.name } });
  return out;
}
