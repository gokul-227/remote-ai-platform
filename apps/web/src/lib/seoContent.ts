import { requiresInventory } from "./seo";
/**
 * Pure SEO content builders: title/description length guards with real counts
 * and month/year, salary coverage percentages, posting-date formatting,
 * fallback sample extraction when the API aggregate omits new fields, and
 * related-link filtering against the landing snapshot. Nothing is invented.
 */
import type { PublicJob } from "./site";
import { MIN_INDEXABLE_JOBS, countLabel, type LandingStats } from "./landing";
import { published, type Snapshot } from "./landingSnapshot";

export const TITLE_MAX = 65;
export const DESCRIPTION_MAX = 158;
export const BRAND_SUFFIX = "Remote AI Platform";

/** Long UTC month + year, e.g. "December 2026". */
export function monthYear(input?: string | Date | null, now = new Date()): string {
  const date = input ? new Date(input) : now;
  const safe = Number.isFinite(date.getTime()) ? date : now;
  return safe.toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });
}

/** Short UTC month + year, e.g. "Dec 2026", for compact titles. */
export function shortMonthYear(input?: string | Date | null, now = new Date()): string {
  const date = input ? new Date(input) : now;
  const safe = Number.isFinite(date.getTime()) ? date : now;
  return safe.toLocaleDateString("en-US", { month: "short", year: "numeric", timeZone: "UTC" });
}

/**
 * The month shown in titles and descriptions: always the current UTC month, worked out when the page
 * is rendered or revalidated (F093). Never a data date (the newest job, a snapshot): those can be
 * weeks old and made a December page read "November".
 */
export function titleMonth(now = new Date()): { short: string; long: string } {
  return { short: shortMonthYear(null, now), long: monthYear(null, now) };
}

/** Human-readable UTC date, e.g. "Dec 18, 2026", or null if invalid. */
export function formatPostingDate(iso?: string | null): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return null;
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
}

/** Trim text to at most `max` characters at a word boundary when possible. */
export function fitText(text: string, max: number): string {
  const flat = text.replace(/\s+/g, " ").trim();
  if (flat.length <= max) return flat;
  const slice = flat.slice(0, Math.max(0, max - 1));
  const space = slice.lastIndexOf(" ");
  const cut = space >= Math.floor(max * 0.5) ? slice.slice(0, space) : slice;
  return `${cut.replace(/[\s,;:–—-]+$/, "")}…`;
}

/**
 * Unique, bounded <title> with optional count, month/year and pagination.
 * Keeps count, month/year and page suffix intact even when long headings must
 * be shortened to stay within TITLE_MAX characters.
 */
export function buildTitle(opts: {
  heading: string;
  count?: number | null;
  capped?: boolean;
  month?: string | null;
  page?: number | null;
  brand?: string;
  max?: number;
}): string {
  const max = opts.max ?? TITLE_MAX;
  const brand = opts.brand ?? BRAND_SUFFIX;
  const countPart = opts.count && opts.count > 0 ? ` (${countLabel(opts.count, opts.capped)})` : "";
  const monthPart = opts.month ? ` · ${opts.month}` : "";
  const pageLong = opts.page && opts.page > 1 ? ` – page ${opts.page}` : "";
  const pageShort = opts.page && opts.page > 1 ? ` – p.${opts.page}` : "";
  const tailWithBrand = ` | ${brand}`;

  const candidates = [
    `${opts.heading}${countPart}${monthPart}${pageLong}${tailWithBrand}`,
    `${opts.heading}${countPart}${monthPart}${pageShort}${tailWithBrand}`,
    `${opts.heading}${countPart}${monthPart}${pageShort}`,
    `${opts.heading}${countPart}${monthPart}${pageLong}`,
  ];
  for (const c of candidates) if (c.length <= max) return c;

  // Still over limit: shorten heading at a word boundary, keeping count/month/page.
  const fixedTail = `${countPart}${monthPart}${pageShort}`;
  const budget = Math.max(12, max - fixedTail.length);
  return `${fitText(opts.heading, budget)}${fixedTail}`;
}

/** Join non-empty factual clauses into a meta description within DESCRIPTION_MAX. */
export function buildDescription(parts: (string | null | undefined | false)[], max = DESCRIPTION_MAX): string {
  const clean = parts
    .filter((p): p is string => typeof p === "string" && p.trim().length > 0)
    .map((p) => p.replace(/\s+/g, " ").trim().replace(/\.+$/, ""));
  if (!clean.length) return "";
  let out = "";
  for (const part of clean) {
    const next = out ? `${out}. ${part}` : part;
    if (next.length + 1 <= max) out = next;
    else if (!out) return fitText(`${part}.`, max);
    else break;
  }
  return `${out}.`;
}

