/** Which landing page a URL is, and what it links to (pure; tested in specs.test.ts). */
import { PLACES, TOPICS, placeBySlug, topicBySlug, type Place, type Topic } from "@/lib/seo";
import {
  ROLES,
  SKILLS,
  pairFilter,
  placeFilter,
  roleSkill,
  topicFilter,
  topicHeading,
  visaFilter,
  type Employer,
} from "@/lib/landing";
import {
  HOURS_HUB,
  HOURS_PAIRS,
  VISA_PATH,
  findPair,
  hoursName,
  pairHeading,
  pairPath,
  windowLabel,
} from "@/lib/workHours";
import type { LandingSpec } from "./Landing";

const ROOT: [string, string][] = [
  ["Remote AI Platform", "/"],
  ["Remote jobs", "/remote-jobs"],
];
const subjectOf = (t: Topic) => (t.jobType ? `${t.name.toLowerCase()} remote roles` : `remote ${t.name} roles`);
const placeLinks = (t: Topic, except?: string) =>
  PLACES.filter((p) => p.slug !== except).map((p) => ({
    href: `/remote-jobs/${t.slug}/in/${p.slug}`,
    label: `${topicHeading(t)} in ${p.name}`,
  }));

export function topicSpec(slug: string): LandingSpec | null {
  const t = topicBySlug(slug);
  if (!t) return null;
  const path = `/remote-jobs/${t.slug}`;
  const related = [
    {
      title: "Related categories",
      links: TOPICS.filter((o) => o.group === t.group && o.slug !== t.slug).map((o) => ({
        href: `/remote-jobs/${o.slug}`,
        label: topicHeading(o),
      })),
    },
    { title: "By location", links: placeLinks(t) },
  ];
  if (ROLES.includes(t.slug))
    related.push({
      title: "By skill",
      links: SKILLS.map((s) => ({ href: `${path}/${s}`, label: `${t.name} ${topicBySlug(s)!.name} jobs` })),
    });
  if (ROLES.includes(t.slug))
    related.push({ title: "Pay", links: [{ href: "/remote-salaries/" + slug, label: t.name + " salaries" }] });
  if (SKILLS.includes(t.slug))
    related.push({
      title: "By role",
      links: ROLES.map((r) => ({
        href: `/remote-jobs/${r}/${t.slug}`,
        label: `${topicBySlug(r)!.name} ${t.name} jobs`,
      })),
    });
  return {
    path,
    heading: topicHeading(t),
    subject: subjectOf(t),
    filter: topicFilter(t),
    trail: [...ROOT, [topicHeading(t), path]],
    related,
  };
}

export function placeSpec(slug: string): LandingSpec | null {
  const p = placeBySlug(slug);
  if (!p) return null;
  const path = `/remote-jobs/in/${p.slug}`;
  return {
    path,
    heading: `Remote jobs in ${p.name}`,
    subject: `remote roles open to people in ${p.name}`,
    filter: placeFilter(p),
    trail: [...ROOT, ["By country", "/remote-jobs/in"], [`Remote jobs in ${p.name}`, path]],
    note: `Postings mention ${p.name}; check each listing for residency or time-zone requirements.`,
    related: [
      ...(["germany", "austria", "switzerland"].includes(p.slug)
        ? [
            {
              title: "Auf Deutsch",
              links: [
                { href: "/homeoffice-jobs", label: "Homeoffice-Jobs" },
                { href: "/homeoffice-jobs/teilzeit", label: "Homeoffice-Jobs in Teilzeit" },
              ],
            },
          ]
        : []),
      {
        title: "Popular categories here",
        links: TOPICS.map((t) => ({
          href: `/remote-jobs/${t.slug}/in/${p.slug}`,
          label: `${topicHeading(t)} in ${p.name}`,
        })),
      },
      {
        title: "Other locations",
        links: PLACES.filter((o) => o.slug !== p.slug).map((o) => ({
          href: `/remote-jobs/in/${o.slug}`,
          label: `Remote jobs in ${o.name}`,
        })),
      },
    ],
  };
}

