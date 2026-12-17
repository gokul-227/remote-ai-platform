import { PublicContact } from "./PublicContact";
import { PublicFrame } from "./PublicChrome";
import { LAST_UPDATED, isFact, type Section } from "@/figma/legal_content";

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
      <header className="rap-pub-hero rap-page-hero">
        <h1 className="text-3xl font-bold sm:text-4xl">{title}</h1>
        <p className="mt-2 text-sm">Last updated: {LAST_UPDATED}</p>
        <p className="mt-2 text-sm">
          Contact: <PublicContact />
        </p>
      </header>
      <article className="rap-page-hero-lift rounded-xl bg-white p-4 sm:p-8">
        {sections.length > 2 && (
          <details className="rap-public-contents">
            <summary>On this page</summary>
            <nav aria-label="On this page">
              {sections.map(({ h }) => (
                <a key={h} href={`#${anchor(h)}`}>
                  {h}
                </a>
              ))}
            </nav>
          </details>
        )}
        {sections.map((section) => (
          <section key={section.h} id={anchor(section.h)} className="mt-6">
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
    </PublicFrame>
  );
}
