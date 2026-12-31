import { publicMetadata } from "@/lib/share";
import { communityLinks } from "@/lib/publicPages";
import { connection } from "next/server";
import type { Metadata } from "next";
import Link from "next/link";
import { TOPICS } from "@/lib/seo";
import { livePlaces } from "@/lib/hubs";
import { MIN_INDEXABLE_JOBS, ROLES, SKILLS, fetchEmployers, topicHeading } from "@/lib/landing";
import { published, snapshot } from "@/lib/landingSnapshot";
import { isIndexableInSnapshot } from "@/lib/seoContent";
import { PLACES, topicBySlug } from "@/lib/seo";
import { GUIDES } from "@/lib/guides";
import { SITE_URL } from "@/lib/site";
import { breadcrumbJsonLd } from "@/lib/brand";
import { Breadcrumbs, JsonLd, PublicFrame } from "../PublicChrome";

export const metadata: Metadata = publicMetadata({
  title: "Site map: every remote job category, location and employer | Remote AI Platform",
  description:
    "Every remote job category, location, role and skill combination, employer page and guide on Remote AI Platform, in one place.",
  path: "/sitemap",
});

const trail: [string, string][] = [
  ["Remote AI Platform", "/"],
  ["Site map", "/sitemap"],
];
const linkClass = "text-brand hover:underline";

function Group({ title, links }: { title: string; links: [string, string][] }) {
  return (
    <section className="mt-8">
      <h2 className="mb-3 text-lg font-bold text-navy">{title}</h2>
      <ul className="grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2 lg:grid-cols-3">
        {links.map(([href, label]) => (
          <li key={href}>
            <Link href={href} className={linkClass}>
              {label}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Human-readable site map: one crawlable page that links every hub (hub-and-spoke). */
export default async function SiteMapPage() {
  await connection();
  const [employers, places, inventory, communities, events] = await Promise.all([
    fetchEmployers(MIN_INDEXABLE_JOBS, 500),
    livePlaces(),
    snapshot(),
    communityLinks("groups"),
    communityLinks("events"),
  ]);
  const site = SITE_URL || "https://remoteaiplatform.com";
  const groups = [...new Set(TOPICS.map((t) => t.group))];
  const salaryRoles = ROLES.filter((r) => published(inventory, r).length > 0);
  const roleSkillLinks = ROLES.flatMap((r) =>
    SKILLS.map((s): [string, string] => [
      `/remote-jobs/${r}/${s}`,
      `${topicBySlug(r)!.name} ${topicBySlug(s)!.name} jobs`,
    ]),
  ).filter(([href]) => isIndexableInSnapshot(href, inventory, false));
  return (
    <PublicFrame wide>
      <Breadcrumbs trail={trail} />
      <h1 className="mt-3 text-2xl font-bold text-navy">Site map</h1>
      <p className="mt-2 text-slate-600">
        Every public section of the site. Job pages are linked from the category, location and employer pages.
      </p>
      <Group
        title="Start here"
        links={[
          ["/join", "Join free"],
          ["/remote-jobs", "All remote jobs"],
          ["/work-from-home-jobs", "Work from home jobs"],
          ["/remote-work", "Remote work"],
          ["/remote-jobs/in", "Remote jobs by country"],
          ["/remote-jobs/at", "Companies hiring remotely"],
          ["/remote-salaries", "Remote salaries"],
          ["/guides", "Guides"],
          ...GUIDES.map((g): [string, string] => [`/guides/${g.slug}`, g.title]),
        ]}
      />
      {communities.length > 0 && <Group title="Public groups" links={communities} />}
      {events.length > 0 && <Group title="Community events" links={events} />}
      {salaryRoles.length > 0 && (
        <Group
          title="Remote salaries by role"
          links={salaryRoles.map((r): [string, string] => [
            `/remote-salaries/${r}`,
            `${topicBySlug(r)!.name} salaries`,
          ])}
        />
      )}
      {groups.map((g) => {
        const links = TOPICS.filter(
          (t) => t.group === g && isIndexableInSnapshot(`/remote-jobs/${t.slug}`, inventory, true),
        ).map((t): [string, string] => [`/remote-jobs/${t.slug}`, topicHeading(t)]);
        return links.length ? <Group key={g} title={`Categories: ${g}`} links={links} /> : null;
      })}
      <Group
        title="Countries and regions"
        links={places.map(({ item: p }) => [`/remote-jobs/in/${p.slug}`, `Remote jobs in ${p.name}`])}
      />
      {roleSkillLinks.length > 0 && <Group title="Roles by skill" links={roleSkillLinks} />}
      {PLACES.map((p) => {
        const links = TOPICS.filter((t) =>
          isIndexableInSnapshot(`/remote-jobs/${t.slug}/in/${p.slug}`, inventory, false),
        ).map((t): [string, string] => [`/remote-jobs/${t.slug}/in/${p.slug}`, `${topicHeading(t)} in ${p.name}`]);
        return links.length ? <Group key={p.slug} title={`Categories in ${p.name}`} links={links} /> : null;
      })}
      {employers.length > 0 && (
        <Group
          title="Employers"
          links={employers.map((e) => [`/remote-jobs/at/${e.slug}`, `${e.name} (${e.count})`])}
        />
      )}
      <Group
        title="About"
        links={[
          ["/trust", "Security and trust"],
          ["/privacy", "Privacy"],
          ["/terms", "Terms"],
          ["/impressum", "Contact and legal notice"],
          ["/legal", "All legal policies"],
          ["/cookies", "Cookies"],
          ["/community-guidelines", "Community guidelines"],
          ["/employer-terms", "Job posting and employer terms"],
          ["/copyright", "Copyright and takedown"],
          ["/security", "Security policy"],
          ["/accessibility", "Accessibility"],
        ]}
      />
      <JsonLd data={breadcrumbJsonLd(site, trail)} />
    </PublicFrame>
  );
}
