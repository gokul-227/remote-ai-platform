import Link from "next/link";
import type { Metadata } from "next";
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
        <div className="rap-v4-card rounded-lg bg-surface p-6 shadow-sm">
          <p className="mb-1 text-sm font-semibold text-slate-600">Career tools · no sign-in needed</p>
          <h1 className="text-3xl font-bold">{t.title}</h1>
          <p className="mt-3">{t.description}</p>
        </div>
        <div className="my-5 rounded-2xl border border-slate-200 bg-surface p-5 shadow-sm">
          <ScamCheck />
        </div>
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
