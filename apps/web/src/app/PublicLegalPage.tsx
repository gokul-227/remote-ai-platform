import { PublicFrame } from "./PublicChrome";
import { LAST_UPDATED, OPERATOR, isFact, type Section } from "@/figma/legal_content";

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
      <article className="rounded-xl border border-slate-200 bg-white p-4 sm:p-8">
        <h1 className="text-2xl font-bold">{title}</h1>
        <p className="mt-2 text-sm text-slate-500">Last updated: {LAST_UPDATED}</p>
        <p className="mt-2 text-sm text-slate-600">
          Contact:{" "}
          <a className="text-brand underline" href={`mailto:${OPERATOR.contactEmail}`}>
            {OPERATOR.contactEmail}
          </a>
        </p>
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
