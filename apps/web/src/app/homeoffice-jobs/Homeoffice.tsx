import type { Metadata } from "next";
import Link from "@/components/QuietLink";
import { notFound } from "next/navigation";
import { breadcrumbJsonLd } from "@/lib/brand";
import {
  HOMEOFFICE_MIN,
  HOMEOFFICE_PAGE_SIZE,
  HUB,
  fetchThema,
  liveThemen,
  themaPath,
  zahl,
  type Thema,
} from "@/lib/homeoffice";
import { parsePage } from "@/lib/landing";
import { DESCRIPTION_MAX, buildDescription, buildTitle } from "@/lib/seoContent";
import { socialMetadata } from "@/lib/share";
import { SITE_URL, type PublicJob } from "@/lib/site";
import { FaqSection } from "../Faq";
import { Breadcrumbs, JsonLd, PublicFrame } from "../PublicChrome";
import { Art } from "@/components/Art";

export type Search = Promise<Record<string, string | string[] | undefined>>;

const pageHref = (t: Thema, page: number) => `${themaPath(t)}${page > 1 ? `?page=${page}` : ""}`;
const trail = (t: Thema): [string, string][] => [
  ["Remote AI Platform", "/"],
  [HUB.heading, themaPath(HUB)],
  ...(t.slug ? ([[t.name, themaPath(t)]] as [string, string][]) : []),
];

export async function themaMetadata(t: Thema | null, searchParams: Search): Promise<Metadata> {
  if (!t) return { title: "Nicht gefunden | Remote AI Platform", robots: { index: false } };
  const page = parsePage((await searchParams).page);
  const { total, capped, unavailable } = await fetchThema(t);
  const month = new Date().toLocaleDateString("de-DE", { month: "long", year: "numeric", timeZone: "UTC" });
  // buildTitle's count is written in English; German needs its own number format and word order.
  const title = buildTitle({
    heading: total ? `${t.heading}: ${zahl(total, capped)} Stellen` : t.heading,
    month,
    brand: "Remote AI Platform",
  });
  const description = buildDescription(
    [total ? `${zahl(total, capped)} offene Stellen im ${month}` : null, t.intro, "Kostenlos suchen, direkt bewerben"],
    DESCRIPTION_MAX,
  );
  const path = pageHref(t, page ?? 1);
  const thin = !page || (!unavailable && total < HOMEOFFICE_MIN);
  return {
    title: page && page > 1 ? `${title} – Seite ${page}` : title,
    description,
    alternates: { canonical: path },
    robots: thin ? { index: false, follow: true } : undefined,
    ...socialMetadata({ title, description, path }),
  };
}

function Stellen({ jobs }: { jobs: PublicJob[] }) {
  return (
    <ul className="rap-pub-jobs">
      {jobs.map((j) => (
        <li key={j.id} className="rap-pub-job">
          <span className="rap-pub-logo" aria-hidden="true" data-tone={(j.company_name || j.title).length % 4}>
            {(j.company_name || j.title).trim().charAt(0).toUpperCase()}
          </span>
          <div className="min-w-0 flex-1">
            <Link href={`/jobs/${j.id}`} className="rap-pub-job-title">
              {j.title}
            </Link>
            <p className="rap-pub-job-company text-sm text-slate-600">{j.company_name}</p>
            <div className="rap-pub-job-meta">
              <span className="rap-pub-meta-chip" data-tone="green">
                Homeoffice{j.location && !/^remote$/i.test(j.location) ? ` · ${j.location}` : ""}
              </span>
              {j.posted_at && (
                <span className="rap-pub-meta-chip" data-tone="purple">
                  {new Date(j.posted_at).toLocaleDateString("de-DE", {
                    day: "numeric",
                    month: "long",
                    year: "numeric",
                    timeZone: "UTC",
                  })}
                </span>
              )}
            </div>
          </div>
          <Link href={`/jobs/${j.id}`} className="rap-pub-job-action" aria-label={`${j.title} ansehen`}>
            Ansehen
          </Link>
        </li>
      ))}
    </ul>
  );
}

