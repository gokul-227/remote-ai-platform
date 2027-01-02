import Link from "@/components/QuietLink";
import type { Metadata } from "next";
import { publicMetadata } from "@/lib/share";
import { PublicFrame } from "../PublicChrome";
import { PageHero } from "@/components/PageHero";
import { Art } from "@/components/Art";
import { tools } from "./catalogue";

export const metadata: Metadata = publicMetadata({
  title: "Free career tools for remote work | Remote AI Platform",
  description:
    "Free tools that run in your browser: check your resume against a job, explore remote salaries, and find the keywords in a job description.",
  path: "/tools",
});

/** The free tools, in one place (visitors reached /tools and found nothing). */
export default function ToolsIndex() {
  return (
    <PublicFrame wide>
      <PageHero
        id="tools-title"
        art="tools"
        eyebrow="Free · no sign-in needed"
        title="Free career tools"
        sub="Check your resume, compare remote pay and read a job description the way a recruiter does. Your text stays in your browser."
      />
      <ul className="rap-tool-grid">
        {tools.map((t) => (
          <li key={t.slug}>
            <Link href={`/tools/${t.slug}`} className="rap-tool-card rap-lift" data-cat={t.cat}>
              <Art name={t.art} className="rap-tool-art" />
              <span className="rap-tool-copy">
                <span className="rap-cat-chip">{t.short}</span>
                <b>{t.title}</b>
                <span>{t.description}</span>
                <span className="rap-tool-go">
                  Open tool <span aria-hidden="true">→</span>
                </span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
      <section className="rap-tool-next" aria-labelledby="tools-next">
        <h2 id="tools-next">Ready to use it on a real job?</h2>
        <p>Browse open remote roles, or create a free profile to get jobs matched to your skills.</p>
        <div>
          <Link className="rap-hero-btn" href="/remote-jobs">Browse remote jobs</Link>
          <Link className="rap-hero-btn rap-hero-btn-ghost" href="/#register">Create free account</Link>
        </div>
      </section>
    </PublicFrame>
  );
}
