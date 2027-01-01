"use client";

import { plans, features, labels, price, contact } from "../../../../shared/plans";
import { useState } from "react";
import { api } from "@/lib/client";
import {
  ReasonDialog,
  RowMenu,
  Section,
  State,
  human,
  useLoad,
  useFilter,
  FilterBar,
  NoMatches,
  Badge,
  Person,
  At,
  Chips,
  useSort,
  MoreInfo,
} from "./kit";
import { BarChart, DonutChart } from "./dashboard";
import { Ic } from "./icons";
import { Monogram } from "./illustrations";

interface Revenue {
  mrr_cents: number;
  active_subscriptions: number;
  trialing_subscriptions: number;
  churned_30d: number;
  churn_rate_30d: number;
  one_off_revenue_cents_30d: number;
  one_off_revenue_cents_total: number;
  subscription_invoices_cents_30d: number;
  ad_spend_cents_30d: number;
  billing_enabled: boolean;
}
interface Purchase {
  id: string;
  user_id: string | null;
  user_name?: string | null;
  user_email?: string | null;
  plan_slug: string;
  status: string;
  amount_total: number | null;
  amount_refunded: number;
  currency: string;
  fulfilment_status: string;
  subject_id: string | null;
  created_at: string;
}
interface Sub {
  id: string;
  user_id: string;
  user_name?: string | null;
  user_email?: string | null;
  plan_name?: string | null;
  status: string;
  current_period_end: string | null;
  cancel_at_period_end: boolean;
  stripe_subscription_id: string | null;
}
interface Ent {
  id: string;
  user_id: string;
  user_name?: string | null;
  user_email?: string | null;
  key: string;
  quantity: number;
  source: string;
  expires_at: string | null;
  revoked_at: string | null;
}
interface Plan {
  slug: string;
  name: string;
  price_cents: number;
  billing_interval: string;
  is_active: boolean;
}
type Action = { title: string; danger?: boolean; run: (reason: string) => Promise<void> };

const validPrice = (value: string | undefined) =>
  value !== undefined && /^(?:0|[1-9]\d*)(?:\.\d{1,2})?$/.test(value) && Number(value) <= 10000;

export const eur = (cents: number | null | undefined) =>
  cents == null ? "—" : `€${(cents / 100).toFixed(cents % 100 ? 2 : 0)}`;

/** Revenue, computed by the API from recorded Stripe events only. */
const PURCHASE_TONE: Record<string, string> = {
  paid: "green",
  pending: "amber",
  partially_refunded: "blue",
  refunded: "",
  expired: "red",
};

