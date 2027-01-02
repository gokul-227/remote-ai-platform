import { PublicContact } from "./PublicContact";
import { PublicFrame } from "./PublicChrome";
import { LAST_UPDATED, isFact, type Section } from "@/figma/legal_content";
import { PublicDiscoveryHero } from "./PublicDiscoveryHero";
import Link from "@/components/QuietLink";

/** In-page anchor for a section heading ("Paid services" -> "paid-services"). */
export const anchor = (heading: string) =>
  heading
    .toLowerCase()
    .replace(/remote ai platform/g, "platform")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

/** Legal content uses the same operator facts as the application screens. */
export function PublicLegalPage({ title, sections }: { title: string; sections: Section[] }) {
  return (
    <PublicFrame>
      <PublicDiscoveryHero art="trust" eyebrow="Clear information about using the platform" title={title} description={`Read it section by section below, or jump to a section from “On this page”. Last updated ${LAST_UPDATED}. If anything is unclear, contact our team.`} stats={[{ label: "Sections", value: sections.length, icon: "file" }, { label: "Updated", value: LAST_UPDATED, icon: "clock", tone: "purple" }]} links={[{ label: "Help center", href: "/help" }, { label: "Remote jobs", href: "/remote-jobs" }]} />
      <div className="rap-legal-layout">
        <aside className="rap-legal-index"><div className="rap-legal-index-title"><span><span className="rap-widget-icon" data-tone="blue">☷</span></span><div><b>On this page</b><small>{sections.length} sections</small></div></div><nav aria-label="On this page">
          {sections.map(({ h }, index) => <a key={h} href={`#${anchor(h)}`}><span data-tone={index % 4} aria-hidden="true">{index + 1}</span>{h}</a>)}
        </nav><div className="rap-legal-contact"><b>Need a hand?</b><p>Our team can help clarify a section.</p><PublicContact /></div><div className="rap-legal-related"><Link href="/privacy">Privacy</Link><Link href="/terms">Terms</Link><Link href="/help">Help</Link></div></aside>
        <article className="policy-body">
        {sections.map((section, index) => (
          <section key={section.h} id={anchor(section.h)} className={`rap-legal-section mt-6 tone-${index % 4}`}>
            <h2 className="text-[17px] font-semibold">{section.h}</h2>
            <div className="mt-3 space-y-3 text-sm leading-relaxed text-slate-700">
              {section.body.map((block, index) =>
                Array.isArray(block) ? (
                  <ul key={index} className="list-disc space-y-2 pl-5">
                    {block.map((text) => (
                      <li key={text}>{text}</li>
                    ))}
                  </ul>
                ) : isFact(block) ? (
                  <p key={index}>
                    <strong>{block.label}: </strong>
                    {block.fact}
                  </p>
                ) : (
                  <p key={index}>{block}</p>
                ),
              )}
            </div>
          </section>
        ))}
      </article>
      </div>
    </PublicFrame>
  );
}
