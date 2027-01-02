import Link from "@/components/QuietLink";
import type { Metadata } from "next";
import { PageHero } from "@/components/PageHero";
import { socialMetadata } from "@/lib/share";
import { SITE_URL } from "@/lib/site";
import { JsonLd, PublicFrame } from "../../PublicChrome";
import { PublicWithRail, ToolsCard } from "../../PublicRail";
import { tools } from "../catalogue";
import { ScamCheck } from "../ScamCheck";
import { SOURCES } from "../scam";

const t = tools.find((x) => x.slug === "job-scam-check")!;
const path = "/tools/job-scam-check";

export const metadata: Metadata = {
  title: t.title,
  description: t.description,
  alternates: { canonical: path },
  ...socialMetadata({ title: t.title, description: t.description, path }),
};

export default function ScamCheckPage() {
  return (
    <PublicFrame wide>
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "WebApplication",
          name: t.title,
          description: t.description,
          applicationCategory: "BusinessApplication",
          operatingSystem: "Web",
          url: (SITE_URL || "https://remoteaiplatform.com") + path,
          isAccessibleForFree: true,
        }}
      />
      <PublicWithRail here={path} extra={<ToolsCard current={t.slug} />}>
        <PageHero
          id="tool-title"
          art={t.art}
          cat={t.cat}
          eyebrow="Free tool · no sign-in needed"
          title="Is this remote job real?"
          sub="Tap what you noticed. You get an answer at once."
        />
        <ScamCheck />
        <section aria-labelledby="scam-sources" className="mt-6">
          <h2 id="scam-sources" className="text-xl font-bold">
            Where the warning signs come from
          </h2>
          <ul className="mt-2 list-disc pl-5">
            {Object.values(SOURCES).map((s) => (
              <li key={s.url}>
                <a className="underline" href={s.url} target="_blank" rel="noopener noreferrer">
                  {s.name}
                </a>
              </li>
            ))}
          </ul>
          <p className="mt-2">
            If you think you met a scam, report it to the job board where you found it and to the fraud centre in your
            country.
          </p>
        </section>
        <nav aria-label="Related tools and jobs" className="mt-6 flex flex-wrap gap-4 font-semibold text-link">
          {tools
            .filter((other) => other.slug !== t.slug)
            .map((other) => (
              <Link key={other.slug} href={"/tools/" + other.slug}>
                {other.title}
              </Link>
            ))}
          <Link href="/remote-jobs">Browse remote jobs</Link>
        </nav>
      </PublicWithRail>
    </PublicFrame>
  );
}
