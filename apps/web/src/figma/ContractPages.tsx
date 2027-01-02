import { useState } from "react";
import api, { extractErrorMessage } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { Deliverables } from "./rap_collab";
import { displayName, firstName, goRoute, nameOr, isMember, statusOf, useApi } from "./live";
import { ProfileSection } from "./ProfileSection";
import { Av, Btn, Field, Ic, Modal, Notice, cx, inputCls, TitleBand } from "./rap_kit";
import { FeedbackModal, useFeedbackTargets, type FeedbackTarget } from "./rap_work";
import { EmptyState, ErrorState, LoadingState } from "./States";

/** Contracts: agree, sign, deliver, finish. One list, one page per contract, always one clear next step. */
type Person = { id: string; full_name?: string | null; headline?: string | null };
type Applicant = {
  application: { status: string; cover_note?: string | null };
  candidate: Person;
  job?: { title?: string; description?: string | null };
};
/** Proposals and applications still open: the organisation can answer any of them with an offer. */
const LIVE = ["SUBMITTED", "APPLIED", "REVIEWING", "SHORTLISTED", "ACCEPTED"];
/** The price line a proposal starts with ("Fixed price: $1800" or "Proposed rate: €60/hr"). */
export function priceOf(
  note?: string | null,
): { type: "FIXED" | "HOURLY"; amount: number; currency?: string } | null {
  const m = /^(Fixed price|Proposed rate): (\D*?)([\d][\d,]*(?:\.\d+)?)/.exec(note ?? "");
  const amount = m ? Number(m[3].replaceAll(",", "")) : NaN;
  if (!m || !(amount > 0)) return null;
  const mark = m[2].trim();
  const currency = ({ $: "USD", "€": "EUR", "£": "GBP", "₹": "INR" } as Record<string, string>)[mark] ?? (/^[A-Z]{3}$/.test(mark) ? mark : undefined);
  return { type: m[1] === "Fixed price" ? "FIXED" : "HOURLY", amount, currency };
}
type Milestone = { id: string; title: string; amount: number; status: string; due_date?: string | null };
export type Contract = {
  id: string;
  title: string;
  status: string;
  project_id?: string | null;
  client_id: string;
  worker_id: string;
  client?: Person | null;
  worker?: Person | null;
  scope_description: string;
  terms?: string | null;
  rate_type: string;
  rate_amount: number;
  currency?: string | null;
  start_date?: string | null;
  end_date?: string | null;
  client_signed_at?: string | null;
  worker_signed_at?: string | null;
  milestones?: Milestone[] | null;
};

const TABS = {
  Open: (c: Contract) => !ended(c),
  Finished: (c: Contract) => ended(c),
} as const;
const PAY: [key: string, label: string, unit: string][] = [
  ["FIXED", "Fixed price", "for the whole job"],
  ["HOURLY", "By the hour", "per hour"],
  ["MONTHLY", "By the month", "per month"],
];
const WORK_STATE: Record<string, string> = {
  PENDING: "Not started",
  IN_PROGRESS: "In progress",
  DELIVERED: "Ready to check",
  APPROVED: "Approved",
  PAID: "Marked paid",
};
const ended = (c: Contract) => ["COMPLETED", "TERMINATED"].includes(c.status);
const finished = (m: Milestone) => ["APPROVED", "PAID"].includes(m.status);
const money = (n: number, currency?: string | null) =>
  new Intl.NumberFormat("en", {
    style: "currency",
    currency: currency || "USD",
    maximumFractionDigits: 2,
    minimumFractionDigits: 0,
  }).format(n);
const pay = (c: Contract) =>
  c.rate_type === "HOURLY"
    ? `${money(c.rate_amount, c.currency)} per hour`
    : c.rate_type === "MONTHLY"
      ? `${money(c.rate_amount, c.currency)} per month`
      : money(c.milestones?.length ? c.milestones.reduce((a, m) => a + m.amount, 0) : c.rate_amount, c.currency);
const day = (iso: string) => new Date(iso).toLocaleDateString(undefined, { dateStyle: "medium" });

