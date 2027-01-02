import { LaunchPlans } from "../pricing/LaunchPlans";
import Link from "@/components/QuietLink";
import { CheckoutButton } from "@/components/CheckoutButton";
import { TrackedLink } from "@/components/TrackedLink";
import { perWeek, plans, priceLabel, slug, type Catalog, type CatalogItem, type CatalogLimits } from "@/lib/billing";

/** The paid launch plans (OD-RAP-01), in price order, from the one price list (plans.json). */
export const PLANS = plans
  .filter((p) => p.monthly_cents)
  .map((p) => ({ key: p.name.toLowerCase(), name: p.name, monthly: slug(p, false) }));

type Grants = Record<string, unknown>;
const gb = (mb: number) => `${Math.round(mb / 1024)} GB`;
const num = (g: Grants, key: string) => (typeof g[key] === "number" ? (g[key] as number) : 0);
const yes = (g: Grants, key: string) => (g[key] ? "Yes" : "No");

/** What each plan includes: its grants from the catalogue (billing/catalog.py), Free's allowances from `limits`. */
export function rows(
  limits: CatalogLimits | null | undefined,
  grants: Grants[],
  freeSeats = 1,
  hiringPaid = true,
): [string, string[]][] {
  const ai = limits?.free_ai_calls_weekly;
  const storage = typeof limits?.free_storage_mb === "number" ? gb(limits.free_storage_mb) : "Included";
  const proposals =
    typeof limits?.free_proposals_monthly === "number"
      ? `${limits.free_proposals_monthly} a month`
      : "A monthly allowance";
  const row = (label: string, free: string, paid: (g: Grants) => string): [string, string[]] => [
    label,
    [free, ...grants.map(paid)],
  ];
  const hiring = (g: Grants, v: string) => (g.applicant_pipeline ? v : "No");
  return [
    row("Search and view jobs, your profile, matches and job alerts", "Yes", () => "Yes"),
    row("Messaging with connections, groups and events", "Yes", () => "Yes"),
    row("Job applications", perWeek(limits?.free_applications_weekly), (g) =>
      g.unlimited_applications ? "No weekly limit" : perWeek(limits?.free_applications_weekly),
    ),
    row("AI calls (assistant, profile reviews, cover letters)", perWeek(ai), (g) =>
      typeof ai === "number" ? perWeek(ai * Math.max(num(g, "ai_allowance_multiplier"), 1)) : "More than Free",
    ),
    row("Proposals on freelance projects", proposals, (g) =>
      num(g, "proposals_monthly") ? `${num(g, "proposals_monthly")} a month` : proposals,
    ),
    row("Promoted freelancer profile (always labelled)", "No", (g) => yes(g, "promoted_profile")),
    row("Profile insights and plan badge", "No", (g) => yes(g, "profile_insights")),
    row("Priority applicant flag", "No", (g) => yes(g, "priority_applicant")),
    row("Files in Workplace", storage, (g) => (num(g, "storage_quota_mb") ? gb(num(g, "storage_quota_mb")) : storage)),
    // Billing on without the hiring paywall (F022): hiring is free on every plan, Free included.
    hiringPaid
      ? row("Post jobs and freelance projects", "No", (g) =>
          num(g, "active_jobs_limit") ? `Up to ${num(g, "active_jobs_limit")} active` : "No",
        )
      : row("Post jobs and freelance projects", "Yes", () => "Yes"),
    hiringPaid
      ? row("Applicant pipeline with AI match scores", "No", (g) => yes(g, "applicant_pipeline"))
      : row("Applicant pipeline with AI match scores", "Yes", () => "Yes"),
    row("Branded company page", "No", (g) => yes(g, "employer_branding")),
    row("Messages to people you aren't connected with", "No", (g) =>
      num(g, "messaging_credits_monthly") ? `${num(g, "messaging_credits_monthly")} a month` : "No",
    ),
    row("Team seats", String(freeSeats), (g) => hiring(g, String(freeSeats + num(g, "team_seats")))),
    row("Featured and Urgent badges on job posts", "No", (g) => yes(g, "featured_eligible_posts")),
    row("Talent search across members", "No", (g) => yes(g, "candidate_search")),
    row("Social and newsletter boost of a job", "No", (g) =>
      num(g, "social_boosts_monthly") ? `${num(g, "social_boosts_monthly")} a month` : "No",
    ),
    row("Priority support", "No", (g) => yes(g, "priority_support")),
  ];
}

