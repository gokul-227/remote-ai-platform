"use client";
// The AI assistant: a full page and a panel on every screen that share one conversation.
import { useEffect, useId, useRef, useState, useSyncExternalStore } from "react";
import { Art } from "@/components/Art";
import { Photo } from "@/components/Photo";
import api, { extractErrorMessage } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { human } from "../collab_shared";
import { goRoute, statusOf, useApi } from "../live";
import { UpgradeLink } from "../rap_billing";
import { Btn, Ic, cx } from "../rap_kit";
import { EmptyState } from "../States";

interface ChatOut {
  reply: string;
  tool: string | null;
  kind: "READ" | "DRAFT" | "WRITE" | null;
  result: Record<string, any> | null;
  pending_action: { id: string; summary: string; expires_at: string; effect?: string } | null;
}
interface Turn {
  key: number;
  role: "user" | "assistant";
  text: string;
  out?: ChatOut;
  /** The question to ask again when the answer failed. */
  retry?: string;
  limit?: boolean;
  acting?: boolean;
  done?: { ok: boolean; note: string; link?: string };
}

/* One conversation per person, kept while the app is open: opening a screen from an answer no longer loses the chat. */
type Talk = { owner: string; turns: Turn[]; busy: boolean };
const quiet: Talk = { owner: "", turns: [], busy: false };
let talk = quiet;
let lastKey = 0;
const listeners = new Set<() => void>();
const change = (owner: string, f: (t: Talk) => Partial<Talk>) => {
  const now = talk.owner === owner ? talk : { ...quiet, owner };
  talk = { ...now, ...f(now) };
  listeners.forEach((l) => l());
};
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};
export const forgetConversation = () => {
  talk = quiet;
  listeners.forEach((l) => l());
};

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
  const groups: [string, string, Ability[]][] = [
    ["Finds and shows", "search", rows.filter((t) => t.kind === "READ")],
    ["Writes a draft", "edit", rows.filter((t) => t.kind === "DRAFT")],
    ["Does it after you confirm", "check", rows.filter((t) => !["READ", "DRAFT"].includes(t.kind))],
  ];
  return (
    <div className="rap-ask-all">
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)}>
        {open ? "Show less" : "See everything it can do"}
      </button>
      {open && !q.data && !q.error && <p role="status">Loading…</p>}
      {open && !!q.error && <Btn onClick={q.reload}>Try again</Btn>}
      {open &&
        groups.map(
          ([title, icon, items]) =>
            items.length > 0 && (
              <details key={title}>
                <summary>
                  <Ic n={icon} s={20} /> {title} <span>{items.length}</span>
                </summary>
                <ul>
                  {items.map((t) => (
                    <li key={t.name}>{plainAbility(t.description)}</li>
                  ))}
                </ul>
              </details>
            ),
        )}
    </div>
  );
}

/** Tap a card to ask. The ones that need your own words go into the box first. */
const IDEAS: { icon: string; title: string; ask: string; finish?: boolean }[] = [
  { icon: "briefcase", title: "Find me a job", ask: "Find remote jobs for me" },
  { icon: "wallet", title: "Freelance work", ask: "Freelance work for me" },
  { icon: "check", title: "My open tasks", ask: "What are my open tasks?" },
  { icon: "calendar", title: "Plan a call", ask: "Schedule a call tomorrow at 10:00 UTC", finish: true },
  { icon: "file", title: "Start a document", ask: "Create a doc called ", finish: true },
  { icon: "send", title: "Write a post", ask: "Post that I’m hiring a designer", finish: true },
];

