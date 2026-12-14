"use client";

import { useEffect, useRef, useState } from "react";
import { useAuth } from "@/lib/auth";
import api, { extractErrorMessage } from "@/lib/api";
import { PROMOTION_LABELS, formatPrice, priceLabel, type Catalog, type CatalogItem } from "@/lib/billing";
import { goRoute, useApi } from "./live";
import { Btn, Card, cx } from "./rap_kit";
import { BrandingEditor, ReferralBox } from "./rap_billing_extras";

type Entitlement = { id: string; key: string; quantity: number; subject_id: string | null; expires_at: string | null };
type Sub = {
  id: string;
  plan: string;
  plan_name: string;
  status: string;
  current_period_end: string | null;
  cancel_at_period_end: boolean;
};
type Purchase = {
  id: string;
  plan_slug: string;
  status: string;
  amount_total: number | null;
  currency: string;
  created_at: string;
  fulfilment_status: string;
};
type Invoice = {
  id: string;
  amount_paid: number;
  currency: string;
  created_at: string;
  hosted_invoice_url: string | null;
  invoice_pdf: string | null;
};
type Monthly = { available: number; monthly_remaining: number; pack_remaining: number; included_monthly: number };
export type MyBilling = {
  enabled: boolean;
  has_customer: boolean;
  entitlements: Entitlement[];
  subscriptions: Sub[];
  purchases: Purchase[];
  invoices: Invoice[];
  balances: {
    featured_job_credits: number;
    ad_balance_cents: number;
    ai_tokens: number;
    proposals: Monthly;
    messaging: Monthly;
  };
};

const date = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString() : "");

/** A labelled chip for a paid placement (Featured, Urgent, Sponsored, Promoted). */
export function PromotionChip({ kind }: { kind: string }) {
  const label = PROMOTION_LABELS[kind];
  if (!label) return null;
  return (
    <span
      className="rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-900"
      title="Paid placement"
    >
      {label}
    </span>
  );
}

type Placement = {
  label: string;
  campaign_id?: string | null;
  job: { id: string; title: string; company_name?: string | null };
};

