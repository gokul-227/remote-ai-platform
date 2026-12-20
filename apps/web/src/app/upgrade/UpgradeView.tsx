import { LaunchPlans } from "../pricing/LaunchPlans";
import Link from "next/link";
import { CheckoutButton } from "@/components/CheckoutButton";
import { TrackedLink } from "@/components/TrackedLink";
import { perWeek, priceLabel, type Catalog, type CatalogItem, type CatalogLimits } from "@/lib/billing";

/** The four plans (D-37): Free plus these three monthly plans. */
export const PLANS = [
  { key: "pro", name: "Pro", monthly: "pro_monthly" },
  { key: "pro_max", name: "Pro Max", monthly: "pro_max_monthly" },
  { key: "ultra", name: "Ultra", monthly: "ultra_monthly" },
] as const;

type Col = "free" | (typeof PLANS)[number]["key"];

const gb = (mb: number) => `${Math.round(mb / 1024)} GB`;

/** What each plan includes: grants from the catalogue (billing/catalog.py), allowances from the API's `limits`. */
export function rows(limits?: CatalogLimits | null): [string, Record<Col, string>][] {
  const apps = perWeek(limits?.free_applications_weekly);
  const ai = perWeek(limits?.free_ai_calls_weekly);
  const moreAi = perWeek(limits?.premium_ai_calls_weekly, "More than Free");
  const proposals =
    typeof limits?.free_proposals_monthly === "number"
      ? `${limits.free_proposals_monthly} a month`
      : "A monthly allowance";
  const storage = typeof limits?.free_storage_mb === "number" ? gb(limits.free_storage_mb) : "Included";
  const all = (v: string): Record<Col, string> => ({ free: v, pro: v, pro_max: v, ultra: v });
  const paid = (v: string): Record<Col, string> => ({ ...all(v), free: "No" });
  const hiring = (v: string, ultra = v): Record<Col, string> => ({ free: "No", pro: "No", pro_max: v, ultra });
  return [
    ["Search and view jobs, your profile, matches and job alerts", all("Yes")],
    ["Messaging with connections, groups and events", all("Yes")],
    ["Job applications", { ...all("No weekly limit"), free: apps }],
    ["AI calls (assistant, profile reviews, cover letters)", { ...all(moreAi), free: ai }],
    ["Proposals on freelance projects", { ...all("80 a month"), free: proposals }],
    ["Promoted freelancer profile (always labelled)", paid("Yes")],
    ["Profile insights, Pro badge and priority applicant flag", paid("Yes")],
    ["Files in Workspace", { free: storage, pro: "10 GB", pro_max: "10 GB", ultra: "50 GB" }],
    ["Post jobs and freelance projects", hiring("Up to 3 active", "Up to 25 active")],
    ["Applicant pipeline with AI match scores", hiring("Yes")],
    ["Branded company page", hiring("Yes")],
    ["Messages to people you aren't connected with", hiring("10 a month", "50 a month")],
    ["Team seats", hiring("2", "5")],
    ["Featured and Urgent badges on job posts", hiring("No", "Yes")],
    ["Talent search across members", hiring("No", "Yes")],
    ["Social and newsletter boost of a job", hiring("No", "1 a month")],
    ["Priority support", hiring("No", "Yes")],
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

/** Free and the three paid plans, priced from the live catalogue. */
export function UpgradeView({ catalog }: { catalog: Catalog }) {
  if (!catalog.enabled) return <LaunchPlans offline={!catalog.items.length} compare />;
  const cols = PLANS.map((p) => ({ ...p, m: find(catalog, p.monthly) }));
  return (
    <article className="rap-pricing">
      <section className="rap-pub-hero rap-price-hero">
        <div>
          <h1 className="text-3xl font-bold sm:text-4xl">Compare plans</h1>
          <p className="mt-3 max-w-2xl text-[17px]">
            Free covers searching, your profile, applying and your workspace. Pro is for professionals and freelancers
            who want more AI help, no application limit and more proposals; hiring starts with Pro Max, and Ultra is for
            teams hiring at scale. All plans are monthly.
          </p>
        </div>
      </section>
      {!catalog.enabled && (
        <p role="status" className="mt-4 rounded-lg bg-amber-50 p-4 text-amber-900">
          Paid features are coming soon. Nothing can be bought or charged yet.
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
            {rows(catalog.limits).map(([label, v]) => (
              <tr key={label} className="border-b border-slate-100">
                <th scope="row" className="p-3 font-normal text-slate-700">
                  {label}
                </th>
                <td className="p-3">{v.free}</td>
                {cols.map((c) => (
                  <td key={c.key} className="p-3">
                    {v[c.key]}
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
        Subscriptions renew monthly until you cancel in Settings &gt; Billing. Prices are also on the{" "}
        <Link className="text-link underline" href="/pricing">
          pricing page
        </Link>
        .
      </p>
    </article>
  );
}