export function AssistantChat({ go = goRoute, compact }: { go?: (r: string) => void; compact?: boolean }) {
  const inputId = useId();
  const box = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLOListElement>(null);
  const { user } = useAuth();
  const all = useSyncExternalStore(
    subscribe,
    () => talk,
    () => quiet,
  );
  const [text, setText] = useState("");
  const me = user?.id ?? "";
  const { turns, busy } = all.owner === me ? all : quiet;
  const count = turns.length + Number(busy);
  useEffect(() => {
    if (!count) return;
    const last = list.current?.lastElementChild;
    last?.scrollIntoView?.({ block: "nearest", behavior: "smooth" });
  }, [count]);
  if (!user)
    return (
      <EmptyState
        icon="spark"
        title="Sign in first"
        text="The assistant works with your own jobs, tasks and files."
        action={<Btn onClick={() => go("login")}>Sign in</Btn>}
      />
    );
  const ask = async (message: string) => {
    if (!message || busy) return;
    const say = (t: Omit<Turn, "key">) => change(me, (x) => ({ turns: [...x.turns, { ...t, key: ++lastKey }] }));
    say({ role: "user", text: message });
    change(me, () => ({ busy: true }));
    try {
      const r = await api.post<ChatOut>("/assistant/chat", { message });
      try {
        localStorage.setItem("rap-assistant-replied:" + me, "1");
        window.dispatchEvent(new Event("rap-assistant-replied"));
      } catch {
        /* Storage may be disabled. */
      }
      say({ role: "assistant", text: r.data.reply, out: r.data });
      // "Take me to …" opens the screen right away.
      const target = r.data.tool === "open_screen" ? r.data.result?.items?.[0]?.link : null;
      if (typeof target === "string") go(target.replace(/^#/, ""));
    } catch (e) {
      const s = statusOf(e);
      const limit = s === 402 || s === 429;
      const fallback =
        s === 402
          ? "You’ve used your AI allowance for the last 7 days. Try again when a call becomes available."
          : s === 429
            ? "AI has reached today’s platform limit. Please try again tomorrow."
            : "The assistant is unavailable right now.";
      say({ role: "assistant", text: extractErrorMessage(e, fallback), limit, retry: limit ? undefined : message });
    } finally {
      change(me, () => ({ busy: false }));
    }
  };
  const update = (key: number, next: Partial<Turn>) =>
    change(me, (x) => ({ turns: x.turns.map((t) => (t.key === key ? { ...t, ...next } : t)) }));
  const decide = async (key: number, id: string, confirm: boolean) => {
    update(key, { acting: true });
    try {
      const r = await api.post(`/assistant/actions/${id}/${confirm ? "confirm" : "cancel"}`);
      const res = r.data.result as Record<string, any> | null;
      update(key, {
        done:
          r.data.status === "EXECUTED"
            ? { ok: true, note: "Done.", link: res?.link }
            : r.data.status === "FAILED"
              ? { ok: false, note: `It didn’t work: ${res?.error ?? "unknown error"}` }
              : { ok: false, note: "Cancelled. Nothing changed." },
      });
    } catch (e) {
      update(key, { done: { ok: false, note: extractErrorMessage(e, "Couldn’t complete that.") } });
    }
  };
  return (
    <div className={cx("rap-ask", compact && "rap-ask-small")}>
      {turns.length === 0 ? (
        <div className="rap-ask-start">
          <Photo name="swirl" sizes="1100px" />
          {compact ? <h2>What shall we do first?</h2> : <h1>What shall we do first?</h1>}
          <ul aria-label="Ideas">
            {IDEAS.map((i, k) => (
              <li key={i.title}>
                <button
                  type="button"
                  data-tone={k}
                  onClick={() => {
                    if (!i.finish) return void ask(i.ask);
                    setText(i.ask);
                    box.current?.focus();
                  }}
                >
                  <span>
                    <Ic n={i.icon} s={24} />
                  </span>
                  {i.title}
                </button>
              </li>
            ))}
          </ul>
          <AssistantAbilities />
        </div>
      ) : (
        <div className="rap-ask-bar">
          {!compact && (
            <h1>
              <Ic n="spark" s={22} /> AI assistant
            </h1>
          )}
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              forgetConversation();
              box.current?.focus();
            }}
          >
            <Ic n="plus" s={18} /> New chat
          </button>
        </div>
      )}
      <ol ref={list} aria-live="polite" hidden={!count}>
        {turns.map((t) => (
          <li key={t.key} data-who={t.role}>
            <div>
              <p>{t.text}</p>
              {t.out?.kind === "READ" && t.out.result && <ResultList result={t.out.result} go={go} />}
              {t.out?.kind === "DRAFT" && t.out.result?.draft && <Draft text={t.out.result.draft} />}
              {t.out?.pending_action && (
                <section className="rap-ask-do" data-state={t.done ? (t.done.ok ? "ok" : "no") : undefined}>
                  <b>{t.out.pending_action.summary}</b>
                  {t.done ? (
                    <p>
                      {t.done.ok && <Ic n="check" s={18} />} {t.done.note}{" "}
                      {t.done.link && <a href={t.done.link}>Open</a>}
                    </p>
                  ) : (
                    <>
                      <p>
                        {t.out.pending_action.effect === "CONSEQUENTIAL"
                          ? "Other people will see this. Check it first."
                          : "You can change or remove this later."}
                      </p>
                      <div>
                        <Btn disabled={t.acting} onClick={() => decide(t.key, t.out!.pending_action!.id, true)}>
                          Confirm
                        </Btn>
                        <Btn
                          v="ghost"
                          disabled={t.acting}
                          onClick={() => decide(t.key, t.out!.pending_action!.id, false)}
                        >
                          Cancel
                        </Btn>
                      </div>
                    </>
                  )}
                </section>
              )}
              {t.retry && (
                <Btn
                  icon="history"
                  disabled={busy}
                  onClick={() => {
                    // The failed question and its error make room for the new try.
                    change(me, (x) => ({
                      turns: x.turns.filter((y, n) => y !== t && x.turns[n + 1] !== t),
                    }));
                    void ask(t.retry!);
                  }}
                >
                  Ask again
                </Btn>
              )}
              {t.limit && <UpgradeLink text="Upgrade to Plus" plan="launch_plus_monthly" />}
            </div>
          </li>
        ))}
        {busy && (
          <li data-who="assistant" className="rap-ask-wait">
            <div>
              <span className="sr-only">Thinking…</span>
              <i />
              <i />
              <i />
            </div>
          </li>
        )}
      </ol>
      <form
        className="rap-ask-form"
        onSubmit={(e) => {
          e.preventDefault();
          const message = text.trim();
          if (!message || busy) return;
          setText("");
          void ask(message);
        }}
      >
        <label htmlFor={inputId} className="sr-only">
          Message the assistant
        </label>
        <input
          ref={box}
          id={inputId}
          value={text}
          maxLength={2000}
          autoComplete="off"
          onChange={(e) => setText(e.target.value)}
          placeholder="Ask, or say what to do…"
        />
        <button type="submit" aria-label="Send" disabled={!text.trim() || busy}>
          <Ic n="send" s={22} />
        </button>
      </form>
      <p className="rap-ask-note">It asks before changing anything. Answers can be wrong.</p>
    </div>
  );
}