function find(catalog: Catalog, slug: string): CatalogItem | undefined {
  return catalog.items.find((i) => i.slug === slug && i.is_active);
}

function Cta({ item, name, enabled }: { item?: CatalogItem; name: string; enabled: boolean }) {
  if (!item || !enabled)
    return <span className="text-sm text-slate-500">{item ? "Coming soon" : "Not available yet"}</span>;
  return <CheckoutButton plan={item.slug} source="upgrade_page" label={`Get ${name}`} />;
}

/** Free and the paid launch plans, priced from the live catalogue. */
export function UpgradeView({ catalog }: { catalog: Catalog }) {
  if (!catalog.enabled) return <LaunchPlans offline={!catalog.items.length} compare />;
  const cols = PLANS.map((p) => ({ ...p, m: find(catalog, p.monthly) }));
  const hiringPaid = catalog.hiring_paywall !== false;
  const table = rows(
    catalog.limits,
    cols.map((c) => c.m?.entitlements ?? {}),
    1,
    hiringPaid,
  );
  return (
    <article className="rap-pricing">
      <section className="rap-pub-hero rap-price-hero">
        <div>
          <h1 className="text-3xl font-bold sm:text-4xl">Compare plans</h1>
          <p className="mt-3 max-w-2xl text-[17px]">
            Free covers searching, your profile, applying and your workspace. Plus and Pro are for professionals and
            freelancers who want more AI help, no application limit and more proposals
            {hiringPaid ? "; hiring starts with Max, and Ultra is for teams hiring at scale" : ""}. Pay monthly, or yearly for the price of ten months.
          </p>
        </div>
      </section>
      {!catalog.enabled && (
        <p role="status" className="mt-4 rounded-lg bg-amber-50 p-4 text-amber-900">
          Paid features are coming soon. Nothing can be bought or charged yet.
        </p>
      )}
      {!hiringPaid && (
        <p role="status" className="mt-4 rounded-lg bg-sky-50 p-4 text-sky-900">
          Posting jobs, reviewing applicants and sending offers are free for everyone right now, on any plan.
        </p>
      )}
      <div className="rap-compare overflow-x-auto">
        <table className="w-full min-w-[720px] text-left text-sm">
          <thead>
            <tr className="border-b border-slate-200">
              <th scope="col" className="p-3" />
              <th scope="col" className="p-3 align-top">
                <span className="block text-lg">Free</span>
                <span className="font-bold">€0</span>
              </th>
              {cols.map((c) => (
                <th key={c.key} scope="col" className="p-3 align-top" data-testid={`col-${c.key}`}>
                  <span className="block text-lg">{c.name}</span>
                  <span className="font-bold">{c.m ? priceLabel(c.m) : "—"}</span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {table.map(([label, [free, ...paid]]) => (
              <tr key={label} className="border-b border-slate-100">
                <th scope="row" className="p-3 font-normal text-slate-700">
                  {label}
                </th>
                <td className="p-3">{free}</td>
                {cols.map((c, i) => (
                  <td key={c.key} className="p-3">
                    {paid[i]}
                  </td>
                ))}
              </tr>
            ))}
            <tr>
              <td className="p-3" />
              <td className="p-3">
                <TrackedLink
                  href="/#register"
                  event="cta_clicked"
                  properties={{ source: "upgrade_page", cta: "signup" }}
                  className="inline-flex h-9 items-center rounded-md border border-brand px-4 text-[15px] font-semibold text-link hover:bg-brand-soft"
                >
                  Join free
                </TrackedLink>
              </td>
              {cols.map((c) => (
                <td key={c.key} className="p-3">
                  <Cta item={c.m} name={c.name} enabled={catalog.enabled} />
                </td>
              ))}
            </tr>
          </tbody>
        </table>
      </div>
      <p className="rap-price-notes mt-6 text-sm text-slate-600">
        Subscriptions renew each month or year until you cancel in Settings &gt; Billing. Prices are also on the{" "}
        <Link className="text-link underline" href="/pricing">
          pricing page
        </Link>
        .
      </p>
    </article>
  );
}
