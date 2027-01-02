"use client";
// Payments: what is approved and what is still to come, taken from the steps in the member's contracts.
// "Paid" appears only for settled payments (contracts/lifecycle.py): nobody can mark a step paid by hand.
// Nobody's money passes through the platform; payments made through it (when switched on) are listed below.
import { useState } from "react";
import api, { extractErrorMessage } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import type { Contract } from "./ContractPages";
import { goRoute, nameOr, useApi } from "./live";
import { Av, Bars, Btn, Modal, Notice, TitleBand } from "./rap_kit";
import { EmptyState, ErrorState, LoadingState } from "./States";

type Side = "in" | "out";
type Tx = {
  id: string;
  created_at: string;
  released_at?: string | null;
  amount: number;
  currency?: string;
  status: string;
  payer_id?: string;
  payee_id?: string;
  payer?: { full_name?: string | null } | null;
  payee?: { full_name?: string | null } | null;
};
const STATES = ["paid", "due", "later"] as const;
type State = (typeof STATES)[number];
const stateOf = (status: string): State => (status === "PAID" ? "paid" : status === "APPROVED" ? "due" : "later");
const LABEL: Record<State, string> = { paid: "Paid", due: "Approved", later: "Still to come" };
const TX_LABEL: Record<string, string> = {
  RELEASED: "Released",
  ESCROWED: "Recorded",
  REFUNDED: "Refunded",
  PENDING: "Pending",
  FAILED: "Failed",
};

export const money = (n: number, currency = "USD") => {
  try {
    return new Intl.NumberFormat("en", { style: "currency", currency, maximumFractionDigits: n % 1 ? 2 : 0 }).format(n);
  } catch {
    return `${currency} ${n}`;
  }
};
const day = (iso: string) => new Date(iso).toLocaleDateString(undefined, { dateStyle: "medium" });

