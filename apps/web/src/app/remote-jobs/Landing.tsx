import { AlertContext } from "@/components/SignupAlert";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { snapshot } from "@/lib/landingSnapshot";
import { SITE_URL } from "@/lib/site";
import { breadcrumbJsonLd } from "@/lib/brand";
import { socialMetadata } from "@/lib/share";
import {
  buildDescription,
  buildTitle,
  enrichStats,
  filterRelatedGroups,
  monthYear,
  salaryCoverage,
  shortMonthYear,
} from "@/lib/seoContent";
import {
  MIN_INDEXABLE_JOBS,
  PAGE_SIZE,
  countLabel,
  fetchLandingJobs,
  fetchLandingStats,
  landingTotal,
  lastPage,
  newLabel,
  pageHref,
  parsePage,
  type LandingFilter,
} from "@/lib/landing";
import { JsonLd, PublicFrame } from "../PublicChrome";
import { PublicWithRail, ToolsCard } from "../PublicRail";
import { PublicDiscoveryHero } from "../PublicDiscoveryHero";
import { FeaturedJobs, JobList, JoinCta } from "./JobList";
import { LandingInsights } from "./LandingInsights";
import { FaqSection } from "../Faq";
import { landingFaq } from "@/lib/hubs";

export type LandingSpec = {
  path: string;
  heading: string;
  /** "remote Python roles", used in the intro sentence. */
  subject: string;
  filter: LandingFilter;
  trail: [string, string][];
  related?: { title: string; links: { href: string; label: string }[] }[];
  note?: string;
};

type Search = Promise<Record<string, string | string[] | undefined>>;

/** Title, description, self-canonical per page, and noindex for thin or out-of-range pages. */
export async function landingMetadata(spec: LandingSpec | null, searchParams: Search): Promise<Metadata> {
  if (!spec) return { title: "Not found | Remote AI Platform", robots: { index: false } };
  const page = parsePage((await searchParams).page);
  const { total, capped, stats } = await landingTotal(spec.filter);
  const shortMonth = shortMonthYear(stats?.latest_posted_at);
  const longMonth = monthYear(stats?.latest_posted_at);
  const title = buildTitle({ heading: spec.heading, count: total, capped, month: shortMonth, page });
  const top = stats?.top_companies.slice(0, 2).map((c) => c.name) ?? [];
  const cov = salaryCoverage(stats);
  const description = buildDescription([
    total ? `${countLabel(total, capped)} open ${spec.subject} (${longMonth})` : `Open ${spec.subject} (${longMonth})`,
    stats?.new_last_7_days ? `${newLabel(stats)} new this week` : null,
    cov ? `${cov.pct}% list pay` : null,
    top.length ? `Employers include ${top.join(" and ")}` : null,
    "Links directly to the employer or original job board",
  ]);
  const path = pageHref(spec.path, page ?? 1);
  const thin = !page || total === null || total < MIN_INDEXABLE_JOBS || page > lastPage(total);
  return {
    title,
    description,
    alternates: { canonical: path },
    robots: thin ? { index: false, follow: true } : undefined,
    ...socialMetadata({ title, description, path }),
  };
}

