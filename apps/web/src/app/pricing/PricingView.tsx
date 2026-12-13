import Link from "next/link";
import { priceLabel, type Catalog, type CatalogItem, type CatalogLimits } from "@/lib/billing";

/** The free plan, with allowances from the API's `limits` (number-free wording if the API is unreachable). */
export function freeFeatures(l?: CatalogLimits | null): string[] {
  return [
    "Search and view jobs",
    `${l ? `${l.free_applications_weekly} job applications a week` : "A weekly allowance of job applications"} (Plus and Freelancer: no limit)`,
    "Your profile, matches and job alerts",
    "Messaging with your connections",
    l
      ? `${l.free_ai_calls_weekly} AI call${l.free_ai_calls_weekly === 1 ? "" : "s"} a week for the assistant, resume and cover letters (Plus and Freelancer: ${l.premium_ai_calls_weekly} a week)`
      : "Weekly AI calls for the assistant, resume and cover letters (Plus and Freelancer: more)",
    l
      ? `${l.free_proposals_monthly} proposals a month on freelance projects`
      : "Monthly proposals on freelance projects",
    "Posting jobs and reviewing applicants",
  ];
}

const GROUPS: { title: string; audience: CatalogItem["audience"] }[] = [
  { title: "For professionals and freelancers", audience: "member" },
  { title: "For hiring", audience: "employer" },
];

function Item({
  item,
  yearly,
  enabled,
  tone,
}: {
  item: CatalogItem;
  yearly?: CatalogItem;
  enabled: boolean;
  tone: number;
}) {
  const available = enabled && item.is_active;
  return (
    <li className="rap-plan" data-tone={tone} data-testid={`plan-${item.slug}`}>
      <div className="rap-plan-top">
        <h3>{item.name}</h3>
        <p className="rap-plan-price">{priceLabel(item)}</p>
      </div>
      <div className="rap-plan-body">
        {yearly && <p className="text-sm text-slate-600">or {priceLabel(yearly)} (two months free)</p>}
        {item.trial_days ? (
          <p className="text-sm text-slate-600">{item.trial_days}-day free trial, once per member</p>
        ) : null}
        <p className="mt-2 flex-1 text-sm text-slate-700">{item.description}</p>
        {available ? (
          <div className="mt-3 flex flex-wrap gap-2">
            <Link
              href={`/#billing?plan=${encodeURIComponent(item.slug)}`}
              className="inline-flex flex-1 justify-center rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white"
            >
              Monthly
            </Link>
            {yearly?.is_active && (
              <Link
                href={`/#billing?plan=${encodeURIComponent(yearly.slug)}`}
                className="inline-flex flex-1 justify-center rounded-lg border border-brand px-4 py-2 text-sm font-semibold text-link"
              >
                Yearly
              </Link>
            )}
          </div>
        ) : (
          <span className="mt-3 inline-flex justify-center rounded-lg bg-slate-100 px-4 py-2 text-sm font-semibold text-slate-600">
            {item.is_active ? "Coming soon" : "Not available yet"}
          </span>
        )}
      </div>
    </li>
  );
}

/** Monthly plans, each with its yearly counterpart (same name plus " (yearly)"). */
function planCards(items: CatalogItem[]): { item: CatalogItem; yearly?: CatalogItem }[] {
  const yearly = (m: CatalogItem) =>
    items.find((i) => i.billing_interval === "year" && i.name === `${m.name} (yearly)`);
  return items.filter((i) => i.billing_interval !== "year").map((item) => ({ item, yearly: yearly(item) }));
}

/** Public pricing (server-rendered from the live catalogue). */
export function PricingView({ catalog }: { catalog: Catalog }) {
  return (
    <article className="rap-pricing">
      <section className="rap-pub-hero rap-price-hero">
        <div>
          <h1 className="text-3xl font-bold sm:text-4xl">Pricing</h1>
          <p className="mt-3 max-w-2xl text-[17px]">
            Searching and viewing jobs is free, and so are your first{" "}
            {catalog.limits?.free_applications_weekly ?? "few"} applications each week. Four plans add capacity and
            visibility on top of a free product you can use without paying.
          </p>
          <p className="mt-2">
            <Link className="rap-price-compare" href="/upgrade">
              Compare Free, Plus, Freelancer, Hire and Hire Pro
            </Link>
          </p>
        </div>
      </section>
      {!catalog.enabled && (
        <p role="status" className="mt-4 rounded-lg bg-amber-50 p-4 text-amber-900">
          Paid features are coming soon. Nothing can be bought or charged yet.
        </p>
      )}

      <section className="rap-price-free">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-xl font-semibold">Free</h2>
          <p className="text-2xl font-bold">€0</p>
        </div>
        <p className="text-sm text-slate-700">Everything you need to find work and hire, at no cost.</p>
        <ul className="mt-3 grid gap-2 text-sm text-slate-700 sm:grid-cols-2 lg:grid-cols-3">
          {freeFeatures(catalog.limits).map((f) => (
            <li key={f} className="flex gap-2">
              <span aria-hidden className="font-bold text-link">
                ✓
              </span>
              {f}
            </li>
          ))}
        </ul>
      </section>

      {catalog.items.length === 0 ? (
        <p className="mt-8 text-sm text-slate-600">Prices are not available right now. Please check back later.</p>
      ) : (
        <div className="rap-plan-groups">
          {GROUPS.map((g, gi) => {
            const items = planCards(
              catalog.items.filter((i) => i.audience === g.audience && i.mode === "subscription"),
            );
            if (!items.length) return null;
            return (
              <section key={g.title}>
                <h2 className="text-[17px] font-semibold">{g.title}</h2>
                <ul className="mt-3 grid gap-4 sm:grid-cols-2">
                  {items.map(({ item, yearly }, i) => (
                    <Item key={item.slug} item={item} yearly={yearly} enabled={catalog.enabled} tone={gi * 2 + i} />
                  ))}
                </ul>
              </section>
            );
          })}
        </div>
      )}

      <section className="rap-price-notes mt-8 space-y-2 text-sm text-slate-700">
        <h2 className="text-[17px] font-semibold text-slate-900">Good to know</h2>
        <p>
          {catalog.tax_calculated
            ? "Prices are in euros and include VAT where it applies. VAT is worked out at checkout from your billing address; businesses can add a VAT number."
            : "Prices are in euros and are the final amount you pay, including any VAT that applies."}{" "}
          Payments are handled by our payment processor.
        </p>
        <p>
          Featured, Sponsored and Promoted placements are always labelled as paid. They never change the order of
          organic search results.
        </p>
        <p>
          Subscriptions renew automatically until you cancel in Settings &gt; Billing; cancelling stops the next
          renewal. For digital services that start straight away you agree at checkout that the 14-day right of
          withdrawal ends once the service has been fully provided.
        </p>
        <p>
          Full details:{" "}
          <Link className="text-link underline" href="/terms#paid-services">
            Terms of Service, Paid services
          </Link>{" "}
          and{" "}
          <Link className="text-link underline" href="/employer-terms">
            Job Posting and Employer Terms
          </Link>
          .
        </p>
      </section>
    </article>
  );
}
