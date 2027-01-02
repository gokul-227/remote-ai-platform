import { PublicWithRail } from "../PublicRail";
import type { Metadata } from "next";
import Link from "@/components/QuietLink";
import { permanentRedirect } from "next/navigation";
import { SITE_URL } from "@/lib/site";
import {
  MIN_INDEXABLE_JOBS,
  PAGE_SIZE,
  ROLES,
  SKILLS,
  countLabel,
  fetchEmployers,
  fetchLandingJobs,
  fetchLandingStats,
  lastPage,
  pageHref,
  parsePage,
  topicHeading,
} from "@/lib/landing";
import { snapshot, published } from "@/lib/landingSnapshot";
import { HOURS_HUB, HOURS_PAIRS, VISA_PATH, pairHeading, pairPath } from "@/lib/workHours";
import { PLACES, TOPICS, topicBySlug, topicForSearch } from "@/lib/seo";
import { buildDescription, buildTitle, isIndexableInSnapshot, titleMonth } from "@/lib/seoContent";
import { socialMetadata } from "@/lib/share";
import { breadcrumbJsonLd } from "@/lib/brand";
import { Breadcrumbs, JsonLd, PublicFrame } from "../PublicChrome";
import { FeaturedJobs, JobList, JoinCta } from "./JobList";
import { PublicFilterForm, fetchFilteredJobs, filterHref } from "./PublicFilters";
import { activeCount, parseFilters } from "@/lib/jobFilters";
import { PublicDiscoveryHero } from "../PublicDiscoveryHero";

// Dynamic because it reads searchParams. Not force-dynamic: that would turn off
// the fetch cache (every request would hit the API for every aggregate).
type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };
const searchTerm = (raw: string | string[] | undefined) => (typeof raw === "string" ? raw.trim().slice(0, 100) : "");

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const sp = await searchParams;
  const q = searchTerm(sp.q ?? sp.query);
  const page = parsePage(sp.page);
  const stats = q ? null : await fetchLandingStats({});
  const { short: shortMonth, long: longMonth } = titleMonth();
  const path = q ? "/remote-jobs" : pageHref("/remote-jobs", page ?? 1);
  const title = q
    ? buildTitle({ heading: `Remote jobs matching “${q}”`, month: shortMonth })
    : buildTitle({
        heading: "Remote jobs and freelance work",
        count: stats?.total,
        capped: stats?.total_capped,
        month: shortMonth,
        page,
      });
  const description = buildDescription([
    stats?.total
      ? `${countLabel(stats.total, stats.total_capped)} open remote jobs and freelance roles (${longMonth})`
      : `Explore remote jobs and freelance work (${longMonth})`,
    "Browse by role, skill, location and company",
  ]);
  return {
    title,
    description,
    alternates: { canonical: path },
    // Search results are for people; the category pages are what should rank.
    // Filtered result pages likewise (endless URL combinations).
    robots: q || !page || activeCount(parseFilters(sp)) > 0 ? { index: false, follow: true } : undefined,
    ...socialMetadata({ title, description, path }),
  };
}

