"use client";
// Support: pick a topic, say what happened, and the answer arrives in the same conversation.
import { useEffect, useRef, useState } from "react";
import { Art } from "@/components/Art";
import api, { extractErrorMessage } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { goRoute, timeAgo, useApi } from "../live";
import { Btn, Ic, Notice, cx } from "../rap_kit";
import { EmptyState, ErrorState, LoadingState } from "../States";
import { AccountPage } from "./parts";

type Ticket = { id: string; subject: string; category: string; status: string; created_at: string; updated_at: string };
type TicketDetail = {
  ticket: Ticket;
  messages: { id: string; body: string; from_staff: boolean; created_at: string }[];
};
const TOPICS: [key: string, icon: string, title: string][] = [
  ["ACCOUNT", "user", "Account and sign-in"],
  ["BUG", "flag", "Something is broken"],
  ["CONTRACT", "file", "Contracts and work"],
  ["SAFETY", "shield", "Safety or abuse"],
  ["OTHER", "chat", "Something else"],
];
const STATUS: Record<string, string> = {
  OPEN: "We’ll reply soon",
  IN_PROGRESS: "We’re on it",
  WAITING_ON_USER: "Your turn",
  RESOLVED: "Solved",
  CLOSED: "Closed",
};
const topicOf = (key: string) => TOPICS.find(([k]) => k === key) ?? TOPICS[4];

export function Support() {
  const { user } = useAuth();
  const list = useApi<Ticket[]>(user ? "/support/tickets" : null);
  const [open, setOpen] = useState<string | null>(null);
  const [topic, setTopic] = useState<string | null>(null);
  const [find, setFind] = useState("");
  const [msg, setMsg] = useState("");
  const all = Array.isArray(list.data) ? list.data : [];
  const tickets = all.filter((t) =>
    `${t.subject} ${topicOf(t.category)[2]} ${STATUS[t.status] ?? t.status}`
      .toLowerCase()
      .includes(find.trim().toLowerCase()),
  );
  if (!user)
    return (
      <AccountPage
        tone="pink"
        title="Ask our team"
        sub="Sign in, so we can reply to you."
        art="help"
        action={<Btn onClick={() => goRoute("login")}>Sign in</Btn>}
      >
        <EmptyState
          icon="question"
          title="Maybe it’s already answered"
          action={<Btn onClick={() => goRoute("help")}>See answers</Btn>}
        />
      </AccountPage>
    );
  if (open)
    return (
      <>
        <Notice text={msg} onDismiss={() => setMsg("")} />
        <Conversation
          id={open}
          onBack={() => {
            setMsg("");
            setOpen(null);
            list.reload();
          }}
        />
      </>
    );
  return (
    <div className="rap-gig rap-ac">
      <header className="rap-ac-hero" data-tone="pink">
        <div>
          <h1>Ask our team</h1>
          <p>What is it about?</p>
          <div className="rap-ac-topics" role="group" aria-label="Topic">
            {TOPICS.map(([k, icon, title]) => (
              <button key={k} type="button" aria-pressed={topic === k} onClick={() => setTopic(topic === k ? null : k)}>
                <Ic n={icon} s={26} />
                {title}
              </button>
            ))}
          </div>
        </div>
        {!topic && <Art name="help" className="rap-ac-art" />}
      </header>
      {topic && (
        <NewTicket
          key={topic}
          topic={topic}
          onDone={(id) => {
            setTopic(null);
            setMsg("Sent. We reply here and notify you.");
            setOpen(id);
          }}
        />
      )}
      {list.loading && !list.data && <LoadingState text="Loading your conversations…" />}
      {!!list.error && !list.data && <ErrorState title="We couldn’t load your conversations" onRetry={list.reload} />}
      {all.length > 0 && (
        <section aria-labelledby="sup-mine">
          <h2 id="sup-mine">Your conversations</h2>
          {all.length > 5 && (
            <div className="rap-gig-newpool">
              <input
                type="search"
                aria-label="Search support tickets"
                placeholder="Search your conversations"
                value={find}
                onChange={(e) => setFind(e.target.value)}
              />
            </div>
          )}
          <ul className="rap-ac-tickets">
            {tickets.map((t) => (
              <li key={t.id}>
                <button type="button" onClick={() => setOpen(t.id)}>
                  <span className="rap-ac-ic" data-tone={TOPICS.indexOf(topicOf(t.category))} aria-hidden="true">
                    <Ic n={topicOf(t.category)[1]} s={26} />
                  </span>
                  <span>
                    <b>{t.subject}</b>
                    <small>
                      {topicOf(t.category)[2]} · {timeAgo(t.updated_at)}
                    </small>
                  </span>
                  <em data-state={t.status}>{STATUS[t.status] ?? t.status}</em>
                </button>
              </li>
            ))}
          </ul>
          {!tickets.length && <p className="rap-ct-note">Nothing matches. Try another word.</p>}
        </section>
      )}
      <a className="rap-ac-link" href="#help">
        <Ic n="question" s={22} /> Quick answers
      </a>
      <Notice text={msg} onDismiss={() => setMsg("")} />
    </div>
  );
}

