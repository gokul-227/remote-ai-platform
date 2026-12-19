import type { Metadata } from "next";
import Link from "next/link";
import { GUIDES } from "@/lib/guides";
import { SITE_URL } from "@/lib/site";
import { breadcrumbJsonLd } from "@/lib/brand";
import { JsonLd, PublicFrame } from "../PublicChrome";
import { GuideCoverArt } from "@/components/Illustrations";
import { PublicWithRail } from "../PublicRail";
import { PublicDiscoveryHero } from "../PublicDiscoveryHero";

export const revalidate = 3600;

export const metadata: Metadata = {
  title: "Remote work guides | Remote AI Platform",
  description:
    "Guides to finding remote work, remote pay by role and seniority, and location and time-zone rules, based on live job listings.",
  alternates: { canonical: "/guides" },
};

const trail: [string, string][] = [
  ["Remote AI Platform", "/"],
  ["Guides", "/guides"],
];

export default function GuidesIndex() {
  const site = SITE_URL || "https://remoteaiplatform.com";
  return (
    <PublicFrame wide>
      <PublicDiscoveryHero eyebrow="Practical advice for remote work" title="Make your next move with confidence." breadcrumbs={trail} description="Browse clear guides about finding roles, understanding pay and checking location requirements." stats={[{ label: "Published guides", value: GUIDES.length, icon: "file" }, { label: "Topics", value: "Jobs · pay · locations", icon: "layers", tone: "purple" }]} links={[{ label: "Browse remote jobs", href: "/remote-jobs" }, { label: "See companies hiring", href: "/remote-jobs/at" }]} />
      <PublicWithRail here="/guides">
      <ul className="rap-guide-grid">
        {GUIDES.map((g, i) => (
          <li key={g.slug} className="rap-guide-card overflow-hidden rounded-xl bg-white">
            <GuideCoverArt variant={i} />
            <div className="p-5">
            <Link href={`/guides/${g.slug}`} className="text-lg font-semibold text-brand hover:underline">
              {g.title}
            </Link>
            <p className="mt-1 text-sm text-slate-600">{g.description}</p>
            </div>
          </li>
        ))}
      </ul>
      </PublicWithRail>
      <JsonLd data={breadcrumbJsonLd(site, trail)} />
    </PublicFrame>
  );
}