/** What has to happen next, and whether this member is the one to do it. */
export function nextStep(c: Contract, me?: string): { text: string; mine: boolean } {
  const client = c.client_id === me;
  const other = nameOr(client ? c.worker : c.client, client ? "the professional" : "the client");
  const Other = other.charAt(0).toUpperCase() + other.slice(1);
  if (c.status === "COMPLETED") return { text: "Finished", mine: false };
  if (c.status === "TERMINATED") return { text: "Ended", mine: false };
  if (c.status !== "ACTIVE")
    return (client ? c.client_signed_at : c.worker_signed_at)
      ? { text: `Waiting for ${other} to sign`, mine: false }
      : { text: "Read and sign", mine: true };
  const steps = c.milestones ?? [];
  const check = steps.find((m) => m.status === "DELIVERED");
  const now = steps.find((m) => !finished(m));
  if (client) {
    if (check) return { text: `Check “${check.title}”`, mine: true };
    if (now) return { text: `${Other} is working on “${now.title}”`, mine: false };
    return steps.length
      ? { text: "Everything is approved. Finish the contract", mine: true }
      : { text: "Work is under way", mine: false };
  }
  const doing = steps.find((m) => ["PENDING", "IN_PROGRESS"].includes(m.status));
  if (doing)
    return { text: doing.status === "PENDING" ? `Start “${doing.title}”` : `Hand in “${doing.title}”`, mine: true };
  if (check) return { text: `${Other} is checking “${check.title}”`, mine: false };
  return { text: steps.length ? `Waiting for ${other} to finish the contract` : "Work is under way", mine: false };
}

export function Contracts() {
  const { user } = useAuth();
  const [hire] = useState(() => new URLSearchParams(window.location.hash.split("?")[1]).get("hire") || "");
  const [offering, setOffering] = useState(!!hire);
  const q = useApi<Contract[]>(user ? "/contracts/me" : null);
  const [tab, setTab] = useState<keyof typeof TABS>("Open");
  const all = Array.isArray(q.data) ? q.data : [];
  const rows = all
    .filter(TABS[tab])
    .map((c) => ({ c, next: nextStep(c, user?.id) }))
    .sort((a, b) => Number(b.next.mine) - Number(a.next.mine));
  if (offering && isMember(user)) return <NewOffer hire={hire} onBack={() => setOffering(false)} />;
  return (
    <div className="rap-ct">
      <TitleBand
        title="Contracts"
        art="docs"
        action={
          isMember(user) && (
            <Btn icon="plus" onClick={() => setOffering(true)}>
              New offer
            </Btn>
          )
        }
      />
      <div className="rap-co-tabs" role="group" aria-label="Which contracts">
        {(Object.keys(TABS) as (keyof typeof TABS)[]).map((t) => (
          <button key={t} type="button" aria-pressed={t === tab} onClick={() => setTab(t)}>
            {t}
            {all.length > 0 && ` ${all.filter(TABS[t]).length}`}
          </button>
        ))}
      </div>
      {q.loading && !q.data ? (
        <LoadingState text="Loading contracts…" />
      ) : q.error && !q.data ? (
        <ErrorState title="We couldn't load your contracts." onRetry={q.reload} />
      ) : rows.length ? (
        <ul className="rap-ct-list">
          {rows.map(({ c, next }) => {
            const mine = c.client_id === user?.id;
            const other = nameOr(mine ? c.worker : c.client, mine ? "The professional" : "The client");
            const steps = c.milestones ?? [];
            return (
              <li key={c.id}>
                <button
                  type="button"
                  data-mine={next.mine}
                  onClick={() => goRoute(`contractsign/${encodeURIComponent(c.id)}`)}
                >
                  <Av name={other} s={56} />
                  <span>
                    <strong>{c.title}</strong>
                    <small>
                      {other} · {pay(c)}
                    </small>
                  </span>
                  {steps.length > 0 && !ended(c) && (
                    <small>
                      {steps.filter(finished).length} of {steps.length} steps done
                    </small>
                  )}
                  <em>{next.text}</em>
                </button>
              </li>
            );
          })}
        </ul>
      ) : (
        <EmptyState
          icon="file"
          title={tab === "Open" ? "No open contracts" : "No finished contracts yet"}
          text="Agree on the work and the price, sign together, then tick off each step."
          action={isMember(user) && <Btn onClick={() => setOffering(true)}>Make an offer</Btn>}
          secondary={
            <Btn v="gray" onClick={() => goRoute("work")}>
              Find work
            </Btn>
          }
        />
      )}
    </div>
  );
}

type Row = { key: number; title: string; amount: string; due: string };
let rowKey = 0;
const emptyRow = (): Row => ({ key: ++rowKey, title: "", amount: "", due: "" });

