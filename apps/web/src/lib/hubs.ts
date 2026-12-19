/**
 * Broad "remote" hubs (home, /remote-work, /work-from-home-jobs, /remote-jobs/in):
 * which categories and places have enough live jobs to link, and FAQ answers
 * built only from live aggregates and from what the site actually does.
 */
import {
  MIN_INDEXABLE_JOBS,
  fetchLandingCount,
  newLabel,
  totalLabel,
  money,
  perPeriod,
  placeFilter,
  topicFilter,
  type LandingStats,
} from "./landing";
import { PLACES, TOPICS, type Place, type Topic } from "./seo";

export type Counted<T> = { item: T; total: number; capped?: boolean };

/** Items whose live count is known to be >= MIN_INDEXABLE_JOBS, biggest first.
 * When every lookup failed (API down) the first `fallback` items are returned
 * uncounted (total 0) so navigation never disappears. */
export function nonThin<T>(
  items: T[],
  stats: ({ total: number; capped?: boolean } | null)[],
  fallback = 12,
): Counted<T>[] {
  if (stats.every((s) => s === null)) return items.slice(0, fallback).map((item) => ({ item, total: 0 }));
  return items
    .map((item, i) => ({ item, total: stats[i]?.total ?? 0, capped: !!stats[i]?.capped }))
    .filter((c) => c.total >= MIN_INDEXABLE_JOBS)
    .sort((a, b) => b.total - a.total);
}

// Bound server-render fan-out so a cold hub cannot monopolize the API pool.
async function hubCounts(filters: Parameters<typeof fetchLandingCount>[0][]) {
  const results: ({ total: number; capped?: boolean } | null)[] = Array(filters.length).fill(null);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(4, filters.length) }, async () => {
      while (next < filters.length) {
        const index = next++;
        results[index] = await fetchLandingCount(filters[index]);
      }
    }),
  );
  return results;
}

/** Places (countries, regions, worldwide) with enough live remote jobs to be a hub. */
export async function livePlaces(): Promise<Counted<Place>[]> {
  return nonThin(PLACES, await hubCounts(PLACES.map(placeFilter)));
}

/** Categories with enough live remote jobs to be a hub. */
export async function liveTopics(): Promise<Counted<Topic>[]> {
  return nonThin(TOPICS, await hubCounts(TOPICS.map(topicFilter)));
}

export type Faq = { q: string; a: string };
const fmt = (n: number) => n.toLocaleString("en-US");

/**
 * Questions answered from the live aggregates for one page. A question is left
 * out when there is no data to answer it; nothing is estimated.
 */
export function landingFaq(subject: string, stats: LandingStats | null): Faq[] {
  if (!stats || stats.total < MIN_INDEXABLE_JOBS) return [];
  const latest =
    stats.latest_posted_at && Number.isFinite(new Date(stats.latest_posted_at).getTime())
      ? new Date(stats.latest_posted_at).toLocaleDateString("en-US", {
          month: "short",
          day: "numeric",
          year: "numeric",
          timeZone: "UTC",
        })
      : null;
  const out: Faq[] = [
    {
      q: `How many ${subject} are open right now?`,
      a:
        `${totalLabel(stats)} open listings at the last update` +
        (stats.new_last_7_days ? `, ${newLabel(stats)} of them posted in the last 7 days` : "") +
        (latest ? ` (newest posted ${latest}).` : ".") +
        " Listings are refreshed from employers and job boards every few hours.",
    },
  ];
  const top = stats.top_companies.slice(0, 5);
  if (top.length >= 2)
    out.push({
      q: `Which companies are hiring for ${subject}?`,
      a: `The employers with the most open listings are ${top.map((c) => `${c.name} (${c.count})`).join(", ")}.`,
    });
  const locs = (stats.top_locations ?? []).slice(0, 5);
  const tzs = (stats.top_timezones ?? []).slice(0, 4);
  if (locs.length >= 2 || tzs.length >= 1) {
    const parts: string[] = [];
    if (locs.length >= 2)
      parts.push(`The most common listed locations are ${locs.map((l) => `${l.name} (${l.count})`).join(", ")}.`);
    if (tzs.length >= 1)
      parts.push(`Stated time-zone bands include ${tzs.map((t) => `${t.name} (${t.count})`).join(", ")}.`);
    out.push({
      q: `Where are ${subject} located?`,
      a: parts.join(" "),
    });
  }
  const s = stats.salary;
  const hasCoverage = (stats.salary_sample_size ?? 0) > 0 && (stats.salary_listed_count ?? 0) > 0;
  if (s && s.count >= MIN_INDEXABLE_JOBS) {
    const pctText = hasCoverage
      ? (() => {
          const sample = stats.salary_sample_size!;
          const listed = Math.min(stats.salary_listed_count!, sample);
          const pct = Math.round((listed / sample) * 100);
          return !!stats.total_capped || sample < stats.total
            ? `${pct}% of the ${fmt(sample)} newest listings list pay. `
            : `${pct}% of open listings list pay. `;
        })()
      : "";
    out.push({
      q: `How much do ${subject} pay?`,
      a:
        `${pctText}${fmt(s.count)} listings publish pay in ${s.currency}. The middle 80% of them pay ` +
        `${money(s.low, s.currency)} to ${money(s.high, s.currency)} ${perPeriod(s.period)}, ` +
        `with a median of ${money(s.median, s.currency)}. Many employers don't publish pay.`,
    });
  }
  const skills = (stats.top_skills ?? []).slice(0, 6);
  if (skills.length >= 3)
    out.push({
      q: `Which skills are most often asked for?`,
      a: `Among the newest listings: ${skills.map((k) => `${k.name} (${k.count})`).join(", ")}.`,
    });
  out.push(APPLY_FAQ);
  return out;
}

/** How applying works on this site (true for every listing). */
export const APPLY_FAQ: Faq = {
  q: "How do I apply?",
  a: "Create a free account to apply. Jobs posted here use the platform application form; imported jobs take signed-in members to the original employer or job board.",
};

/** Where remote jobs can be done from: an honest, general answer. */
export const LOCATION_FAQ: Faq = {
  q: "Can I do these jobs from any country?",
  a:
    "Not always. Many remote listings are limited to a country, region or time-zone band, usually because the " +
    "employer can only hire where it can employ people legally. Each listing shows its location; work-from-anywhere " +
    "roles are collected on the worldwide page.",
};

/** schema.org FAQPage for the questions shown on the page (the text must match). */
export function faqJsonLd(faqs: Faq[]): Record<string, unknown> | null {
  if (!faqs.length) return null;
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: faqs.map((f) => ({
      "@type": "Question",
      name: f.q,
      acceptedAnswer: { "@type": "Answer", text: f.a },
    })),
  };
}
