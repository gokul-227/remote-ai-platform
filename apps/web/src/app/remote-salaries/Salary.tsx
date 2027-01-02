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
/** The middle half of the advertised pay as a bar on a shared scale, the median as its mark. */
function Range({ group: g, top }: { group: Distribution; top: number }) {
  const at = (n: number) => `${Math.min(100, (n / top) * 100).toFixed(1)}%`;
  return (
    <span className="salaryRange" aria-hidden="true">
      <i style={{ left: at(g.p25), right: `calc(100% - ${at(g.p75)})` }} />
      <b style={{ left: at(g.median) }} />
    </span>
  );
}
function Figures({ group, top }: { group: Distribution; top: number }) {
  return (
    <>
      <Range group={group} top={top} />
      <dl className="salaryFigures">
        {(["p25", "median", "p75"] as const).map((key) => (
          <div key={key} data-main={key === "median" || undefined}>
            <dt>{{ median: "Median", p25: "25th percentile", p75: "75th percentile" }[key]}</dt>
            <dd>{amount(group[key])}</dd>
          </div>
        ))}
      </dl>
    </>
  );
}
/** One card per role, the best documented currency and period first, highest median first. */
function RoleCards({ data }: { data: Awaited<ReturnType<typeof read>> }) {
  const rows = ROLES.map((r) => ({ r, g: published(data, r)[0] as PayGroup | undefined }));
  const unit = (g?: PayGroup) => (g ? `${g.currency} per ${g.period}` : "");
  const tally: Record<string, number> = {};
  const top: Record<string, number> = {};
  for (const { g } of rows) {
    if (!g) continue;
    tally[unit(g)] = (tally[unit(g)] ?? 0) + 1;
    top[unit(g)] = Math.max(top[unit(g)] ?? 0, g.p75);
  }
  rows.sort(
    (a, b) =>
      (tally[unit(b.g)] ?? 0) - (tally[unit(a.g)] ?? 0) ||
      unit(a.g).localeCompare(unit(b.g)) ||
      (b.g?.median ?? 0) - (a.g?.median ?? 0),
  );
  return (
    <ul className="salaryRoles">
      {rows.map(({ r, g }) => (
        <li key={r}>
          <Link href={root + "/" + r}>
            <strong>
              {roleTopic(r).name} <span className="sr-only">salaries</span>
            </strong>
            {g ? (
              <>
                <em>{amount(g.median)}</em>
                <span>
                  {unit(g)} · {g.count.toLocaleString("en-GB")} jobs
                </span>
                <Range group={g} top={top[unit(g)]} />
              </>
            ) : (
              <span>Not enough salary data yet</span>
            )}
          </Link>
        </li>
      ))}
    </ul>
  );
}
function PayCard({ group: g, updated }: { group: PayGroup; updated: string }) {
  const top = Math.max(g.p75, ...g.levels.map((l) => l.p75));
  return (
    <section className="salaryCard">
      <h2 className="text-xl font-bold">
        {g.currency} per {g.period}
      </h2>
      <p>
        Based on {g.count.toLocaleString("en-GB")} salaries from jobs posted in the last 90 days, updated{" "}
        <time dateTime={updated}>{updated}</time>.
      </p>
      <Figures group={g} top={top} />
      <h3 className="font-bold">By experience</h3>
      {g.levels.length ? (
        g.levels.map((level) => (
          <div key={level.name}>
            <h4 className="font-semibold capitalize">
              {level.name} ({level.count} jobs)
            </h4>
            <Figures group={level} top={top} />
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
    <PublicFrame wide>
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
            <nav className="salaryGo" aria-label="Jobs">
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
          <nav aria-label="Salaries by role">
            {data && available && (
              <p className="salaryKey">
                Typical pay per role, updated {data.updated}. The bar is the middle half of all offers, the mark is the
                median.
              </p>
            )}
            <RoleCards data={data} />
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