export function BillingRevenue() {
  const r = useLoad<Revenue>("/admin/billing/revenue");
  const d = r.data;
  return (
    <Section title="Revenue">
      <State loading={r.loading && !d} error={r.error} retry={r.reload} />
      {d && (
        <>
          {!d.billing_enabled && (
            <p className="card notice">
              Billing is turned off, so nothing can be charged.{" "}
              <span className="setting-hint">Setting: BILLING_ENABLED=false</span>
            </p>
          )}
          <div className="kpi-grid">
            {(
              [
                ["MRR", eur(d.mrr_cents), undefined, "green", "chart"],
                [
                  "Active subscriptions",
                  d.active_subscriptions.toLocaleString(),
                  `${d.trialing_subscriptions} more in trial`,
                  "blue",
                  "users",
                ],
                [
                  "Churned (30 days)",
                  d.churned_30d.toLocaleString(),
                  `${(d.churn_rate_30d * 100).toFixed(1)}% churn rate`,
                  d.churned_30d > 0 ? "red" : "teal",
                  "alert",
                ],
                ["One-off revenue (30 days)", eur(d.one_off_revenue_cents_30d), undefined, "indigo", "list"],
                ["One-off revenue (all time)", eur(d.one_off_revenue_cents_total), undefined, "violet", "layers"],
                ["Subscription invoices (30 days)", eur(d.subscription_invoices_cents_30d), undefined, "green", "file"],
                ["Sponsored-job ad spend (30 days)", eur(d.ad_spend_cents_30d), undefined, "amber", "spark"],
              ] as [string, string, string | undefined, string, string][]
            ).map(([label, value, hint, accent, icon]) => (
              <div className={`card kpi accent-${accent}`} key={label}>
                <span className="kpi-label">
                  <Ic n={icon} s={16} />
                  {label}
                </span>
                <strong>{value}</strong>
                <span className="kpi-hint">{hint ?? "\u00a0"}</span>
              </div>
            ))}
          </div>
          <div className="dash-cols">
            <div className="card accent-green card-accented">
              <div className="card-head">
                <div className="card-title-row">
                  <span className="nav-icon small accent-green" aria-hidden>
                    <Ic n="chart" s={15} />
                  </span>
                  <h3>Revenue mix, last 30 days (EUR)</h3>
                </div>
              </div>
              <BarChart
                label="Revenue mix in the last 30 days, euros"
                rows={[
                  {
                    name: "One-off purchases",
                    value: Math.round(d.one_off_revenue_cents_30d / 100),
                    color: "var(--accent-blue)",
                  },
                  {
                    name: "Subscription invoices",
                    value: Math.round(d.subscription_invoices_cents_30d / 100),
                    color: "var(--accent-green)",
                  },
                  {
                    name: "Sponsored-job ads",
                    value: Math.round(d.ad_spend_cents_30d / 100),
                    color: "var(--accent-violet)",
                  },
                ]}
              />
              <p className="muted" style={{ marginTop: 12 }}>
                From recorded Stripe webhooks; amounts include VAT.
              </p>
            </div>
            <div className="card accent-indigo card-accented">
              <div className="card-head">
                <div className="card-title-row">
                  <span className="nav-icon small accent-indigo" aria-hidden>
                    <Ic n="layers" s={15} />
                  </span>
                  <h3>Share by revenue stream</h3>
                </div>
              </div>
              <DonutChart
                label="Revenue share by stream over the last 30 days"
                centreLabel="30-day total"
                centreValue={eur(
                  d.one_off_revenue_cents_30d + d.subscription_invoices_cents_30d + d.ad_spend_cents_30d,
                )}
                segments={[
                  {
                    name: "One-off purchases",
                    value: d.one_off_revenue_cents_30d,
                    color: "var(--accent-blue)",
                    formatted: eur(d.one_off_revenue_cents_30d),
                  },
                  {
                    name: "Subscriptions",
                    value: d.subscription_invoices_cents_30d,
                    color: "var(--accent-green)",
                    formatted: eur(d.subscription_invoices_cents_30d),
                  },
                  {
                    name: "Sponsored-job ads",
                    value: d.ad_spend_cents_30d,
                    color: "var(--accent-violet)",
                    formatted: eur(d.ad_spend_cents_30d),
                  },
                ]}
              />
            </div>
          </div>
        </>
      )}
    </Section>
  );
}