function NewTicket({ topic, onDone }: { topic: string; onDone: (id: string) => void }) {
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const send = async () => {
    if (!subject.trim() || !body.trim()) return setErr("Fill in both, then send.");
    setBusy(true);
    setErr("");
    try {
      const r = await api.post<TicketDetail>("/support/tickets", {
        subject: subject.trim(),
        category: topic,
        body: body.trim(),
      });
      onDone(r.data.ticket.id);
    } catch (e) {
      setErr(extractErrorMessage(e, "Couldn’t send it. Please try again."));
      setBusy(false);
    }
  };
  return (
    <form
      className="rap-ac-card rap-ac-new"
      aria-label={`New message: ${topicOf(topic)[2]}`}
      onSubmit={(e) => {
        e.preventDefault();
        void send();
      }}
    >
      <label>
        In one line
        <input autoFocus maxLength={255} value={subject} onChange={(e) => setSubject(e.target.value)} />
      </label>
      <label>
        What happened?
        <textarea rows={5} maxLength={10000} value={body} onChange={(e) => setBody(e.target.value)} />
      </label>
      {err && (
        <p role="alert" className="rap-gig-error">
          {err}
        </p>
      )}
      <div>
        <Btn disabled={busy}>{busy ? "Sending…" : "Send"}</Btn>
        <span>Never send passwords or sign-in codes.</span>
      </div>
    </form>
  );
}

function Conversation({ id, onBack }: { id: string; onBack: () => void }) {
  const q = useApi<TicketDetail>(`/support/tickets/${id}`);
  const [body, setBody] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const end = useRef<HTMLLIElement>(null);
  const count = q.data?.messages.length ?? 0;
  useEffect(() => {
    if (count > 2) end.current?.scrollIntoView?.({ block: "nearest" });
  }, [count]);
  const run = async (fn: () => Promise<unknown>, failed: string) => {
    setBusy(true);
    setErr("");
    try {
      await fn();
      q.reload();
      return true;
    } catch (e) {
      setErr(extractErrorMessage(e, failed));
      return false;
    } finally {
      setBusy(false);
    }
  };
  const t = q.data?.ticket;
  return (
    <div className="rap-gig rap-ac">
      <button type="button" className="rap-ct-back" onClick={onBack}>
        <Ic n="back" s={18} />
        All conversations
      </button>
      {!!q.error && !q.data && <ErrorState title="We couldn’t load this conversation" onRetry={q.reload} />}
      {!q.data && !q.error && <LoadingState />}
      {t && q.data && (
        <>
          <header className="rap-ac-thread">
            <div>
              <h1>{t.subject}</h1>
              <p>{topicOf(t.category)[2]}</p>
            </div>
            <em data-state={t.status}>{STATUS[t.status] ?? t.status}</em>
          </header>
          <ol className="rap-ac-chat">
            {q.data.messages.map((m, i) => (
              <li key={m.id} ref={i === count - 1 ? end : undefined} className={cx(m.from_staff && "is-staff")}>
                <p>{m.body}</p>
                <small>
                  {m.from_staff ? "Our team" : "You"} · {timeAgo(m.created_at)}
                </small>
              </li>
            ))}
          </ol>
          {t.status === "CLOSED" ? (
            <div className="rap-ci-note">
              <span>This conversation is closed.</span>
              <Btn onClick={onBack}>Ask something new</Btn>
            </div>
          ) : (
            <form
              className="rap-ac-reply"
              onSubmit={(e) => {
                e.preventDefault();
                if (!body.trim()) return;
                void run(
                  () => api.post(`/support/tickets/${id}/messages`, { body: body.trim() }),
                  "Couldn’t send your reply.",
                ).then((ok) => ok && setBody(""));
              }}
            >
              <textarea
                aria-label="Reply"
                rows={2}
                maxLength={10000}
                placeholder="Write a reply…"
                value={body}
                onChange={(e) => setBody(e.target.value)}
              />
              <Btn icon="send" disabled={busy || !body.trim()}>
                Send
              </Btn>
            </form>
          )}
          {err && (
            <p role="alert" className="rap-gig-error">
              {err}
            </p>
          )}
          {t.status !== "CLOSED" && (
            <button
              type="button"
              className="rap-ct-end"
              disabled={busy}
              onClick={() =>
                void run(() => api.post(`/support/tickets/${id}/close`), "Couldn’t close it. Please try again.")
              }
            >
              It’s solved, close this
            </button>
          )}
        </>
      )}
    </div>
  );
}
