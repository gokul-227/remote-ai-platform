import Link from "@/components/QuietLink";
import { publicMetadata } from "@/lib/share";
import type { Metadata } from "next";
import { anchor } from "../PublicLegalPage";
import { faqJsonLd } from "@/lib/hubs";
import { JsonLd, PublicFrame } from "../PublicChrome";
import { HELP_FAQ, LAST_UPDATED } from "@/figma/legal_content";
import { Ic } from "@/figma/icons";
import { PublicWithRail } from "../PublicRail";
import { PublicDiscoveryHero } from "../PublicDiscoveryHero";

export const metadata: Metadata = publicMetadata({
  title: "Help center | Remote AI Platform",
  description: "Answers to common questions about accounts, jobs, contracts and privacy on Remote AI Platform.",
  path: "/help",
});

export default function Page() {
  return (
    <PublicFrame wide>
      <JsonLd data={faqJsonLd(HELP_FAQ.map(([q, a]) => ({ q, a })))} />
      <PublicDiscoveryHero art="help" eyebrow="Answers and support" title="Help center" description="Short answers about your account, jobs, contracts and privacy." stats={[]} links={[{ label: "Browse remote jobs", href: "/remote-jobs" }, { label: "Privacy and terms", href: "/legal" }]} />
      <PublicWithRail here="/help">
      <article className="rap-help">
        <h2>Find an answer</h2>
        {/* Native details: works without scripts, and a link to #an-answer opens it. */}
        {HELP_FAQ.map(([heading, answer], i) => (
          <details key={heading} name="help" data-tone={i % 5} suppressHydrationWarning>
            <summary>
              <span className="rap-help-mark" aria-hidden><Ic n="question" s={22} /></span>
              <h3>{heading}</h3>
            </summary>
            <p id={anchor(heading)}>{answer}</p>
          </details>
        ))}
        <p className="rap-help-more">
          Still stuck? <Link href="/contact">Write to us</Link> · Last updated {LAST_UPDATED}
        </p>
      </article>
      </PublicWithRail>
    </PublicFrame>
  );
}
