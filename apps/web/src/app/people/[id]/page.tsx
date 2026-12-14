import type { Metadata } from "next";
import { ShareButtons } from "@/figma/ShareButtons";
import { socialMetadata } from "@/lib/share";
import { notFound } from "next/navigation";
import { ActionLink, Breadcrumbs, PublicFrame } from "../../PublicChrome";
import { breadcrumbJsonLd } from "@/lib/brand";
import { fetchPerson, ldJson } from "@/lib/publicPages";
import { SITE_URL, summary } from "@/lib/site";

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const p = await fetchPerson((await params).id);
  if (!p) return { title: "Profile not found | Remote AI Platform", robots: { index: false } };
  const name = p.full_name || "Professional";
  const title = `${name}${p.headline ? ` – ${p.headline}` : ""} | Remote AI Platform`;
  const description = summary(
    p.bio ||
      `${name}${p.headline ? `, ${p.headline}` : ""}${p.location ? `, ${p.location}` : ""}. Connect on Remote AI Platform.`,
  );
  return {
    title,
    description,
    alternates: { canonical: `/people/${p.id}` },
    ...socialMetadata({ title, description, path: `/people/${p.id}`, type: "profile" }),
  };
}

export default async function PersonPage({ params }: Props) {
  const p = await fetchPerson((await params).id);
  if (!p) notFound();
  const name = p.full_name || "Professional";
  const app = `/#engineer/${p.id}`;
  return (
    <PublicFrame>
      <Breadcrumbs
        trail={[
          ["Remote AI Platform", "/"],
          [name, `/people/${p.id}`],
        ]}
      />
      <section className="rap-pub-card rap-company-page mt-4 overflow-hidden rounded-xl">
        <div
          className="rap-company-cover rap-person-cover"
          data-tone={[...name].reduce((h, c) => h + c.charCodeAt(0), 0) % 4}
        />
        <div className="flex flex-col items-start gap-4 px-4 pb-4 sm:flex-row sm:items-end sm:px-6 sm:pb-6">
          <div className="rap-person-badge" aria-hidden>
            {name.charAt(0)}
          </div>
          <div className="min-w-0 flex-1 break-words">
            <h1 className="break-words text-2xl font-bold">{name}</h1>
            {p.headline && <p className="text-slate-600">{p.headline}</p>}
            <p className="text-sm text-slate-500">
              {[p.location, p.years_of_experience ? `${p.years_of_experience} years of experience` : ""]
                .filter(Boolean)
                .join(" · ")}
            </p>
          </div>
        </div>
        <div className="mt-5 flex flex-wrap gap-2">
          <ActionLink href={app} primary>
            Connect
          </ActionLink>
          <ActionLink href={app}>Message</ActionLink>
        </div>
        <div className="mt-4">
          <ShareButtons
            url={`${SITE_URL || "https://remoteaiplatform.com"}/people/${p.id}`}
            title={`${name} on Remote AI Platform`}
            label="Share profile"
          />
        </div>
        {p.bio && <p className="mt-6 break-words whitespace-pre-line">{p.bio}</p>}
        {!!p.skills?.length && (
          <div className="mt-6">
            <h2 className="mb-2 font-bold">Skills</h2>
            <div className="flex flex-wrap gap-2">
              {p.skills.map((s) => (
                <span key={s} className="max-w-full break-words rounded-full bg-slate-100 px-3 py-1 text-sm">
                  {s}
                </span>
              ))}
            </div>
          </div>
        )}
      </section>
      <p className="mt-4 text-sm text-slate-500">Sign in or join free to connect, message or hire {name}.</p>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: ldJson([
            breadcrumbJsonLd(SITE_URL || "https://remoteaiplatform.com", [
              ["Remote AI Platform", "/"],
              [name, `/people/${p.id}`],
            ]),
            {
              "@context": "https://schema.org",
              "@type": "ProfilePage",
              dateModified: p.updated_at,
              mainEntity: {
                "@type": "Person",
                name,
                jobTitle: p.headline || p.primary_role || undefined,
                description: p.bio || undefined,
                address: p.location || undefined,
                knowsAbout: p.skills,
                url: `${SITE_URL}/people/${p.id}`,
              },
            },
          ]),
        }}
      />
    </PublicFrame>
  );
}
