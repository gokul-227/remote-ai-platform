import { connection } from "next/server";
import type { Metadata } from "next";
import Link from "next/link";
import { OPERATOR } from "@/figma/legal_content";
import { AppEntry } from "./AppEntry";
import { SITE_URL } from "@/lib/site";
import { organizationJsonLd, websiteJsonLd } from "@/lib/brand";
import { fetchLandingJobs, fetchLandingStats, newLabel, topicHeading, totalLabel } from "@/lib/landing";
import { APPLY_FAQ, LOCATION_FAQ, landingFaq, livePlaces, liveTopics } from "@/lib/hubs";
import { JsonLd, PublicFooter, SiteNav } from "./PublicChrome";
import { JobList } from "./remote-jobs/JobList";
import { FaqSection } from "./Faq";
import { Ic } from "@/figma/icons";
import { GUIDES } from "@/lib/guides";
import { GuideCoverArt, RemoteGlobeIllustration, StepIllustration } from "@/components/Illustrations";

const fmt = (n: number) => n.toLocaleString("en-US");

const PLACE_FLAGS: Record<string, string> = {
  usa: "🇺🇸",
  "united-states": "🇺🇸",
  uk: "🇬🇧",
  "united-kingdom": "🇬🇧",
  canada: "🇨🇦",
  germany: "🇩🇪",
  kenya: "🇰🇪",
  india: "🇮🇳",
  nigeria: "🇳🇬",
  "south-africa": "🇿🇦",
  australia: "🇦🇺",
  france: "🇫🇷",
  netherlands: "🇳🇱",
  spain: "🇪🇸",
  brazil: "🇧🇷",
  philippines: "🇵🇭",
  singapore: "🇸🇬",
  ireland: "🇮🇪",
  poland: "🇵🇱",
  portugal: "🇵🇹",
  sweden: "🇸🇪",
  europe: "🇪🇺",
  africa: "🌍",
  worldwide: "🌐",
  global: "🌐",
};
const placeFlag = (slug: string) => PLACE_FLAGS[slug.toLowerCase()] || "🌍";

export async function generateMetadata(): Promise<Metadata> {
  const stats = await fetchLandingStats({});
  const n = stats?.total && !stats.total_capped ? `${fmt(stats.total)} ` : "";
  const title = `Remote Jobs: ${n}work from home jobs and remote work | Remote AI Platform`;
  const description =
    `Find remote jobs and work from home jobs from employers and job boards` +
    (stats?.total && !stats.total_capped ? `: ${fmt(stats.total)} open now` : "") +
    (stats?.new_last_7_days && !stats.new_last_7_days_capped ? `, ${fmt(stats.new_last_7_days)} new this week` : "") +
    ". Browse by role, country and company. Free to join.";
  return {
    title: { absolute: title },
    description,
    alternates: { canonical: "/" },
    openGraph: { title, description, url: "/", siteName: "Remote AI Platform", type: "website" },
  };
}

/** The five pillars (docs/transformation/PRODUCT_POSITIONING.md); every line is true of the product today. */
const PILLARS = [
  {
    name: "Discover",
    href: "/remote-jobs",
    action: "Explore roles",
    icon: "search",
    tone: 0,
    title: "Opportunities that fit, with reasons",
    text: "Remote, hybrid and onsite jobs and freelance work, each with the factors behind the match.",
  },
  {
    name: "Connect",
    href: "/people",
    action: "Find people",
    icon: "users",
    tone: 7,
    title: "The people work comes from",
    text: "Profiles, messages, groups and events with the professionals and companies you work with.",
  },
  {
    name: "Work",
    href: "/remote-jobs/freelance",
    action: "Find freelance work",
    icon: "briefcase",
    tone: 1,
    title: "Agree the work, clearly",
    text: "Proposals, contracts and milestones that both sides can see.",
  },
  {
    name: "Collaborate",
    href: "#workspace",
    action: "Open workspace",
    icon: "board",
    tone: 4,
    title: "Deliver in the same place",
    text: "Boards, timelines, documents, spreadsheets, slides, files and meetings for the team you hired or joined.",
  },
  {
    name: "Intelligence",
    href: "#assistant",
    action: "Explore AI assistant",
    icon: "spark",
    tone: 2,
    title: "AI that explains itself",
    text: "Resume-assisted profiles, explainable job matching and an assistant for your everyday work.",
  },
] as const;

