import { connection } from "next/server";
import Link from "@/components/QuietLink";
import type { Metadata } from "next";
import { SITE_URL } from "@/lib/site";
import { breadcrumbJsonLd } from "@/lib/brand";
import { socialMetadata } from "@/lib/share";
import { buildDescription, buildTitle, enrichStats, salaryCoverage, titleMonth } from "@/lib/seoContent";
import {
  countLabel,
  fetchLandingJobs,
  fetchLandingStats,
  landingIntro,
  newLabel,
  topicHeading,
  totalLabel,
} from "@/lib/landing";
import { APPLY_FAQ, LOCATION_FAQ, landingFaq, livePlaces, liveTopics, type Faq } from "@/lib/hubs";
import { JsonLd, PublicFrame } from "./PublicChrome";
import { JobList, JoinCta } from "./remote-jobs/JobList";
import { FaqSection } from "./Faq";
import { PublicDiscoveryHero } from "./PublicDiscoveryHero";
import { GuideCards } from "./guides/GuideCards";
import { HubTiles, type HubTile } from "./HubTiles";

/** The broad hubs: same live inventory (every remote listing), different angle. */
export type HubKind = "remote-work" | "work-from-home" | "countries";
const HUBS: Record<HubKind, { path: string; heading: string; subject: string; lead: string; crumb: string }> = {
  "remote-work": {
    path: "/remote-work",
    heading: "Remote work",
    crumb: "Remote work",
    subject: "remote jobs",
    lead: "Remote roles from employers and job boards, organised by the kind of work and where you can do it from.",
  },
  "work-from-home": {
    path: "/work-from-home-jobs",
    heading: "Work from home jobs",
    crumb: "Work from home jobs",
    subject: "work-from-home jobs",
    lead: "Jobs you can do from home: every listing here is marked remote by its employer or job board.",
  },
  countries: {
    path: "/remote-jobs/in",
    heading: "Remote jobs by country",
    crumb: "By country",
    subject: "remote jobs",
    lead: "Remote roles grouped by the country or region their listing names, usually a residency or time-zone rule.",
  },
};

export async function hubMetadata(kind: HubKind): Promise<Metadata> {
  const hub = HUBS[kind];
  const stats = await fetchLandingStats({});
  const { short: shortMonth, long: longMonth } = titleMonth();
  const title = buildTitle({
    heading: hub.heading,
    count: stats?.total,
    capped: stats?.total_capped,
    month: shortMonth,
  });
  const cov = salaryCoverage(stats);
  const description = buildDescription([
    hub.lead,
    stats?.total ? `${totalLabel(stats)} open now (${longMonth})` : `Updated every few hours (${longMonth})`,
    stats?.new_last_7_days ? `${newLabel(stats)} new this week` : null,
    cov ? `${cov.pct}% list pay` : null,
  ]);
  return {
    title,
    description,
    alternates: { canonical: hub.path },
    ...socialMetadata({ title, description, path: hub.path }),
  };
}

export async function RemoteHub({ kind }: { kind: HubKind }) {
  await connection();
  const hub = HUBS[kind];
  const site = SITE_URL || "https://remoteaiplatform.com";
  const [stats, latest, places, topics] = await Promise.all([
    fetchLandingStats({}),
    fetchLandingJobs({}),
    livePlaces(),
    liveTopics(),
  ]);
  const viewStats = enrichStats(stats, latest.jobs);
  const trail: [string, string][] =
    kind === "countries"
      ? [
          ["Remote AI Platform", "/"],
          ["Remote jobs", "/remote-jobs"],
          [hub.crumb, hub.path],
        ]
      : [
          ["Remote AI Platform", "/"],
          [hub.crumb, hub.path],
        ];
  const countries = places.filter((p) => p.item.kind === "country");
  const regions = places.filter((p) => p.item.kind !== "country");
  const count = (n: number, capped?: boolean) => (n ? ` (${countLabel(n, capped)})` : "");
  const faqs: Faq[] = [
    ...landingFaq(hub.subject, viewStats).filter((f) => f !== APPLY_FAQ),
    ...(countries.some((c) => c.total > 0)
      ? [
          {
            q: "Which countries have the most remote jobs?",
            a: `By the location their listings name: ${countries
              .slice(0, 6)
              .map((c) => `${c.item.name}${count(c.total, c.capped)}`)
              .join(", ")}. One listing can name several countries.`,
          },
        ]
      : []),
    LOCATION_FAQ,
    APPLY_FAQ,
  ];
  const placeTiles = (list: typeof places): HubTile[] =>
    list.map(({ item: p, total, capped }) => ({ href: `/remote-jobs/in/${p.slug}`, label: p.name, name: `Remote jobs in ${p.name}`, total, capped }));
  const pay = salaryCoverage(viewStats);
  const facts = landingIntro(hub.subject, viewStats);
  const latestJobs = (
      <section className="mt-8">
        <h2 className="mb-3 text-xl font-bold">Latest {hub.subject}</h2>
        <JobList retryHref={latest.unavailable ? hub.path : undefined} jobs={latest.jobs.slice(0, kind === "work-from-home" ? 30 : 15)} />
        <p className="mt-3 text-sm">
          <Link href="/remote-jobs" className="font-semibold text-brand underline">
            Browse all remote jobs
          </Link>
        </p>
      </section>
  );
  return (
    <PublicFrame wide>
      <PublicDiscoveryHero
        art="jobs"
        eyebrow="Live remote listings"
        title={hub.heading}
        breadcrumbs={trail}
        description={hub.lead}
        stats={[
          ...(viewStats?.total ? [{ label: "Open now", value: totalLabel(viewStats), icon: "briefcase" }] : []),
          ...(viewStats?.new_last_7_days ? [{ label: "New this week", value: newLabel(viewStats), icon: "zap", tone: "green" }] : []),
          ...(pay ? [{ label: "List pay", value: `${pay.pct}%`, icon: "wallet", tone: "purple" }] : []),
        ]}
        links={[
          { label: "Search all jobs", href: "/remote-jobs" },
          { label: "Compare salaries", href: "/remote-salaries" },
        ]}
      />
      {kind === "countries" ? (
        <>
          <HubTiles title="Countries" icon="pin" items={placeTiles(countries)} />
          <HubTiles title="Regions and anywhere" icon="globe" items={placeTiles(regions)} />
        </>
      ) : (
        <>
          {/* The jobs come first: a visitor from a search sees listings on the first screen. */}
          {latestJobs}
          <HubTiles
            title={kind === "work-from-home" ? "Work from home jobs by role" : "Remote work by role"}
            icon="briefcase"
            more="More roles"
            items={topics.map(({ item: t, total, capped }) => ({ href: `/remote-jobs/${t.slug}`, label: t.name, name: topicHeading(t), total, capped }))}
          />
          <HubTiles title="By country and region" icon="pin" more="More places" items={placeTiles(places.slice(0, 20))} all={{ href: "/remote-jobs/in", label: "All countries" }} />
        </>
      )}
      {kind === "countries" && latestJobs}
      <JoinCta />
      {facts.length > 0 && (
        <section className="mt-8">
          <h2 className="mb-3 text-lg font-bold">These jobs in numbers</h2>
          {facts.map((p) => (
            <p key={p} className="mt-2 max-w-3xl">
              {p}
            </p>
          ))}
        </section>
      )}
      <FaqSection faqs={faqs} />
      <section className="mt-8">
        <h2 className="mb-3 text-lg font-bold">Guides</h2>
        <GuideCards />
      </section>
      <JsonLd data={breadcrumbJsonLd(site, trail)} />
    </PublicFrame>
  );
}
