import { Art } from "@/components/Art";
import type { Metadata } from "next";
import Link from "@/components/QuietLink";
import { notFound } from "next/navigation";
import { cache } from "react";
import { breadcrumbJsonLd } from "@/lib/brand";
import { ROLES } from "@/lib/landing";
import { MIN_PLACE_PAY_SAMPLE, placePay, placePayIndexable, snapshot } from "@/lib/landingSnapshot";
import { PLACES, placeBySlug, topicBySlug } from "@/lib/seo";
import { buildDescription, buildTitle, titleMonth } from "@/lib/seoContent";
import { socialMetadata } from "@/lib/share";
import { SITE_URL } from "@/lib/site";
import { Breadcrumbs, JsonLd, PublicFrame } from "../PublicChrome";

/**
 * Remote pay for one role in one country or region (/remote-salaries/<role>/in/<place>),
 * from salaries stated in live remote ads whose location names the place. Nothing is
 * converted or estimated: one median per currency and pay period, with its number of ads.
 */
const read = cache(() => snapshot());
const root = "/remote-salaries";
const amount = (n: number) => n.toLocaleString("en-GB", { maximumFractionDigits: 0 });

function parts(role: string, place: string) {
  const topic = topicBySlug(role);
  const p = placeBySlug(place);
  if (!topic || !ROLES.includes(role) || !p) notFound();
  return { topic, p, path: `${root}/${role}/in/${place}`, title: `Remote ${topic.name} salaries in ${p.name}` };
}

/** Role/place pairs with pay data, for links and the sitemap. */
export function placesWithPay(data: Awaited<ReturnType<typeof snapshot>>, role: string) {
  return PLACES.filter((p) => placePayIndexable(data, role, p.slug));
}

export async function salaryPlaceMetadata(role: string, place: string): Promise<Metadata> {
  const { topic, p, path, title: heading } = parts(role, place);
  const data = await read();
  const groups = placePay(data, role, place);
  const ads = groups.reduce((sum, g) => sum + g.count, 0);
  const { short, long } = titleMonth();
  const title = buildTitle({ heading, count: ads || null, month: short });
  const top = groups[0];
  const description = buildDescription([
    top
      ? `Median ${amount(top.median)} ${top.currency} per ${top.period} from ${top.count} remote ${topic.name} ads that name ${p.name} (${long})`
      : `Stated pay in remote ${topic.name} ads that name ${p.name} (${long})`,
    "Only salaries the ads state, never estimates",
  ]);
  return {
    title,
    description,
    alternates: { canonical: path },
    robots: placePayIndexable(data, role, place) ? undefined : { index: false, follow: true },
    ...socialMetadata({ title, description, path }),
  };
}

export async function SalaryPlace({ role, place }: { role: string; place: string }) {
  const { topic, p, path, title } = parts(role, place);
  const data = await read();
  const groups = placePay(data, role, place);
  const site = SITE_URL || "https://remoteaiplatform.com";
  const trail: [string, string][] = [
    ["Remote AI Platform", "/"],
    ["Remote salaries", root],
    [`Remote ${topic.name} salaries`, `${root}/${role}`],
    [title, path],
  ];
  const others = placesWithPay(data, role).filter((o) => o.slug !== place);
  return (
    <PublicFrame>
      <div className="salaryPage">
        <header className="rap-pub-tint" data-cat="emerald">
          <Art name="salary" className="rap-head-art" />
          <Breadcrumbs trail={trail} />
          <h1 className="text-2xl font-bold">{title}</h1>
          <p>Only pay that the ads themselves state.</p>
        </header>
        {!data ? (
          <p role="alert">Salary data is unavailable. Please try again later.</p>
        ) : groups.length ? (
          <>
            <p>
              From salaries stated in remote {topic.name} ads whose location names {p.name}, posted in the last 90 days.
              Updated <time dateTime={data.updated}>{data.updated}</time>.
            </p>
            {groups.map((g) => (
              <section key={g.currency + g.period} className="salaryCard">
                <h2 className="text-xl font-bold">
                  {g.currency} per {g.period}
                </h2>
                <p className="text-lg font-bold tabular-nums">Median {amount(g.median)}</p>
                <p>Based on {g.count.toLocaleString("en-GB")} ads.</p>
              </section>
            ))}
          </>
        ) : (
          <p>
            Fewer than {MIN_PLACE_PAY_SAMPLE} recent remote {topic.name} ads that name {p.name} state a salary. See{" "}
            <Link href={`${root}/${role}`} className="underline">
              all remote {topic.name} salaries
            </Link>
            .
          </p>
        )}
        <nav className="salaryCard" aria-label="Related">
          <Link href={`/remote-jobs/${role}/in/${place}`}>
            Remote {topic.name} jobs in {p.name}
          </Link>
          <Link href={`${root}/${role}`}>All remote {topic.name} salaries</Link>
          <Link href="/tools/salary-explorer">Salary explorer</Link>
        </nav>
        {others.length > 0 && (
          <nav className="salaryCard" aria-label="Other places">
            <h2 className="font-bold">{topic.name} salaries in other places</h2>
            {others.map((o) => (
              <Link key={o.slug} href={`${root}/${role}/in/${o.slug}`}>
                {topic.name} salaries in {o.name}
              </Link>
            ))}
          </nav>
        )}
        <p>
          How we count: for a range we use the midpoint; if an ad states one amount we use it. Each currency and pay
          period is shown separately and only with at least {MIN_PLACE_PAY_SAMPLE} ads. Nothing is converted. Pay
          depends on the employer and your experience; check each ad.
        </p>
        <JsonLd data={breadcrumbJsonLd(site, trail)} />
      </div>
    </PublicFrame>
  );
}