function Draft({ text }: { text: string }) {
  const [copied, setCopied] = useState("");
  return (
    <section className="rap-ask-do">
      <p>{text}</p>
      <div>
        <Btn
          icon="file"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(text);
              setCopied("Copied");
            } catch {
              setCopied("Select the text to copy it");
            }
          }}
        >
          {copied || "Copy"}
        </Btn>
      </div>
    </section>
  );
}

function ResultList({ result, go }: { result: Record<string, any>; go: (r: string) => void }) {
  if (!result.ok) return <p role="alert">{result.error}</p>;
  const items = (result.items ?? []) as Record<string, string>[];
  if (!items.length) return <p>Nothing found. Try other words.</p>;
  return (
    <ul className="rap-ask-list">
      {items.map((it, k) => {
        const more = [it.company, it.status && human(it.status), it.priority].filter(Boolean).join(" · ");
        const body = (
          <>
            <span>
              <b>{it.title}</b>
              {more && <small>{more}</small>}
            </span>
            {it.link && <Ic n="right" s={18} />}
          </>
        );
        return (
          <li key={k}>
            {it.link ? (
              <button type="button" onClick={() => go(String(it.link).replace(/^#/, ""))}>
                {body}
              </button>
            ) : (
              <div>{body}</div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

export function Assistant({ go }: { go?: (r: string) => void }) {
  return <AssistantChat go={go} />;
}

/** The assistant bubble available on every page. */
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
  useEffect(() => {
    if (!open) return;
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("keydown", esc);
    return () => document.removeEventListener("keydown", esc);
  }, [open]);
  return (
    <div className="rap-dock" data-tucked={tucked && !open ? "true" : undefined}>
      {open && (
        <div className="rap-dock-panel" role="dialog" aria-label="AI assistant chat">
          <div className="rap-dock-head">
            <Art name="assistant" className="rap-ask-face" />
            <b className="flex-1">AI assistant</b>
            <button
              aria-label="Open full screen"
              title="Open full screen"
              onClick={() => (setOpen(false), go("assistant"))}
            >
              <Ic n="external" s={18} />
            </button>
            <button aria-label="Close chat" title="Close" onClick={() => setOpen(false)}>
              <Ic n="x" s={18} />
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
