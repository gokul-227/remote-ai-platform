import type { Metadata } from "next";
import Link from "next/link";
import { ShareButtons } from "@/figma/ShareButtons";
import { socialMetadata } from "@/lib/share";
import { notFound } from "next/navigation";
import { ActionLink, Breadcrumbs, PublicFrame } from "../../PublicChrome";
import { breadcrumbJsonLd } from "@/lib/brand";
import { fetchPerson, ldJson } from "@/lib/publicPages";
import { SITE_URL, summary } from "@/lib/site";
import { buildTitle } from "@/lib/seoContent";

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const p = await fetchPerson((await params).id);
  if (!p) return { title: "Profile not found | Remote AI Platform", robots: { index: false } };
  const name = p.full_name || "Professional";
  // Bounded like job titles: a long headline is shortened at a word boundary, the name kept.
  const title = buildTitle({ heading: `${name}${p.headline ? ` – ${p.headline}` : ""}` });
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
        ><svg viewBox="0 0 300 110" aria-hidden="true"><defs><linearGradient id="person-cover" x1="0" x2="1"><stop stopColor="#0866ff"/><stop offset=".55" stopColor="#8b5cf6"/><stop offset="1" stopColor="#00a3a3"/></linearGradient></defs><circle cx="218" cy="28" r="64" fill="url(#person-cover)" opacity=".8"/><circle cx="55" cy="97" r="52" fill="#f02849" opacity=".75"/><path d="M0 72c58-46 97 38 151-5s96-10 149-52" fill="none" stroke="white" strokeWidth="6" opacity=".65"/><circle cx="265" cy="91" r="12" fill="#f7b928"/></svg></div>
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
        <div className="rap-person-facts" aria-label="Profile highlights">
          {p.years_of_experience ? <div><b>{p.years_of_experience}</b><small>years of experience</small></div> : null}
          {p.skills?.length ? <div><b>{p.skills.length}</b><small>listed skills</small></div> : null}
          {p.location ? <div><b>{p.location}</b><small>based in</small></div> : null}
        </div>
      </section>
      <aside className="rap-person-context" aria-label={`${name} profile summary`}>
        <div className="rap-person-context-art" aria-hidden="true"><svg viewBox="0 0 240 110"><defs><linearGradient id="person-context" x1="0" x2="1"><stop stopColor="#0866ff"/><stop offset=".55" stopColor="#8b5cf6"/><stop offset="1" stopColor="#00a3a3"/></linearGradient></defs><circle cx="120" cy="55" r="44" fill="url(#person-context)"/><circle cx="120" cy="42" r="13" fill="white"/><path d="M91 82c3-18 15-27 29-27s26 9 29 27" fill="white"/><circle cx="47" cy="34" r="11" fill="#f7b928"/><circle cx="194" cy="76" r="14" fill="#f02849"/><path d="M42 34h10m-5-5v10" stroke="white" strokeWidth="2"/><path d="M187 76h14" stroke="white" strokeWidth="3"/></svg></div>
        <h2>Profile snapshot</h2>
        <p>Details this professional has chosen to share publicly.</p>
        <div className="rap-person-context-stats">
          {p.years_of_experience ? <div><b>{p.years_of_experience}</b><small>years experience</small></div> : null}
          {p.skills?.length ? <div><b>{p.skills.length}</b><small>skills listed</small></div> : null}
          {p.location ? <div><b>{p.location}</b><small>location</small></div> : null}
        </div>
        <div className="rap-person-context-links"><ActionLink href={app} primary>Connect with {name}</ActionLink><Link href="/people">Explore professionals</Link></div>
      </aside>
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
