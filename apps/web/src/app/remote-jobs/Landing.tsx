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
  countLabel,
  fetchLandingJobs,
  fetchLandingStats,
  landingIntro,
  landingTotal,
  lastPage,
  newLabel,
  pageHref,
  parsePage,
  type LandingFilter,
} from "@/lib/landing";
import { Breadcrumbs, JsonLd, PublicFrame } from "../PublicChrome";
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
  // Unknown totals (API slow or down) keep the page indexable: only a known
  // small count makes it thin.
  const thin = !page || (total !== null && (total < MIN_INDEXABLE_JOBS || page > lastPage(total)));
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
  const page = parsePage((await searchParams).page);
  if (!page) notFound();
  const [{ jobs, total, capped }, stats, inventory] = await Promise.all([
    fetchLandingJobs(spec.filter, page),
    fetchLandingStats(spec.filter),
    spec.filter.employer ? null : snapshot(),
  ]);
  const last = lastPage(total);
  if (page > last) notFound();
  const viewStats = page === 1 ? enrichStats(stats, jobs) : stats;
  const intro = page === 1 ? landingIntro(spec.subject, viewStats) : [];
  const thin = total < MIN_INDEXABLE_JOBS;
  const parentHub: [string, string] =
    spec.trail.length >= 2 ? spec.trail[spec.trail.length - 2] : ["Remote jobs", "/remote-jobs"];
  const related = filterRelatedGroups(spec.related, inventory);
  const site = SITE_URL || "https://remoteaiplatform.com";
  return (
    <PublicFrame wide>
      <header className="rap-pub-hero rap-page-hero rap-page-hero-flat">
        <Breadcrumbs trail={spec.trail} />
        <h1 className="mt-3 break-words text-3xl font-bold sm:text-4xl">
          {spec.heading}
          {page > 1 ? ` – page ${page}` : ""}
        </h1>
        {intro.map((p) => (
          <p key={p} className="mt-2 max-w-3xl">
            {p}
          </p>
        ))}
        <p className="mt-2 max-w-3xl">
          {countLabel(total, capped)} open roles, newest first.{" "}
          {spec.note ?? "Every listing links to the employer or original job board."}
        </p>
        <div className="mt-5 flex flex-wrap gap-3 text-sm">
          <Link href="/remote-jobs" className="rap-hero-btn">
            Search and filter all jobs
          </Link>
          <a href="#open-roles" className="rap-hero-btn rap-hero-btn-ghost">
            Jump to open roles
          </a>
        </div>
      </header>
      <section id="open-roles" aria-labelledby="open-roles-heading" className="mt-6 scroll-mt-6">
        <h2 id="open-roles-heading" className="mb-3 text-xl font-bold">
          Open roles
        </h2>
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
              href={pageHref(spec.path, page - 1)}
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
              href={pageHref(spec.path, page + 1)}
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
      <JsonLd
        data={[
          breadcrumbJsonLd(site, spec.trail),
          {
            "@context": "https://schema.org",
            "@type": "ItemList",
            itemListElement: jobs.map((j, i) => ({
              "@type": "ListItem",
              position: (page - 1) * 50 + i + 1,
              url: `${site}/jobs/${j.id}`,
            })),
          },
        ]}
      />
    </PublicFrame>
  );
}
