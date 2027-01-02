import { PublicWithRail } from "../../PublicRail";
import type { Metadata } from "next";
import { connection } from "next/server";
import Link from "@/components/QuietLink";
import { SITE_URL } from "@/lib/site";
import { breadcrumbJsonLd } from "@/lib/brand";
import { MIN_INDEXABLE_JOBS, fetchEmployers } from "@/lib/landing";
import { buildDescription, buildTitle, titleMonth } from "@/lib/seoContent";
import { socialMetadata } from "@/lib/share";
import { JsonLd, PublicFrame } from "../../PublicChrome";
import { PublicDiscoveryHero } from "../../PublicDiscoveryHero";

export async function generateMetadata(): Promise<Metadata> {
  const employers = await fetchEmployers(MIN_INDEXABLE_JOBS, 500);
  const { short: shortMonth, long: longMonth } = titleMonth();
  const title = buildTitle({
    heading: "Companies hiring remotely",
    count: employers.length || null,
    month: shortMonth,
  });
  const description = buildDescription([
    employers.length
      ? `${employers.length.toLocaleString("en-US")} employers with ${MIN_INDEXABLE_JOBS}+ open remote roles (${longMonth})`
      : `Employers with open remote roles right now (${longMonth})`,
    "Sorted by number of openings, each linking to current jobs",
  ]);
  return {
    title,
    description,
    alternates: { canonical: "/remote-jobs/at" },
    ...socialMetadata({ title, description, path: "/remote-jobs/at" }),
  };
}

export default async function EmployersIndex() {
  // Per request, with the fetch cache (force-dynamic would bypass it).
  await connection();
  const employers = await fetchEmployers(MIN_INDEXABLE_JOBS, 500);
  const trail: [string, string][] = [
    ["Remote AI Platform", "/"],
    ["Remote jobs", "/remote-jobs"],
    ["Companies hiring", "/remote-jobs/at"],
  ];
  return (
    <PublicFrame wide>
      <PublicDiscoveryHero art="companies" eyebrow="Teams with current openings" title="Companies hiring remotely" breadcrumbs={trail} description={employers.length ? `${employers.length.toLocaleString("en-US")} employers with at least ${MIN_INDEXABLE_JOBS} open remote roles, most openings first.` : "Explore companies with open remote roles."} stats={!employers.length ? [] : [{ label: "Companies hiring", value: employers.length, icon: "building" }, { label: "Minimum openings", value: MIN_INDEXABLE_JOBS, icon: "briefcase", tone: "green" }]} links={[{ label: "Browse all remote jobs", href: "/remote-jobs" }, { label: "Explore guides", href: "/guides" }]} />
      <PublicWithRail here="/remote-jobs/at">
      {employers.length === 0 ? (
        <p className="py-4">
          No company listings are available right now.{" "}
          <Link className="font-semibold underline" href="/remote-jobs">Browse remote jobs</Link>
        </p>
      ) : <ul className="rap-employers">
        {employers.map((e) => (
          <li key={e.slug}>
            <Link href={`/remote-jobs/at/${e.slug}`}>
              <span aria-hidden="true" data-tone={e.name.charCodeAt(0) % 6}>{e.name.slice(0, 1).toUpperCase()}</span>
              <span className="min-w-0">
                <b>{e.name}</b>
                <small>{e.count.toLocaleString("en-US")} open roles</small>
              </span>
            </Link>
          </li>
        ))}
      </ul>}
      </PublicWithRail>
      <JsonLd data={breadcrumbJsonLd(SITE_URL || "https://remoteaiplatform.com", trail)} />
    </PublicFrame>
  );
}
