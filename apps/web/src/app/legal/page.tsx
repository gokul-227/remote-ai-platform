import { publicMetadata } from "@/lib/share";
import { PublicContact } from "../PublicContact";
import type { Metadata } from "next";
import Link from "@/components/QuietLink";
import { Ic } from "@/figma/icons";
import { PublicFrame } from "../PublicChrome";
import { PublicDiscoveryHero } from "../PublicDiscoveryHero";
import { LAST_UPDATED, LEGAL_PAGES } from "@/figma/legal_content";

export const metadata: Metadata = publicMetadata({
  title: "Legal | Remote AI Platform",
  description:
    "Terms, privacy, cookie, community, employer, copyright, security and accessibility policies for Remote AI Platform.",
  path: "/legal",
});

const LOOK: Record<string, [icon: string, tone: number]> = {
  "/terms": ["file", 0],
  "/privacy": ["lock", 3],
  "/cookies": ["layers", 1],
  "/community-guidelines": ["users", 4],
  "/employer-terms": ["briefcase", 0],
  "/copyright": ["flag", 1],
  "/security": ["bug", 4],
  "/accessibility": ["eye", 3],
  "/trust": ["shieldcheck", 2],
  "/impressum": ["mail", 0],
};

export default function Page() {
  return (
    <PublicFrame wide>
      <PublicDiscoveryHero
        art="trust"
        eyebrow="Policies for using Remote AI Platform"
        title="Legal"
        description="Every policy in one place, in plain words."
        stats={[{ label: "Last updated", value: LAST_UPDATED, icon: "clock", tone: "purple" }]}
      />
      <ul className="rap-legal-cards">
        {LEGAL_PAGES.map((p) => {
          const [icon, tone] = LOOK[p.href] ?? ["file", 0];
          return (
            <li key={p.href}>
              <Link href={p.href} className="rap-pub-card rap-pub-pillar rap-notfound-link">
                <span className="rap-pub-pillar-icon" data-tone={tone} aria-hidden>
                  <Ic n={icon} s={22} />
                </span>
                <span>
                  <b>{p.title}</b>
                  <span>{p.summary}</span>
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
      <p className="mt-6 text-slate-700">
        Questions about any of them: <PublicContact />
      </p>
    </PublicFrame>
  );
}
