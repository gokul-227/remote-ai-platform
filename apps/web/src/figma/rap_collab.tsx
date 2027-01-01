import { UpgradeLink } from "./rap_billing";
import { useEffect, useId, useRef, useState } from "react";
import { Ic, Btn, Card, Tag, Modal, Field, inputCls, Notice, cx } from "./rap_kit";
import api, { extractErrorMessage } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useApi, safeHref, timeAgo, statusOf, goRoute } from "./live";
import { Page, Empty, Failed, fmt, human, openExternal } from "./collab_shared";

/* Collaboration screens: meetings, support, the assistant and milestone
   deliverables. All data is live; links from users go through safeHref and
   open with noopener so a destination page can never reach this app. */

/* ---------------- Support ---------------- */

interface Ticket {
  id: string;
  subject: string;
  category: string;
  severity: string;
  status: string;
  created_at: string;
  updated_at: string;
}
interface TicketDetail {
  ticket: Ticket;
  messages: { id: string; body: string; from_staff: boolean; created_at: string }[];
}

const STATUS_TONE: Record<string, string> = {
  OPEN: "blue",
  IN_PROGRESS: "indigo",
  WAITING_ON_USER: "amber",
  RESOLVED: "green",
  CLOSED: "gray",
};

export function Support() {
  const { user } = useAuth();
  const list = useApi<Ticket[]>(user ? "/support/tickets" : null);
  const [sel, setSel] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [msg, setMsg] = useState("");
  const [search, setSearch] = useState("");
  const tickets = (list.data ?? []).filter((ticket) =>
    `${ticket.subject} ${human(ticket.category)} ${human(ticket.status)}`
      .toLowerCase()
      .includes(search.trim().toLowerCase()),
  );
  if (!user)
    return (
      <Page art="help" title="Support tickets" sub="Sign in to contact support.">
        <Empty icon="question" title="Sign in to open a ticket" text="Browse the help center for common questions." />
      </Page>
    );
  return (
    <Page
      art="help"
      title="Support tickets"
      sub="Ask our team for help. We reply here and notify you."
      action={
        <Btn icon="plus" onClick={() => setOpen(true)}>
          New ticket
        </Btn>
      }
    >
      {msg && <Notice text={msg} onDismiss={() => setMsg("")} />}
      <Card c="mb-4">
        <h2 className="text-lg font-semibold">Find the help you need</h2>
        <p className="mb-3 mt-1 text-sm text-slate-500">
          Search your tickets or browse guidance before contacting the team.
        </p>
        <input
          type="search"
          aria-label="Search support tickets"
          placeholder="Search tickets by subject, category or status"
          className={inputCls}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <div className="rap-setting-tiles">
          <button type="button" onClick={() => setOpen(true)}>
            <Ic n="chat" s={20} />
            <span>Contact support</span>
            <Ic n="right" s={16} />
          </button>
          <button type="button" onClick={() => goRoute("help")}>
            <Ic n="question" s={20} />
            <span>Help center</span>
            <Ic n="right" s={16} />
          </button>
        </div>
      </Card>
      <div className="rap-support-layout">
        <div className="grid content-start gap-2">
          {!!list.error && !list.data ? (
            <Failed retry={list.reload} />
          ) : (list.data ?? []).length === 0 ? (
            <Card>
              <h2 className="font-semibold">Your support tickets</h2>
              <p className="mt-2 text-sm text-slate-500">
                Tickets and replies stay together here. Include what happened and the screen you were using when you
                contact us.
              </p>
            </Card>
          ) : tickets.length === 0 ? (
            <Card>
              <p className="text-sm text-slate-500">No matching tickets. Try another subject or category.</p>
            </Card>
          ) : (
            tickets.map((t) => (
              <button
                key={t.id}
                onClick={() => setSel(t.id)}
                aria-pressed={sel === t.id}
                className={`rounded-xl border p-3 text-left ${sel === t.id ? "border-brand bg-brand-soft" : "border-slate-200 bg-surface"}`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold">{t.subject}</span>
                  <Tag t={STATUS_TONE[t.status]}>{human(t.status)}</Tag>
                </div>
                <span className="text-xs text-slate-500">
                  {human(t.category)} · updated {timeAgo(t.updated_at)}
                </span>
              </button>
            ))
          )}
        </div>
        {sel ? (
          <TicketThread id={sel} onChange={list.reload} />
        ) : (
          <Card>
            <Empty
              icon="inbox"
              title="How can we help?"
              text="Select a ticket to read replies, or open a new conversation with our support team."
            />
            <div className="flex justify-center pb-4">
              <Btn icon="plus" onClick={() => setOpen(true)}>
                New ticket
              </Btn>
            </div>
            <div className="rap-channel-guide">
              <h3>Keep the conversation in one place</h3>
              <p>You can add details and follow progress in the ticket thread. We notify you when the team replies.</p>
            </div>
          </Card>
        )}
      </div>
      <NewTicket
        open={open}
        onClose={() => setOpen(false)}
        onDone={(id) => {
          setOpen(false);
          setSel(id);
          setMsg("Ticket opened. We’ll reply here.");
          list.reload();
        }}
      />
    </Page>
  );
}

function TicketThread({ id, onChange }: { id: string; onChange: () => void }) {
  const q = useApi<TicketDetail>(`/support/tickets/${id}`);
  const [body, setBody] = useState("");
  const [err, setErr] = useState("");
  const send = async () => {
    if (!body.trim()) return;
    try {
      await api.post(`/support/tickets/${id}/messages`, { body });
      setBody("");
      q.reload();
      onChange();
    } catch (e) {
      setErr(extractErrorMessage(e, "Couldn’t send your reply."));
    }
  };
  const close = async () => {
    await api.post(`/support/tickets/${id}/close`).catch(() => undefined);
    q.reload();
    onChange();
  };
  if (q.error && !q.data) return <Failed retry={q.reload} />;
  if (!q.data) return <p className="text-slate-500">Loading…</p>;
  const t = q.data.ticket;
  return (
    <Card>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="font-bold">{t.subject}</h3>
          <p className="text-xs text-slate-500">
            {human(t.category)} · opened {fmt(t.created_at)}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Tag t={STATUS_TONE[t.status]}>{human(t.status)}</Tag>
          {t.status !== "CLOSED" && (
            <Btn sm v="ghost" onClick={close}>
              Close ticket
            </Btn>
          )}
        </div>
      </div>
      <ol className="grid gap-2">
        {q.data.messages.map((m) => (
          <li key={m.id} className={`rounded-lg p-3 text-sm ${m.from_staff ? "bg-brand-soft" : "bg-slate-50"}`}>
            <p className="mb-1 text-xs font-semibold text-slate-500">
              {m.from_staff ? "Support team" : "You"} · {timeAgo(m.created_at)}
            </p>
            <p className="whitespace-pre-line">{m.body}</p>
          </li>
        ))}
      </ol>
      {t.status === "CLOSED" ? (
        <p className="mt-3 text-sm text-slate-500">This ticket is closed. Open a new one if you still need help.</p>
      ) : (
        <div className="mt-3 grid gap-2">
          <label className="sr-only" htmlFor="ticket-reply">
            Reply
          </label>
          <textarea
            id="ticket-reply"
            className={`${inputCls} h-24 py-2`}
            value={body}
            onChange={(e) => setBody(e.target.value)}
            maxLength={10000}
            placeholder="Write a reply…"
          />
          {err && (
            <p role="alert" className="text-sm text-red-600">
              {err}
            </p>
          )}
          <div className="flex justify-end">
            <Btn sm onClick={send}>
              Send reply
            </Btn>
          </div>
        </div>
      )}
    </Card>
  );
}

function NewTicket({ open, onClose, onDone }: { open: boolean; onClose: () => void; onDone: (id: string) => void }) {
  const [subject, setSubject] = useState("");
  const [category, setCategory] = useState("OTHER");
  const [body, setBody] = useState("");
  const [err, setErr] = useState("");
  const submit = async () => {
    try {
      const r = await api.post<TicketDetail>("/support/tickets", { subject, category, body });
      setSubject("");
      setBody("");
      onDone(r.data.ticket.id);
    } catch (e) {
      setErr(extractErrorMessage(e, "Couldn’t open the ticket."));
    }
  };
  return (
    <Modal open={open} onClose={onClose} title="Contact support">
      <div className="grid gap-3">
        <Field label="Subject">
          <input className={inputCls} value={subject} onChange={(e) => setSubject(e.target.value)} maxLength={255} />
        </Field>
        <Field label="Topic">
          <select className={inputCls} value={category} onChange={(e) => setCategory(e.target.value)}>
            <option value="ACCOUNT">Account & sign-in</option>
            <option value="BUG">Something is broken</option>
            <option value="CONTRACT">Contracts & deliverables</option>
            <option value="SAFETY">Safety or abuse</option>
            <option value="OTHER">Something else</option>
          </select>
        </Field>
        <Field label="What happened?">
          <textarea className={`${inputCls} h-32 py-2`} value={body} onChange={(e) => setBody(e.target.value)} />
        </Field>
        <p className="text-xs text-slate-500">Never include passwords or one-time codes.</p>
        {err && (
          <p role="alert" className="text-sm text-red-600">
            {err}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <Btn v="gray" onClick={onClose}>
            Cancel
          </Btn>
          <Btn onClick={submit}>Send</Btn>
        </div>
      </div>
    </Modal>
  );
}

/* ---------------- Assistant ---------------- */

interface ChatOut {
  reply: string;
  tool: string | null;
  kind: "READ" | "DRAFT" | "WRITE" | null;
  result: Record<string, any> | null;
  pending_action: { id: string; summary: string; expires_at: string; effect?: string } | null;
}
interface Turn {
  role: "user" | "assistant";
  text: string;
  out?: ChatOut;
  actionState?: string;
}

type Ability = { name: string; kind: string; effect?: string | null; description: string };
/**
 * Tool descriptions are written for the model (ids, enum values, the list of screen names).
 * People see the plain part only: "Take me to a screen", not "screen must be one of: home, feed…".
 */
export function plainAbility(text: string): string {
  let t = text.split(/\s+\w+ must be one of\b/)[0];
  t = t.replace(/\s*\([^)]*\b[A-Z]{3,}\b[^)]*\)/g, ""); // "(kind DOC/SHEET/SLIDES)", "(visibility PUBLIC, …)"
  t = t.replace(/\s*\(by [^)]*\bids?\)/gi, ""); // "(by channel id)"
  t = t.replace(/,? (?:with|and) their ids\b/gi, "");
  t = t.replace(/ by (?:user )?id\b/gi, "");
  t = t
    .replace(/\bfor the user\b/gi, "for you")
    .replace(/\bthe user\b/gi, "you")
    .replace(/\bfile metadata using current permissions\b/gi, "details of a file you can open")
    .replace(/\ban authori[sz]ed /gi, "a ")
    .replace(/\bauthori[sz]ed /gi, "");
  t = t.trim();
  return /[.!?]$/.test(t) ? t : `${t}.`;
}
/** Everything the assistant can do, from the live list; loaded only when opened. */
function AssistantAbilities() {
  const [open, setOpen] = useState(false);
  const q = useApi<Ability[]>(open ? "/assistant/tools" : null);
  const rows = Array.isArray(q.data) ? q.data : [];
  const groups: [string, Ability[]][] = [
    ["Finds and shows", rows.filter((t) => t.kind === "READ")],
    ["Writes a draft for you", rows.filter((t) => t.kind === "DRAFT")],
    ["Does it after you confirm", rows.filter((t) => !["READ", "DRAFT"].includes(t.kind))],
  ];
  return (
    <div className="text-left text-sm">
      <button
        type="button"
        className="min-h-11 font-semibold text-link"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        {open ? "Hide the full list" : "See everything it can do"}
      </button>
      {open && !q.data && !q.error && <p>Loading…</p>}
      {open && !!q.error && <Failed retry={q.reload} />}
      {open &&
        groups.map(
          ([title, items]) =>
            items.length > 0 && (
              <section key={title} className="mb-2">
                <h3 className="text-sm font-semibold">{title}</h3>
                <ul className="list-disc pl-5 text-slate-600">
                  {items.map((t) => (
                    <li key={t.name}>{plainAbility(t.description)}</li>
                  ))}
                </ul>
              </section>
            ),
        )}
    </div>
  );
}