export function topicPlaceSpec(topic: string, place: string): LandingSpec | null {
  const t = topicBySlug(topic);
  const p: Place | undefined = placeBySlug(place);
  if (!t || !p) return null;
  const path = `/remote-jobs/${t.slug}/in/${p.slug}`;
  const heading = `${topicHeading(t)} in ${p.name}`;
  return {
    path,
    heading,
    subject: `${subjectOf(t)} open to people in ${p.name}`,
    filter: { ...topicFilter(t), ...placeFilter(p) },
    trail: [...ROOT, [topicHeading(t), `/remote-jobs/${t.slug}`], [heading, path]],
    note: `Check each listing for residency or time-zone requirements.`,
    related: [
      {
        title: `All ${topicHeading(t).toLowerCase()}`,
        links: [{ href: `/remote-jobs/${t.slug}`, label: topicHeading(t) }],
      },
      {
        title: `More remote jobs in ${p.name}`,
        links: [{ href: `/remote-jobs/in/${p.slug}`, label: `Remote jobs in ${p.name}` }],
      },
      { title: "Other locations", links: placeLinks(t, p.slug) },
    ],
  };
}

export function roleSkillSpec(role: string, skill: string): LandingSpec | null {
  const pair = roleSkill(role, skill);
  if (!pair) return null;
  const { role: r, skill: s } = pair;
  const path = `/remote-jobs/${r.slug}/${s.slug}`;
  const heading = `Remote ${r.name} ${s.name} jobs`;
  return {
    path,
    heading,
    subject: `remote ${r.name.toLowerCase()} roles that mention ${s.name}`,
    filter: { query: `${r.query} ${s.query}` },
    trail: [...ROOT, [topicHeading(r), `/remote-jobs/${r.slug}`], [heading, path]],
    related: [
      {
        title: `Other ${r.name} skills`,
        links: SKILLS.filter((o) => o !== s.slug).map((o) => ({
          href: `/remote-jobs/${r.slug}/${o}`,
          label: `${r.name} ${topicBySlug(o)!.name} jobs`,
        })),
      },
      { title: "Categories", links: [r, s].map((t) => ({ href: `/remote-jobs/${t.slug}`, label: topicHeading(t) })) },
    ],
  };
}

export function employerSpec(e: Employer | null, others: Employer[] = []): LandingSpec | null {
  if (!e) return null;
  const path = `/remote-jobs/at/${e.slug}`;
  // No remote openings: the page lists the hybrid and on-site ones, and search engines leave it out.
  const onsite = !e.count;
  const heading = `${onsite ? "Jobs" : "Remote jobs"} at ${e.name}`;
  return {
    path,
    heading,
    subject: `${onsite ? "hybrid and on-site" : "remote"} roles at ${e.name}`,
    noindex: onsite || undefined,
    filter: { employer: e.name },
    trail: [...ROOT, ["Companies hiring", "/remote-jobs/at"], [heading, path]],
    related: [
      {
        title: "Other companies hiring remotely",
        links: others
          .filter((o) => o.slug !== e.slug)
          .slice(0, 20)
          .map((o) => ({ href: `/remote-jobs/at/${o.slug}`, label: `${o.name} (${o.count})` })),
      },
    ],
  };
}

const hoursLinks = (except?: string) =>
  HOURS_PAIRS.filter((p) => pairPath(p) !== except).map((p) => ({ href: pairPath(p), label: pairHeading(p) }));

/** Remote jobs whose ad mentions visa sponsorship. The wording never promises it. */
export function visaSpec(): LandingSpec {
  const heading = "Remote jobs that mention visa sponsorship";
  return {
    path: VISA_PATH,
    heading,
    subject: "remote roles whose ad mentions visa sponsorship",
    filter: visaFilter,
    trail: [...ROOT, [heading, VISA_PATH]],
    note:
      "Each ad mentions visa sponsorship or visa support. That is what the ad says, not a promise: ask the employer what they offer for your country before you apply.",
    related: [{ title: "Working hours", links: hoursLinks() }],
  };
}

/** Remote jobs on one region's hours, open to people in one country (lib/workHours.ts). */
export function hoursSpec(hours: string, slug: string): LandingSpec | null {
  const p = findPair(hours, slug);
  if (!p) return null;
  const path = pairPath(p);
  const heading = pairHeading(p);
  return {
    path,
    heading,
    subject: `remote roles on ${hoursName(p.hours)} hours open to people in ${p.name}`,
    filter: pairFilter(p),
    trail: [...ROOT, ["Jobs by working hours", HOURS_HUB], [heading, path]],
    note: `Each ad names working hours between ${windowLabel(p.hours)} and is open worldwide, in ${p.name}'s region or in ${p.name}. Check each listing for contract and tax rules.`,
    related: [
      { title: "Other working hours", links: hoursLinks(path) },
      { title: "More", links: [{ href: VISA_PATH, label: "Remote jobs that mention visa sponsorship" }] },
    ],
  };
}
