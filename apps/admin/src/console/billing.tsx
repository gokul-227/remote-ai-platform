"use client";

import { useState } from "react";
import { api } from "@/lib/client";
import { ReasonDialog, RowMenu, Section, State, human, useLoad, useFilter, FilterBar, NoMatches, Badge } from "./kit";
import { BarChart } from "./dashboard";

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
  status: string;
  current_period_end: string | null;
  cancel_at_period_end: boolean;
  stripe_subscription_id: string | null;
}
interface Ent {
  id: string;
  user_id: string;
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
        <div className="card">
          {!d.billing_enabled && (
            <p className="muted">
              Billing is turned off, so nothing can be charged.{" "}
              <span className="setting-hint">Setting: BILLING_ENABLED=false</span>
            </p>
          )}
          <div className="kpi-grid">
            {(
              [
                ["MRR", eur(d.mrr_cents)],
                [
                  "Active subscriptions",
                  d.active_subscriptions.toLocaleString(),
                  `${d.trialing_subscriptions} in trial`,
                ],
                [
                  "Churned (30 days)",
                  d.churned_30d.toLocaleString(),
                  `${(d.churn_rate_30d * 100).toFixed(1)}% churn rate`,
                ],
                ["One-off revenue (30 days)", eur(d.one_off_revenue_cents_30d)],
                ["One-off revenue (all time)", eur(d.one_off_revenue_cents_total)],
                ["Subscription invoices (30 days)", eur(d.subscription_invoices_cents_30d)],
                ["Sponsored-job ad spend (30 days)", eur(d.ad_spend_cents_30d)],
              ] as [string, string, string?][]
            ).map(([label, value, hint]) => (
              <div className="card kpi" key={label}>
                <span className="kpi-label">{label}</span>
                <strong>{value}</strong>
                <span className="kpi-hint">{hint ?? "\u00a0"}</span>
              </div>
            ))}
          </div>
          <h3>Revenue mix, last 30 days (EUR)</h3>
          <BarChart
            label="Revenue mix in the last 30 days, euros"
            rows={[
              { name: "One-off purchases", value: Math.round(d.one_off_revenue_cents_30d / 100) },
              { name: "Subscription invoices", value: Math.round(d.subscription_invoices_cents_30d / 100) },
              { name: "Sponsored-job ads", value: Math.round(d.ad_spend_cents_30d / 100) },
            ]}
          />
          <p className="muted">From recorded Stripe webhooks; amounts include VAT.</p>
        </div>
      )}
    </Section>
  );
}

