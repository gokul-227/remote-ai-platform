import Link from "next/link";
import { notFound } from "next/navigation";
import { snapshot } from "@/lib/landingSnapshot";
import { socialMetadata } from "@/lib/share";
import { SITE_URL } from "@/lib/site";
import { PublicFrame, JsonLd } from "../../PublicChrome";
import { PublicWithRail, ToolsCard } from "../../PublicRail";
import { tools } from "../catalogue";
import { TextTool, SalaryTool } from "../Tools";

export const revalidate = 900;
// Read the live salary snapshot on first request, even when the API is offline during the build.
export const generateStaticParams = () =>
  tools.filter((t) => t.slug !== "salary-explorer").map((t) => ({ tool: t.slug }));
type Props = { params: Promise<{ tool: string }> };
async function details({ params }: Props) {
  const { tool } = await params;
  const t = tools.find((t) => t.slug === tool);
  if (!t) notFound();
  return { ...t, path: "/tools/" + tool };
}
export async function generateMetadata(props: Props) {
  const t = await details(props);
  return { title: t.title, description: t.description, alternates: { canonical: t.path }, ...socialMetadata(t) };
}
export default async function Page(props: Props) {
  const t = await details(props);
  const data = t.slug === "salary-explorer" ? await snapshot() : null;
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
          url: (SITE_URL || "https://remoteaiplatform.com") + t.path,
          isAccessibleForFree: true,
        }}
      />
      <PublicWithRail here={t.path} extra={<ToolsCard current={t.slug} />}>
        <div className="flex items-center gap-4 rounded-3xl bg-gradient-to-br from-blue-900 to-indigo-700 p-6 text-white">
          <div>
            <p className="mb-2 text-sm font-bold tracking-wider text-cyan-100">CAREER TOOLS · NO LOGIN</p>
            <h1 className="text-3xl font-bold">{t.title}</h1>
            <p className="mt-3">{t.description}</p>
          </div>
          <svg aria-hidden="true" viewBox="0 0 120 120" className="hidden w-32 shrink-0 sm:block">
            <circle cx="60" cy="60" r="58" fill="#534bd0" />
            <rect x="22" y="16" width="72" height="88" rx="12" fill="white" transform="rotate(-8 60 60)" />
            <path d="M37 45l39-6M40 60l27-4M42 75l16-2" stroke="#2261da" strokeWidth="7" strokeLinecap="round" />
            <circle cx="86" cy="81" r="25" fill="#62efd1" />
            <path d="M74 81l8 8 15-17" stroke="#17396d" strokeWidth="6" fill="none" />
          </svg>
        </div>
        <div className="my-5 rounded-2xl border border-slate-200 bg-surface p-5 shadow-sm">
          {t.slug === "salary-explorer" ? (
            <SalaryTool groups={data?.explorer} updated={data?.updated} />
          ) : (
            <TextTool resume={t.slug === "resume-checker"} />
          )}
        </div>
        <nav aria-label="Related tools and jobs" className="flex flex-wrap gap-4 font-semibold text-link">
          {tools
            .filter((other) => other.slug !== t.slug)
            .map((other) => (
              <Link key={other.slug} href={"/tools/" + other.slug}>
                {other.title}
              </Link>
            ))}
          <Link href="/remote-jobs">Browse remote jobs</Link>
          <Link href="/remote-jobs/in">Jobs by country</Link>
        </nav>
        <section aria-labelledby="tool-how" className="mt-6 grid gap-3 sm:grid-cols-3">
          <h2 id="tool-how" className="sr-only">
            How it works
          </h2>
          {(t.slug === "salary-explorer"
            ? [
                ["1", "Pick a role and place", "Choose from roles and locations with enough recent postings."],
                ["2", "Read the median", "Medians come from advertised pay in remote postings from the last 90 days."],
                ["3", "Check the listings", "Open matching jobs to see the full range and the employer's own terms."],
              ]
            : t.slug === "job-keywords"
              ? [
                  ["1", "Paste a job description", "Your text stays in this browser tab."],
                  [
                    "2",
                    "Review frequent terms",
                    "Check which skills and responsibilities the posting mentions most often.",
                  ],
                  ["3", "Compare your resume", "Use the resume checker to see which terms you already mention."],
                ]
              : [
                  ["1", "Paste or choose a file", "Text and files are read in this browser tab and never uploaded."],
                  ["2", "Get clear checks", "Each check explains what it looked for and how to improve it."],
                  [
                    "3",
                    "Use it for real roles",
                    "Compare with live remote jobs, then create a free profile if you like.",
                  ],
                ]
          ).map(([n, head, body]) => (
            <div key={n} className="rap-rail-card">
              <p className="text-sm font-bold text-link">Step {n}</p>
              <h3 className="mt-1 font-bold">{head}</h3>
              <p className="mt-1 text-sm text-slate-600">{body}</p>
            </div>
          ))}
        </section>
      </PublicWithRail>
    </PublicFrame>
  );
}