const chip = "inline-flex rounded-md bg-slate-100 px-4 py-2 text-sm font-semibold hover:bg-slate-200";

export default async function Home() {
  await connection();
  const [stats, latest, topics, places] = await Promise.all([
    fetchLandingStats({}),
    fetchLandingJobs({}),
    liveTopics(),
    livePlaces(),
  ]);
  const site = SITE_URL || "https://remoteaiplatform.com";
  const count = (n: number) => (n ? ` (${fmt(n)})` : "");
  const faqs = [...landingFaq("remote jobs", stats).filter((f) => f !== APPLY_FAQ), LOCATION_FAQ, APPLY_FAQ];
  return (
    <AppEntry>
      <div className="rap-public rap-public-home min-h-screen text-charcoal">
        <a className="rap-public-skip" href="#main">
          Skip to content
        </a>
        <SiteNav home />
        <main id="main" tabIndex={-1} className="mx-auto max-w-6xl px-4 py-4 sm:px-5">
          <section className="rap-home-discovery rap-home-vivid">
            <div>
              <span className="rap-home-eyebrow">A world of work, connected</span>
              <h1 className="font-bold">Find your next remote job.</h1>
              <p className="mt-3 max-w-xl text-[17px] leading-6 text-slate-600">
                Search by role, skill or company.
                {stats?.total && !stats.total_capped ? ` Explore ${fmt(stats.total)} open remote roles.` : ""}
              </p>
              <form action="/remote-jobs" method="get" role="search" className="rap-pub-search mt-6 max-w-xl">
                <label htmlFor="home-q" className="sr-only">
                  Search remote jobs
                </label>
                <input
                  id="home-q"
                  name="q"
                  type="search"
                  placeholder="Role, skill or company"
                  className="min-w-0 flex-1"
                />
                <button type="submit">Search</button>
              </form>
              {stats?.total && !stats.total_capped ? (
                <dl className="rap-pub-stats mt-6" aria-label="Live numbers">
                  <div>
                    <dt>Open remote roles</dt>
                    <dd>{totalLabel(stats)}</dd>
                  </div>
                  {stats.new_last_7_days && !stats.new_last_7_days_capped ? (
                    <div>
                      <dt>New this week</dt>
                      <dd>{newLabel(stats)}</dd>
                    </div>
                  ) : null}
                  <div>
                    <dt>To join</dt>
                    <dd>Free</dd>
                  </div>
                </dl>
              ) : null}
              {topics.length > 0 && (
                <ul className="rap-pub-chips mt-5" aria-label="Popular searches">
                  {topics.slice(0, 6).map(({ item: t }) => (
                    <li key={t.slug}>
                      <Link href={`/remote-jobs/${t.slug}`}>{topicHeading(t)}</Link>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <div className="text-center">
              <RemoteGlobeIllustration />
              <h2 className="text-xl font-bold">Join Remote AI Platform</h2>
              <p className="mt-3 text-slate-600">Build your career and find the people and tools to move work forward.</p>
              <ul className="rap-home-benefits">
                <li><span data-tone="1"><Ic n="bookmark" s={17} /></span> Save jobs that fit your goals</li>
                <li><span data-tone="2"><Ic n="users" s={17} /></span> Meet professionals in your field</li>
                <li><span data-tone="4"><Ic n="board" s={17} /></span> Organise work with your team</li>
              </ul>
              <a href="#register" className="rap-pub-cta mt-4">
                Create your free account
              </a>
              <p className="mt-3 text-center text-sm text-slate-600">
                Hiring?{" "}
                <a href="#register" className="font-semibold text-brand underline">
                  Post a job or find a freelancer
                </a>{" "}
                with the same free account.
              </p>
              <p className="mt-3 text-center text-sm text-slate-600">
                Already a member?{" "}
                <a href="#login" className="font-semibold text-brand underline">
                  Sign in to your account
                </a>
              </p>
            </div>
          </section>

          <section className="rap-home-discovery-grids" aria-label="Explore work">
            <div className="rap-home-explore-block">
              <div className="rap-home-section-heading"><span data-tone="blue"><Ic n="briefcase" s={20} /></span><div><h2>Explore roles</h2><p>Browse real job categories</p></div></div>
              <div className="rap-home-tile-grid">
                {topics.slice(0, 8).map(({ item: t, total }) => (
                  <Link key={t.slug} href={`/remote-jobs/${t.slug}`} className="rap-home-explore-tile">
                    <span data-tone={t.slug.length % 5}><Ic n="search" s={16} /></span>
                    <span className="rap-home-tile-copy">
                      <b>{topicHeading(t)}</b>
                      {total ? <small>{fmt(total)} roles</small> : null}
                    </span>
                  </Link>
                ))}
                {!topics.length && <Link href="/remote-jobs" className="rap-home-explore-tile"><span data-tone="0"><Ic n="search" s={16} /></span><span className="rap-home-tile-copy"><b>Browse all remote jobs</b></span></Link>}
              </div>
            </div>
            <div className="rap-home-explore-block">
              <div className="rap-home-section-heading"><span data-tone="green"><Ic n="globe" s={20} /></span><div><h2>Work from anywhere</h2><p>Explore jobs by location</p></div></div>
              <div className="rap-home-country-grid">
                {places.slice(0, 6).map(({ item: place, total }) => (
                  <Link key={place.slug} href={`/remote-jobs/in/${place.slug}`} className="rap-home-country-tile">
                    <span aria-hidden="true">{placeFlag(place.slug)}</span>
                    <b>{place.name}</b>
                    <small>{total ? `${fmt(total)} roles` : "See open roles"}</small>
                  </Link>
                ))}
                {!places.length && <Link href="/remote-jobs/in" className="rap-home-country-tile"><span aria-hidden="true">🌍</span><b>Explore locations</b><small>Browse by country</small></Link>}
              </div>
              <div className="rap-home-worktypes" aria-label="Explore work types">
                {["full-time", "part-time", "contract", "freelance"].map((type, i) => <Link key={type} href={`/remote-jobs?job_type=${type}`}><span data-tone={i}><Ic n={i === 3 ? "spark" : i === 2 ? "file" : i === 1 ? "clock" : "briefcase"} s={14} /></span>{type === "full-time" ? "Full-time" : type === "part-time" ? "Part-time" : type[0].toUpperCase() + type.slice(1)}</Link>)}
              </div>
            </div>
          </section>

          <section className="rap-home-latest mt-8" aria-labelledby="latest">
            <div className="rap-home-section-heading"><span data-tone="blue"><Ic n="zap" s={20} /></span><div><h2 id="latest">Latest remote jobs</h2><p>Fresh openings from verified listings</p></div></div>
            {latest.unavailable ? (
              <form method="get" action="/" role="alert">
                We couldn’t load the latest jobs.{" "}
                <button className="text-brand underline min-h-11" type="submit">
                  Try again
                </button>
              </form>
            ) : (
              <JobList jobs={latest.jobs.slice(0, 6)} />
            )}
            <Link href="/remote-jobs" className="rap-home-see-all mt-4">
              See all{!latest.unavailable && latest.total != null && !latest.capped ? ` ${fmt(latest.total)}` : ""} remote jobs <Ic n="right" s={16} />
            </Link>
          </section>

          {stats?.top_companies?.length ? (
            <section className="rap-home-companies" aria-labelledby="hiring-companies">
              <div className="rap-home-section-heading"><span data-tone="green"><Ic n="building" s={20} /></span><div><h2 id="hiring-companies">Companies hiring now</h2><p>Employers with live roles in the job listings</p></div></div>
              <div className="rap-home-company-grid">
                {stats.top_companies.slice(0, 6).map((company, i) => <Link key={company.name} href={`/remote-jobs/at/${encodeURIComponent(company.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, ""))}`} className="rap-home-company-card"><span data-tone={i % 5}>{company.name.slice(0, 1).toUpperCase()}</span><div><b>{company.name}</b><small>{company.count.toLocaleString("en-US")} {company.count === 1 ? "open role" : "open roles"}</small></div><Ic n="right" s={17} /></Link>)}
              </div>
            </section>
          ) : null}

          <section className="rap-home-guides" aria-labelledby="home-guides">
            <div className="rap-home-section-heading"><span data-tone="purple"><Ic n="file" s={20} /></span><div><h2 id="home-guides">Practical remote work guides</h2><p>Clear advice backed by current job listing data</p></div></div>
            <div className="rap-home-guide-grid">
              {GUIDES.slice(0, 3).map((guide, i) => (
                <Link key={guide.slug} href={`/guides/${guide.slug}`} className="rap-home-guide-card rap-home-guide-visual">
                  <GuideCoverArt variant={i} />
                  <div className="rap-home-guide-body">
                    <b>{guide.title}</b>
                    <p>{guide.description}</p>
                    <small>Read guide <span aria-hidden="true">→</span></small>
                  </div>
                </Link>
              ))}
            </div>
          </section>

          <section className="rap-home-steps" aria-labelledby="home-steps">
            <div className="rap-home-section-heading"><span data-tone="blue"><Ic n="spark" s={20} /></span><div><h2 id="home-steps">A simpler way to move work forward</h2><p>One account for finding work and working together</p></div></div>
            <ol className="rap-home-step-grid">
              <li><span className="rap-home-step-art"><StepIllustration step={1} /></span><small>Step 1</small><h3>Find your next opportunity</h3><p>Search live remote roles, compare details and save jobs to revisit.</p></li>
              <li><span className="rap-home-step-art"><StepIllustration step={2} /></span><small>Step 2</small><h3>Meet your people</h3><p>Build professional connections and find the right people for the work.</p></li>
              <li><span className="rap-home-step-art"><StepIllustration step={3} /></span><small>Step 3</small><h3>Get work done together</h3><p>Use shared projects, files, documents and conversations with your team.</p></li>
            </ol>
          </section>

          <section className="mt-6" aria-labelledby="pillars">
            <h2 id="pillars" className="text-2xl font-bold">
              What you can do with one account
            </h2>
            <p className="mt-2 max-w-3xl text-slate-600">
              Apply for remote, hybrid or onsite roles. You can also hire people for your team.
            </p>
            <ul className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
              {PILLARS.map((p) => (
                <li key={p.name} className="rap-pub-card rap-pub-pillar p-4">
                  <span className="rap-pub-pillar-icon" data-tone={p.tone} aria-hidden>
                    <Ic n={p.icon} s={22} />
                  </span>
                  <p className="mt-3 text-sm font-semibold uppercase tracking-wide text-brand">{p.name}</p>
                  <h3 className="mt-1 font-bold">{p.title}</h3>
                  <p className="mt-2 text-sm text-slate-600">{p.text}</p>
                  <a className="rap-pillar-link" href={p.href}>
                    {p.action} <span aria-hidden="true">→</span>
                  </a>
                </li>
              ))}
            </ul>
          </section>

          <section className="rap-pub-band mt-6" aria-labelledby="band">
            <div className="rap-pub-band-copy">
              <h2 id="band" className="text-2xl font-bold">
                Your remote workday, in one account
              </h2>
              <p className="mt-3">
                Apply for jobs, message the people you work with, sign contracts and run the project on boards and in
                documents, without switching tools.
              </p>
              <a href="#register" className="rap-pub-cta mt-6">
                Join Remote AI Platform
              </a>
            </div>
          </section>

          <details className="mt-6 border-t border-slate-200 pt-6">
            <summary className="cursor-pointer font-semibold text-brand">Explore jobs by role and country</summary>
            <section className="mt-6">
              <h2 className="text-2xl font-bold">Remote jobs by role</h2>
              <ul className="mt-5 flex flex-wrap gap-2">
                {!topics.length && <li>No suggestions available right now.</li>}
                {topics.slice(0, 12).map(({ item: t, total }) => (
                  <li key={t.slug}>
                    <Link href={`/remote-jobs/${t.slug}`} className={chip}>
                      {topicHeading(t)}
                      {count(total)}
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
            <section className="mt-10">
              <h2 className="text-2xl font-bold">Remote jobs by country</h2>
              <ul className="mt-5 flex flex-wrap gap-2">
                {!places.length && <li>No suggestions available right now.</li>}
                {places.slice(0, 10).map(({ item: p, total }) => (
                  <li key={p.slug}>
                    <Link href={`/remote-jobs/in/${p.slug}`} className={chip}>
                      Remote jobs in {p.name}
                      {count(total)}
                    </Link>
                  </li>
                ))}
              </ul>
              <Link href="/remote-jobs/in" className="mt-5 inline-block font-semibold text-brand underline">
                All countries and regions →
              </Link>
            </section>
          </details>
          <details className="mt-8 border-t border-slate-200 pt-6">
            <summary className="cursor-pointer font-semibold text-brand">Questions about finding remote work</summary>
            <FaqSection faqs={faqs} title="Remote jobs: common questions" />
          </details>
        </main>
        <PublicFooter />
        <JsonLd data={[organizationJsonLd(site, OPERATOR.contactEmail), websiteJsonLd(site)]} />
      </div>
    </AppEntry>
  );
}
