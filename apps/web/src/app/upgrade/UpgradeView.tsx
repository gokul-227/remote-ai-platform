import Link from "next/link";
import { CheckoutButton } from "@/components/CheckoutButton";
import { TrackedLink } from "@/components/TrackedLink";
import { perWeek, priceLabel, type Catalog, type CatalogItem, type CatalogLimits } from "@/lib/billing";

/** The five plans (D-20): monthly slug, yearly slug and column heading. */
export const PLANS = [
  { key: "plus", name: "Plus", monthly: "plus_monthly", yearly: "plus_yearly" },
  { key: "freelancer", name: "Freelancer", monthly: "freelancer_monthly", yearly: "freelancer_yearly" },
  { key: "hire", name: "Hire", monthly: "hire", yearly: "hire_yearly" },
  { key: "hire_pro", name: "Hire Pro", monthly: "hire_pro", yearly: "hire_pro_yearly" },
] as const;

type Col = "free" | (typeof PLANS)[number]["key"];

/** What each plan includes: grants from the catalogue (billing/catalog.py), allowances from the API's `limits`. */
export function rows(limits?: CatalogLimits | null): [string, Record<Col, string>][] {
  const apps = perWeek(limits?.free_applications_weekly);
  const ai = perWeek(limits?.free_ai_calls_weekly);
  const moreAi = perWeek(limits?.premium_ai_calls_weekly, "More than Free");
  const proposals =
    typeof limits?.free_proposals_monthly === "number"
      ? `${limits.free_proposals_monthly} a month`
      : "A monthly allowance";
  const extra =
    typeof limits?.free_proposals_monthly === "number"
      ? `${limits.free_proposals_monthly + 80} a month`
      : "80 more a month";
  const all = (v: string): Record<Col, string> => ({ free: v, plus: v, freelancer: v, hire: v, hire_pro: v });
  return [
    ["Search and view jobs, your profile and matches", all("Yes")],
    [
      "Job applications",
      { free: apps, plus: "No weekly limit", freelancer: "No weekly limit", hire: apps, hire_pro: apps },
    ],
    [
      "AI calls (assistant, resume, cover letters)",
      { free: ai, plus: moreAi, freelancer: moreAi, hire: ai, hire_pro: ai },
    ],
    ["Profile insights, Plus badge and priority applicant flag", { ...all("No"), plus: "Yes", freelancer: "Yes" }],
    ["Proposals on freelance projects", { ...all(proposals), freelancer: extra }],
    ["Promoted profile (always labelled)", { ...all("No"), freelancer: "Yes" }],
    ["Post jobs and review applicants", all("Yes")],
    ["Feature or mark Urgent any job post", { ...all("No"), hire: "Yes", hire_pro: "Yes" }],
    ["Applicant pipeline, branded and featured company page", { ...all("No"), hire: "Yes", hire_pro: "Yes" }],
    ["Extra team seats", { ...all("—"), hire: "2", hire_pro: "5" }],
    ["Messages to people you aren't connected with", { ...all("—"), hire: "10 a month", hire_pro: "50 a month" }],
    ["Candidate search", { ...all("No"), hire_pro: "Yes" }],
    ["Social and newsletter boost of a job", { ...all("No"), hire_pro: "1 a month" }],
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

/** Free and the four paid plans, priced from the live catalogue. */
export function UpgradeView({ catalog }: { catalog: Catalog }) {
  const cols = PLANS.map((p) => ({ ...p, m: find(catalog, p.monthly), y: find(catalog, p.yearly) }));
  return (
    <article className="rap-pricing">
      <section className="rap-pub-hero rap-price-hero">
        <div>
          <h1 className="text-3xl font-bold sm:text-4xl">Compare plans</h1>
          <p className="mt-3 max-w-2xl text-[17px]">
            Free covers searching, your profile, applying and hiring. Plus is for professionals who want more AI help
            and no application limit; Freelancer adds more proposals and a promoted profile; Hire and Hire Pro are for
            teams hiring. Yearly plans cost ten months.
          </p>
        </div>
      </section>
      {!catalog.enabled && (
        <p role="status" className="mt-4 rounded-lg bg-amber-50 p-4 text-amber-900">
          Paid features are coming soon. Nothing can be bought or charged yet.
        </p>
      )}
      <div className="rap-compare overflow-x-auto">
        <table className="w-full min-w-[820px] text-left text-sm">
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
                  {c.y && <span className="block text-xs text-slate-500">or {priceLabel(c.y)}</span>}
                  {c.m?.trial_days ? (
                    <span className="block text-xs text-slate-500">{c.m.trial_days}-day free trial</span>
                  ) : null}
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
        Subscriptions renew until you cancel in Settings &gt; Billing. Prices and yearly options are also on the{" "}
        <Link className="text-link underline" href="/pricing">
          pricing page
        </Link>
        .
      </p>
    </article>
  );
}