function NewOffer({ hire, onBack }: { hire: string; onBack: () => void }) {
  const { user } = useAuth();
  const applicants = useApi<Applicant[]>("/applications/company", { limit: 100 });
  // Someone chosen on their profile can get an offer without applying first.
  const chosen = useApi<Person>(hire ? `/members/${encodeURIComponent(hire)}` : null);
  const [worker, setWorker] = useState(hire);
  const [title, setTitle] = useState("");
  const [scope, setScope] = useState("");
  const [type, setType] = useState("FIXED");
  const [amount, setAmount] = useState("");
  const [currency, setCurrency] = useState("EUR");
  const [rows, setRows] = useState<Row[]>([]);
  const [terms, setTerms] = useState("");
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);
  const people = new Map<string, Person>();
  if (chosen.data && hire) people.set(hire, chosen.data);
  // Everyone with a live proposal or application can get an offer; their latest proposal fills it in one tap.
  const proposals = new Map<string, Applicant>();
  for (const a of Array.isArray(applicants.data) ? applicants.data : [])
    if (LIVE.includes(a.application.status)) {
      people.set(a.candidate.id, a.candidate);
      if (!proposals.has(a.candidate.id)) proposals.set(a.candidate.id, a);
    }
  const proposal = proposals.get(worker);
  const fillFromProposal = (a: Applicant) => {
    const terms = priceOf(a.application.cover_note);
    setTitle(a.job?.title?.slice(0, 255) ?? "");
    setScope(a.job?.description?.trim() ?? "");
    if (terms) {
      setType(terms.type);
      setAmount(String(terms.amount));
      if (terms.currency) setCurrency(terms.currency);
      setRows([]);
    }
  };
  people.delete(user?.id ?? "");
  const loading = (applicants.loading && !applicants.data) || (!!hire && chosen.loading && !chosen.data);
  const sum = rows.reduce((a, r) => a + (Number(r.amount) || 0), 0);
  const fixed = type === "FIXED";
  const stepped = fixed && rows.length > 0;
  const price = stepped ? sum : Number(amount);
  const change = (key: number, patch: Partial<Row>) =>
    setRows((list) => list.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  const send = async () => {
    const missing = !people.has(worker)
      ? "Choose who the offer is for."
      : !title.trim()
        ? "Give the contract a name."
        : !scope.trim()
          ? "Describe the work."
          : stepped && rows.some((r) => !r.title.trim() || !(Number(r.amount) > 0))
            ? "Give every step a name and a price, or remove it."
            : !(price > 0)
              ? "Enter a price."
              : "";
    setProblem(missing);
    if (missing || busy) return;
    setBusy(true);
    try {
      const made = await api.post<{ id: string }>("/contracts", {
        worker_id: worker,
        title: title.trim(),
        scope_description: scope.trim(),
        rate_type: type,
        rate_amount: price,
        currency,
        terms: terms.trim() || null,
        milestones: stepped
          ? rows.map((r) => ({
              title: r.title.trim(),
              amount: Number(r.amount),
              due_date: r.due ? new Date(`${r.due}T12:00:00`).toISOString() : null,
            }))
          : [],
      });
      // The button says "Sign and send". If only the signature fails, the contract page asks for it again.
      await api.post(`/contracts/${made.data.id}/sign`).catch(() => undefined);
      goRoute(`contractsign/${encodeURIComponent(made.data.id)}`);
    } catch (e) {
      setProblem(extractErrorMessage(e, "We couldn’t send the offer."));
      setBusy(false);
    }
  };
  return (
    <div className="rap-ct">
      <button type="button" className="rap-ct-back" onClick={onBack}>
        <Ic n="back" s={18} />
        Contracts
      </button>
      <h1>New offer</h1>
      <form
        className="rap-ct-form"
        onSubmit={(e) => {
          e.preventDefault();
          void send();
        }}
      >
        <ProfileSection title="Who">
          {loading ? (
            <LoadingState text="Loading people…" rows={1} />
          ) : people.size ? (
            <Field label="Professional">
              <select
                className={inputCls}
                value={people.has(worker) ? worker : ""}
                onChange={(e) => setWorker(e.target.value)}
              >
                <option value="">Choose a person</option>
                {[...people].map(([id, p]) => (
                  <option key={id} value={id}>
                    {displayName(p)}
                    {proposals.get(id)?.job?.title
                      ? ` — ${proposals.get(id)?.job?.title}`
                      : p.headline
                        ? ` — ${p.headline}`
                        : ""}
                  </option>
                ))}
              </select>
            </Field>
          ) : applicants.error || chosen.error ? (
            <ErrorState
              title="We couldn’t load people."
              onRetry={() => {
                applicants.reload();
                chosen.reload();
              }}
            />
          ) : (
            <div className="rap-pf-empty">
              <p>People who send a proposal appear here. You can also open someone’s profile and choose Hire.</p>
              <Btn type="button" v="gray" onClick={() => goRoute("candidates")}>
                Open applicants
              </Btn>
              <Btn type="button" onClick={() => goRoute("engineers")}>
                Find people
              </Btn>
            </div>
          )}
        </ProfileSection>
        {proposal && (
          <section className="rap-ct-proposal" aria-label="Their proposal">
            <h2>Their proposal for {proposal.job?.title ?? "your project"}</h2>
            {proposal.application.cover_note && <p>{proposal.application.cover_note}</p>}
            <Btn type="button" v="outline" icon="check" onClick={() => fillFromProposal(proposal)}>
              Use their proposal
            </Btn>
          </section>
        )}
        <ProfileSection title="What">
          <Field label="Contract title">
            <input
              className={inputCls}
              maxLength={255}
              placeholder="New booking page"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
          </Field>
          <Field label="Scope of work">
            <textarea
              rows={4}
              className={inputCls}
              placeholder="What will be made, and what does finished look like?"
              value={scope}
              onChange={(e) => setScope(e.target.value)}
            />
          </Field>
        </ProfileSection>
        <ProfileSection title="Price">
          <div className="rap-ct-pay" role="radiogroup" aria-label="How you pay">
            {PAY.map(([key, label, unit]) => (
              <label key={key}>
                <input type="radio" name="pay" checked={type === key} onChange={() => setType(key)} />
                <b>{label}</b>
                <small>{unit}</small>
              </label>
            ))}
          </div>
          <div className="rap-ct-price">
            {stepped ? (
              <p>
                Total <strong>{money(sum, currency)}</strong>
              </p>
            ) : (
              <Field label="Price">
                <input
                  type="number"
                  min={1}
                  step="any"
                  inputMode="decimal"
                  className={inputCls}
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                />
              </Field>
            )}
            <Field label="Currency">
              <select className={inputCls} value={currency} onChange={(e) => setCurrency(e.target.value)}>
                {[...new Set([currency, "EUR", "USD", "GBP", "CHF"])].map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </Field>
          </div>
          {fixed && (
            <>
              {rows.length > 0 && (
                <ol className="rap-ct-rows" aria-label="Steps">
                  {rows.map((r, i) => (
                    <li key={r.key}>
                      <Field label={`Step ${i + 1}`}>
                        <input
                          className={inputCls}
                          maxLength={255}
                          placeholder="First draft"
                          value={r.title}
                          onChange={(e) => change(r.key, { title: e.target.value })}
                        />
                      </Field>
                      <Field label={`Price of step ${i + 1}`}>
                        <input
                          type="number"
                          min={1}
                          step="any"
                          inputMode="decimal"
                          className={inputCls}
                          value={r.amount}
                          onChange={(e) => change(r.key, { amount: e.target.value })}
                        />
                      </Field>
                      <Field label={`Step ${i + 1} due (optional)`}>
                        <input
                          type="date"
                          className={inputCls}
                          value={r.due}
                          onChange={(e) => change(r.key, { due: e.target.value })}
                        />
                      </Field>
                      <button
                        type="button"
                        aria-label={`Remove step ${i + 1}`}
                        onClick={() => setRows((list) => list.filter((x) => x.key !== r.key))}
                      >
                        <Ic n="x" s={18} />
                      </button>
                    </li>
                  ))}
                </ol>
              )}
              <Btn
                type="button"
                v="gray"
                icon="plus"
                c="justify-self-start min-h-12"
                onClick={() => setRows([...rows, emptyRow()])}
              >
                {rows.length ? "Add another step" : "Split into steps"}
              </Btn>
            </>
          )}
        </ProfileSection>
        <ProfileSection title="Anything else">
          <Field label="Terms (optional)">
            <textarea
              rows={3}
              className={inputCls}
              placeholder="Notice period, confidentiality, who owns the result"
              value={terms}
              onChange={(e) => setTerms(e.target.value)}
            />
          </Field>
        </ProfileSection>
        <footer className="rap-ct-send">
          {problem && <p role="alert">{problem}</p>}
          <Btn type="submit" disabled={busy}>
            {busy ? "Sending…" : "Sign and send offer"}
          </Btn>
          <small>Work starts when you have both signed. You pay each other directly, not through this platform.</small>
        </footer>
      </form>
    </div>
  );
}

const PATH = ["Offer", "Both signed", "Work", "Finished"];

export function ContractSign() {
  const { user } = useAuth();
  const [id] = useState(
    () => new URLSearchParams(window.location.search).get("id") || sessionStorage.getItem("rap-contract-id") || "",
  );
  const q = useApi<Contract>(id ? `/contracts/${id}` : null);
  const fb = useFeedbackTargets(user?.id);
  const [reviewing, setReviewing] = useState<FeedbackTarget | null>(null);
  const [ending, setEnding] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const c = q.data;
  if (id && q.error && statusOf(q.error) !== 404 && !c)
    return <ErrorState title="We couldn’t load this contract." onRetry={q.reload} />;
  if (!id || (q.error && !c))
    return (
      <EmptyState
        icon="file"
        title="Contract not found"
        text="Only the two people in a contract can open it."
        action={<Btn onClick={() => goRoute("contracts")}>Go to contracts</Btn>}
      />
    );
  if (!c) return <LoadingState text="Loading contract…" />;

  const client = c.client_id === user?.id;
  const person = client ? c.worker : c.client;
  const other = displayName(person);
  const first = firstName(person, client ? "the professional" : "the client");
  const mySign = client ? c.client_signed_at : c.worker_signed_at;
  const steps = c.milestones ?? [];
  const next = nextStep(c, user?.id);
  const active = c.status === "ACTIVE";
  const at = c.status === "COMPLETED" ? 4 : active ? 2 : 0;
  const target = fb.targets.find((t) => t.key === c.id);
  const current =
    (client
      ? steps.find((m) => m.status === "DELIVERED")
      : steps.find((m) => ["PENDING", "IN_PROGRESS"].includes(m.status))) ?? null;
  const act = async (fn: () => Promise<unknown>, ok: string) => {
    if (busy) return;
    setBusy(true);
    try {
      await fn();
      q.reload();
      setNotice(ok);
    } catch (e) {
      setNotice(extractErrorMessage(e, "That didn't work. Please try again."));
    } finally {
      setBusy(false);
      setEnding(false);
    }
  };
  const move = (m: Milestone, status: string, ok: string) =>
    act(() => api.patch(`/contracts/${c.id}/milestones/${m.id}/status`, { status }), ok);
  const write = () => {
    sessionStorage.setItem("rap-contact-id", client ? c.worker_id : c.client_id);
    goRoute("messenger");
  };
  const closing = !active && !ended(c);

  return (
    <div className="rap-ct">
      <button type="button" className="rap-ct-back" onClick={() => goRoute("contracts")}>
        <Ic n="back" s={18} />
        Contracts
      </button>
      <section className="rap-ct-hero" aria-label={c.title}>
        <Av name={other} s={76} />
        <div>
          <h1>{c.title}</h1>
          <p>
            {client ? "With" : "For"} {nameOr(person, client ? "the professional" : "the client")}
          </p>
        </div>
        <strong>{pay(c)}</strong>
        {c.status !== "TERMINATED" && (
          <ol className="rap-ct-path" aria-label="Where this contract is">
            {PATH.map((p, i) => (
              <li key={p} data-done={i < at} aria-current={i === at ? "step" : undefined}>
                <i>{i < at ? <Ic n="check" s={15} /> : i + 1}</i>
                {p}
              </li>
            ))}
          </ol>
        )}
      </section>

      <section className={cx("rap-ct-next", next.mine && "is-mine")} aria-label="Next step">
        <h2>{next.text}</h2>
        {mySign && closing && <p>You signed on {day(mySign)}.</p>}
        {!mySign && closing && <p>Read the work, price and terms below first.</p>}
        <div>
          {!mySign && closing && (
            <>
              <Btn disabled={busy} onClick={() => act(() => api.post(`/contracts/${c.id}/sign`), "Signed")}>
                Sign contract
              </Btn>
              <Btn v="gray" disabled={busy} onClick={() => setEnding(true)}>
                Decline
              </Btn>
            </>
          )}
          {active && current && !client && (
            <Btn
              disabled={busy}
              onClick={() =>
                current.status === "PENDING"
                  ? move(current, "IN_PROGRESS", "Started")
                  : move(current, "DELIVERED", `Handed in. ${nameOr(person, "The client")} can check it now`)
              }
            >
              {current.status === "PENDING" ? "Start" : "Hand in"}
            </Btn>
          )}
          {active && current && client && (
            <>
              <Btn disabled={busy} onClick={() => move(current, "APPROVED", "Approved")}>
                Approve
              </Btn>
              <Btn v="gray" disabled={busy} onClick={() => move(current, "IN_PROGRESS", "Changes requested")}>
                Ask for changes
              </Btn>
            </>
          )}
          {active && client && steps.every(finished) && (
            <Btn
              disabled={busy}
              onClick={() =>
                act(async () => {
                  await api.post(`/contracts/${c.id}/complete`);
                  fb.reload();
                }, "Contract finished. Leave feedback for " + first)
              }
            >
              Finish contract
            </Btn>
          )}
          {target && <Btn onClick={() => setReviewing(target)}>Leave feedback</Btn>}
          <Btn v="gray" icon="chat" onClick={write}>
            Message {first}
          </Btn>
          {/* Time is logged on project tasks: only a contract with a project has a diary. */}
          {active && !client && c.project_id && (
            <Btn v="gray" icon="clock" onClick={() => goRoute("worklog")}>
              Work diary
            </Btn>
          )}
        </div>
      </section>

      {steps.length > 0 && (
        <ProfileSection title="Steps">
          <ol className="rap-ct-steps">
            {steps.map((m, i) => (
              <li key={m.id} data-state={m.status} aria-current={active && current?.id === m.id ? "step" : undefined}>
                <i>{finished(m) ? <Ic n="check" s={18} /> : i + 1}</i>
                <span>
                  <strong>{m.title}</strong>
                  <small>
                    {WORK_STATE[m.status] ?? m.status}
                    {m.due_date && ` · due ${day(m.due_date)}`}
                  </small>
                </span>
                <b>{money(m.amount, c.currency)}</b>
              </li>
            ))}
          </ol>
        </ProfileSection>
      )}
      <ProfileSection title="The work">
        <p className="rap-pf-text">{c.scope_description}</p>
        {(c.start_date || c.end_date) && (
          <p>
            {c.start_date && `Starts ${day(c.start_date)}`}
            {c.start_date && c.end_date && " · "}
            {c.end_date && `ends ${day(c.end_date)}`}
          </p>
        )}
      </ProfileSection>
      {c.terms && (
        <ProfileSection title="Terms">
          <p className="rap-pf-text">{c.terms}</p>
        </ProfileSection>
      )}
      {(active || ended(c)) && steps.length > 0 && (
        <Deliverables
          contractId={c.id}
          party={client ? "client" : c.worker_id === user?.id ? "worker" : null}
          active={active}
          milestones={steps}
        />
      )}
      <p className="rap-ct-note">
        <Ic n="shieldcheck" s={20} />
        You pay each other directly, outside the platform. Approving a step does not move money.
      </p>
      {(active || (closing && mySign)) && (
        <button type="button" className="rap-ct-end" onClick={() => setEnding(true)}>
          {active ? "End contract early" : "Withdraw from this contract"}
        </button>
      )}
      <Modal
        open={ending}
        onClose={() => setEnding(false)}
        title={active ? "End this contract?" : "Decline this contract?"}
      >
        <p>{nameOr(person, client ? "The professional" : "The client")} will be told. This can’t be undone.</p>
        <div className="mt-4 flex flex-wrap gap-2">
          <Btn
            v="danger"
            disabled={busy}
            onClick={() =>
              act(() => api.post(`/contracts/${c.id}/terminate`), active ? "Contract ended" : "Contract declined")
            }
          >
            {active ? "End contract" : "Decline contract"}
          </Btn>
          <Btn v="gray" onClick={() => setEnding(false)}>
            Keep it
          </Btn>
        </div>
      </Modal>
      <FeedbackModal
        target={reviewing}
        onClose={() => setReviewing(null)}
        onSent={(m) => {
          if (reviewing) fb.markSent(reviewing.key);
          setReviewing(null);
          setNotice(m);
        }}
      />
      <Notice text={notice} onDismiss={() => setNotice("")} />
    </div>
  );
}
