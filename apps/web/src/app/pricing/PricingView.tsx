import { LaunchPlans } from "../pricing/LaunchPlans";
import Link from "@/components/QuietLink";
import {
  contact,
  listNames,
  paidPlanNames,
  priceLabel,
  pricedPlanNames,
  type Catalog,
  type CatalogItem,
  type CatalogLimits,
} from "@/lib/billing";

const gb = (mb: number) => `${Math.round(mb / 1024)} GB`;

/** The free plan (D-37), with allowances from the API's `limits` (number-free wording if the API is unreachable). */
export function freeFeatures(l?: CatalogLimits | null): string[] {
  return [
    "Search and view every job, with AI matches and job alerts",
    `${l ? `${l.free_applications_weekly} job applications a week` : "A weekly allowance of job applications"} (paid plans: no limit)`,
    "Your profile, messaging with your connections, groups and events",
    l
      ? `${l.free_ai_calls_weekly} AI call${l.free_ai_calls_weekly === 1 ? "" : "s"} a week for the assistant, profile reviews and cover letters (Pro: ${l.premium_ai_calls_weekly} a week)`
      : "Weekly AI calls for the assistant, profile reviews and cover letters (Pro: more)",
    l
      ? `${l.free_proposals_monthly} proposals a month on freelance projects`
      : "Monthly proposals on freelance projects",
    l?.free_storage_mb
      ? `Workplace: boards, documents, spreadsheets, slides and ${gb(l.free_storage_mb)} of files`
      : "Workplace: boards, documents, spreadsheets, slides and files",
  ];
}

/** Who each paid launch plan is for (OD-RAP-01); hiring starts at Max. Hiring lines show only while the paywall is on. */
const FOR: Record<string, string> = {
  launch_plus_monthly: "For job seekers",
  launch_pro_monthly: "For professionals and freelancers",
  launch_max_monthly: "Hiring starts here",
  launch_ultra_monthly: "For teams hiring at scale",
};
const HIRING_LINES = new Set(["launch_max_monthly", "launch_ultra_monthly"]);

function Item({
  item,
  yearly,
  enabled,
  tone,
  hiringPaid = true,
}: {
  item: CatalogItem;
  yearly?: CatalogItem;
  enabled: boolean;
  tone: number;
  hiringPaid?: boolean;
}) {
  const available = enabled && item.is_active;
  const forWho = hiringPaid || !HIRING_LINES.has(item.slug) ? FOR[item.slug] : undefined;
  return (
    <li className="rap-plan" data-tone={tone} data-testid={`plan-${item.slug}`}>
      <div className="rap-plan-top">
        {forWho && <p className="rap-plan-for">{forWho}</p>}
        <h3>{item.name}</h3>
        <p className="rap-plan-price">{priceLabel(item)}</p>
        {yearly && <p className="text-sm">or {priceLabel(yearly)}</p>}
      </div>
      <div className="rap-plan-body">
        <p className="flex-1 text-sm text-slate-700">{item.description}</p>
        {available ? (
          <Link
            href={`/#billing?plan=${encodeURIComponent(item.slug)}`}
            className="mt-3 inline-flex justify-center rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white"
          >
            Choose {item.name}
          </Link>
        ) : (
          <span className="mt-3 inline-flex justify-center rounded-lg bg-slate-100 px-4 py-2 text-sm font-semibold text-slate-600">
            {item.is_active ? "Coming soon" : "Not available yet"}
          </span>
        )}
      </div>
    </li>
  );
}

/** Public pricing (server-rendered from the live catalogue). */
export function PricingView({ catalog }: { catalog: Catalog }) {
  if (!catalog.enabled) return <LaunchPlans offline={!catalog.items.length} underHero />;
  // Billing on without the hiring paywall (F022): hiring is free, so nothing here may sell it.
  const hiringPaid = catalog.hiring_paywall !== false;
  const paid = listNames(paidPlanNames);
  return (
    <article className="rap-pricing">
      <section className="rap-pub-hero rap-price-hero">
        <div>
          <h1 className="text-3xl font-bold sm:text-4xl">Pricing</h1>
          <p className="mt-3 max-w-2xl text-[17px]">
            Searching and viewing jobs is free, and so are your first{" "}
            {catalog.limits?.free_applications_weekly ?? "few"} applications each week. {paid} add
            capacity, visibility{hiringPaid ? " and hiring" : ""} on top of a free product you can use without paying. Monthly, or yearly for
            the price of ten months; cancel any time.
          </p>
          <p className="mt-2">
            <Link className="rap-price-compare" href="/upgrade">
              Compare {listNames(pricedPlanNames)}
            </Link>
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

      <section className="rap-price-free">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-xl font-semibold">Free</h2>
          <p className="text-2xl font-bold">€0</p>
        </div>
        <p className="text-sm text-slate-700">Everything you need to find work, at no cost.</p>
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
        <ul className="rap-plan-row mt-6 grid gap-4 md:grid-cols-2 xl:grid-cols-4" aria-label="Paid plans">
          {catalog.items
            .filter((i) => i.mode === "subscription" && i.billing_interval === "month")
            .sort((a, b) => a.price_cents - b.price_cents)
            .map((item, i) => (
              <Item
                key={item.slug}
                item={item}
                yearly={catalog.items.find(
                  (y) =>
                    y.is_active &&
                    y.billing_interval === "year" &&
                    y.slug === item.slug.replace(/_monthly$/, "_yearly"),
                )}
                enabled={catalog.enabled}
                tone={i}
                hiringPaid={hiringPaid}
              />
            ))}
        </ul>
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
          Business, for larger teams:{" "}
          <a className="text-link underline" href={contact}>
            contact us
          </a>
          .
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
