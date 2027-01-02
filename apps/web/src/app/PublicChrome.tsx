import { tools } from "./tools/catalogue";
import Link from "@/components/QuietLink";
import { Brand, Logo } from "@/components/Brand";
import { Ic } from "@/figma/icons";
import { OPERATOR } from "@/figma/legal_content";
import { LINKEDIN_URL } from "@/lib/brand";
import { STATUS_PAGE_URL } from "@/lib/statusPage";
import type { ReactNode } from "react";
import { PubAuth } from "./PubAuth";

const LEGAL_EXTRA: [string, string][] = [
  ["/employer-terms", "Employer terms"],
  ["/copyright", "Copyright"],
  ["/security", "Report a vulnerability"],
  ["/accessibility", "Accessibility"],
  ["/legal", "All legal"],
];

const focus = "focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-sky";

/** Brand lockup linking home: the logo and the product name as the link's visible (and accessible) text. */
export function BrandLockup({ size = 36, variant = "compact" }: { size?: number; variant?: "primary" | "compact" }) {
  return (
    <Link href="/" className={`flex items-center ${focus}`}>
      <Logo variant={variant} h={size} />
    </Link>
  );
}

/** The site's main sections: one consistent list in the header of every public page (sitelinks). */
export const MAIN_SECTIONS: [string, string, string][] = [
  ["AI training", "/ai-training-jobs", "briefcase"],
  ["Remote jobs", "/remote-jobs", "briefcase"],
  ["Work from home", "/work-from-home-jobs", "home"],
  ["Companies", "/remote-jobs/at", "building"],
  ["People", "/people", "users"],
  ["Guides", "/guides", "file"],
];

/** Header for public, crawlable pages: the 56px top bar (logo, job search, the main sections, sign-in). */
export function SiteNav({ home = false }: { home?: boolean }) {
  return (
    <header className="rap-pub-top" data-home={home || undefined}>
      <nav aria-label="Main navigation" className="rap-pubbar">
        <Link href="/" aria-label="Remote AI Platform home" className={`rap-pubbar-logo ${focus}`}>
          <Brand s={40} decorative />
        </Link>
        {/* A plain GET form: works without JavaScript and lands on the crawlable job list. */}
        <form action="/remote-jobs" method="get" role="search" aria-label="Search jobs" className="rap-pubbar-search">
          <Ic n="search" s={16} />
          <input name="q" type="search" placeholder="Search jobs" aria-label="Search jobs" />
        </form>
        <ul className="rap-pub-sections">
          {MAIN_SECTIONS.map(([label, href, icon]) => (
            <li key={href}>
              <Link href={href} className={focus}>
                <Ic n={icon} s={20} />
                {label}
              </Link>
            </li>
          ))}
        </ul>
        <PubAuth />
      </nav>
    </header>
  );
}

export const PublicHeader = () => <SiteNav />;

