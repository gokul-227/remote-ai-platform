import { internalPublicReadHeaders } from "./internalPublicRead";
import { API_URL, SITE_URL } from "./site";
import { placePayIndexable, published, snapshot } from "./landingSnapshot";
import { PLACES } from "./seo";
import { ROLES } from "./landing";
import { GUIDES } from "./guides";
import { liveThemen, themaPath } from "./homeoffice";
import { MIN_INDEXABLE_JOBS, landingCandidates } from "./landing";
import { HOURS_HUB, HOURS_PAIRS, pairPath } from "./workHours";

export const SITEMAP_PAGE_SIZE = 5000;
const legacyKinds = ["jobs", "people", "companies", "posts"] as const;
export const SITEMAP_KINDS = [...legacyKinds, "groups", "events"] as const;
type Counts = Record<(typeof legacyKinds)[number], number> & Partial<Record<"groups" | "events", number>>;
export type SitemapKind = (typeof SITEMAP_KINDS)[number];
type Entry = { id: string; updated_at?: string; posted_at?: string };
const XML_HEADER = '<?xml version="1.0" encoding="UTF-8"?>';
const XML_NS = 'xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"';
export const escapeXml = (value: string) =>
  value.replace(/[<>&"']/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;", "'": "&apos;" })[c]!);
export const xmlResponse = (body: string) =>
  new Response(body, {
    headers: {
      "Content-Type": "application/xml; charset=utf-8",
      "Cache-Control": "public, max-age=900, s-maxage=3600, stale-while-revalidate=86400",
    },
  });
export const emptySitemap = () => `${XML_HEADER}<urlset ${XML_NS}></urlset>`;

async function read(path: string, signal = AbortSignal.timeout(10000)): Promise<Response> {
  return fetch(`${API_URL}/api/v1${path}`, { headers: internalPublicReadHeaders(), next: { revalidate: 900 }, signal });
}

/** Older API deployments can still enumerate their inventory, without a fixed URL cap. */
export async function sitemapCounts(): Promise<Record<SitemapKind, number>> {
  // One deadline covers the counts request AND any legacy inventory walk.
  const signal = AbortSignal.timeout(10000);
  const response = await read("/public/sitemap-counts", signal);
  if (response.ok) {
    const counts = await response.json();
    for (const kind of SITEMAP_KINDS) {
      if ((kind === "groups" || kind === "events") && !(kind in counts)) continue;
      if (!Number.isSafeInteger(counts[kind]) || counts[kind] < 0) throw new Error("Invalid sitemap count");
    }
    return counts;
  }
  if (response.status !== 404) throw new Error(`Sitemap counts: ${response.status}`);
  const counts = {} as Record<SitemapKind, number>;
  for (const kind of legacyKinds) {
    let count = 0;
    while (true) {
      const entries = await sitemapEntries(kind, count, signal);
      count += entries.length;
      if (entries.length < SITEMAP_PAGE_SIZE) break;
    }
    counts[kind] = count;
  }
  return counts;
}

export async function sitemapEntries(kind: SitemapKind, skip: number, signal?: AbortSignal): Promise<Entry[]> {
  const path =
    kind === "jobs"
      ? `/jobs/sitemap-entries?skip=${skip}&limit=${SITEMAP_PAGE_SIZE}`
      : `/public/sitemap-entries?kind=${kind}&skip=${skip}&limit=${SITEMAP_PAGE_SIZE}`;
  const response = await read(path, signal);
  if (!response.ok) throw new Error(`Sitemap entries: ${response.status}`);
  const entries: Entry[] = await response.json();
  if (!Array.isArray(entries) || entries.length > SITEMAP_PAGE_SIZE) throw new Error("Invalid sitemap page");
  return entries;
}

export function sitemapIndex(counts: Counts, employers = 0): string {
  const urls = [`${SITE_URL}/sitemaps/static/0.xml`];
  if (counts.jobs > 0) urls.push(`${SITE_URL}/sitemaps/landing/0.xml`, `${SITE_URL}/sitemaps/homeoffice/0.xml`);
  // Separate namespace prevents previously cached offset shards mixing with
  // the new immutable ranges. Every UUID belongs to exactly one of 256 shards.
  if (counts.jobs > 0)
    for (let bucket = 0; bucket < 256; bucket++) urls.push(`${SITE_URL}/sitemaps/job-buckets/${bucket}.xml`);
  for (const kind of [...SITEMAP_KINDS, "employers"] as const) {
    if (kind === "jobs") continue;
    const pages = Math.ceil((kind === "employers" ? employers : (counts[kind] ?? 0)) / SITEMAP_PAGE_SIZE);
    if (pages > 50000 - urls.length) throw new Error("Sitemap index capacity exceeded");
    for (let page = 0; page < pages; page++) urls.push(`${SITE_URL}/sitemaps/${kind}/${page}.xml`);
  }
  return `${XML_HEADER}<sitemapindex ${XML_NS}>${urls.map((url) => `<sitemap><loc>${escapeXml(url)}</loc></sitemap>`).join("")}</sitemapindex>`;
}

