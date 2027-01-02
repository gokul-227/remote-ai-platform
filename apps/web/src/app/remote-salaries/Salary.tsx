import type { Metadata } from "next";
import Link from "@/components/QuietLink";
import { notFound } from "next/navigation";
import { cache } from "react";
import { breadcrumbJsonLd } from "@/lib/brand";
import { ROLES } from "@/lib/landing";
import { published, snapshot, type Distribution, type PayGroup } from "@/lib/landingSnapshot";
import { topicBySlug } from "@/lib/seo";
import { buildDescription, buildTitle, titleMonth } from "@/lib/seoContent";
import { socialMetadata } from "@/lib/share";
import { SITE_URL } from "@/lib/site";
import { Breadcrumbs, JsonLd, PublicFrame } from "../PublicChrome";
import { Art } from "@/components/Art";
import { placesWithPay } from "./SalaryPlace";

const read = cache(() => snapshot());
const root = "/remote-salaries";
const site = SITE_URL || "https://remoteaiplatform.com";
function roleTopic(role: string) {
  const topic = topicBySlug(role);
  if (!topic || !ROLES.includes(role)) notFound();
  return topic;
}
export async function salaryMetadata(role?: string): Promise<Metadata> {
  const topic = role ? roleTopic(role) : null;
  const path = topic ? `${root}/${topic.slug}` : root;
  const data = await read();
  const groups = role ? published(data, role) : [];
  const enough = (role ? [role] : ROLES).some((r) => published(data, r).length);
  const sampleCount = topic
    ? groups.reduce((sum, g) => sum + g.count, 0)
    : ROLES.reduce((sum, r) => sum + (published(data, r)[0]?.count ?? 0), 0);
  const { short: shortMonth, long: longMonth } = titleMonth();
  const title = buildTitle({
    heading: topic ? `Remote ${topic.name} salaries` : "Remote salaries by role",
    count: enough && sampleCount > 0 ? sampleCount : null,
    month: shortMonth,
  });
  const description = topic
    ? buildDescription([
        groups.length
          ? `Median and quartile pay from ${sampleCount.toLocaleString("en-US")} remote ${topic.name} jobs (${longMonth})`
          : `Compare pay for remote ${topic.name} jobs by currency, period and experience (${longMonth})`,
        "Built strictly from published salaries",
      ])
    : buildDescription([
        `Pay ranges from live remote jobs posted in the last 90 days (${longMonth})`,
        "Compare median salaries across roles and open listings",
      ]);
  return {
    title,
    description,
    alternates: { canonical: path },
    robots: enough ? undefined : { index: false, follow: true },
    ...socialMetadata({ title, description, path }),
  };
}

const amount = (n: number) => n.toLocaleString("en-GB", { maximumFractionDigits: 0 });
function Figures({ group }: { group: Distribution }) {
  return (
    <dl className="grid gap-2 sm:grid-cols-3 tabular-nums">
      {(["median", "p25", "p75"] as const).map((key, i) => (
        <div key={key}>
          <dt>{["Median", "25th percentile", "75th percentile"][i]}</dt>
          <dd className="text-lg font-bold">{amount(group[key])}</dd>
        </div>
      ))}
    </dl>
  );
}
function PayCard({ group: g, updated }: { group: PayGroup; updated: string }) {
  return (
    <section className="salaryCard">
      <h2 className="text-xl font-bold">
        {g.currency} per {g.period}
      </h2>
      <p>
        Based on {g.count.toLocaleString("en-GB")} salaries from jobs posted in the last 90 days, updated{" "}
        <time dateTime={updated}>{updated}</time>.
      </p>
      <Figures group={g} />
      <h3 className="font-bold">By experience</h3>
      {g.levels.length ? (
        g.levels.map((level) => (
          <div key={level.name}>
            <h4 className="font-semibold capitalize">
              {level.name} ({level.count} jobs)
            </h4>
            <Figures group={level} />
          </div>
        ))
      ) : (
        <p>Not enough salary data yet</p>
      )}
      <h3 className="font-bold">Top paying employers by median pay</h3>
      {g.employers.length ? (
        <ol>
          {g.employers.map((e) => (
            <li key={e.name}>
              {e.name} · {amount(e.median)} {g.currency} per {g.period} ({e.count} jobs)
            </li>
          ))}
        </ol>
      ) : (
        <p>Not enough salary data yet</p>
      )}
    </section>
  );
}