/** Trust footer: legal, security, status and contact on every public page. */
export function PublicFooter() {
  const year = new Date().getUTCFullYear();
  const linkClass = `hover:text-brand hover:underline ${focus}`;
  return (
    <footer className="rap-pub-footer">
      <div className="mx-auto grid max-w-6xl gap-8 px-4 py-10 text-sm text-slate-600 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rap-pub-footer-brand">
          <span className="rap-pub-footer-logo">
            <BrandLockup size={40} />
          </span>
          <p className="mt-3 text-sm text-slate-600">Connect. Find work. Get work done.</p>
        </div>
        <nav aria-label="Find work">
          <h2 className="mb-3 text-sm font-semibold text-navy">Find work</h2>
          <ul className="space-y-2">
            {tools.map((t) => (
              <li key={t.slug}>
                <Link className={linkClass} href={"/tools/" + t.slug}>
                  {t.title}
                </Link>
              </li>
            ))}
            <li>
              <Link className={linkClass} href="/remote-jobs">
                All remote jobs
              </Link>
            </li>
            <li>
              <Link className={linkClass} href="/work-from-home-jobs">
                Work from home jobs
              </Link>
            </li>
            <li>
              <Link className={linkClass} href="/homeoffice-jobs" hrefLang="de" lang="de">
                Homeoffice-Jobs
              </Link>
            </li>
            <li>
              <Link className={linkClass} href="/remote-work">
                Remote work
              </Link>
            </li>
            <li>
              <Link className={linkClass} href="/remote-jobs/in">
                Remote jobs by country
              </Link>
            </li>
            <li>
              <Link className={linkClass} href="/remote-jobs/in/usa">
                Remote jobs in the US
              </Link>
            </li>
            <li>
              <Link className={linkClass} href="/remote-jobs/in/uk">
                Remote jobs in the UK
              </Link>
            </li>
            <li>
              <Link className={linkClass} href="/remote-jobs/freelance">
                Freelance work
              </Link>
            </li>
            <li>
              <Link className={linkClass} href="/remote-jobs/in/worldwide">
                Work from anywhere
              </Link>
            </li>
            <li>
              <Link className={linkClass} href="/remote-jobs/at">
                Companies hiring
              </Link>
            </li>
            <li>
              <Link className={linkClass} href="/remote-salaries">
                Remote salaries
              </Link>
            </li>
            <li>
              <Link className={linkClass} href="/guides">
                Remote work guides
              </Link>
            </li>
            <li>
              <Link className={linkClass} href="/sitemap">
                Site map
              </Link>
            </li>
          </ul>
        </nav>
        <nav aria-label="Trust and legal">
          <h2 className="mb-3 text-sm font-semibold text-navy">Trust</h2>
          <ul className="space-y-2">
            <li>
              <Link className={linkClass} href="/privacy">
                Privacy
              </Link>
            </li>
            <li>
              <Link className={linkClass} href="/terms">
                Terms
              </Link>
            </li>
            <li>
              <Link className={linkClass} href="/trust">
                Security
              </Link>
            </li>
            <li>
              <Link className={linkClass} href="/cookies">
                Cookies
              </Link>
            </li>
            <li>
              <Link className={linkClass} href="/community-guidelines">
                Community guidelines
              </Link>
            </li>
            <li>
              <Link className={linkClass} href="/impressum">
                Contact and legal notice
              </Link>
            </li>
            {LEGAL_EXTRA.map(([href, label]) => (
              <li key={href}>
                <Link className={linkClass} href={href}>
                  {label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        <nav aria-label="Support">
          <h2 className="mb-3 text-sm font-semibold text-navy">Support</h2>
          <ul className="space-y-2">
            <li>
              <Link className={linkClass} href="/pricing">
                Plans and pricing
              </Link>
            </li>
            <li>
              <Link className={linkClass} href="/about">
                About
              </Link>
            </li>
            <li>
              <Link className={linkClass} href="/help">
                Help center
              </Link>
            </li>
            <li>
              <Link className={linkClass} href="/contact">
                Contact
              </Link>
            </li>
            <li>
              <Link className={linkClass} href="/status">
                Service status
              </Link>
            </li>
            <li>
              <a className={linkClass} href={STATUS_PAGE_URL} rel="noopener">
                Status
              </a>
            </li>
            <li>
              <a className={linkClass} href={`mailto:${OPERATOR.contactEmail}`}>
                {OPERATOR.contactEmail}
              </a>
            </li>
          </ul>
        </nav>
      </div>
      <p className="border-t border-slate-100 px-4 py-4 text-center text-xs text-slate-500">
        © {year} Remote AI Platform ·{" "}
        <a className={linkClass} href={LINKEDIN_URL} target="_blank" rel="noopener">
          LinkedIn<span className="sr-only"> (opens in a new tab)</span>
        </a>
      </p>
    </footer>
  );
}

/** Shared frame for public pages: skip link, header, main landmark, trust footer. */
export function PublicFrame({ children, wide }: { children: ReactNode; wide?: boolean }) {
  return (
    <div className="rap-public min-h-screen text-charcoal">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded focus:bg-white focus:px-4 focus:py-2 focus:font-semibold focus:text-brand"
      >
        Skip to content
      </a>
      <PublicHeader />
      <main id="main" className={`rap-pub-main mx-auto ${wide ? "max-w-6xl" : "max-w-4xl"} px-4 py-8`}>
        {children}
      </main>
      <PublicFooter />
    </div>
  );
}

/** An action that needs an account: opens the app, which asks visitors to sign in. */
export function ActionLink({ href, children, primary }: { href: string; children: ReactNode; primary?: boolean }) {
  return (
    <Link
      href={href}
      className={
        primary
          ? `inline-flex rounded-full bg-brand px-5 py-2 font-semibold text-white hover:bg-brand-hover ${focus}`
          : `inline-flex rounded-full border border-brand px-5 py-2 font-semibold text-brand ${focus}`
      }
    >
      {children}
    </Link>
  );
}

/** Visible breadcrumb trail (the JSON-LD BreadcrumbList mirrors it). */
export function Breadcrumbs({ trail }: { trail: [string, string][] }) {
  return (
    <nav aria-label="Breadcrumb" className="text-sm text-slate-600">
      <ol className="flex flex-wrap items-center gap-1">
        {trail.map(([name, href], i) => (
          <li
            key={href}
            className={`flex min-w-0 items-center gap-1${i === trail.length - 1 && i > 0 ? " rap-crumb-last" : ""}`}
          >
            {i > 0 && <span aria-hidden="true">›</span>}
            {i === trail.length - 1 ? (
              <span aria-current="page" className="truncate">
                {name}
              </span>
            ) : (
              <Link href={href} className={`hover:underline ${focus}`}>
                {name}
              </Link>
            )}
          </li>
        ))}
      </ol>
    </nav>
  );
}

/** JSON for a <script type="application/ld+json">, escaped so content can't close the tag. */
export function JsonLd({ data }: { data: unknown }) {
  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, "\\u003c") }}
    />
  );
}
