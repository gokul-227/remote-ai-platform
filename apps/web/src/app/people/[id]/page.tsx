import type { Metadata } from "next";
import { Av } from "@/figma/PublicMarks";
import { safeHref } from "@/lib/href";
import { ShareButtons } from "@/figma/ShareButtons";
import { socialMetadata } from "@/lib/share";
import { notFound } from "next/navigation";
import { ActionLink, Breadcrumbs, PublicFrame } from "../../PublicChrome";
import { breadcrumbJsonLd } from "@/lib/brand";
import { fetchPerson, ldJson } from "@/lib/publicPages";
import { SITE_URL, summary } from "@/lib/site";
import { buildTitle } from "@/lib/seoContent";

const text = (v: unknown) => (typeof v === "string" ? v : "");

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
  const cover = safeHref(p.cover_url);
  const jobs = (p.experience ?? []).filter((x) => text(x.title));
  const projects = (p.projects ?? []).filter((x) => text(x.title));
  return (
    <PublicFrame>
      <Breadcrumbs
        trail={[
          ["Remote AI Platform", "/"],
          [name, `/people/${p.id}`],
        ]}
      />
      <div className="rap-pf mt-4">
        <section className="rap-pf-hero" aria-label={name}>
          <div className="rap-pf-cover">
            {cover && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={cover} alt="" />
            )}
          </div>
          <div className="rap-pf-who">
            <div className="rap-pf-photo">
              <Av name={name} s={136} src={safeHref(p.avatar_url)} />
            </div>
            <div className="rap-pf-id">
              <h1>{name}</h1>
              {(p.headline || p.primary_role) && <p>{p.headline || p.primary_role}</p>}
              <small>
                {[p.location, p.years_of_experience ? `${p.years_of_experience} years of experience` : ""]
                  .filter(Boolean)
                  .join(" · ")}
              </small>
              {p.is_open_to_work && (
                <div className="rap-pf-badges">
                  <b data-kind="good">Open to work</b>
                </div>
              )}
            </div>
            <div className="rap-pf-act rap-pub-act">
              <ActionLink href={app} primary>
                Connect
              </ActionLink>
              <ActionLink href={app}>Message</ActionLink>
            </div>
          </div>
        </section>
        {p.bio && (
          <section className="rap-pf-box">
            <h2>About</h2>
            <p className="rap-pf-text">{p.bio}</p>
          </section>
        )}
        {!!p.skills?.length && (
          <section className="rap-pf-box">
            <h2>Skills</h2>
            <ul className="rap-pf-skills">
              {p.skills.map((s) => (
                <li key={s}>{s}</li>
              ))}
            </ul>
          </section>
        )}
        {jobs.length > 0 && (
          <section className="rap-pf-box">
            <h2>Experience</h2>
            <ul className="rap-co-plain">
              {jobs.map((x, i) => (
                <li key={i}>
                  <strong>{text(x.title)}</strong>
                  <span>{text(x.company)}</span>
                </li>
              ))}
            </ul>
          </section>
        )}
        {projects.length > 0 && (
          <section className="rap-pf-box">
            <h2>Projects</h2>
            <ul className="rap-co-plain">
              {projects.map((x, i) => (
                <li key={i}>
                  <strong>{text(x.title)}</strong>
                  <span>{text(x.description)}</span>
                </li>
              ))}
            </ul>
          </section>
        )}
        <section className="rap-pf-box rap-pub-next">
          <h2>Work with {name}</h2>
          <p>Create a free account to connect, write or invite {name} to a job.</p>
          <div className="rap-pub-act">
            <ActionLink href={app} primary>
              Connect with {name}
            </ActionLink>
            <ActionLink href="/people">Find more people</ActionLink>
          </div>
          <ShareButtons
            url={`${SITE_URL || "https://remoteaiplatform.com"}/people/${p.id}`}
            title={`${name} on Remote AI Platform`}
            label="Share profile"
          />
        </section>
      </div>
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
