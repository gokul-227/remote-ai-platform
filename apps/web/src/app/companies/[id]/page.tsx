import { jobPlace } from "@/lib/workStyle";
import type { Metadata } from "next";
import { Photo, photoFor } from "@/components/Photo";
import { Ic } from "@/figma/icons";
import { safeHref } from "@/lib/href";
import { Lg } from "@/figma/PublicMarks";
import { ShareButtons } from "@/figma/ShareButtons";
import { socialMetadata } from "@/lib/share";
import Link from "@/components/QuietLink";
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
      <div className="rap-pf mt-4">
        <section className="rap-pf-hero" aria-label={c.name}>
          <div className="rap-pf-cover rap-co-cover">
            <Photo name={photoFor([c.industry, c.name].join(" "), c.name)} sizes="1100px" />
          </div>
          <div className="rap-pf-who">
            <div className="rap-pf-photo rap-co-logo">
              <Lg name={c.name} s={124} r={30} />
            </div>
            <div className="rap-pf-id">
              <h1>{c.name}</h1>
              <p>
                {[c.industry, c.company_size ? `${c.company_size} people` : "", c.location].filter(Boolean).join(" · ")}
              </p>
            </div>
            <div className="rap-pf-act rap-pub-act">
              <ActionLink href={`/#company/${c.id}`} primary>
                Follow
              </ActionLink>
              {safeHref(c.website) && (
                <a href={safeHref(c.website)} rel="nofollow noopener noreferrer" target="_blank" className="rap-co-web">
                  Website
                </a>
              )}
            </div>
          </div>
        </section>
        <section className="rap-pf-box">
          <h2>Open jobs at {c.name}</h2>
          {jobs.length ? (
            <ul className="rap-co-jobs">
              {jobs.map((j) => (
                <li key={j.id}>
                  <Link href={`/jobs/${j.id}`} aria-label={j.title}>
                    <strong>{j.title}</strong>
                    <span>{jobPlace(j)}</span>
                    <Ic n="right" s={20} />
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p>No open roles right now.</p>
          )}
        </section>
        {c.description && (
          <section className="rap-pf-box">
            <h2>About {c.name}</h2>
            <p className="rap-pf-text">{c.description}</p>
            {!!c.tech_stack?.length && (
              <ul className="rap-pf-skills">
                {c.tech_stack.map((s) => (
                  <li key={s}>{s}</li>
                ))}
              </ul>
            )}
          </section>
        )}
        <section className="rap-pf-box rap-pub-next">
          <ShareButtons
            url={`${SITE_URL || "https://remoteaiplatform.com"}/companies/${c.id}`}
            title={`${c.name} on Remote AI Platform`}
            label="Share company"
          />
          <div className="rap-pub-act">
            <ActionLink href="/remote-jobs/at">Browse more companies hiring</ActionLink>
          </div>
        </section>
      </div>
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