export async function HomeofficePage({ thema: t, searchParams }: { thema: Thema | null; searchParams: Search }) {
  if (!t) notFound();
  const page = parsePage((await searchParams).page);
  if (!page) notFound();
  const [{ jobs, total, capped, unavailable }, live] = await Promise.all([fetchThema(t, page), liveThemen()]);
  const last = Math.max(1, Math.ceil(total / HOMEOFFICE_PAGE_SIZE));
  if (!unavailable && page > last) notFound();
  const site = SITE_URL || "https://remoteaiplatform.com";
  const link = "font-semibold text-brand underline";
  return (
    <PublicFrame wide>
      <div lang="de">
        <header className="rap-pub-hero rap-page-hero rap-page-hero-flat rap-pub-tint" data-cat="cyan">
          <Art name="home" className="rap-head-art" />
          <Breadcrumbs trail={trail(t)} />
          <h1 className="mt-3 text-3xl font-bold sm:text-4xl">{t.heading}</h1>
          <p className="mt-2 max-w-3xl">{t.intro}</p>
          {total > 0 && (
            <p className="mt-2 max-w-3xl">
              {zahl(total, capped)} {total === 1 ? "Stelle ist" : "Stellen sind"} gerade offen. Die neuesten stehen oben.
            </p>
          )}
        </header>
        <nav aria-label="Homeoffice-Jobs nach Bereich" className="mt-6">
          <ul className="flex flex-wrap gap-2">
            {live.map(({ thema: x, total: n, capped: c }) => (
              <li key={x.slug}>
                <Link
                  href={themaPath(x)}
                  aria-current={x.slug === t.slug ? "page" : undefined}
                  className="rap-topic-chip rounded-full px-4 py-1.5 text-sm font-medium"
                >
                  {x.name} ({zahl(n, c)})
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        <section aria-labelledby="stellen" className="mt-8">
          <h2 id="stellen" className="mb-3 text-xl font-bold">
            Offene Stellen
          </h2>
          {unavailable ? (
            <p role="alert">
              Die Stellen lassen sich gerade nicht laden.{" "}
              <a href={pageHref(t, page)} className={link}>
                Noch einmal versuchen
              </a>
            </p>
          ) : jobs.length ? (
            <Stellen jobs={jobs} />
          ) : (
            <p>
              Gerade ist hier keine Stelle offen.{" "}
              <Link href={themaPath(HUB)} className={link}>
                Alle Homeoffice-Jobs ansehen
              </Link>
            </p>
          )}
        </section>
        {last > 1 && (
          <nav aria-label="Seiten" className="mt-6 flex flex-wrap items-center justify-between gap-3 text-sm">
            {page > 1 ? (
              <a rel="prev" href={pageHref(t, page - 1)} className={`inline-flex min-h-11 items-center ${link}`}>
                ← Neuere Stellen
              </a>
            ) : (
              <span />
            )}
            <span>
              Seite {page} von {zahl(last)}
            </span>
            {page < last ? (
              <a rel="next" href={pageHref(t, page + 1)} className={`inline-flex min-h-11 items-center ${link}`}>
                Ältere Stellen →
              </a>
            ) : (
              <span />
            )}
          </nav>
        )}
        {page === 1 && (
          <>
            <section aria-labelledby="tipps" className="mt-10">
              <h2 id="tipps" className="mb-3 text-xl font-bold">
                Worauf du achten solltest
              </h2>
              <ul className="list-disc space-y-2 pl-5">
                {t.tips.map((tip) => (
                  <li key={tip}>{tip}</li>
                ))}
              </ul>
            </section>
            {!!t.faq?.length && <FaqSection faqs={t.faq} title="Häufige Fragen" />}
          </>
        )}
        <section className="rap-pub-match my-8 rounded-xl bg-navy p-6 text-white">
          <h2 className="text-lg font-bold">Neue Stellen nicht verpassen</h2>
          <p className="mt-1 text-sm text-[#DCE8FF]">
            Mit einem kostenlosen Profil speicherst du Stellen und bekommst passende Vorschläge. Die Oberfläche ist auf
            Englisch.
          </p>
          <Link href="/#register" className="mt-4 inline-flex rounded-full bg-white px-5 py-2 font-semibold text-navy">
            Kostenlos anmelden
          </Link>
        </section>
        <p className="text-sm">
          Mehr auf Englisch:{" "}
          <Link href="/remote-jobs/in/germany" className={link}>
            Remote jobs in Germany
          </Link>
          ,{" "}
          <Link href="/remote-jobs/in/austria" className={link}>
            Austria
          </Link>{" "}
          und{" "}
          <Link href="/remote-jobs/in/switzerland" className={link}>
            Switzerland
          </Link>
        </p>
        <JsonLd
          data={[
            breadcrumbJsonLd(site, trail(t)),
            {
              "@context": "https://schema.org",
              "@type": "ItemList",
              inLanguage: "de",
              itemListElement: jobs.map((j, i) => ({
                "@type": "ListItem",
                position: (page - 1) * HOMEOFFICE_PAGE_SIZE + i + 1,
                url: `${site}/jobs/${j.id}`,
              })),
            },
          ]}
        />
      </div>
    </PublicFrame>
  );
}