export function AssistantChat({ go, compact }: { go?: (r: string) => void; compact?: boolean }) {
  const inputId = useId();
  const { user } = useAuth();
  const [turns, setTurns] = useState<Turn[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  if (!user)
    return <Empty icon="spark" title="Sign in first" text="The assistant works with your own data and permissions." />;
  const send = async () => {
    const message = text.trim();
    if (!message || busy) return;
    setText("");
    setBusy(true);
    setTurns((t) => [...t, { role: "user", text: message }]);
    try {
      const r = await api.post<ChatOut>("/assistant/chat", { message });
      try {
        localStorage.setItem("rap-assistant-replied:" + user.id, "1");
        window.dispatchEvent(new Event("rap-assistant-replied"));
      } catch {
        /* Storage may be disabled. */
      }
      setTurns((t) => [...t, { role: "assistant", text: r.data.reply, out: r.data }]);
      // "Take me to …" opens the screen right away.
      const target = r.data.tool === "open_screen" ? r.data.result?.items?.[0]?.link : null;
      if (typeof target === "string" && go) go(target.replace(/^#/, ""));
    } catch (e) {
      const s = statusOf(e);
      const fallback =
        s === 402
          ? "You’ve used your AI allowance for the last 7 days. Try again when a call becomes available."
          : s === 429
            ? "AI has reached today’s platform limit. Please try again tomorrow."
            : "The assistant is unavailable right now.";
      setTurns((t) => [...t, { role: "assistant", text: extractErrorMessage(e, fallback) }]);
    } finally {
      setBusy(false);
    }
  };
  const decide = async (i: number, id: string, confirm: boolean) => {
    try {
      const r = await api.post(`/assistant/actions/${id}/${confirm ? "confirm" : "cancel"}`);
      const st = r.data.status as string;
      const res = r.data.result as Record<string, any> | null;
      const note =
        st === "EXECUTED"
          ? "Done."
          : st === "FAILED"
            ? `It didn’t work: ${res?.error ?? "unknown error"}`
            : "Cancelled.";
      setTurns((t) =>
        t.map((x, k) => (k === i ? { ...x, actionState: note, out: x.out && { ...x.out, result: res } } : x)),
      );
    } catch (e) {
      setTurns((t) =>
        t.map((x, k) => (k === i ? { ...x, actionState: extractErrorMessage(e, "Couldn’t complete that.") } : x)),
      );
    }
  };
  return (
    <>
      <Card c={cx("grid gap-3", compact && "border-0 shadow-none")} p={compact ? "p-3" : true}>
        {turns.length === 0 && (
          <div className="rap-chat-intro">
            <span className="rap-area-icon">
              <Ic n="spark" s={20} />
            </span>
            <p>Ask about your jobs, tasks, contracts or meetings, or start from a suggestion.</p>
            <ul className="rap-chat-chips" aria-label="Suggestions">
              {[
                "Find React jobs",
                "Freelance work for me",
                "Open my spreadsheets",
                "Post that I’m hiring a designer",
                "What are my open tasks?",
                "Schedule a call tomorrow at 10:00 UTC",
                "Create a doc called Kickoff notes",
              ].map((s) => (
                <li key={s}>
                  <button
                    type="button"
                    onClick={() => {
                      setText(s);
                      document.getElementById(inputId)?.focus();
                    }}
                  >
                    {s}
                  </button>
                </li>
              ))}
            </ul>
            <AssistantAbilities />
          </div>
        )}
        <ol className={cx("grid gap-2", compact && "max-h-[50vh] overflow-y-auto")} aria-live="polite">
          {turns.map((t, i) => (
            <li key={i} className={cx("rap-chat-bubble", t.role === "user" ? "user" : "bot")}>
              <p className="whitespace-pre-line">{t.text}</p>
              {t.out?.kind === "READ" && t.out.result && <ResultList result={t.out.result} go={go} />}
              {t.out?.kind === "DRAFT" && t.out.result?.draft && (
                <div className="mt-2 rounded border border-slate-200 bg-surface p-2">
                  <p className="whitespace-pre-line">{t.out.result.draft}</p>
                  <Btn sm v="ghost" c="mt-1" onClick={() => navigator.clipboard?.writeText(t.out!.result!.draft)}>
                    Copy
                  </Btn>
                </div>
              )}
              {t.out?.pending_action && (
                <div className="mt-2 rounded border border-amber-300 bg-surface p-2">
                  <p className="font-semibold">Confirm: {t.out.pending_action.summary}</p>
                  {t.out.pending_action.effect === "CONSEQUENTIAL" ? (
                    <p className="mt-1 text-xs text-amber-800">
                      Other people will see this or it can’t be quietly undone. Check it before you confirm.
                    </p>
                  ) : (
                    <p className="mt-1 text-xs text-slate-500">You can change or remove this afterwards.</p>
                  )}
                  {t.actionState ? (
                    <p className="mt-1">
                      {t.actionState}{" "}
                      {t.out.result?.link && (
                        <a className="text-link underline" href={t.out.result.link}>
                          Open
                        </a>
                      )}
                    </p>
                  ) : (
                    <div className="mt-2 flex gap-2">
                      <Btn sm onClick={() => decide(i, t.out!.pending_action!.id, true)}>
                        Confirm
                      </Btn>
                      <Btn sm v="ghost" onClick={() => decide(i, t.out!.pending_action!.id, false)}>
                        Cancel
                      </Btn>
                    </div>
                  )}
                </div>
              )}
            </li>
          ))}
          {busy && <li className="rap-chat-bubble bot rap-chat-typing">Thinking…</li>}
        </ol>
        <form
          className="rap-chat-composer"
          onSubmit={(e) => {
            e.preventDefault();
            send();
          }}
        >
          <label htmlFor={inputId} className="sr-only">
            Message the assistant
          </label>
          <input
            id={inputId}
            className={inputCls}
            value={text}
            maxLength={2000}
            onChange={(e) => setText(e.target.value)}
            placeholder="Ask about jobs, tasks, contracts…"
          />
          <Btn icon="spark">Send</Btn>
        </form>
        <p className="rap-chat-usage">
          AI answers can be wrong. Each message uses one of your weekly AI calls.{" "}
          {turns.some((t) => t.role === "assistant" && /AI call|AI credits|allowance/i.test(t.text)) && (
            <>
              <UpgradeLink text="Upgrade to Plus" plan="launch_plus_monthly" />
            </>
          )}
        </p>
      </Card>
    </>
  );
}

export function Assistant({ go }: { go?: (r: string) => void }) {
  return (
    <Page
      art="assistant"
      title="AI assistant"
      sub="Ask about your work. It acts only with your permissions and asks before changing anything."
    >
      <AssistantChat go={go} />
    </Page>
  );
}

/** Messenger-style assistant bubble available on every page. */
/**
 * While the page scrolls down the bubble tucks away so it never covers the
 * content being read (including the button it stopped on); it returns on
 * scrolling up or back to the top.
 * CSS applies the tuck on phones and tablets only.
 */
export function useTuckOnScroll(): boolean {
  const [tucked, setTucked] = useState(false);
  useEffect(() => {
    const last = new WeakMap<object, number>();
    const onScroll = (e: Event) => {
      const el = e.target === document ? document.scrollingElement : (e.target as Element | null);
      if (!el) return;
      const top = el.scrollTop;
      const prev = last.get(el) ?? top;
      last.set(el, top);
      if (top < 24 || top < prev - 4) setTucked(false);
      else if (top > prev + 4) setTucked(true);
    };
    document.addEventListener("scroll", onScroll, { capture: true, passive: true });
    return () => document.removeEventListener("scroll", onScroll, { capture: true });
  }, []);
  return tucked;
}

export function AssistantDock({ go }: { go: (r: string) => void }) {
  const [open, setOpen] = useState(false);
  const tucked = useTuckOnScroll();
  return (
    <div className="rap-dock" data-tucked={tucked && !open ? "true" : undefined}>
      {open && (
        <div className="rap-dock-panel" role="dialog" aria-label="AI assistant chat">
          <div className="rap-dock-head">
            <span className="rap-area-icon">
              <Ic n="spark" s={18} />
            </span>
            <div className="flex-1">
              <b>AI assistant</b>
              <p className="text-xs text-slate-500">Asks before changing anything</p>
            </div>
            <button
              aria-label="Open full screen"
              title="Open full screen"
              onClick={() => (setOpen(false), go("assistant"))}
            >
              <Ic n="layers" s={16} />
            </button>
            <button aria-label="Close chat" title="Close" onClick={() => setOpen(false)}>
              <Ic n="x" s={16} />
            </button>
          </div>
          <AssistantChat go={go} compact />
        </div>
      )}
      {/* The sheet has its own close button, so the bubble steps aside instead of overlapping the composer. */}
      {!open && (
        <button className="rap-dock-bubble" aria-label="Chat with the AI assistant" onClick={() => setOpen(true)}>
          <Ic n="spark" s={26} />
        </button>
      )}
    </div>
  );
}

function ResultList({ result, go }: { result: Record<string, any>; go?: (r: string) => void }) {
  if (!result.ok) return <p className="mt-1 text-red-600">{result.error}</p>;
  const items = (result.items ?? []) as Record<string, string>[];
  if (!items.length) return <p className="mt-1 text-slate-500">Nothing found.</p>;
  return (
    <ul className="mt-2 grid gap-1">
      {items.map((it, k) => (
        <li key={k}>
          <button
            className="text-left text-link underline"
            onClick={() => go?.(String(it.link || "").replace(/^#/, ""))}
          >
            {it.title}
          </button>{" "}
          <span className="text-slate-500">
            {[it.company, it.status && human(it.status), it.priority].filter(Boolean).join(" · ")}
          </span>
        </li>
      ))}
    </ul>
  );
}

/* ---------------- Deliverables (shown on a contract) ---------------- */

interface Deliverable {
  id: string;
  milestone_id: string;
  kind: "CODE" | "DOCUMENT" | "DEMO";
  title: string;
  notes: string | null;
  version: number;
  status: string;
  review_note: string | null;
  repo_url: string | null;
  branch: string | null;
  commit_sha: string | null;
  commit_check: string | null;
  file_name: string | null;
  file_size: number | null;
  demo_url: string | null;
  environment: string | null;
  created_at: string;
}

const DSTATUS: Record<string, string> = {
  SUBMITTED: "blue",
  CHANGES_REQUESTED: "amber",
  ACCEPTED: "green",
  WITHDRAWN: "gray",
};

export function Deliverables({
  contractId,
  party,
  active,
  milestones,
}: {
  contractId: string;
  party: "client" | "worker" | null;
  active: boolean;
  milestones: { id: string; title: string; status: string }[];
}) {
  const q = useApi<Deliverable[]>(party ? `/contracts/${contractId}/deliverables` : null);
  const [adding, setAdding] = useState<{ kind: string; supersedes?: Deliverable } | null>(null);
  const [previewing, setPreviewing] = useState<Deliverable | null>(null);
  const [viewing, setViewing] = useState<Deliverable | null>(null);
  const [changing, setChanging] = useState<Deliverable | null>(null);
  const [changes, setChanges] = useState("");
  const [msg, setMsg] = useState("");
  if (!party) return null;
  const review = async (d: Deliverable, decision: string, note: string | null = null) => {
    try {
      await api.post(`/contracts/${contractId}/deliverables/${d.id}/review`, { decision, note });
      setMsg(decision === "ACCEPTED" ? "Deliverable accepted." : "Change request sent.");
      q.reload();
    } catch (e) {
      setMsg(extractErrorMessage(e, "Couldn’t save your review."));
    }
  };
  const download = async (d: Deliverable) => {
    try {
      const r = await api.get<{ url: string }>(`/contracts/${contractId}/deliverables/${d.id}/download`);
      openExternal(r.data.url);
    } catch (e) {
      setMsg(extractErrorMessage(e, "The file isn’t available right now."));
    }
  };
  const withdraw = async (d: Deliverable) => {
    if (!window.confirm(`Withdraw “${d.title}”? The client can no longer review it.`)) return;
    try {
      await api.post(`/contracts/${contractId}/deliverables/${d.id}/withdraw`);
      setMsg("Deliverable withdrawn.");
      q.reload();
    } catch (e) {
      setMsg(extractErrorMessage(e, "Couldn’t withdraw the deliverable."));
    }
  };
  const byMilestone = (id: string) => (q.data ?? []).filter((d) => d.milestone_id === id);
  return (
    <Card c="mt-4">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-lg font-bold">Deliverables</h3>
        {party === "worker" && active && (
          <div className="flex flex-wrap gap-2">
            <Btn sm v="line" icon="code" onClick={() => setAdding({ kind: "code" })}>
              Code commit
            </Btn>
            <Btn sm v="line" icon="file" onClick={() => setAdding({ kind: "document" })}>
              Document
            </Btn>
            <Btn sm v="line" icon="link" onClick={() => setAdding({ kind: "demo" })}>
              Demo link
            </Btn>
          </div>
        )}
      </div>
      <p className="mb-3 text-xs text-slate-500">
        Accepting a deliverable records your review only. Payment happens directly between you, outside the platform.
      </p>
      {msg && <Notice text={msg} onDismiss={() => setMsg("")} />}
      {!active && <p className="text-sm text-slate-500">Deliverables open once both parties have signed.</p>}
      {!!q.error && !q.data && <Failed retry={q.reload} />}
      {milestones.map((ms) => (
        <div key={ms.id} className="border-t border-slate-100 py-2">
          <p className="text-sm font-semibold">
            {ms.title} <Tag>{human(ms.status)}</Tag>
          </p>
          {byMilestone(ms.id).length === 0 ? (
            <p className="text-xs text-slate-500">Nothing submitted yet.</p>
          ) : (
            <ul className="mt-1 grid gap-2">
              {byMilestone(ms.id).map((d) => (
                <li key={d.id} className="rounded-lg bg-slate-50 p-2 text-sm">
                  <div className="flex flex-wrap items-center gap-2">
                    <Ic n={d.kind === "CODE" ? "code" : d.kind === "DOCUMENT" ? "file" : "link"} s={14} />
                    <strong>{d.title}</strong>
                    <span className="text-xs text-slate-500">v{d.version}</span>
                    <Tag t={DSTATUS[d.status]}>{human(d.status)}</Tag>
                  </div>
                  {d.kind === "CODE" && (
                    <p className="mt-1 font-mono text-xs break-all">
                      <a
                        className="text-link underline"
                        href={safeHref(`${d.repo_url}/commit/${d.commit_sha}`)}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        {d.repo_url?.replace("https://github.com/", "")}@{d.commit_sha?.slice(0, 12)}
                      </a>
                      {d.branch && ` (${d.branch})`}{" "}
                      {d.commit_check === "VERIFIED" && <Tag t="green">Found on GitHub</Tag>}
                      {d.commit_check === "NOT_FOUND" && <Tag t="amber">Not in a public repo</Tag>}
                      {d.commit_check === "UNVERIFIED" && <Tag>Not checked</Tag>}
                    </p>
                  )}
                  {d.kind === "DOCUMENT" && (
                    <button className="mt-1 text-xs text-link underline" onClick={() => download(d)}>
                      Download {d.file_name} ({Math.ceil((d.file_size ?? 0) / 1024)} KB)
                    </button>
                  )}
                  {d.kind === "DOCUMENT" && /\.(csv|txt|md)$/i.test(d.file_name ?? "") && (
                    <button className="ml-3 mt-1 text-xs text-link underline" onClick={() => setPreviewing(d)}>
                      Preview
                    </button>
                  )}
                  {d.kind === "DEMO" && (
                    <p className="mt-1 text-xs">
                      {d.environment && <Tag>{d.environment}</Tag>}{" "}
                      {canEmbed(d.demo_url) && (
                        <button className="mr-2 text-link underline" onClick={() => setViewing(d)}>
                          Open in demo viewer
                        </button>
                      )}
                      <a
                        className="text-link underline break-all"
                        href={safeHref(d.demo_url)}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        Open demo in a new tab
                      </a>
                    </p>
                  )}
                  {d.notes && <p className="mt-1 whitespace-pre-line text-xs">{d.notes}</p>}
                  {d.review_note && <p className="mt-1 text-xs text-amber-700">Review: {d.review_note}</p>}
                  <div className="mt-2 flex gap-2">
                    {party === "client" && d.status === "SUBMITTED" && (
                      <>
                        <Btn sm v="green" onClick={() => review(d, "ACCEPTED")}>
                          Accept
                        </Btn>
                        <Btn sm v="line" onClick={() => (setChanges(""), setChanging(d))}>
                          Request changes
                        </Btn>
                      </>
                    )}
                    {party === "worker" && active && ["SUBMITTED", "CHANGES_REQUESTED"].includes(d.status) && (
                      <Btn sm v="ghost" onClick={() => setAdding({ kind: d.kind.toLowerCase(), supersedes: d })}>
                        Submit revision
                      </Btn>
                    )}
                    {party === "worker" && d.status === "SUBMITTED" && (
                      <Btn sm v="ghost" onClick={() => void withdraw(d)}>
                        Withdraw <span className="sr-only">{d.title}</span>
                      </Btn>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      ))}
      {changing && (
        <Modal open onClose={() => setChanging(null)} title={`Request changes: ${changing.title}`}>
          <div className="grid gap-3">
            <Field label="What needs to change?">
              <textarea
                className={inputCls}
                rows={4}
                maxLength={10000}
                value={changes}
                onChange={(e) => setChanges(e.target.value)}
              />
            </Field>
            <div className="flex justify-end gap-2">
              <Btn v="gray" onClick={() => setChanging(null)}>
                Cancel
              </Btn>
              <Btn
                v="primary"
                disabled={!changes.trim()}
                onClick={() => {
                  setChanging(null);
                  void review(changing, "CHANGES_REQUESTED", changes.trim());
                }}
              >
                Send request
              </Btn>
            </div>
          </div>
        </Modal>
      )}
      {viewing && <DemoViewer deliverable={viewing} onClose={() => setViewing(null)} />}
      {previewing && (
        <PreviewModal contractId={contractId} deliverable={previewing} onClose={() => setPreviewing(null)} />
      )}
      {adding && (
        <SubmitDeliverable
          contractId={contractId}
          kind={adding.kind}
          supersedes={adding.supersedes}
          milestones={milestones.filter((m) => ["PENDING", "IN_PROGRESS", "DELIVERED"].includes(m.status))}
          onClose={() => setAdding(null)}
          onDone={() => {
            setAdding(null);
            setMsg("Deliverable submitted. The client has been notified.");
            q.reload();
          }}
        />
      )}
    </Card>
  );
}

function SubmitDeliverable({
  contractId,
  kind,
  supersedes,
  milestones,
  onClose,
  onDone,
}: {
  contractId: string;
  kind: string;
  supersedes?: Deliverable;
  milestones: { id: string; title: string }[];
  onClose: () => void;
  onDone: () => void;
}) {
  const [milestone, setMilestone] = useState(supersedes?.milestone_id ?? milestones[0]?.id ?? "");
  const [title, setTitle] = useState(supersedes?.title ?? "");
  const [notes, setNotes] = useState("");
  const [repo, setRepo] = useState(supersedes?.repo_url ?? "");
  const [branch, setBranch] = useState(supersedes?.branch ?? "");
  const [sha, setSha] = useState("");
  const [url, setUrl] = useState(supersedes?.demo_url ?? "");
  const [env, setEnv] = useState(supersedes?.environment ?? "staging");
  const [file, setFile] = useState<File | null>(null);
  const [err, setErr] = useState("");
  const submit = async () => {
    setErr("");
    const base = `/contracts/${contractId}/deliverables`;
    const common = { milestone_id: milestone, title, notes: notes || null, supersedes_id: supersedes?.id ?? null };
    try {
      if (kind === "code")
        await api.post(`${base}/code`, { ...common, repo_url: repo, branch: branch || null, commit_sha: sha });
      else if (kind === "demo") await api.post(`${base}/demo`, { ...common, demo_url: url, environment: env || null });
      else {
        if (!file) {
          setErr("Choose a file.");
          return;
        }
        const form = new FormData();
        form.append("milestone_id", milestone);
        form.append("title", title);
        if (notes) form.append("notes", notes);
        if (supersedes) form.append("supersedes_id", supersedes.id);
        form.append("file", file);
        await api.post(`${base}/document`, form);
      }
      onDone();
    } catch (e) {
      setErr(extractErrorMessage(e, "Couldn’t submit the deliverable."));
    }
  };
  const label = kind === "code" ? "code commit" : kind === "demo" ? "demo link" : "document";
  return (
    <Modal open onClose={onClose} title={supersedes ? `Revise: ${supersedes.title}` : `Submit a ${label}`}>
      <div className="grid gap-3">
        {!supersedes && (
          <Field label="Milestone">
            <select className={inputCls} value={milestone} onChange={(e) => setMilestone(e.target.value)}>
              {milestones.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.title}
                </option>
              ))}
            </select>
          </Field>
        )}
        <Field label="Title">
          <input className={inputCls} value={title} onChange={(e) => setTitle(e.target.value)} maxLength={255} />
        </Field>
        {kind === "code" && (
          <>
            <Field label="GitHub repository">
              <input
                className={inputCls}
                placeholder="https://github.com/owner/repo"
                value={repo}
                onChange={(e) => setRepo(e.target.value)}
              />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Branch (optional)">
                <input className={inputCls} value={branch} onChange={(e) => setBranch(e.target.value)} />
              </Field>
              <Field label="Full commit SHA">
                <input
                  className={`${inputCls} font-mono`}
                  value={sha}
                  onChange={(e) => setSha(e.target.value)}
                  maxLength={40}
                />
              </Field>
            </div>
            <CommitPicker
              onPick={(r, b, c) => {
                setRepo(r);
                setBranch(b);
                setSha(c);
              }}
            />
            <p className="text-xs text-slate-500">The deliverable stays tied to this exact commit.</p>
          </>
        )}
        {kind === "demo" && (
          <>
            <Field label="Demo URL">
              <input className={inputCls} placeholder="https://" value={url} onChange={(e) => setUrl(e.target.value)} />
            </Field>
            <Field label="Environment">
              <input className={inputCls} value={env} onChange={(e) => setEnv(e.target.value)} maxLength={50} />
            </Field>
          </>
        )}
        {kind === "document" && (
          <Field label="File (PDF, DOCX, PPTX, XLSX, TXT, MD or CSV, up to 15 MB)">
            <input
              type="file"
              accept=".pdf,.docx,.pptx,.xlsx,.txt,.md,.csv"
              onChange={(e) => setFile(e.target.files?.[0] ?? null)}
              className="text-sm"
            />
          </Field>
        )}
        <Field label="Notes for the reviewer (optional)">
          <textarea className={`${inputCls} h-20 py-2`} value={notes} onChange={(e) => setNotes(e.target.value)} />
        </Field>
        {err && (
          <p role="alert" className="text-sm text-red-600">
            {err}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <Btn v="gray" onClick={onClose}>
            Cancel
          </Btn>
          <Btn onClick={submit}>Submit</Btn>
        </div>
      </div>
    </Modal>
  );
}

/* ---------------- Document preview (text/CSV only; nothing is executed) ---------------- */

function PreviewModal({
  contractId,
  deliverable,
  onClose,
}: {
  contractId: string;
  deliverable: Deliverable;
  onClose: () => void;
}) {
  const q = useApi<{ kind: "text" | "table"; text?: string; rows?: string[][]; truncated: boolean }>(
    `/contracts/${contractId}/deliverables/${deliverable.id}/preview`,
  );
  return (
    <Modal open onClose={onClose} title={`Preview: ${deliverable.file_name}`} w="max-w-4xl">
      {!!q.error && <p className="text-sm text-red-600">Preview isn’t available; download the file instead.</p>}
      {!q.data && !q.error && <p className="text-sm text-slate-500">Loading…</p>}
      {q.data?.kind === "text" && (
        <pre className="max-h-[60vh] overflow-auto whitespace-pre-wrap text-sm">{q.data.text}</pre>
      )}
      {q.data?.kind === "table" && (
        <div className="max-h-[60vh] overflow-auto">
          <table className="text-sm">
            <tbody>
              {q.data.rows!.map((r, i) => (
                <tr key={i} className={i === 0 ? "font-semibold" : ""}>
                  {r.map((c, j) => (
                    <td key={j} className="border border-slate-200 px-2 py-1">
                      {c}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {q.data?.truncated && (
        <p className="mt-2 text-xs text-slate-500">Showing the beginning only. Download for the full file.</p>
      )}
    </Modal>
  );
}

/* ---------------- Endorsements (on a professional's profile) ---------------- */

export function Endorsements({ userId, canEndorse, skills = [] }: { userId: string; canEndorse: boolean; skills?: string[] }) {
  const q = useApi<{ skill: string; count: number; endorsed_by_me: boolean }[]>(`/endorsements/${userId}`);
  const [err, setErr] = useState("");
  const toggle = async (skill: string, mine: boolean) => {
    try {
      if (mine) await api.delete(`/endorsements/${userId}/${encodeURIComponent(skill)}`);
      else await api.post("/endorsements", { user_id: userId, skill });
      setErr("");
      q.reload();
    } catch (e) {
      setErr(extractErrorMessage(e, "Couldn’t update the endorsement."));
    }
  };
  // The API keeps skills lower-case; show them as the profile spells them ("FastAPI", not "Fastapi").
  const label = (skill: string) => skills.find((k) => k.toLowerCase() === skill.toLowerCase()) ?? skill;
  // On your own profile only skills someone has endorsed are worth listing.
  const rows = (q.data ?? []).filter((s) => canEndorse || s.count > 0);
  if (!q.data?.length) return null;
  return (
    <div className="mt-3">
      <h4 className="text-sm font-semibold text-slate-600">Endorsed skills</h4>
      {!rows.length && (
        <p className="mt-1 text-sm text-slate-500">No endorsements yet. Connections can endorse the skills on your profile.</p>
      )}
      <ul className="mt-1 flex flex-wrap gap-2">
        {rows.map((s) => (
          <li
            key={s.skill}
            className="flex min-h-8 items-center gap-2 rounded-full border border-slate-200 px-3 py-0.5 text-sm"
          >
            <span>{label(s.skill)}</span>
            {s.count > 0 && (
              <span className="text-xs text-slate-500">
                {s.count} {s.count === 1 ? "endorsement" : "endorsements"}
              </span>
            )}
            {canEndorse && (
              <button
                type="button"
                className="min-h-6 min-w-6 rounded-full px-1 text-xs font-semibold text-link hover:underline"
                aria-label={`${s.endorsed_by_me ? "Withdraw your endorsement of" : "Endorse"} ${label(s.skill)}`}
                aria-pressed={s.endorsed_by_me}
                onClick={() => toggle(s.skill, s.endorsed_by_me)}
              >
                {s.endorsed_by_me ? "Withdraw" : "Endorse"}
              </button>
            )}
          </li>
        ))}
      </ul>
      {err && (
        <p role="alert" className="mt-1 text-xs text-red-600">
          {err}
        </p>
      )}
    </div>
  );
}

/* ---------------- Sprints (on the project board) ---------------- */

interface SprintRow {
  id: string;
  name: string;
  goal: string | null;
  status: "PLANNED" | "ACTIVE" | "COMPLETED";
}

/* ---------------- Demo viewer: an in-app browser for live demos ---------------- */

/** Only https pages on other sites are embedded; our own domains never are. */
export function canEmbed(url: string | null | undefined): boolean {
  const href = safeHref(url);
  if (!href) return false;
  const u = new URL(href);
  return u.protocol === "https:" && !/(^|\.)remoteaiplatform\.com$/i.test(u.hostname);
}

function DemoViewer({ deliverable, onClose }: { deliverable: Deliverable; onClose: () => void }) {
  const href = safeHref(deliverable.demo_url)!;
  const [key, setKey] = useState(0);
  return (
    <Modal open onClose={onClose} title={deliverable.title} w="max-w-6xl">
      <div className="mb-2 flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-sm">
        <Ic n="shield" s={14} />
        <span className="flex-1 truncate font-mono text-xs" title={href}>
          {href}
        </span>
        {deliverable.environment && <Tag>{deliverable.environment}</Tag>}
        <Btn sm v="ghost" onClick={() => setKey((k) => k + 1)}>
          Reload
        </Btn>
        <Btn sm v="line" onClick={() => openExternal(href)}>
          Open in new tab
        </Btn>
      </div>
      <iframe
        key={key}
        src={href}
        title={`Live demo: ${deliverable.title}`}
        className="h-[65vh] w-full rounded-lg border border-slate-200 bg-surface"
        sandbox="allow-scripts allow-forms allow-same-origin allow-popups allow-popups-to-escape-sandbox"
        referrerPolicy="no-referrer"
        allow=""
      />
      <p className="mt-2 text-xs text-slate-500">
        The demo runs in an isolated frame and can’t see your account. If it stays blank, the site doesn’t allow
        embedding: use “Open in new tab”.
      </p>
    </Modal>
  );
}

/* ---------------- GitHub (the user's own account) ---------------- */

interface GhStatus {
  configured: boolean;
  connected: boolean;
  login: string | null;
  private_access: boolean;
}

export function GithubConnect() {
  const q = useApi<GhStatus>("/github/status");
  const [err, setErr] = useState("");
  const [result, setResult] = useState(() =>
    typeof window !== "undefined" ? /github=([a-z]+)/.exec(window.location.hash)?.[1] : undefined,
  );
  // GitHub sent the browser back with a one-time code: only the member who started
  // the connection can finish it, so the code is exchanged as the signed-in user.
  const reloadStatus = q.reload;
  const started = useRef(false);
  useEffect(() => {
    if (result !== "confirm" || started.current) return;
    started.current = true;
    const params = new URLSearchParams(window.location.hash.split("?")[1] || "");
    const code = params.get("code");
    const state = params.get("state");
    const finish = (outcome: string) => {
      window.history.replaceState(null, "", `#settings?github=${outcome}`);
      setResult(outcome);
      reloadStatus();
    };
    if (!code || !state) {
      finish("failed");
      return;
    }
    api
      .post<{ result: string }>("/github/complete", { code, state })
      .then((r) => finish(r.data.result))
      .catch(() => finish("failed"));
  }, [result, reloadStatus]);
  const connect = async (access: "public" | "private") => {
    try {
      const r = await api.post<{ authorize_url: string }>(`/github/connect?access=${access}`);
      const href = safeHref(r.data.authorize_url);
      if (href && new URL(href).hostname === "github.com") window.location.assign(href);
    } catch (e) {
      setErr(extractErrorMessage(e, "Couldn’t start the GitHub connection."));
    }
  };
  const s = q.data;
  return (
    <div className="rap-repository-settings">
      {result === "connected" && (
        <p className="mt-3 rounded-lg bg-emerald-50 p-2 text-sm text-emerald-800">GitHub connected.</p>
      )}
      {result === "confirm" && <p className="mt-3 text-sm text-slate-500">Finishing the GitHub connection…</p>}
      {result && result !== "connected" && result !== "confirm" && (
        <p className="mt-3 rounded-lg bg-amber-50 p-2 text-sm text-amber-800">
          The GitHub connection didn’t finish ({result}). Try again.
        </p>
      )}
      <div className="rap-gh-card flex flex-wrap items-center gap-4 rounded-xl bg-surface p-5">
        <span className="rap-gh-mark" aria-hidden>
          <Ic n="code" s={26} />
        </span>
        <div className="min-w-0 flex-1">
          <b className="text-[17px]">GitHub</b>
          <p
            className="text-sm text-slate-500"
            data-state={q.error && !s ? "error" : !s ? "checking" : !s.configured ? "off" : s.connected ? "on" : "idle"}
          >
            {q.error && !s
              ? "Couldn’t check the GitHub connection."
              : !s
                ? "Checking…"
                : !s.configured
                  ? "Not available on this server yet."
                  : s.connected
                    ? `Connected as @${s.login}${s.private_access ? " · private repositories allowed" : " · public repositories only"}`
                    : "Not connected"}
          </p>
        </div>
        {!!q.error && !s && (
          <Btn sm v="line" onClick={q.reload}>
            Try again
          </Btn>
        )}
        {s?.configured && !s.connected && (
          <>
            <Btn sm onClick={() => connect("public")}>
              Connect public repos
            </Btn>
            <Btn sm v="line" onClick={() => connect("private")}>
              Include private repos
            </Btn>
          </>
        )}
        {s?.connected && (
          <Btn
            sm
            v="line"
            onClick={async () => {
              try {
                await api.delete("/github/connection");
                setErr("");
              } catch (e) {
                setErr(extractErrorMessage(e, "Couldn’t disconnect GitHub. Try again."));
              }
              q.reload();
            }}
          >
            Disconnect
          </Btn>
        )}
      </div>
      {err && (
        <p role="alert" className="mt-2 text-sm text-red-600">
          {err}
        </p>
      )}
    </div>
  );
}

function CommitPicker({ onPick }: { onPick: (repo: string, branch: string, sha: string) => void }) {
  const status = useApi<GhStatus>("/github/status");
  const connected = !!status.data?.connected;
  const repos = useApi<{ full_name: string; html_url: string; default_branch: string; private: boolean }[]>(
    connected ? "/github/repos" : null,
  );
  const [repo, setRepo] = useState("");
  const chosen = (repos.data ?? []).find((r) => r.full_name === repo);
  const commits = useApi<{ sha: string; message: string; date: string }[]>(
    chosen ? `/github/repos/${chosen.full_name}/commits` : null,
    chosen ? { branch: chosen.default_branch } : undefined,
  );
  if (!connected)
    return (
      <p className="text-xs text-slate-500">
        Tip: connect GitHub in Settings → Connected accounts to pick a commit instead of pasting it.
      </p>
    );
  return (
    <div className="grid gap-2 rounded-lg border border-slate-200 p-2">
      <Field label="Pick from your GitHub">
        <select className={inputCls} value={repo} onChange={(e) => setRepo(e.target.value)}>
          <option value="">Choose a repository…</option>
          {(repos.data ?? []).map((r) => (
            <option key={r.full_name} value={r.full_name}>
              {r.full_name} {r.private ? "(private)" : ""}
            </option>
          ))}
        </select>
      </Field>
      {chosen && (
        <ul className="max-h-40 overflow-y-auto text-xs">
          {(commits.data ?? []).map((c) => (
            <li key={c.sha}>
              <button
                type="button"
                className="w-full rounded p-1 text-left hover:bg-slate-50"
                onClick={() => onPick(chosen.html_url, chosen.default_branch, c.sha)}
              >
                <span className="font-mono">{c.sha.slice(0, 8)}</span> {c.message}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export * from "./collab_channels";
export * from "./collab_meetings";
export * from "./collab_browser";