export function urlSet(entries: { url: string; changed?: string }[]): string {
  return `${XML_HEADER}<urlset ${XML_NS}>${entries
    .map(({ url, changed }) => {
      const date = changed ? new Date(changed) : null;
      const lastmod = date && Number.isFinite(date.getTime()) ? `<lastmod>${date.toISOString()}</lastmod>` : "";
      return `<url><loc>${escapeXml(url)}</loc>${lastmod}</url>`;
    })
    .join("")}</urlset>`;
}

export function staticSitemap(): string {
  return urlSet(
    [
      "/",
      "/remote-jobs",
      "/privacy",
      "/terms",
      "/impressum",
      "/trust",
      "/legal",
      "/cookies",
      "/community-guidelines",
      "/employer-terms",
      "/copyright",
      "/security",
      "/accessibility",
      "/remote-jobs/at",
      "/remote-jobs/in",
      "/remote-work",
      "/work-from-home-jobs",
      "/sitemap",
      "/join",
      "/help", "/about", "/contact", "/pricing",
      "/tools",
      "/tools/resume-checker",
      "/tools/salary-explorer",
      "/tools/job-keywords",
      "/tools/job-scam-check",
      "/guides",
      ...GUIDES.map((g) => `/guides/${g.slug}`),
    ].map((path) => ({
      url: `${SITE_URL}${path}`,
    })),
  );
}

export function resourceSitemap(kind: SitemapKind, entries: Entry[]): string {
  return urlSet(
    entries.map((entry) => ({
      url: `${SITE_URL}/${kind}/${encodeURIComponent(entry.id)}`,
      changed: entry.updated_at ?? entry.posted_at,
    })),
  );
}

export async function employerPage(skip: number, limit = SITEMAP_PAGE_SIZE) {
  const response = await read(`/jobs/employer-sitemap?min_jobs=${MIN_INDEXABLE_JOBS}&skip=${skip}&limit=${limit}`);
  if (!response.ok) throw new Error("Employer sitemap unavailable");
  const data: { total: number; entries: { slug: string; latest_posted_at?: string }[] } = await response.json();
  if (
    !Number.isSafeInteger(data.total) ||
    data.total < 0 ||
    !Array.isArray(data.entries) ||
    data.entries.length > limit
  )
    throw new Error("Invalid employer page");
  return data;
}
export async function employerSitemap(skip: number) {
  return urlSet(
    (await employerPage(skip)).entries.map((e) => ({
      url: `${SITE_URL}/remote-jobs/at/${encodeURIComponent(e.slug)}`,
      changed: e.latest_posted_at,
    })),
  );
}

/** How long the landing sitemap may spend on stats before answering. */
export const LANDING_SITEMAP_BUDGET_MS = 8_000;

/** /remote-jobs/<topic> and /remote-jobs/in/<place>: the hubs every combination hangs off. */
export const isLandingHub = (path: string) => /^\/remote-jobs\/(in\/)?[a-z0-9-]+$/.test(path);

/** Publish only confirmed inventory, including for single-topic hubs. */
export async function landingSitemap(budgetMs = LANDING_SITEMAP_BUDGET_MS): Promise<string> {
  const data = await snapshot(AbortSignal.timeout(Math.max(1, budgetMs)));
  const urls = landingCandidates([])
    .filter(({ path }) => {
      const count = data?.counts[path];
      return count !== undefined && count >= MIN_INDEXABLE_JOBS;
    })
    .map(({ path }) => ({ url: SITE_URL + path }));
  if (HOURS_PAIRS.some((p) => (data?.counts[pairPath(p)] ?? 0) >= MIN_INDEXABLE_JOBS))
    urls.push({ url: SITE_URL + HOURS_HUB });
  const roles = ROLES.filter((role) => published(data, role).length);
  if (roles.length)
    for (const suffix of ["", ...roles.map((role) => "/" + role)])
      urls.push({ url: SITE_URL + "/remote-salaries" + suffix });
  for (const role of ROLES)
    for (const place of PLACES)
      if (placePayIndexable(data, role, place.slug))
        urls.push({ url: `${SITE_URL}/remote-salaries/${role}/in/${place.slug}` });
  return urlSet(urls);
}

/** The German home-office pages that have enough live jobs right now. */
export async function homeofficeSitemap(): Promise<string> {
  const live = await liveThemen();
  // None at all means the job list did not answer: fail, so the last good copy stays.
  if (!live.length) throw new Error("Home-office pages unavailable");
  return urlSet(live.map(({ thema }) => ({ url: SITE_URL + themaPath(thema) })));
}

/** Whole immutable UUID partition; reject overflow instead of silently dropping URLs. */
export async function jobSitemapBucket(bucket: number): Promise<Entry[]> {
  const response = await read(`/jobs/sitemap-bucket?bucket=${bucket}`);
  if (!response.ok) throw new Error(`Sitemap bucket: ${response.status}`);
  const entries: Entry[] = await response.json();
  if (!Array.isArray(entries) || entries.length > 50000) throw new Error("Invalid sitemap bucket");
  return entries;
}
