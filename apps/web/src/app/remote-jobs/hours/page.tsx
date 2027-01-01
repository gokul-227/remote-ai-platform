import type { Metadata } from "next";
import Link from "next/link";
import { breadcrumbJsonLd } from "@/lib/brand";
import { MIN_INDEXABLE_JOBS, countLabel } from "@/lib/landing";
import { snapshot } from "@/lib/landingSnapshot";
import { buildDescription, buildTitle, titleMonth } from "@/lib/seoContent";
import { socialMetadata } from "@/lib/share";
import { SITE_URL } from "@/lib/site";
import { HOURS_HUB, HOURS_JSON, HOURS_PAIRS, VISA_PATH, pairHeading, pairPath, windowLabel } from "@/lib/workHours";
import { Breadcrumbs, JsonLd, PublicFrame } from "../../PublicChrome";

// Rebuilt at least hourly from the worker's snapshot counts.
export const revalidate = 3600;

const heading = "Remote jobs by working hours";
const trail: [string, string][] = [
  ["Remote AI Platform", "/"],
  ["Remote jobs", "/remote-jobs"],
  ["Jobs by working hours", HOURS_HUB],
];

async function live() {
  const data = await snapshot();
  const pairs = HOURS_PAIRS.map((p) => ({ pair: p, count: data?.counts[pairPath(p)] ?? 0 }));
  return { data, pairs, indexable: pairs.some((p) => p.count >= MIN_INDEXABLE_JOBS) };
}

export async function generateMetadata(): Promise<Metadata> {
  const { pairs, indexable } = await live();
  const { short, long } = titleMonth();
  const total = pairs.reduce((sum, p) => sum + p.count, 0);
  const title = buildTitle({ heading, month: short });
  const description = buildDescription([
    `Remote jobs whose ad names European or North American hours and that are open to people in India, the Philippines, Latin America and more (${long})`,
    total ? `${countLabel(total)} matches across all pages` : null,
  ]);
  return {
    title,
    description,
    alternates: { canonical: HOURS_HUB },
    robots: indexable ? undefined : { index: false, follow: true },
    ...socialMetadata({ title, description, path: HOURS_HUB }),
  };
}

export default async function HoursHub() {
  const { data, pairs } = await live();
  const site = SITE_URL || "https://remoteaiplatform.com";
  return (
    <PublicFrame wide>
      <header className="rap-pub-hero rap-page-hero rap-page-hero-flat">
        <Breadcrumbs trail={trail} />
        <h1 className="mt-3 text-3xl font-bold sm:text-4xl">{heading}</h1>
        <p className="mt-2 max-w-3xl">
          Remote jobs on another region&apos;s hours, open to people in your country. A job is listed only when its ad
          names the working hours (for example &quot;CET&quot; or &quot;UTC+1&quot;) and is open worldwide, in your
          region or in your country. We never guess the hours from the office location.
        </p>
        {data && (
          <p className="mt-2 text-sm">
            Counts updated <time dateTime={data.updated}>{data.updated}</time>.
          </p>
        )}
      </header>
      {(Object.keys(HOURS_JSON.hours) as (keyof typeof HOURS_JSON.hours)[]).map((hours) => (
        <section key={hours} className="mt-8" aria-labelledby={`hours-${hours}`}>
          <h2 id={`hours-${hours}`} className="mb-3 text-lg font-bold">
            {HOURS_JSON.hours[hours].name} hours ({windowLabel(hours)})
          </h2>
          <ul className="grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
            {pairs
              .filter((p) => p.pair.hours === hours)
              .map(({ pair, count }) => (
                <li key={pairPath(pair)}>
                  <Link href={pairPath(pair)} className="text-brand hover:underline">
                    {pairHeading(pair)}
                  </Link>{" "}
                  <span className="text-slate-600">
                    ({count >= MIN_INDEXABLE_JOBS ? countLabel(count) : "few right now"})
                  </span>
                </li>
              ))}
          </ul>
        </section>
      ))}
      <section className="mt-8">
        <h2 className="mb-3 text-lg font-bold">Related</h2>
        <ul className="list-disc pl-5 text-sm">
          <li>
            <Link href={VISA_PATH} className="text-brand underline">
              Remote jobs that mention visa sponsorship
            </Link>
          </li>
          <li>
            <Link href="/remote-jobs/in" className="text-brand underline">
              Remote jobs by country
            </Link>
          </li>
        </ul>
      </section>
      <JsonLd data={breadcrumbJsonLd(site, trail)} />
    </PublicFrame>
  );
}
