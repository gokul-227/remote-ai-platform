import type { Metadata } from "next";
import { connection } from "next/server";
import Link from "next/link";
import { SITE_URL } from "@/lib/site";
import { breadcrumbJsonLd } from "@/lib/brand";
import { MIN_INDEXABLE_JOBS, fetchEmployers } from "@/lib/landing";
import { buildDescription, buildTitle, monthYear, shortMonthYear } from "@/lib/seoContent";
import { socialMetadata } from "@/lib/share";
import { Breadcrumbs, JsonLd, PublicFrame } from "../../PublicChrome";

export async function generateMetadata(): Promise<Metadata> {
  const employers = await fetchEmployers(MIN_INDEXABLE_JOBS, 500);
  const shortMonth = shortMonthYear();
  const longMonth = monthYear();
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
      <Breadcrumbs trail={trail} />
      <h1 className="mt-3 text-3xl font-bold text-navy">Companies hiring remotely</h1>
      <p className="mt-2 max-w-3xl text-slate-600">
        {employers.length.toLocaleString("en-US")} employers with at least {MIN_INDEXABLE_JOBS} open remote roles, most
        openings first.
      </p>
      <ul className="mt-6 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {employers.map((e) => (
          <li key={e.slug}>
            <Link href={`/remote-jobs/at/${e.slug}`} className="text-brand hover:underline">
              {e.name}
            </Link>{" "}
            <span className="text-sm text-slate-600">({e.count})</span>
          </li>
        ))}
      </ul>
      <JsonLd data={breadcrumbJsonLd(SITE_URL || "https://remoteaiplatform.com", trail)} />
    </PublicFrame>
  );
}
