import type { Metadata } from "next";
import { anchor } from "../PublicLegalPage";
import { PublicFrame } from "../PublicChrome";
import { HELP_FAQ, LAST_UPDATED, OPERATOR } from "@/figma/legal_content";
import { Ic } from "@/figma/icons";

export const metadata: Metadata = {
  title: "Help Centre | Remote AI Platform",
  description: "Answers to common questions about accounts, jobs, contracts and privacy on Remote AI Platform.",
  alternates: { canonical: "/help" },
};

export default function Page() {
  return (
    <PublicFrame>
      <header className="rap-pub-hero rap-page-hero">
        <h1 className="text-3xl font-bold sm:text-4xl">Help Centre</h1>
        <p className="mt-2 text-sm">Last updated: {LAST_UPDATED}</p>
        <p className="mt-2 text-sm">
          Contact:{" "}
          <a className="break-words text-brand underline" href={`mailto:${OPERATOR.contactEmail}`}>
            {OPERATOR.contactEmail}
          </a>
        </p>
      </header>
      <article className="rap-page-hero-lift rounded-xl bg-white p-4 sm:p-10">
        <nav aria-label="Help topics" className="rap-help-topics mt-6 rounded-lg border border-slate-200 p-4">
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
    </PublicFrame>
  );
}