function Payments({ start }: { start: Side }) {
  const { user } = useAuth();
  const [side, setSide] = useState<Side>(start);
  const contractsQ = useApi<Contract[]>(user ? "/contracts/me" : null);
  const txQ = useApi<Tx[]>(user ? "/payments/transactions" : null);
  const incoming = side === "in";
  const mine = (Array.isArray(contractsQ.data) ? contractsQ.data : []).filter(
    (c) => ["ACTIVE", "COMPLETED"].includes(c.status) && (incoming ? c.worker_id : c.client_id) === user?.id,
  );
  const steps = mine
    .flatMap((c) =>
      (c.milestones ?? []).map((m) => ({ c, m, state: stateOf(m.status), currency: c.currency || "USD" })),
    )
    .sort((a, b) => ["due", "later", "paid"].indexOf(a.state) - ["due", "later", "paid"].indexOf(b.state));
  const open = mine.filter((c) => !c.milestones?.length);
  const tx = (Array.isArray(txQ.data) ? txQ.data : []).filter((t) => (incoming ? t.payee_id : t.payer_id) === user?.id);
  // Amounts in different currencies are never added together (PAY-02).
  const currencies = [...new Set(steps.map((s) => s.currency))];
  const loading = (contractsQ.loading && !contractsQ.data) || (txQ.loading && !txQ.data);
  const failed = [contractsQ, txQ].filter((q) => q.error && !q.data);
  return (
    <div className="rap-ct rap-gig">
      <TitleBand title={incoming ? "Payment records" : "Payments to freelancers"} tone="green" art="salary" />
      <div className="rap-co-tabs" role="group" aria-label="Which payments">
        <button type="button" aria-pressed={incoming} onClick={() => setSide("in")}>
          You earn
        </button>
        <button type="button" aria-pressed={!incoming} onClick={() => setSide("out")}>
          You pay
        </button>
      </div>
      {loading && <LoadingState text="Loading payment records…" />}
      {failed.length > 0 && !loading && (
        <ErrorState title="We couldn't load your payment records." onRetry={() => failed.forEach((q) => q.reload())} />
      )}
      {!loading && (
        <>
          {currencies.map((cur) => {
            const sum = (state: State) =>
              steps.filter((s) => s.currency === cur && s.state === state).reduce((a, s) => a + s.m.amount, 0);
            return (
              <section key={cur} className="rap-gig-money" data-side={side} aria-label={`Payments in ${cur}`}>
                <div className="rap-gig-bar" aria-hidden="true">
                  {STATES.map((s) => (
                    <i key={s} data-state={s} style={{ flexGrow: sum(s) }} />
                  ))}
                </div>
                <dl>
                  {STATES.filter((s) => s !== "paid" || sum(s) > 0).map((s) => (
                    <div key={s} data-state={s}>
                      <dt>{LABEL[s]}</dt>
                      <dd>{money(sum(s), cur)}</dd>
                    </div>
                  ))}
                </dl>
              </section>
            );
          })}
          {steps.length + open.length > 0 && (
            <ul className="rap-gig-list">
              {steps.map(({ c, m, state, currency }) => {
                const other = nameOr(incoming ? c.client : c.worker, incoming ? "The client" : "The professional");
                return (
                  <li key={m.id} className={"rap-gig-item"}>
                    <Av name={other} s={56} />
                    <div>
                      <h2>
                        <a href={`#contractsign/${encodeURIComponent(c.id)}`}>{m.title}</a>
                      </h2>
                      <p>
                        {[other, c.title, m.due_date && state !== "paid" && `due ${day(m.due_date)}`]
                          .filter(Boolean)
                          .join(" · ")}
                      </p>
                    </div>
                    <div className="rap-gig-sum">
                      <strong>{money(m.amount, currency)}</strong>
                      <span className="rap-gig-state" data-state={state === "later" ? "later" : "ACCEPTED"}>
                        {LABEL[state]}
                      </span>
                    </div>
                  </li>
                );
              })}
              {open.map((c) => {
                const other = nameOr(incoming ? c.client : c.worker, incoming ? "The client" : "The professional");
                return (
                  <li key={c.id} className="rap-gig-item">
                    <Av name={other} s={56} />
                    <div>
                      <h2>
                        <a href={`#contractsign/${encodeURIComponent(c.id)}`}>{c.title}</a>
                      </h2>
                      <p>{other}</p>
                    </div>
                    <div className="rap-gig-sum">
                      <strong>{money(c.rate_amount, c.currency || "USD")}</strong>
                      <span>{{ HOURLY: "per hour", MONTHLY: "per month" }[c.rate_type] ?? "for the whole job"}</span>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
          {!failed.length && !steps.length && !open.length && !tx.length && (
            <EmptyState
              icon="payments"
              title="No payments yet"
              text={
                incoming
                  ? "Sign a contract. Every step and its price shows up here."
                  : "Hire someone. Every step you agree to pay shows up here."
              }
              action={
                incoming ? (
                  <Btn onClick={() => goRoute("work")}>Find projects</Btn>
                ) : (
                  <Btn onClick={() => goRoute("talent")}>Find freelancers</Btn>
                )
              }
              secondary={
                <Btn v="gray" onClick={() => goRoute("contracts")}>
                  Contracts
                </Btn>
              }
            />
          )}
          {tx.length > 0 && <Transactions tx={tx} incoming={incoming} onChange={txQ.reload} />}
          <p className="rap-ct-note">You pay each other directly. We never hold or move your money.</p>
        </>
      )}
    </div>
  );
}

/** Payments recorded through the platform's payment feature. */
function Transactions({ tx, incoming, onChange }: { tx: Tx[]; incoming: boolean; onChange: () => void }) {
  // Money movement is gated on the server; a release is only offered when it is switched on.
  const wallet = useApi<{ payments_enabled?: boolean }>("/payments/wallet");
  const live = wallet.data?.payments_enabled === true;
  const [release, setRelease] = useState("");
  const [notice, setNotice] = useState("");
  const currency = tx[0].currency || "USD";
  const months = Array.from({ length: 9 }, (_, i) => {
    const d = new Date();
    d.setDate(1);
    d.setMonth(d.getMonth() - 8 + i);
    return d;
  });
  const monthly = months.map((d) =>
    tx
      .filter((t) => {
        const at = new Date(t.released_at || t.created_at);
        return (
          t.status === "RELEASED" &&
          (t.currency || "USD") === currency &&
          at.getMonth() === d.getMonth() &&
          at.getFullYear() === d.getFullYear()
        );
      })
      .reduce((a, t) => a + t.amount, 0),
  );
  const act = async (path: string, ok: string) => {
    try {
      await api.post(path);
      onChange();
      setNotice(ok);
    } catch (e) {
      setNotice(extractErrorMessage(e, "That didn't work. Please try again."));
    }
    setRelease("");
  };
  return (
    <section aria-labelledby="gig-tx">
      <h2 id="gig-tx">Payment history</h2>
      {monthly.some((v) => v > 0) && (
        <div className="rap-gig-chart" role="img" aria-label={`Released per month in ${currency}`}>
          <Bars d={monthly} c="var(--rap-chart-1)" h={160} />
          <p aria-hidden="true">
            {months.map((d) => (
              <span key={d.toISOString()}>{d.toLocaleString("en", { month: "short" })}</span>
            ))}
          </p>
        </div>
      )}
      <ul className="rap-gig-list">
        {tx.map((t) => {
          const other = nameOr(incoming ? t.payer : t.payee, incoming ? "The client" : "The professional");
          return (
            <li key={t.id} className="rap-gig-item">
              <Av name={other} s={56} />
              <div>
                <h3>{other}</h3>
                <p>{day(t.created_at)}</p>
              </div>
              <div className="rap-gig-sum">
                <strong>{money(t.amount, t.currency)}</strong>
                <span className="rap-gig-state" data-state={t.status === "RELEASED" ? "ACCEPTED" : "later"}>
                  {TX_LABEL[t.status] ?? t.status}
                </span>
              </div>
              {!incoming && t.status === "ESCROWED" && (
                <div className="rap-gig-acts">
                  {live && <Btn onClick={() => setRelease(t.id)}>Release</Btn>}
                  <Btn v="gray" onClick={() => void act(`/payments/${t.id}/refund`, "Refund recorded")}>
                    Refund
                  </Btn>
                </div>
              )}
            </li>
          );
        })}
      </ul>
      <Modal open={!!release} onClose={() => setRelease("")} title="Capture held funds?">
        <p className="text-sm text-slate-500">
          This captures the funds held on your payment method. It does not pay the professional’s bank account: payouts
          aren’t available yet. This can’t be undone.
        </p>
        <div className="mt-5 flex justify-end gap-2">
          <Btn v="gray" onClick={() => setRelease("")}>
            Cancel
          </Btn>
          <Btn onClick={() => void act(`/payments/${release}/release`, "Held funds captured")}>Capture funds</Btn>
        </div>
      </Modal>
      <Notice text={notice} onDismiss={() => setNotice("")} />
    </section>
  );
}

export const Earnings = () => <Payments start="in" />;
export const CoPayments = () => <Payments start="out" />;
