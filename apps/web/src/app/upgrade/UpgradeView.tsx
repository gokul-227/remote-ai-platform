import Link from "next/link";
import { TrackedLink } from "@/components/TrackedLink";
import { priceLabel, type Catalog, type CatalogItem } from "@/lib/billing";

type Col = "free" | "premium" | "hire";

/** What each plan includes, from the catalogue's grants (apps/api/app/domains/billing/catalog.py). */
export const ROWS: [string, Record<Col, string>][] = [
  ["Search and view jobs", { free: "Yes", premium: "Yes", hire: "Yes" }],
  ["Job applications", { free: "30 a week", premium: "No weekly limit", hire: "30 a week" }],
  ["AI calls (assistant, resume, cover letters)", { free: "1 a week", premium: "5 a week", hire: "1 a week" }],
  ["Profile insights", { free: "No", premium: "Yes", hire: "No" }],
  ["Premium badge and priority applicant flag", { free: "No", premium: "Yes", hire: "No" }],
  ["Post jobs and review applicants", { free: "Yes", premium: "Yes", hire: "Yes" }],
  ["Featured job posts while subscribed", { free: "No", premium: "No", hire: "Yes" }],
  ["Applicant pipeline and featured company page", { free: "No", premium: "No", hire: "Yes" }],
];

function find(catalog: Catalog, slug: string): CatalogItem | undefined {
  return catalog.items.find((i) => i.slug === slug && i.is_active);
}

function Cta({ item, enabled }: { item?: CatalogItem; enabled: boolean }) {
  if (!item || !enabled)
    return <span className="text-sm text-slate-500">{item ? "Coming soon" : "Not available yet"}</span>;
  return (
    <TrackedLink
      href={`/#billing?plan=${encodeURIComponent(item.slug)}`}
      event="upgrade_clicked"
      properties={{ source: "upgrade_page", plan: item.slug }}
      testId={`choose-${item.slug}`}
      className="inline-flex justify-center rounded-full bg-brand px-4 py-2 text-sm font-semibold text-white"
    >
      Choose {item.name.replace(/ \(monthly\)$/, "")}
    </TrackedLink>
  );
}

/** Free vs Premium vs Hire, priced from the live catalogue. */
export function UpgradeView({ catalog }: { catalog: Catalog }) {
  const premium = find(catalog, "premium_monthly");
  const yearly = find(catalog, "premium_yearly");
  const hire = find(catalog, "hire");
  const price = (i?: CatalogItem) => (i ? priceLabel(i) : "—");
  return (
    <article className="rounded-xl border border-slate-200 bg-surface p-6 sm:p-10">
      <h1 className="text-3xl font-bold">Compare plans</h1>
      <p className="mt-3 max-w-2xl text-slate-700">
        Free covers searching, your profile and 30 applications a week. Premium is for job seekers who want more; Hire
        is for teams hiring.
      </p>
      {!catalog.enabled && (
        <p role="status" className="mt-4 rounded-lg bg-amber-50 p-4 text-amber-900">
          Paid features are coming soon. Nothing can be bought or charged yet.
        </p>
      )}
      <div className="mt-8 overflow-x-auto">
        <table className="w-full min-w-[600px] text-left text-sm">
          <thead>
            <tr className="border-b border-slate-200">
              <th scope="col" className="p-3" />
              <th scope="col" className="p-3">
                <span className="block text-lg">Free</span>
                <span className="font-bold">€0</span>
              </th>
              <th scope="col" className="p-3" data-testid="col-premium">
                <span className="block text-lg">Premium</span>
                <span className="font-bold">{price(premium)}</span>
                {yearly && <span className="block text-xs text-slate-500">or {priceLabel(yearly)}</span>}
                {premium?.trial_days ? (
                  <span className="block text-xs text-slate-500">{premium.trial_days}-day free trial</span>
                ) : null}
              </th>
              <th scope="col" className="p-3" data-testid="col-hire">
                <span className="block text-lg">Hire</span>
                <span className="font-bold">{price(hire)}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {ROWS.map(([label, v]) => (
              <tr key={label} className="border-b border-slate-100">
                <th scope="row" className="p-3 font-normal text-slate-700">
                  {label}
                </th>
                <td className="p-3">{v.free}</td>
                <td className="p-3">{v.premium}</td>
                <td className="p-3">{v.hire}</td>
              </tr>
            ))}
            <tr>
              <td className="p-3" />
              <td className="p-3">
                <TrackedLink
                  href="/#register"
                  event="cta_clicked"
                  properties={{ source: "upgrade_page", cta: "signup" }}
                  className="text-sm font-semibold text-link underline"
                >
                  Join free
                </TrackedLink>
              </td>
              <td className="p-3">
                <Cta item={premium} enabled={catalog.enabled} />
              </td>
              <td className="p-3">
                <Cta item={hire} enabled={catalog.enabled} />
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <p className="mt-6 text-sm text-slate-600">
        Subscriptions renew until you cancel in Settings &gt; Billing. Every plan and one-off purchase is on the{" "}
        <Link className="text-link underline" href="/pricing">
          pricing page
        </Link>
        .
      </p>
    </article>
  );
}