export function BillingPurchases({ writable }: { writable: boolean }) {
  const [status, setStatus] = useState("");
  const [dialog, setDialog] = useState<Action | null>(null);
  const list = useLoad<Purchase[]>(`/admin/billing/purchases?limit=100${status ? `&status=${status}` : ""}`);
  const f = useFilter(list.data, (p) => `${p.plan_slug} ${p.user_name ?? ""} ${p.user_email ?? ""} ${p.status} ${p.fulfilment_status}`);
  const sort = useSort(f.shown, {
    when: (p) => p.created_at,
    product: (p) => p.plan_slug,
    member: (p) => p.user_name ?? p.user_email ?? p.user_id,
    status: (p) => p.status,
    amount: (p) => p.amount_total,
    fulfilment: (p) => p.fulfilment_status,
  });
  return (
    <Section title="Purchases">
      <FilterBar
        label="Filter purchases"
        value={f.q}
        onChange={f.setQ}
        shown={f.shown.length}
        total={list.data?.length ?? 0}
        noInput={!list.data || list.data.length <= 10}
        lead={
          <Chips
            label="Purchase status"
            value={status}
            onChange={setStatus}
            options={[
              ["", "All"],
              ...["pending", "paid", "partially_refunded", "refunded", "expired"].map((s): [string, string] => [
                s,
                human(s),
              ]),
            ]}
          />
        }
      />
      <State
        loading={list.loading && !list.data}
        error={list.error}
        empty={list.data?.length === 0}
        emptyTitle={status ? `No ${human(status).toLowerCase()} purchases` : "No purchases yet"}
        emptyHint={
          status
            ? "Pick All to see purchases in every status."
            : "One-off payments and refunds appear here once members buy something."
        }
        retry={list.reload}
      />
      {f.filtering && !f.shown.length && <NoMatches onClear={() => f.setQ("")} />}
      {!!f.shown.length && (
        <div className="card">
          <table>
            <thead>
              <tr>
                {sort.th("when", "When")}
                {sort.th("product", "Product")}
                {sort.th("member", "Member")}
                {sort.th("status", "Status")}
                {sort.th("amount", "Amount", "num")}
                {sort.th("fulfilment", "Fulfilment")}
                <th className="actions">Actions</th>
              </tr>
            </thead>
            <tbody>
              {sort.sorted.map((p) => (
                <tr key={p.id}>
                  <td className="time">
                    <At iso={p.created_at} />
                  </td>
                  <td>
                    <div className="person-cell">
                      <Monogram name={human(p.plan_slug)} size={28} />
                      <span>{human(p.plan_slug)}</span>
                    </div>
                  </td>
                  <td>
                    <Person id={p.user_id} name={p.user_name} email={p.user_email} />
                  </td>
                  <td>
                    <span className={`pill ${PURCHASE_TONE[p.status] ?? ""}`}>{human(p.status)}</span>
                  </td>
                  <td className="num">
                    {eur(p.amount_total)}
                    {p.amount_refunded ? ` (refunded ${eur(p.amount_refunded)})` : ""}
                  </td>
                  <td>
                    {human(p.fulfilment_status)}{" "}
                    {p.fulfilment_status === "queued" && (
                      <button
                        className="btn"
                        disabled={!writable}
                        onClick={() =>
                          setDialog({
                            title: `Mark ${p.plan_slug} as fulfilled`,
                            run: async (reason) => {
                              await api(`/admin/billing/purchases/${p.id}/fulfilment`, {
                                method: "POST",
                                json: { reason, fulfilment_status: "done" },
                              });
                              list.reload();
                            },
                          })
                        }
                      >
                        Mark done
                      </button>
                    )}
                  </td>
                  <td className="actions">
                    <RowMenu label={`Actions for ${p.id}`}>
                      {(p.status === "paid" || p.status === "partially_refunded") && (
                        <button
                          className="menu-item danger"
                          disabled={!writable}
                          onClick={() =>
                            setDialog({
                              title: `Refund ${eur((p.amount_total ?? 0) - p.amount_refunded)} through Stripe`,
                              danger: true,
                              run: async (reason) => {
                                await api(`/admin/billing/purchases/${p.id}/refund`, {
                                  method: "POST",
                                  json: { reason },
                                });
                                list.reload();
                              },
                            })
                          }
                        >
                          Refund
                        </button>
                      )}
                    </RowMenu>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {dialog && (
        <ReasonDialog
          title={dialog.title}
          danger={dialog.danger}
          onCancel={() => setDialog(null)}
          onConfirm={async (reason) => {
            await dialog.run(reason);
            setDialog(null);
          }}
        />
      )}
    </Section>
  );
}

export function BillingSubscriptions() {
  const list = useLoad<Sub[]>("/admin/billing/subscriptions?limit=100");
  const f = useFilter(list.data, (s) => `${s.user_name ?? ""} ${s.user_email ?? ""} ${s.user_id} ${s.plan_name ?? ""} ${s.status} ${s.stripe_subscription_id ?? ""}`);
  const sort = useSort(f.shown, {
    member: (s) => s.user_name ?? s.user_email ?? s.user_id,
    plan: (s) => s.plan_name,
    status: (s) => s.status,
    end: (s) => s.current_period_end,
  });
  return (
    <Section title="Subscriptions">
      <State
        loading={list.loading && !list.data}
        error={list.error}
        empty={list.data?.length === 0}
        emptyTitle="No subscriptions yet"
        emptyHint="Paid plans members start through Stripe are listed here."
        retry={list.reload}
      />
      {!!list.data?.length && (
        <FilterBar
          label="Filter by member, status or Stripe id"
          value={f.q}
          onChange={f.setQ}
          shown={f.shown.length}
          total={list.data.length}
        />
      )}
      {f.filtering && !f.shown.length && <NoMatches onClear={() => f.setQ("")} />}
      {!!f.shown.length && (
        <div className="card">
          <table>
            <thead>
              <tr>
                {sort.th("member", "Member")}
                {sort.th("plan", "Plan")}
                {sort.th("status", "Status")}
                {sort.th("end", "Period end")}
                <th>Stripe id</th>
              </tr>
            </thead>
            <tbody>
              {sort.sorted.map((s) => (
                <tr key={s.id}>
                  <td>
                    <Person id={s.user_id} name={s.user_name} email={s.user_email} />
                  </td>
                  <td>{s.plan_name ?? "—"}</td>
                  <td>
                    <Badge status={s.status} />
                    {s.cancel_at_period_end && <div className="muted">Cancels at period end</div>}
                  </td>
                  <td className="time">
                    <At iso={s.current_period_end} />
                  </td>
                  <td>
                    {s.stripe_subscription_id ? <code>{s.stripe_subscription_id}</code> : "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Section>
  );
}

export function BillingEntitlements({ writable }: { writable: boolean }) {
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [dialog, setDialog] = useState<Action | null>(null);
  const list = useLoad<Ent[]>(
    `/admin/billing/entitlements?limit=200${query ? `&q=${encodeURIComponent(query)}` : ""}`,
  );
  const sort = useSort(list.data, {
    member: (e) => e.user_name ?? e.user_email ?? e.user_id,
    key: (e) => e.key,
    qty: (e) => e.quantity,
    source: (e) => e.source,
    expires: (e) => e.expires_at,
  });
  return (
    <Section title="Entitlements">
      <form
        className="toolbar"
        onSubmit={(e) => {
          e.preventDefault();
          setQuery(search.trim());
        }}
      >
        <input
          className="input"
          type="search"
          aria-label="Search entitlements"
          placeholder="Member name, email or feature"
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            if (!e.target.value) setQuery("");
          }}
        />
        <button className="btn">Search</button>
        {list.data && <span className="muted toolbar-count">{list.data.length.toLocaleString()} shown</span>}
      </form>
      <State
        loading={list.loading && !list.data}
        error={list.error}
        empty={list.data?.length === 0}
        emptyTitle={query ? "No entitlements match" : "No entitlements granted"}
        emptyHint={
          query
            ? "Try a member's name or email, or a feature name."
            : "Access granted by purchases, subscriptions or staff grants appears here."
        }
        emptyIcon={query ? "search" : undefined}
        retry={list.reload}
      />
      {!!list.data?.length && (
        <div className="card">
          <table>
            <thead>
              <tr>
                {sort.th("member", "Member")}
                {sort.th("key", "Feature")}
                {sort.th("qty", "Quantity", "num")}
                {sort.th("source", "Source")}
                {sort.th("expires", "Expires")}
                <th className="actions">Actions</th>
              </tr>
            </thead>
            <tbody>
              {sort.sorted.map((e) => (
                <tr key={e.id}>
                  <td>
                    <Person id={e.user_id} name={e.user_name} email={e.user_email} />
                  </td>
                  <td>
                    <code>{e.key}</code>
                  </td>
                  <td className="num">{e.quantity.toLocaleString()}</td>
                  <td>{human(e.source)}</td>
                  <td className="time">
                    {e.revoked_at ? (
                      <span className="pill red">Revoked</span>
                    ) : e.expires_at ? (
                      <At iso={e.expires_at} />
                    ) : (
                      "Never"
                    )}
                  </td>
                  <td className="actions">
                    <RowMenu label={`Actions for ${e.key}`}>
                      {!e.revoked_at && (
                        <button
                          className="menu-item danger"
                          disabled={!writable}
                          onClick={() =>
                            setDialog({
                              title: `Revoke ${e.key}`,
                              danger: true,
                              run: async (reason) => {
                                await api(`/admin/billing/entitlements/${e.id}/revoke`, {
                                  method: "POST",
                                  json: { reason },
                                });
                                list.reload();
                              },
                            })
                          }
                        >
                          Revoke
                        </button>
                      )}
                    </RowMenu>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {dialog && (
        <ReasonDialog
          title={dialog.title}
          danger={dialog.danger}
          onCancel={() => setDialog(null)}
          onConfirm={async (reason) => {
            await dialog.run(reason);
            setDialog(null);
          }}
        />
      )}
    </Section>
  );
}

/** Price editing: a new price creates a new Stripe Price; existing subscribers keep theirs. */
export function BillingPrices({ writable }: { writable: boolean }) {
  const list = useLoad<Plan[]>("/admin/billing/plans");
  const sort = useSort(list.data, {
    name: (p) => p.name,
    interval: (p) => p.billing_interval,
    price: (p) => p.price_cents,
    available: (p) => p.is_active,
  });
  const [edits, setEdits] = useState<Record<string, string>>({});
  const [dialog, setDialog] = useState<Action | null>(null);
  return (
    <Section title="Prices">
      <div className="card accent-green card-accented matrix" tabIndex={0} role="region" aria-label="Launch plans">
        <div className="card-head">
          <div className="card-title-row">
            <span className="nav-icon small accent-green" aria-hidden>
              <Ic n="layers" s={15} />
            </span>
            <h3>Launch plans (read only)</h3>
          </div>
        </div>
        <p>Paid plans are free during launch. Existing quotas still apply.</p>
        {!plans.length ? (
          <p role="alert">Launch plans are unavailable.</p>
        ) : (
          <table aria-label="Launch plans">
            <thead>
              <tr>
                <th>Plan</th>
                {plans.map((p) => (
                  <th key={p.name} scope="col">
                    {p.name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {[false, true].map((yearly) => (
                <tr key={String(yearly)}>
                  <th scope="row">{yearly ? "Yearly" : "Monthly"}</th>
                  {plans.map((p) => (
                    <td key={p.name}>
                      {p.monthly_cents === null ? <a href={contact}>Contact us</a> : price(p, yearly)}
                    </td>
                  ))}
                </tr>
              ))}
              {features.map((key) => (
                <tr key={key}>
                  <th scope="row">{labels[key]}</th>
                  {plans.map((p) => (
                    <td key={p.name}>{typeof p.limits[key] === "number" ? p.limits[key].toLocaleString() : p.limits[key]}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      <h3>Payment products</h3>
      <p className="muted" role="note">
        Nothing is sold while billing is off, and members see no price until it is switched on.
      </p>
      <MoreInfo summary="Where launch prices come from">
        Stored Stripe products. The launch plans (launch_…) take their name and price from the launch price list
        (plans.json), the same list the pricing pages show, so their price is changed there, not here.
      </MoreInfo>
      <State
        loading={list.loading && !list.data}
        error={list.error}
        empty={list.data?.length === 0}
        retry={list.reload}
        emptyIcon="layers"
        emptyTitle="No prices configured"
        emptyHint="Plans defined in the billing catalogue appear here with their price and availability."
      />
      {!!list.data?.length && (
        <div className="card">
          <table>
            <thead>
              <tr>
                {sort.th("name", "Product")}
                {sort.th("interval", "Interval")}
                {sort.th("price", "Price (EUR, incl. VAT)", "num")}
                {sort.th("available", "Available")}
                <th className="actions">Actions</th>
              </tr>
            </thead>
            <tbody>
              {sort.sorted.map((p) => (
                <tr key={p.slug}>
                  <td>{p.name}</td>
                  <td>{human(p.billing_interval)}</td>
                  <td className="num">
                    <input
                      style={{ width: 110, textAlign: "right" }}
                      aria-label={`Price for ${p.name}`}
                      className="input"
                      readOnly={p.slug.startsWith("launch_")}
                      title={p.slug.startsWith("launch_") ? "Set in the launch price list (plans.json)" : undefined}
                      inputMode="decimal"
                      aria-invalid={edits[p.slug] !== undefined && !validPrice(edits[p.slug])}
                      value={edits[p.slug] ?? (p.price_cents / 100).toFixed(2)}
                      onChange={(e) => setEdits({ ...edits, [p.slug]: e.target.value })}
                    />
                  </td>
                  <td>
                    <span className={`pill ${p.is_active ? "green" : ""}`}>{p.is_active ? "Yes" : "No"}</span>
                  </td>
                  <td className="actions">
                    <div className="row">
                      <button
                        className="btn"
                        disabled={
                          !writable ||
                          p.slug.startsWith("launch_") ||
                          !validPrice(edits[p.slug]) ||
                          Math.round(Number(edits[p.slug]) * 100) === p.price_cents
                        }
                        onClick={() => {
                          const cents = Math.round(Number(edits[p.slug]) * 100);
                          setDialog({
                            title: `Change ${p.name} to ${eur(cents)}`,
                            run: async (reason) => {
                              await api(`/admin/billing/plans/${p.slug}`, {
                                method: "PATCH",
                                json: { reason, price_cents: cents },
                              });
                              setEdits(({ [p.slug]: _drop, ...rest }) => rest);
                              list.reload();
                            },
                          });
                        }}
                      >
                        Save price
                      </button>
                      <button
                        className="btn"
                        disabled={!writable}
                        onClick={() =>
                          setDialog({
                            title: `${p.is_active ? "Withdraw" : "Offer"} ${p.name}`,
                            run: async (reason) => {
                              await api(`/admin/billing/plans/${p.slug}`, {
                                method: "PATCH",
                                json: { reason, is_active: !p.is_active },
                              });
                              list.reload();
                            },
                          })
                        }
                      >
                        {p.is_active ? "Withdraw" : "Offer"}
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {dialog && (
        <ReasonDialog
          title={dialog.title}
          onCancel={() => setDialog(null)}
          onConfirm={async (reason) => {
            await dialog.run(reason);
            setDialog(null);
          }}
        />
      )}
    </Section>
  );
}
