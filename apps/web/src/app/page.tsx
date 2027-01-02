import { connection } from "next/server";
import type { Metadata } from "next";
import Link from "@/components/QuietLink";
import { OPERATOR } from "@/figma/legal_content";
import { AppEntry } from "./AppEntry";
import { SITE_URL } from "@/lib/site";
import { organizationJsonLd, websiteJsonLd } from "@/lib/brand";
import { countLabel, fetchLandingJobs, fetchLandingStats, newLabel, topicHeading, totalLabel } from "@/lib/landing";
import { APPLY_FAQ, LOCATION_FAQ, landingFaq, livePlaces, liveTopics } from "@/lib/hubs";
import { JsonLd, PublicFooter, SiteNav } from "./PublicChrome";
import { JobList } from "./remote-jobs/JobList";
import { FaqSection } from "./Faq";
import { Ic } from "@/figma/icons";
import { GUIDES } from "@/lib/guides";

const fmt = (n: number) => n.toLocaleString("en-US");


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
    // The page is in English, so its first examples are ads in English; every job stays in the full list.
    fetchLandingJobs({ remote: true, language: "en" }).then((r) => (r.jobs.length ? r : fetchLandingJobs({}))),
    liveTopics(),
    livePlaces(),
  ]);
  const site = SITE_URL || "https://remoteaiplatform.com";
  // A capped total means "at least this many": show it as 10,000+, never as an exact figure.
  const count = (n: number, capped?: boolean) => (n ? ` (${countLabel(n, capped)})` : "");
  const faqs = [...landingFaq("remote jobs", stats).filter((f) => f !== APPLY_FAQ), LOCATION_FAQ, APPLY_FAQ];
  return (
    <AppEntry>
      <div className="rap-public rap-public-home min-h-screen text-charcoal">
        <a className="rap-public-skip" href="#main">
          Skip to content
        </a>
        <SiteNav home />
        <main id="main" tabIndex={-1} className="mx-auto max-w-6xl px-4 py-4 sm:px-5">
          <section className="rap-home-discovery rap-v4-hero rap-home-hero" aria-labelledby="home-title">
            <div>
              <h1 id="home-title" className="font-bold">Find your next remote job.</h1>
              <p className="mt-2 max-w-xl text-[17px] leading-6 text-slate-600">
                Remote jobs, freelance work and the people behind them, in one free account.
                {stats?.total && !stats.total_capped ? ` ${fmt(stats.total)} open remote roles right now.` : ""}
              </p>
              <form action="/remote-jobs" method="get" role="search" className="rap-pub-search mt-5 max-w-xl">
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
                <dl className="rap-pub-stats mt-5" aria-label="Live numbers">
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
                <ul className="rap-pub-chips mt-4" aria-label="Popular searches">
                  {topics.slice(0, 6).map(({ item: t }) => (
                    <li key={t.slug}>
                      <Link href={`/remote-jobs/${t.slug}`}>{topicHeading(t)}</Link>
                    </li>
                  ))}
                </ul>
              )}
              <div className="rap-v4-hero-actions mt-5">
                <a href="#register" className="rap-pub-cta">
                  Create your free account
                </a>
                <a href="#login" className="rap-v4-hero-signin">
                  Sign in
                </a>
              </div>
              <ul className="rap-home-hero-trust" aria-label="What you get">
                <li><Ic n="check" s={16} />Free to join</li>
                <li><Ic n="check" s={16} />Job matches that explain why</li>
                <li><Ic n="check" s={16} />Hiring? Same free account</li>
              </ul>
            </div>
            <aside className="rap-v4-hero-preview" aria-labelledby="hero-latest">
              <div className="rap-v4-hero-preview-head">
                <h2 id="hero-latest">Just posted</h2>
                <Link href="/remote-jobs?sort=all">All jobs by date</Link>
              </div>
              {latest.unavailable ? (
                <form method="get" action="/" role="alert" className="p-4 text-sm text-slate-600">
                  We couldn’t load the latest jobs.{" "}
                  <button className="min-h-11 font-semibold text-link underline" type="submit">
                    Try again
                  </button>{" "}
                  or{" "}
                  <Link className="font-semibold text-link underline" href="/remote-jobs">
                    browse remote jobs
                  </Link>
                  .
                </form>
              ) : !latest.jobs.length ? (
                <p className="p-4 text-sm text-slate-600">
                  No jobs are listed yet.{" "}
                  <Link className="font-semibold text-link underline" href="/remote-jobs">
                    Browse remote jobs
                  </Link>
                </p>
              ) : (
                <JobList jobs={latest.jobs.slice(0, 4)} />
              )}
            </aside>
          </section>

          <section className="rap-home-discovery-grids" aria-label="Explore work">
            <div className="rap-home-explore-block">
              <div className="rap-home-section-heading"><span data-tone="blue"><Ic n="briefcase" s={20} /></span><div><h2>Explore roles</h2><Link className="text-link underline" href="/ai-training-jobs">AI training and language jobs</Link><p>Browse real job categories</p></div></div>
              <div className="rap-home-tile-grid">
                {topics.slice(0, 8).map(({ item: t, total, capped }) => (
                  <Link key={t.slug} href={`/remote-jobs/${t.slug}`} className="rap-home-explore-tile">
                    <span data-tone={t.slug.length % 5}><Ic n="search" s={16} /></span>
                    <span className="rap-home-tile-copy">
                      <b>{topicHeading(t)}</b>
                      {total ? <small>{countLabel(total, capped)} roles</small> : null}
                    </span>
                  </Link>
                ))}
                {!topics.length && <Link href="/remote-jobs" className="rap-home-explore-tile"><span data-tone="0"><Ic n="search" s={16} /></span><span className="rap-home-tile-copy"><b>Browse all remote jobs</b></span></Link>}
              </div>
            </div>
            <div className="rap-home-explore-block">
              <div className="rap-home-section-heading"><span data-tone="green"><Ic n="globe" s={20} /></span><div><h2>Work from anywhere</h2><p>Explore jobs by location</p></div></div>
              <div className="rap-home-country-grid">
                {places.slice(0, 6).map(({ item: place, total, capped }) => (
                  <Link key={place.slug} href={`/remote-jobs/in/${place.slug}`} className="rap-home-country-tile">
                    <span aria-hidden="true" className="rap-home-place-icon"><Ic n="globe" s={16} /></span>
                    <b>{place.name}</b>
                    <small>{total ? `${countLabel(total, capped)} roles` : "See open roles"}</small>
                  </Link>
                ))}
                {!places.length && <Link href="/remote-jobs/in" className="rap-home-country-tile"><span aria-hidden="true" className="rap-home-place-icon"><Ic n="globe" s={16} /></span><b>Explore locations</b><small>Browse by country</small></Link>}
              </div>
              <div className="rap-home-worktypes" aria-label="Explore work types">
                {["full-time", "part-time", "contract", "freelance"].map((type, i) => <Link key={type} href={`/remote-jobs?job_type=${type}`}><span data-tone={i}><Ic n={i === 3 ? "spark" : i === 2 ? "file" : i === 1 ? "clock" : "briefcase"} s={14} /></span>{type === "full-time" ? "Full-time" : type === "part-time" ? "Part-time" : type[0].toUpperCase() + type.slice(1)}</Link>)}
              </div>
            </div>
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
              {GUIDES.slice(0, 3).map((guide) => (
                <Link key={guide.slug} href={`/guides/${guide.slug}`} className="rap-home-guide-card rap-home-guide-visual">
                  <div className="rap-home-guide-body">
                    <b>{guide.title}</b>
                    <p>{guide.description}</p>
                    <small>Read guide <span aria-hidden="true">→</span></small>
                  </div>
                </Link>
              ))}
            </div>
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
                  <p className="mt-3 text-sm font-semibold uppercase tracking-wide text-link">{p.name}</p>
                  <h3 className="mt-1 font-bold">{p.title}</h3>
                  <p className="mt-2 text-sm text-slate-600">{p.text}</p>
                  {p.href.startsWith("#") ? (
                    <a className="rap-pillar-link" href={p.href}>
                      {p.action} <span aria-hidden="true">→</span>
                    </a>
                  ) : (
                    <Link className="rap-pillar-link" href={p.href} prefetch={false}>
                      {p.action} <span aria-hidden="true">→</span>
                    </Link>
                  )}
                </li>
              ))}
            </ul>
          </section>

          <details className="mt-6 border-t border-slate-200 pt-6">
            <summary className="cursor-pointer font-semibold text-link">Explore jobs by role and country</summary>
            <section className="mt-6">
              <h2 className="text-2xl font-bold">Remote jobs by role</h2>
              <ul className="mt-5 flex flex-wrap gap-2">
                {!topics.length && <li>No suggestions available right now.</li>}
                {topics.slice(0, 12).map(({ item: t, total, capped }) => (
                  <li key={t.slug}>
                    <Link href={`/remote-jobs/${t.slug}`} className={chip}>
                      {topicHeading(t)}
                      {count(total, capped)}
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
            <section className="mt-10">
              <h2 className="text-2xl font-bold">Remote jobs by country</h2>
              <ul className="mt-5 flex flex-wrap gap-2">
                {!places.length && <li>No suggestions available right now.</li>}
                {places.slice(0, 10).map(({ item: p, total, capped }) => (
                  <li key={p.slug}>
                    <Link href={`/remote-jobs/in/${p.slug}`} className={chip}>
                      Remote jobs in {p.name}
                      {count(total, capped)}
                    </Link>
                  </li>
                ))}
              </ul>
              <Link href="/remote-jobs/in" className="mt-5 inline-block font-semibold text-link underline">
                All countries and regions →
              </Link>
            </section>
          </details>
          <details className="mt-8 border-t border-slate-200 pt-6">
            <summary className="cursor-pointer font-semibold text-link">Questions about finding remote work</summary>
            <FaqSection faqs={faqs} title="Remote jobs: common questions" />
          </details>
        </main>
        <PublicFooter />
        <JsonLd data={[organizationJsonLd(site, OPERATOR.contactEmail), websiteJsonLd(site), {
          "@context": "https://schema.org", "@type": "SoftwareApplication",
          name: "Remote AI Platform", url: site, operatingSystem: "Web", applicationCategory: "BusinessApplication",
        }]} />
      </div>
    </AppEntry>
  );
}
