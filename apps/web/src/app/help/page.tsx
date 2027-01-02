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
      <PublicDiscoveryHero art="help" eyebrow="Answers and support" title="Help center" description="Find clear answers about accounts, jobs, contracts and privacy. If you need more help, contact our team." stats={[{ label: "Help topics", value: HELP_FAQ.length, icon: "question" }, { label: "Last updated", value: LAST_UPDATED, icon: "clock", tone: "purple" }]} links={[{ label: "Browse remote jobs", href: "/remote-jobs" }, { label: "Privacy and terms", href: "/legal" }]} />
      <PublicWithRail here="/help">
      <article className="policy-body">
        <nav aria-label="Help topics" className="rap-help-topics">
          <h2 className="font-semibold">Find an answer</h2>
          <ul className="mt-2 grid gap-x-6 sm:grid-cols-2">
            {HELP_FAQ.map(([heading]) => (
              <li key={heading}>
                <a
                  className="rap-help-topic inline-flex min-h-11 items-center py-2 text-sm text-brand underline"
                  href={`#${anchor(heading)}`}
                >
                  <span className="rap-help-topic-icon" aria-hidden>
                    <Ic n="right" s={16} />
                  </span>
                  {heading}
                </a>
              </li>
            ))}
          </ul>
        </nav>
        {HELP_FAQ.map(([heading, answer]) => (
          <section key={heading} id={anchor(heading)} className="mt-8 scroll-mt-6 break-words">
            <h2 className="text-xl font-semibold">{heading}</h2>
            <p className="mt-3 text-sm leading-relaxed text-slate-700">{answer}</p>
          </section>
        ))}
      </article>
      </PublicWithRail>
    </PublicFrame>
  );
}