/** Real share of inspected listings that publish positive pay + currency + period. */
export function salaryCoverage(
  stats: LandingStats | null,
): { listed: number; sample: number; pct: number; isSample: boolean } | null {
  if (!stats || !stats.salary_sample_size || !stats.salary_listed_count || stats.salary_listed_count <= 0) return null;
  const sample = stats.salary_sample_size;
  const listed = Math.min(stats.salary_listed_count, sample);
  const pct = Math.round((listed / sample) * 100);
  const isSample = !!stats.total_capped || sample < stats.total;
  return { listed, sample, pct, isSample };
}

const fmtUtc = (h: number) => (h === 0 ? "UTC" : h > 0 ? `UTC+${h}` : `UTC−${Math.abs(h)}`);

/**
 * Fallback real-data facts computed directly from the rendered page-1 job rows
 * when the API landing-stats response omits newer optional fields.
 */
export function enrichStats(stats: LandingStats | null, jobs?: PublicJob[]): LandingStats | null {
  if (!stats || !jobs?.length) return stats;
  const hasLocations = (stats.top_locations?.length ?? 0) > 0;
  const hasTimezones = (stats.top_timezones?.length ?? 0) > 0;
  const hasLatest = !!stats.latest_posted_at;
  const hasCoverage = (stats.salary_sample_size ?? 0) > 0;
  if (hasLocations && hasTimezones && hasLatest && hasCoverage) return stats;

  const out: LandingStats = { ...stats };
  if (!hasLatest) {
    const dates = jobs
      .map((j) => (j.posted_at ? new Date(j.posted_at) : null))
      .filter((d): d is Date => !!d && Number.isFinite(d.getTime()))
      .sort((a, b) => b.getTime() - a.getTime());
    if (dates[0]) out.latest_posted_at = dates[0].toISOString();
  }
  if (!hasLocations) {
    const counts = new Map<string, { name: string; count: number }>();
    for (const j of jobs) {
      const label = j.location?.replace(/\s+/g, " ").trim();
      if (!label) continue;
      const key = label.toLowerCase();
      const prev = counts.get(key);
      if (prev) prev.count += 1;
      else counts.set(key, { name: label, count: 1 });
    }
    const top = [...counts.values()]
      .filter((c) => c.count >= 2)
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
      .slice(0, 5);
    if (top.length) out.top_locations = top;
  }
  if (!hasTimezones) {
    const counts = new Map<string, number>();
    for (const j of jobs) {
      if (j.tz_min == null || j.tz_max == null) continue;
      const label = j.tz_min === j.tz_max ? fmtUtc(j.tz_min) : `${fmtUtc(j.tz_min)} to ${fmtUtc(j.tz_max)}`;
      counts.set(label, (counts.get(label) ?? 0) + 1);
    }
    const top = [...counts.entries()]
      .filter(([, count]) => count >= 2)
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .slice(0, 5)
      .map(([name, count]) => ({ name, count }));
    if (top.length) out.top_timezones = top;
  }
  if (!hasCoverage) {
    const listed = jobs.filter(
      (j) =>
        !!j.currency &&
        !!j.salary_period &&
        ((j.salary_min != null && j.salary_min > 0) || (j.salary_max != null && j.salary_max > 0)),
    ).length;
    out.salary_listed_count = listed;
    out.salary_sample_size = jobs.length;
  }
  return out;
}

export type RelatedGroup = { title: string; links: { href: string; label: string }[] };

/**
 * Filter "Related searches" links using the snapshot so crawlers and users
 * only follow sibling role/skill/location/salary pages that actually have
 * enough live jobs to be indexable. Unknown entries (e.g. employers not stored
 * in snapshot.counts, or when snapshot is unavailable) are preserved.
 */
export function filterRelatedGroups(groups: RelatedGroup[] | undefined, inventory: Snapshot | null): RelatedGroup[] {
  if (!groups?.length) return [];
  return groups
    .map((group) => {
      const links = group.links.filter((link) => {
        if (link.href.startsWith("/remote-salaries/")) {
          const role = link.href.slice("/remote-salaries/".length);
          return published(inventory, role).length > 0;
        }
        return isIndexableInSnapshot(link.href, inventory, true);
      });
      if (inventory) {
        links.sort((a, b) => (inventory.counts[b.href] ?? 0) - (inventory.counts[a.href] ?? 0));
      }
      return { ...group, links };
    })
    .filter((group) => group.links.length > 0);
}

/** True when a landing path is eligible to appear in hub listings and sitemaps. */
export function isIndexableInSnapshot(path: string, inventory: Snapshot | null, keepUnknown = false): boolean {
  const count = inventory?.counts[path];
  return count === undefined ? keepUnknown && !requiresInventory(path) : count >= MIN_INDEXABLE_JOBS;
}