export async function LandingPage({ spec, searchParams }: { spec: LandingSpec | null; searchParams: Search }) {
  if (!spec) notFound();
  const params = await searchParams;
  const page = parsePage(params.page);
  const all = params.sort === "all";
  const href = (n: number) => pageHref(spec.path, n) + (all ? (n > 1 ? "&sort=all" : "?sort=all") : "");
  if (!page) notFound();
  const [{ jobs, total, capped, unavailable }, stats, inventory] = await Promise.all([
    all ? fetchLandingJobs(spec.filter, page, "all") : fetchLandingJobs(spec.filter, page),
    fetchLandingStats(spec.filter),
    spec.filter.employer ? null : snapshot(),
  ]);
  if (unavailable)
    return (
      <PublicFrame wide>
        <h1 className="text-3xl font-bold">{spec.heading}</h1>
        <JobList jobs={jobs} retryHref={href(page)} />
        <Link className="font-semibold underline" href="/remote-jobs">
          Browse all remote jobs
        </Link>
        <JsonLd data={breadcrumbJsonLd(SITE_URL || "https://remoteaiplatform.com", spec.trail)} />
      </PublicFrame>
    );
  const last = lastPage(total);
  if (page > last) notFound();
  const viewStats = page === 1 ? enrichStats(stats, jobs) : stats;
  const thin = total < MIN_INDEXABLE_JOBS;
  const parentHub: [string, string] =
    spec.trail.length >= 2 ? spec.trail[spec.trail.length - 2] : ["Remote jobs", "/remote-jobs"];
  const related = filterRelatedGroups(spec.related, inventory);
  const site = SITE_URL || "https://remoteaiplatform.com";
  return (
    <PublicFrame wide>
      <AlertContext name={spec.heading.replace(/^Remote | (remote )?jobs$/gi, "")} {...spec.filter} />
      <PublicDiscoveryHero
        eyebrow="Live remote job listings"
        title={spec.heading}
        breadcrumbs={spec.trail}
        description={`${countLabel(total, capped)} open roles, newest first. ${spec.note ?? "Every listing links to the employer or original job board."}`}
        stats={[
          { label: "Open roles", value: countLabel(total, capped), icon: "briefcase" },
          { label: "Page", value: `${page} of ${last}`, icon: "layers", tone: "green" },
          {
            label: "Updated",
            value: viewStats?.latest_posted_at
              ? new Date(viewStats.latest_posted_at).toLocaleDateString("en", { month: "short", day: "numeric" })
              : "Current",
            icon: "clock",
            tone: "purple",
          },
        ]}
        links={[
          { label: "Browse all roles", href: "/remote-jobs" },
          { label: "Explore companies", href: "/remote-jobs/at" },
        ]}
      />
      <PublicWithRail here="/remote-jobs" extra={<ToolsCard />}>
        <section id="open-roles" aria-labelledby="open-roles-heading" className="mt-6 scroll-mt-6">
          <h2 id="open-roles-heading" className="mb-3 text-xl font-bold">
            Open roles
          </h2>
          <p className="mb-3 text-sm">
            {all ? "All jobs by date" : "Remote first"} ·{" "}
            <Link className="underline" href={all ? spec.path : `${spec.path}?sort=all`}>
              {all ? "Remote first" : "All jobs by date"}
            </Link>
          </p>
          {thin && (
            <p role="status" className="mb-4 rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-700">
              Fewer than {MIN_INDEXABLE_JOBS} {spec.subject} are open right now. Browse more listings in{" "}
              <Link href={parentHub[1]} className="font-semibold text-brand underline">
                {parentHub[0]}
              </Link>{" "}
              or{" "}
              <Link href="/remote-jobs" className="font-semibold text-brand underline">
                all remote jobs
              </Link>
              .
            </p>
          )}
          <FeaturedJobs />
          <JobList jobs={jobs} />
        </section>
        {last > 1 && (
          <nav aria-label="Pagination" className="mt-6 flex flex-wrap items-center justify-between gap-3 text-sm">
            {page > 1 ? (
              <a
                rel="prev"
                href={href(page - 1)}
                className="inline-flex min-h-11 items-center font-semibold text-brand underline"
              >
                ← Newer jobs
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
                Older jobs →
              </a>
            ) : (
              <span />
            )}
          </nav>
        )}
        {page === 1 && <LandingInsights subject={spec.subject} stats={viewStats} />}
        {page === 1 && <FaqSection faqs={landingFaq(spec.subject, viewStats)} />}
        <JoinCta />
        {related.length > 0 && (
          <section aria-labelledby="related-searches" className="mt-8">
            <h2 id="related-searches" className="text-xl font-bold text-navy">
              Related searches
            </h2>
            {related.map((r) => (
              <div key={r.title} className="mt-5">
                <h3 className="mb-3 text-base font-semibold text-slate-800">{r.title}</h3>
                <div className="flex flex-wrap gap-2">
                  {r.links.map((l) => (
                    <Link key={l.href} href={l.href} className="rap-topic-chip rounded-full px-4 py-1.5 text-sm">
                      {l.label}
                    </Link>
                  ))}
                </div>
              </div>
            ))}
          </section>
        )}
      </PublicWithRail>
      <JsonLd
        data={[
          breadcrumbJsonLd(site, spec.trail),
          {
            "@context": "https://schema.org",
            "@type": "ItemList",
            itemListElement: jobs.map((j, i) => ({
              "@type": "ListItem",
              position: (page - 1) * PAGE_SIZE + i + 1,
              url: `${site}/jobs/${j.id}`,
            })),
          },
        ]}
      />
    </PublicFrame>
  );
}