/** Featured and Sponsored jobs above the organic results, each labelled. Empty while billing is off. */
export function PaidPlacements() {
  const q = useApi<{ featured: Placement[]; sponsored: Placement[] }>("/billing/placements/jobs");
  const items = [...(q.data?.featured ?? []), ...(q.data?.sponsored ?? [])];
  if (!items.length) return null;
  const open = (p: Placement) => {
    if (p.campaign_id) void api.post(`/billing/placements/sponsored/${p.campaign_id}/click`).catch(() => undefined);
    goRoute(`jobdetail/${encodeURIComponent(p.job.id)}`);
  };
  return (
    <ul aria-label="Paid placements" className="border-b border-amber-200 bg-amber-50/40">
      {items.map((p) => (
        <li key={`${p.label}-${p.job.id}`}>
          <button
            type="button"
            onClick={() => open(p)}
            className="flex w-full items-center gap-3 p-3 text-left hover:bg-amber-50"
          >
            <PromotionChip kind={p.label.toLowerCase()} />
            <span className="min-w-0 flex-1 truncate font-semibold">{p.job.title}</span>
            <span className="text-sm text-slate-500">{p.job.company_name}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

/** "See plans" link shown where a paid option would help (post job, AI limit, profile). */
// Whether billing is switched on, asked once per page load (the catalogue says so).
let billingOn: boolean | undefined;
let billingAsk: Promise<boolean> | undefined;

/** True or false once known; undefined while the catalogue loads. */
export function useBillingOn(ask = true): boolean | undefined {
  const [on, setOn] = useState(billingOn);
  useEffect(() => {
    if (!ask || billingOn !== undefined) return;
    let live = true;
    billingAsk ??= api
      .get<Catalog>("/billing/catalog")
      .then((r) => (billingOn = !!r?.data?.enabled))
      .catch(() => {
        billingAsk = undefined;
        return false;
      });
    billingAsk.then((v) => live && setOn(v));
    return () => {
      live = false;
    };
  }, [ask]);
  return on;
}

/** Test hook: forget the cached billing state. */
export function resetBillingOn(): void {
  billingOn = undefined;
  billingAsk = undefined;
}

/** A link to choose a plan; while billing is off it reads "coming soon" and goes nowhere. */
export function UpgradeLink({ text = "See plans", plan }: { text?: string; plan?: string }) {
  const on = useBillingOn(!!plan);
  if (plan && on !== true)
    return (
      <span className="rap-upgrade-soon" aria-disabled="true" data-testid="upgrade-soon">
        {text} (coming soon)
      </span>
    );
  return (
    <a
      className="text-sm font-semibold text-link underline"
      href={plan ? `/#billing?plan=${encodeURIComponent(plan)}` : "/pricing"}
    >
      {text}
    </a>
  );
}

/** The paid plans (D-37), cheapest first; Free is shown beside them. */
export function paidPlans(items: CatalogItem[]): CatalogItem[] {
  return items
    .filter((i) => i.is_active && i.mode === "subscription" && i.billing_interval === "month")
    .sort((x, y) => x.price_cents - y.price_cents);
}

/** Free and the paid plans as cards. Without `onChoose` (billing off) every paid card says "Coming soon". */
function PlanCards({
  items,
  current,
  busy,
  featured,
  onChoose,
}: {
  items: CatalogItem[];
  current: (slug: string) => boolean;
  busy?: string;
  featured?: string | null;
  onChoose?: (item: CatalogItem) => void;
}) {
  const onFree = !items.some((i) => current(i.slug));
  return (
    <ul className="rap-plan-grid mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-4" aria-label="Plans">
      <li
        aria-current={onFree ? "true" : undefined}
        className={cx(
          "rap-plan-card rounded-lg border p-3",
          onFree ? "rap-plan-current border-brand" : "border-slate-200",
        )}
      >
        {onFree && <span className="rap-plan-badge">Current plan</span>}
        <b className="block">Free</b>
        <span className="rap-plan-price">€0</span>
        <p className="mt-1 text-xs text-slate-600">
          Job search, your profile, matches, messaging with connections, groups, events and Workspace.
        </p>
      </li>
      {items.map((item) => {
        const mine = current(item.slug);
        return (
          <li
            key={item.slug}
            aria-current={mine ? "true" : undefined}
            className={cx(
              "rap-plan-card rounded-lg border p-3",
              mine && "rap-plan-current",
              item.slug === featured || mine ? "border-brand" : "border-slate-200",
            )}
          >
            {mine && <span className="rap-plan-badge">Current plan</span>}
            <b className="block">{item.name}</b>
            <span className="rap-plan-price">{priceLabel(item)}</span>
            <p className="mt-1 text-xs text-slate-600">{item.description}</p>
            {mine ? null : onChoose ? (
              <Btn sm c="mt-2" disabled={!!busy} onClick={() => onChoose(item)}>
                {busy === item.slug ? "Opening checkout…" : `Choose ${item.name}`}
              </Btn>
            ) : (
              <Btn sm c="mt-2" disabled>
                Coming soon
              </Btn>
            )}
          </li>
        );
      })}
    </ul>
  );
}

export type ApplicationAllowance = {
  enforced: boolean;
  free_weekly: number;
  used_this_week: number;
  free_remaining: number;
  pack_credits: number;
  unlimited: boolean;
  remaining: number | null;
};

/** "N of 30 free applications left this week", with upgrade links at zero. */
export function ApplicationsLeft() {
  const q = useApi<ApplicationAllowance>("/applications/me/allowance");
  const a = q.data;
  if (!a || !a.enforced || a.unlimited) return null;
  return (
    <p className="text-xs text-slate-500" data-testid="applications-left">
      {a.free_remaining} of {a.free_weekly} free applications left this week
      {a.pack_credits > 0 && ` · ${a.pack_credits} Apply pack credits`}
      {a.remaining === 0 && (
        <>
          {" · "}
          <UpgradeLink text="Pro: no limit" plan="pro_monthly" />
        </>
      )}
    </p>
  );
}

/** The API's 402 body carries an upgrade link (`upgrade_url`). */
export function paymentRequired(e: unknown): boolean {
  return (e as { response?: { status?: number } })?.response?.status === 402;
}

export async function startCheckout(plan: string, subjectId?: string): Promise<void> {
  const r = await api.post<{ url: string }>("/billing/checkout", { plan, subject_id: subjectId });
  window.location.assign(r.data.url);
}

const PENDING_CHECKOUT_KEY = "rap-pending-checkout";

/** A signed-out visitor chose a plan: after sign-up, Settings > Billing starts its checkout once. */
export function setPendingCheckout(plan: string): void {
  try {
    sessionStorage.setItem(PENDING_CHECKOUT_KEY, plan);
  } catch {
    // Storage blocked: they pick the plan again in Settings > Billing.
  }
}

export function takePendingCheckout(): string | null {
  try {
    const plan = sessionStorage.getItem(PENDING_CHECKOUT_KEY);
    sessionStorage.removeItem(PENDING_CHECKOUT_KEY);
    return plan && /^[a-z0-9_]{1,100}$/.test(plan) ? plan : null;
  } catch {
    return null;
  }
}

function requestedPlan(): string | null {
  if (typeof window === "undefined") return null;
  const query = window.location.hash.split("?")[1] || "";
  return new URLSearchParams(query).get("plan");
}

/** Settings > Billing: plans, balances, invoices, the Stripe portal and purchases. */
export function BillingPanel() {
  const { user } = useAuth();
  return <BillingPanelState key={user?.id ?? "guest"} />;
}

function BillingPanelState() {
  const { user, loading: authLoading } = useAuth();
  const me = useApi<MyBilling>("/billing/me");
  const cat = useApi<Catalog>("/billing/catalog");
  const ref = useApi<{ code: string; credit_cents: number }>("/billing/referral");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState("");
  const [find, setFind] = useState("");
  const wanted = requestedPlan();
  const pendingDone = useRef(false);
  useEffect(() => {
    if (pendingDone.current || authLoading || !user || me.loading || !me.data || cat.loading || !cat.data) return;
    const catalog = cat.data;
    const billing = me.data;
    let active = true;
    // Consume only when the asynchronous handoff actually starts. Strict Mode's
    // discarded subscription cannot consume the stored intent or start checkout.
    const timer = window.setTimeout(() => {
      if (!active || pendingDone.current) return;
      pendingDone.current = true;
      const plan = takePendingCheckout();
      const item = plan ? catalog.items.find((i) => i.slug === plan && i.is_active) : undefined;
      if (!catalog.enabled || !billing.enabled || !item || item.target === "job") return;
      setBusy(item.slug);
      startCheckout(item.slug).catch((e) => {
        if (!active) return;
        setErr(extractErrorMessage(e, "Checkout didn't open. Nothing was charged."));
        setBusy("");
      });
    }, 0);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [authLoading, user, me.loading, me.data, cat.loading, cat.data]);
  if (me.loading || cat.loading) return <p className="text-sm text-slate-500">Loading billing…</p>;
  const enabled = !!cat.data?.enabled;
  const items = (cat.data?.items || []).filter((i) => i.is_active);
  const run = async (key: string, fn: () => Promise<void>) => {
    setErr("");
    setBusy(key);
    try {
      await fn();
    } catch (e) {
      setErr(extractErrorMessage(e, "That didn't work. Nothing was charged."));
    } finally {
      setBusy("");
    }
  };
  const buy = (item: CatalogItem) => run(item.slug, () => startCheckout(item.slug));
  if (!enabled)
    return (
      <Card>
        <h2>Billing &amp; plans</h2>
        <p className="mt-3 text-sm text-slate-600" role="status">
          Paid plans are coming soon. Nothing can be bought or charged yet.
        </p>
        <PlanCards items={paidPlans(cat.data?.items || [])} current={() => false} />
        <p className="mt-3">
          <UpgradeLink text="Compare Free, Pro, Pro Max and Ultra" />
        </p>
      </Card>
    );
  const data = me.data;
  const plans = paidPlans(items);
  const isCurrent = (slug: string) =>
    !!data?.subscriptions.some((s) => s.plan === slug && !["canceled", "incomplete_expired"].includes(s.status));
  return (
    <div className="rap-billing space-y-4">
      <Card>
        <h2>Find a billing setting</h2>
        <p className="mb-3 mt-1 text-sm text-slate-500">Manage plans, allowances and invoices.</p>
        <input
          aria-label="Search billing settings"
          placeholder="Search billing settings"
          value={find}
          onChange={(e) => setFind(e.target.value)}
          className="h-10 w-full rounded-full bg-slate-100 px-4 text-sm"
        />
      </Card>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2>Billing &amp; plans</h2>
        {data?.has_customer && (
          <Btn
            sm
            v="line"
            disabled={busy === "portal"}
            onClick={() =>
              run("portal", async () => {
                const r = await api.post<{ url: string }>("/billing/portal");
                window.location.assign(r.data.url);
              })
            }
          >
            Manage billing and cancel
          </Btn>
        )}
      </div>
      {err && (
        <p role="alert" className="text-sm text-red-700">
          {err}
        </p>
      )}

      <section
        hidden={!!find && !"plans subscriptions renew free".includes(find.toLowerCase())}
        className="rounded-lg bg-surface p-4 shadow-sm"
      >
        <h3 className="font-semibold">Your plans</h3>
        {data?.subscriptions.length ? (
          <ul className="mt-2 space-y-1 text-sm">
            {data.subscriptions.map((s) => (
              <li key={s.id}>
                <b>{s.plan_name}</b> · {s.status}
                {s.current_period_end &&
                  (s.cancel_at_period_end
                    ? ` · ends ${date(s.current_period_end)}`
                    : ` · renews ${date(s.current_period_end)}`)}
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-1 text-sm text-slate-500">You&apos;re on the free plan.</p>
        )}
      </section>

      {data && (
        <section
          hidden={!!find && !"balances allowance credits tokens usage".includes(find.toLowerCase())}
          className="rounded-lg bg-surface p-4 shadow-sm"
        >
          <h3 className="font-semibold">Balances</h3>
          <ul className="rap-stat-grid mt-2">
            {(
              [
                ["Proposals left this month", data.balances.proposals.available, data.balances.proposals, true],
                ["Messaging credits", data.balances.messaging.available, data.balances.messaging, true],
                // Packs and sponsored top-ups are no longer sold (D-20): show what a member still
                // holds from earlier purchases, not empty balances for things they cannot buy.
                ["Extra AI tokens", data.balances.ai_tokens.toLocaleString(), null, data.balances.ai_tokens > 0],
                ["Job credits", data.balances.featured_job_credits, null, data.balances.featured_job_credits > 0],
                [
                  "Sponsored jobs balance",
                  formatPrice(data.balances.ad_balance_cents),
                  null,
                  data.balances.ad_balance_cents > 0,
                ],
              ] as const
            )
              .filter(([, , , show]) => show)
              .map(([label, value, m]) => (
                <li key={label} className="rap-stat">
                  <span>{label}</span>
                  <b>{value}</b>
                  {m && m.included_monthly > 0 && (
                    <span className="rap-meter" aria-hidden>
                      <i style={{ width: `${Math.min(100, (m.monthly_remaining / m.included_monthly) * 100)}%` }} />
                    </span>
                  )}
                </li>
              ))}
          </ul>
        </section>
      )}

      <section
        hidden={!!find && !"buy prices plans upgrade pro max ultra".includes(find.toLowerCase())}
        className="rounded-lg bg-surface p-4 shadow-sm"
      >
        <h3 className="font-semibold">Plans</h3>
        <p className="text-xs text-slate-500">
          {cat.data?.tax_calculated
            ? "Prices include VAT where it applies; tax is calculated at checkout."
            : "Prices are the final amount you pay."}{" "}
          Plans are monthly and renew until you cancel. Paid placements are always labelled.
        </p>
        <PlanCards items={plans} current={isCurrent} busy={busy} featured={wanted} onChoose={buy} />
      </section>

      <section
        hidden={!!find && !"invoices receipts download".includes(find.toLowerCase())}
        className="rounded-lg bg-surface p-4 shadow-sm"
      >
        <h3 className="font-semibold">Invoices</h3>
        {data?.invoices.length ? (
          <table className="v2-table rap-invoice-table mt-2">
            <thead>
              <tr>
                <th>Date</th>
                <th>Amount</th>
                <th>Invoice</th>
              </tr>
            </thead>
            <tbody>
              {data.invoices.map((i) => (
                <tr key={i.id}>
                  <td>{date(i.created_at)}</td>
                  <td className="tabular-nums">{formatPrice(i.amount_paid, i.currency)}</td>
                  <td>
                    {i.invoice_pdf && (
                      <a className="text-link underline" href={i.invoice_pdf} rel="noopener noreferrer" target="_blank">
                        Download PDF
                      </a>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="mt-1 text-sm text-slate-500">
            No invoices yet. Receipts for one-off purchases are emailed by Stripe.
          </p>
        )}
      </section>

      {!!data?.purchases.length && (
        <section
          hidden={!!find && !"purchases payments history".includes(find.toLowerCase())}
          className="rounded-lg bg-surface p-4 shadow-sm"
        >
          <h3 className="font-semibold">Purchases</h3>
          <ul className="mt-2 space-y-1 text-sm">
            {data.purchases.map((p) => (
              <li key={p.id}>
                {date(p.created_at)} · {p.plan_slug.replace(/_/g, " ")} · {p.status}
                {p.amount_total != null && ` · ${formatPrice(p.amount_total, p.currency)}`}
                {p.fulfilment_status === "queued" && " · scheduled by our team"}
              </li>
            ))}
          </ul>
        </section>
      )}

      <BrandingEditor />

      {ref.data && <ReferralBox code={ref.data.code} creditCents={ref.data.credit_cents} />}
    </div>
  );
}