export function BillingPurchases({ writable }: { writable: boolean }) {
  const [status, setStatus] = useState("");
  const [dialog, setDialog] = useState<Action | null>(null);
  const list = useLoad<Purchase[]>(`/admin/billing/purchases?limit=100${status ? `&status=${status}` : ""}`);
  const f = useFilter(list.data, (p) => `${p.plan_slug} ${p.user_id ?? ""} ${p.status} ${p.fulfilment_status}`);
  return (
    <Section title="Purchases">
      <div className="toolbar">
        <label>
          Status{" "}
          <select className="input" value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">All</option>
            {["pending", "paid", "partially_refunded", "refunded", "expired"].map((s) => (
              <option key={s} value={s}>
                {human(s)}
              </option>
            ))}
          </select>
        </label>
      </div>
      <State
        loading={list.loading && !list.data}
        error={list.error}
        empty={list.data?.length === 0}
        emptyTitle="No purchases in this view"
        emptyHint="One-off payments and refunds appear here. Pick All to see every status."
        retry={list.reload}
      />
      {list.data && list.data.length > 10 && (
        <FilterBar
          label="Filter purchases"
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
                <th>When</th>
                <th>Product</th>
                <th>Member</th>
                <th>Status</th>
                <th className="num">Amount</th>
                <th>Fulfilment</th>
                <th className="actions">Actions</th>
              </tr>
            </thead>
            <tbody>
              {f.shown.map((p) => (
                <tr key={p.id}>
                  <td>{p.created_at.slice(0, 10)}</td>
                  <td>{p.plan_slug}</td>
                  <td>
                    <code>{p.user_id ?? "deleted"}</code>
                  </td>
                  <td>
                    <span className={`pill ${PURCHASE_TONE[p.status] ?? ""}`}>{p.status.replace(/_/g, " ")}</span>
                  </td>
                  <td className="num">
                    {eur(p.amount_total)}
                    {p.amount_refunded ? ` (refunded ${eur(p.amount_refunded)})` : ""}
                  </td>
                  <td>
                    {p.fulfilment_status}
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
  const f = useFilter(list.data, (s) => `${s.user_id} ${s.status} ${s.stripe_subscription_id}`);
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
                <th>Member</th>
                <th>Status</th>
                <th>Period end</th>
                <th>Stripe</th>
              </tr>
            </thead>
            <tbody>
              {f.shown.map((s) => (
                <tr key={s.id}>
                  <td>
                    <code>{s.user_id}</code>
                  </td>
                  <td>
                    <Badge status={s.status} />
                    {s.cancel_at_period_end ? <span className="muted"> (cancels at period end)</span> : ""}
                  </td>
                  <td>{s.current_period_end?.slice(0, 10) ?? "—"}</td>
                  <td>
                    <code>{s.stripe_subscription_id}</code>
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
  const [user, setUser] = useState("");
  const [dialog, setDialog] = useState<Action | null>(null);
  const list = useLoad<Ent[]>(
    `/admin/billing/entitlements?limit=200${user ? `&user_id=${encodeURIComponent(user)}` : ""}`,
  );
  return (
    <Section title="Entitlements">
      <div className="toolbar">
        <label>
          Member id{" "}
          <input
            className="input"
            type="search"
            placeholder="Paste a member id to filter"
            value={user}
            onChange={(e) => setUser(e.target.value.trim())}
          />
        </label>
      </div>
      <State
        loading={list.loading && !list.data}
        error={list.error}
        empty={list.data?.length === 0}
        emptyTitle="No entitlements granted"
        emptyHint="Access granted by purchases, subscriptions or staff grants appears here."
        retry={list.reload}
      />
      {!!list.data?.length && (
        <div className="card">
          <table>
            <thead>
              <tr>
                <th>Member</th>
                <th>Key</th>
                <th className="num">Qty</th>
                <th>Source</th>
                <th>Expires</th>
                <th className="actions">Actions</th>
              </tr>
            </thead>
            <tbody>
              {list.data.map((e) => (
                <tr key={e.id}>
                  <td>
                    <code>{e.user_id}</code>
                  </td>
                  <td>{e.key}</td>
                  <td className="num">{e.quantity}</td>
                  <td>{e.source}</td>
                  <td>{e.revoked_at ? "revoked" : (e.expires_at?.slice(0, 10) ?? "—")}</td>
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
  const [edits, setEdits] = useState<Record<string, string>>({});
  const [dialog, setDialog] = useState<Action | null>(null);
  return (
    <Section title="Prices">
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
                <th>Product</th>
                <th>Interval</th>
                <th className="num">Price (EUR, incl. VAT)</th>
                <th>Available</th>
                <th className="actions">Actions</th>
              </tr>
            </thead>
            <tbody>
              {list.data.map((p) => (
                <tr key={p.slug}>
                  <td>{p.name}</td>
                  <td>{human(p.billing_interval)}</td>
                  <td className="num">
                    <input
                      style={{ width: 110, textAlign: "right" }}
                      aria-label={`Price for ${p.name}`}
                      className="input"
                      inputMode="decimal"
                      aria-invalid={edits[p.slug] !== undefined && !validPrice(edits[p.slug])}
                      value={edits[p.slug] ?? (p.price_cents / 100).toFixed(2)}
                      onChange={(e) => setEdits({ ...edits, [p.slug]: e.target.value })}
                    />
                  </td>
                  <td>
                    <span className={`pill ${p.is_active ? "green" : ""}`}>{p.is_active ? "yes" : "no"}</span>
                  </td>
                  <td className="actions">
                    <div className="row">
                      <button
                        className="btn"
                        disabled={!writable || !validPrice(edits[p.slug])}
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