export async function Salary({ role }: { role?: string }) {
  const topic = role ? roleTopic(role) : null;
  const data = await read();
  const groups = role ? published(data, role) : [];
  const jobs = role ? data?.jobs?.[role] : undefined;
  const title = topic ? `Remote ${topic.name} salaries` : "Remote salaries by role";
  const trail: [string, string][] = [
    ["Remote AI Platform", "/"],
    ["Remote salaries", root],
  ];
  if (topic) trail.push([title, `${root}/${role}`]);
  const available = ROLES.some((r) => published(data, r).length);
  return (
    <PublicFrame>
      <div className="salaryPage">
        <header className="rap-pub-tint" data-cat="emerald">
          <Art name="salary" className="rap-head-art" />
          <Breadcrumbs trail={trail} />
          <h1 className="text-2xl font-bold">{title}</h1>
          <p>Advertised pay from recent remote job postings that state a salary.</p>
        </header>
        {!data ? (
          <p role="alert">Salary data is unavailable. Please try again later.</p>
        ) : (
          !(topic ? groups.length : available) && <p>Not enough salary data yet</p>
        )}
        {topic ? (
          <>
            <nav className="salaryCard">
              <Link href={`/remote-jobs/${role}`}>All remote {topic.name} jobs</Link>
              <Link
                href={`/remote-jobs?q=${encodeURIComponent(topic.query!)}&workplace=remote&has_salary=true&posted_within=90d`}
              >
                Open {topic.name} jobs with pay listed
              </Link>
            </nav>
            {data && groups.map((g) => <PayCard key={g.currency + g.period} group={g} updated={data.updated} />)}
            {placesWithPay(data, role!).length > 0 && (
              <nav className="salaryCard" aria-label="By country and region">
                <h2 className="text-xl font-bold">{topic.name} salaries by country and region</h2>
                {placesWithPay(data, role!).map((p) => (
                  <Link key={p.slug} href={`${root}/${role}/in/${p.slug}`}>
                    {topic.name} salaries in {p.name}
                  </Link>
                ))}
              </nav>
            )}
            {data && (
              <section className="salaryCard">
                <h2 className="text-xl font-bold">Recent {topic.name} jobs with pay listed</h2>
                {jobs?.length ? (
                  jobs.map((job) => (
                    <Link key={job.id} href={`/jobs/${job.id}`}>
                      {job.title} · {job.company}
                    </Link>
                  ))
                ) : (
                  <p>No recent jobs with pay listed.</p>
                )}
              </section>
            )}
            {groups.length > 0 && (
              <JsonLd
                data={{
                  "@context": "https://schema.org",
                  "@type": "Occupation",
                  name: topic.name,
                  url: site + root + "/" + role,
                  estimatedSalary: groups.map((g) => ({
                    "@type": "MonetaryAmountDistribution",
                    currency: g.currency,
                    duration: { year: "P1Y", month: "P1M", hour: "PT1H" }[g.period],
                    median: g.median,
                    percentile25: g.p25,
                    percentile75: g.p75,
                  })),
                }}
              />
            )}
          </>
        ) : (
          <nav className="salaryCard">
            {data && available && <p>Median pay in the largest sample for each role, updated {data.updated}.</p>}
            {ROLES.map((r) => {
              const group = published(data, r)[0];
              return (
                <Link key={r} href={root + "/" + r}>
                  {roleTopic(r).name} salaries
                  {group && ` · ${amount(group.median)} ${group.currency} per ${group.period} (${group.count} jobs)`}
                </Link>
              );
            })}
          </nav>
        )}
        <p>
          We use pay listed on live remote jobs from the last 90 days. For a range, we use the midpoint. If only one
          amount is listed, we use that amount. Each figure needs at least 20 jobs in the same currency and pay period.
        </p>
        <JsonLd data={breadcrumbJsonLd(site, trail)} />
      </div>
    </PublicFrame>
  );
}
