import { jobPlace } from "@/lib/workStyle";
import type { Metadata } from "next";
import { ShareButtons } from "@/figma/ShareButtons";
import { socialMetadata } from "@/lib/share";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionLink, Breadcrumbs, PublicFrame } from "../../PublicChrome";
import { breadcrumbJsonLd } from "@/lib/brand";
import { fetchCompany, fetchCompanyJobs, ldJson } from "@/lib/publicPages";
import { SITE_URL, snippet } from "@/lib/site";
import { buildTitle } from "@/lib/seoContent";

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const c = await fetchCompany((await params).id);
  if (!c) return { title: "Company not found | Remote AI Platform", robots: { index: false } };
  const title = buildTitle({ heading: `${c.name} – jobs and company page` });
  const description = snippet(
    c.description || "",
    `${c.name}${c.industry ? `, ${c.industry}` : ""}: open remote roles and company profile on Remote AI Platform.`,
  );
  return {
    title,
    description,
    alternates: { canonical: `/companies/${c.id}` },
    ...socialMetadata({ title, description, path: `/companies/${c.id}` }),
  };
}

export default async function CompanyPage({ params }: Props) {
  const { id } = await params;
  const c = await fetchCompany(id);
  if (!c) notFound();
  const jobs = (await fetchCompanyJobs(c.id)).filter((j) => !j.expired_at);
  return (
    <PublicFrame>
      <Breadcrumbs
        trail={[
          ["Remote AI Platform", "/"],
          ["Companies hiring", "/remote-jobs/at"],
          [c.name, `/companies/${c.id}`],
        ]}
      />
      <section className="rap-pub-card rap-company-page mt-4 overflow-hidden rounded-xl">
        <div className="rap-company-cover" data-tone={[...c.name].reduce((a, ch) => a + ch.charCodeAt(0), 0) % 4} />
        <div className="px-4 pb-4 sm:px-6 sm:pb-6">
          <span aria-hidden className="rap-company-badge">
            {c.name.trim().charAt(0).toUpperCase() || "?"}
          </span>
          <h1 className="mt-3 break-words text-3xl font-bold">{c.name}</h1>
          <p className="text-slate-600">
            {[c.industry, c.company_size ? `${c.company_size} employees` : "", c.location].filter(Boolean).join(" · ")}
          </p>
          <div className="mt-5 flex flex-wrap gap-2">
            <ActionLink href={`/#company/${c.id}`} primary>
              Follow
            </ActionLink>
            {c.website && (
              <a
                href={c.website}
                rel="nofollow noopener noreferrer"
                target="_blank"
                className="inline-flex rounded-full border border-slate-300 px-5 py-2 font-semibold"
              >
                Website
              </a>
            )}
          </div>
          <div className="mt-4">
            <ShareButtons
              url={`${SITE_URL || "https://remoteaiplatform.com"}/companies/${c.id}`}
              title={`${c.name} on Remote AI Platform`}
              label="Share company"
            />
          </div>
          {c.description && <p className="mt-6 break-words whitespace-pre-line">{c.description}</p>}
        </div>
      </section>
      <section className="mt-6">
        <h2 className="mb-3 break-words text-xl font-bold">Open jobs at {c.name}</h2>
        {jobs.length ? (
          <ul className="divide-y divide-slate-200 rap-pub-card rounded-xl">
            {jobs.map((j) => (
              <li key={j.id} className="break-words p-4">
                <Link href={`/jobs/${j.id}`} className="font-semibold text-brand hover:underline">
                  {j.title}
                </Link>
                <p className="text-sm text-slate-600">{jobPlace(j)}</p>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-slate-600">No open roles right now.</p>
        )}
        <Link
          href="/remote-jobs/at"
          className="mt-3 inline-flex min-h-11 items-center font-semibold text-brand underline"
        >
          Browse more companies hiring
        </Link>
      </section>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: ldJson([
            breadcrumbJsonLd(SITE_URL || "https://remoteaiplatform.com", [
              ["Remote AI Platform", "/"],
              ["Companies hiring", "/remote-jobs/at"],
              [c.name, `/companies/${c.id}`],
            ]),
            {
              "@context": "https://schema.org",
              "@type": "Organization",
              name: c.name,
              description: c.description || undefined,
              url: `${SITE_URL}/companies/${c.id}`,
              sameAs: c.website ? [c.website] : undefined,
              address: c.location || undefined,
            },
          ]),
        }}
      />
    </PublicFrame>
  );
}
