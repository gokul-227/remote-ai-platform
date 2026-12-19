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
          <section className="rap-home-discovery">
            <div>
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
              <h2 className="text-xl font-bold">Join Remote AI Platform</h2>
              <p className="mt-3 text-slate-600">Save jobs, connect with professionals and join groups.</p>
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

          <section className="mt-8" aria-labelledby="latest">
            <h2 id="latest" className="mb-3 text-xl font-bold">
              Latest remote jobs
            </h2>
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
            <Link href="/remote-jobs" className="mt-4 inline-block font-semibold text-brand underline">
              See all{latest.total != null && !latest.capped ? ` ${fmt(latest.total)}` : ""} remote jobs →
            </Link>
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