export default async function RemoteJobsIndex({ searchParams }: Props) {
  const sp = await searchParams;
  const q = searchTerm(sp.q ?? sp.query);
  const page = parsePage(sp.page) ?? 1;
  // Structured filters (workplace, seniority, ...) beyond the keyword search.
  const filters = { ...parseFilters(sp), ...(q ? { query: q } : {}) };
  // A plain search that is exactly a category ("python", "React") goes to that
  // category's landing page: one URL per topic instead of a noindex duplicate.
  const topic = q && Object.keys(sp).every((k) => k === "q") ? topicForSearch(q) : null;
  if (topic) permanentRedirect(`/remote-jobs/${topic.slug}`);
  const filtered = activeCount({ ...filters, query: undefined }) > 0 || !!filters.sort;
  const [listResult, inventory, employers] = await Promise.all([
    filtered
      ? fetchFilteredJobs(filters, PAGE_SIZE, (page - 1) * PAGE_SIZE)
      : fetchLandingJobs(q ? { query: q } : {}, page),
    snapshot(),
    fetchEmployers(MIN_INDEXABLE_JOBS, 500),
  ]);
  const result = filtered ? listResult : null;
  const { jobs: latest, total, capped } = listResult;
  const last = lastPage(total);
  const href = (n: number) => filterHref(filters, n);
  const site = SITE_URL || "https://remoteaiplatform.com";
  const trail: [string, string][] = [
    ["Remote AI Platform", "/"],
    ["Remote jobs", "/remote-jobs"],
  ];

  // Link every indexable landing page grouped so nothing is orphaned.
  const skillSet = new Set(SKILLS);
  const withCount = (path: string) => {
    const n = inventory?.counts[path];
    return n && n >= MIN_INDEXABLE_JOBS ? ` (${countLabel(n)})` : "";
  };
  const byCount = (a: string, b: string) => (inventory?.counts[b] ?? 0) - (inventory?.counts[a] ?? 0);
  const roleTopics = TOPICS.filter(
    (t) => !t.jobType && !skillSet.has(t.slug) && isIndexableInSnapshot(`/remote-jobs/${t.slug}`, inventory, true),
  ).sort((a, b) => byCount(`/remote-jobs/${a.slug}`, `/remote-jobs/${b.slug}`));
  const skillTopics = TOPICS.filter(
    (t) => skillSet.has(t.slug) && isIndexableInSnapshot(`/remote-jobs/${t.slug}`, inventory, true),
  ).sort((a, b) => byCount(`/remote-jobs/${a.slug}`, `/remote-jobs/${b.slug}`));
  const wayTopics = TOPICS.filter(
    (t) => !!t.jobType && isIndexableInSnapshot(`/remote-jobs/${t.slug}`, inventory, true),
  ).sort((a, b) => byCount(`/remote-jobs/${a.slug}`, `/remote-jobs/${b.slug}`));
  const indexablePlaces = PLACES.filter((p) =>
    isIndexableInSnapshot(`/remote-jobs/in/${p.slug}`, inventory, true),
  ).sort((a, b) => byCount(`/remote-jobs/in/${a.slug}`, `/remote-jobs/in/${b.slug}`));
  const roleSkillLinks = ROLES.flatMap((r) =>
    SKILLS.map((s) => ({
      href: `/remote-jobs/${r}/${s}`,
      label: `${topicBySlug(r)!.name} ${topicBySlug(s)!.name}`,
      count: inventory?.counts[`/remote-jobs/${r}/${s}`] ?? 0,
    })),
  )
    .filter((l) => isIndexableInSnapshot(l.href, inventory, false))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
  const topicPlaceLinks = TOPICS.flatMap((t) =>
    PLACES.map((p) => ({
      href: `/remote-jobs/${t.slug}/in/${p.slug}`,
      label: `${t.name} in ${p.name}`,
      count: inventory?.counts[`/remote-jobs/${t.slug}/in/${p.slug}`] ?? 0,
    })),
  )
    .filter((l) => isIndexableInSnapshot(l.href, inventory, false))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
  const needLinks = [
    { href: VISA_PATH, label: "Remote jobs that mention visa sponsorship" },
    ...HOURS_PAIRS.map((p) => ({ href: pairPath(p), label: pairHeading(p) })),
  ]
    .map((l) => ({ ...l, count: inventory?.counts[l.href] ?? 0 }))
    .filter((l) => isIndexableInSnapshot(l.href, inventory, false));
  const salaryRoles = ROLES.filter((role) => published(inventory, role).length > 0);
  const indexableEmployers = employers.filter((e) => e.count >= MIN_INDEXABLE_JOBS);

  return (
    <PublicFrame wide>
      <PublicDiscoveryHero
        eyebrow="Real roles, refreshed regularly"
        title="Remote jobs and freelance work"
        description="Open roles from leading employers and job boards, refreshed every few hours. Pick a category, or create a free profile to get jobs matched to your skills."
        breadcrumbs={trail}
        stats={
          listResult.unavailable
            ? []
            : [
                { label: "Remote roles", value: countLabel(total, capped), icon: "briefcase" },
                { label: "Categories", value: roleTopics.length, icon: "layers", tone: "green" },
                { label: "Hiring companies", value: indexableEmployers.length, icon: "building", tone: "purple" },
              ]
        }
        links={[
          { label: "Browse companies", href: "/remote-jobs/at" },
          { label: "Explore locations", href: "/remote-jobs/in" },
        ]}
      />
      <div className="rap-page-hero-lift">
        <PublicFilterForm value={filters} />
      </div>
      <PublicWithRail here="/remote-jobs">
        <h2 className="mb-3 text-xl font-bold">
          {listResult.unavailable
            ? "Job listings"
            : result
              ? `${countLabel(total, capped)} matching job${total === 1 ? "" : "s"}`
              : q
                ? `${countLabel(total, capped)} remote jobs matching “${q}”`
                : "Latest remote jobs"}
        </h2>
        <FeaturedJobs />
        <JobList jobs={latest} retryHref={listResult.unavailable ? href(page) : undefined} />
        {last > 1 && (
          <nav aria-label="Pagination" className="mt-6 flex items-center justify-between text-sm">
            {page > 1 ? (
              <a
                rel="prev"
                href={href(page - 1)}
                className="inline-flex min-h-11 items-center font-semibold text-brand underline"
              >
                ← Previous page
              </a>
            ) : (
              <span />
            )}
            <span className="text-slate-600">
              Page {page} of {last}
            </span>
            {page < last ? (
              <a
                rel="next"
                href={href(page + 1)}
                className="inline-flex min-h-11 items-center font-semibold text-brand underline"
              >
                Next page →
              </a>
            ) : (
              <span />
            )}
          </nav>
        )}
      </PublicWithRail>
      <section className="mt-8" aria-labelledby="hub-roles">
        <h2 id="hub-roles" className="mb-3 text-lg font-bold text-navy">
          Browse by role
        </h2>
        <div className="flex flex-wrap gap-2">
          {roleTopics.slice(0, 12).map((t) => (
            <Link
              key={t.slug}
              href={`/remote-jobs/${t.slug}`}
              className="rap-topic-chip rounded-full px-4 py-1.5 text-sm font-medium"
            >
              {topicHeading(t)}
              {withCount(`/remote-jobs/${t.slug}`)}
            </Link>
          ))}
        </div>
      </section>
      <section className="mt-8" aria-labelledby="hub-skills">
        <h2 id="hub-skills" className="mb-3 text-lg font-bold text-navy">
          Browse by skill
        </h2>
        <div className="flex flex-wrap gap-2">
          {skillTopics.slice(0, 12).map((t) => (
            <Link
              key={t.slug}
              href={`/remote-jobs/${t.slug}`}
              className="rap-topic-chip rounded-full px-4 py-1.5 text-sm font-medium"
            >
              {topicHeading(t)}
              {withCount(`/remote-jobs/${t.slug}`)}
            </Link>
          ))}
        </div>
      </section>
      {wayTopics.length > 0 && (
        <section className="mt-8" aria-labelledby="hub-ways">
          <h2 id="hub-ways" className="mb-3 text-lg font-bold text-navy">
            Ways of working
          </h2>
          <div className="flex flex-wrap gap-2">
            {wayTopics.slice(0, 12).map((t) => (
              <Link
                key={t.slug}
                href={`/remote-jobs/${t.slug}`}
                className="rap-topic-chip rounded-full px-4 py-1.5 text-sm font-medium"
              >
                {topicHeading(t)}
                {withCount(`/remote-jobs/${t.slug}`)}
              </Link>
            ))}
          </div>
        </section>
      )}
      <section className="mt-8" aria-labelledby="hub-locations">
        <h2 id="hub-locations" className="mb-3 text-lg font-bold text-navy">
          Browse by location
        </h2>
        <div className="flex flex-wrap gap-2">
          {indexablePlaces.slice(0, 12).map((p) => (
            <Link
              key={p.slug}
              href={`/remote-jobs/in/${p.slug}`}
              className="rap-topic-chip rounded-full px-4 py-1.5 text-sm font-medium"
            >
              Remote jobs in {p.name}
              {withCount(`/remote-jobs/in/${p.slug}`)}
            </Link>
          ))}
        </div>
        <p className="mt-3 text-sm">
          <Link href="/remote-jobs/in" className="font-semibold text-brand underline">
            All countries and regions
          </Link>
        </p>
      </section>
      {indexableEmployers.length > 0 && (
        <section className="mt-8" aria-labelledby="hub-companies">
          <h2 id="hub-companies" className="mb-3 text-lg font-bold text-navy">
            Companies hiring remotely
          </h2>
          <ul className="grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2 lg:grid-cols-3">
            {indexableEmployers.slice(0, 12).map((e) => (
              <li key={e.slug}>
                <Link href={`/remote-jobs/at/${e.slug}`} className="text-brand hover:underline">
                  {e.name}
                </Link>{" "}
                <span className="text-slate-600">({countLabel(e.count)})</span>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-sm">
            <Link href="/remote-jobs/at" className="font-semibold text-brand underline">
              All companies hiring remotely
            </Link>
          </p>
        </section>
      )}
      {needLinks.length > 0 && (
        <section className="mt-8" aria-labelledby="hub-needs">
          <h2 id="hub-needs" className="mb-3 text-lg font-bold text-navy">
            Visa and working hours
          </h2>
          <ul className="grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
            {needLinks.map((l) => (
              <li key={l.href}>
                <Link href={l.href} className="text-brand hover:underline">
                  {l.label}
                </Link>{" "}
                <span className="text-slate-600">({countLabel(l.count)})</span>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-sm">
            <Link href={HOURS_HUB} className="font-semibold text-brand underline">
              All working-hours pages
            </Link>
          </p>
        </section>
      )}
      {roleSkillLinks.length > 0 && (
        <section className="mt-8" aria-labelledby="hub-role-skills">
          <h2 id="hub-role-skills" className="mb-3 text-lg font-bold text-navy">
            Roles by skill
          </h2>
          <ul className="grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2 lg:grid-cols-3">
            {roleSkillLinks.slice(0, 12).map((l) => (
              <li key={l.href}>
                <Link href={l.href} className="text-brand hover:underline">
                  {l.label}
                </Link>{" "}
                <span className="text-slate-600">({countLabel(l.count)})</span>
              </li>
            ))}
          </ul>
        </section>
      )}
      {topicPlaceLinks.length > 0 && (
        <section className="mt-8" aria-labelledby="hub-role-locations">
          <h2 id="hub-role-locations" className="mb-3 text-lg font-bold text-navy">
            Roles by location
          </h2>
          <ul className="grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2 lg:grid-cols-3">
            {topicPlaceLinks.slice(0, 12).map((l) => (
              <li key={l.href}>
                <Link href={l.href} className="text-brand hover:underline">
                  {l.label}
                </Link>{" "}
                <span className="text-slate-600">({countLabel(l.count)})</span>
              </li>
            ))}
          </ul>
        </section>
      )}
      <section className="mt-8" aria-labelledby="hub-salaries">
        <h2 id="hub-salaries" className="mb-3 text-lg font-bold text-navy">
          Remote salaries
        </h2>
        {salaryRoles.length > 0 && (
          <div className="mb-3 flex flex-wrap gap-2">
            {salaryRoles.slice(0, 12).map((role) => (
              <Link
                key={role}
                href={`/remote-salaries/${role}`}
                className="rap-topic-chip rounded-full px-4 py-1.5 text-sm font-medium"
              >
                {topicBySlug(role)!.name} salaries
              </Link>
            ))}
          </div>
        )}
        <Link href="/remote-salaries" className="inline-flex min-h-11 items-center font-semibold text-brand underline">
          Compare remote salaries by role
        </Link>
      </section>
      <Link className="text-link underline" href="/sitemap">Browse all job categories and locations</Link>
      <JoinCta />
      {!result && !q && last > 1 && (
        <nav aria-label="All pages of remote jobs" className="mt-6 text-sm">
          <h2 className="mb-2 font-semibold text-navy">Page {page} of {last}</h2>
          <ol className="flex flex-wrap gap-1">
            {Array.from(new Set([1, page - 2, page - 1, page, page + 1, page + 2, last])).filter(n => n >= 1 && n <= last).map((n) => (
              <li key={n}>
                {n === page ? (
                  <span
                    aria-current="page"
                    className="inline-flex min-h-9 min-w-9 items-center justify-center rounded-md bg-brand px-2 font-bold text-white"
                  >
                    {n}
                  </span>
                ) : (
                  <a
                    href={href(n)}
                    className="inline-flex min-h-9 min-w-9 items-center justify-center rounded-md px-2 text-brand underline hover:bg-slate-100"
                  >
                    {n}
                  </a>
                )}
              </li>
            ))}
          </ol>
        </nav>
      )}
      <JsonLd data={breadcrumbJsonLd(site, trail)} />
    </PublicFrame>
  );
}
