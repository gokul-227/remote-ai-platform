import { useEffect, useState } from "react";
import api, { extractErrorMessage } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { Av } from "../rap_kit";
import { Ic } from "../icons";
import { ErrorState, LoadingState } from "../NetworkStates";
import { displayName, timeAgo, useApi, useWide } from "../live";
import { Conversation, type ConversationRow } from "./Conversation";
import { PeoplePicker } from "./PeoplePicker";
import { useFitHeight } from "./useFitHeight";
import { useHashId } from "../hash_id";

/** Start (or reopen) a direct conversation with a person and return its id. */
export async function startConversation(personId: string): Promise<string> {
  const r = await api.post<{ id: string }>("/conversations", { participant_id: personId });
  return r.data.id;
}

/**
 * Messages: every direct conversation on the left, the open one on the right (phones: one at a
 * time). "New message" picks a person in place; the message box is always on screen.
 */
export function Messages() {
  const { user } = useAuth();
  const convs = useApi<ConversationRow[]>(user ? "/conversations" : null);
  const wide = useWide();
  const pane = useFitHeight<HTMLDivElement>(wide ? 16 : 0);
  const [who, setWho] = useState<string | null>(null);
  // "#messenger/<conversation id>" (a notification) opens that conversation.
  const linked = useHashId(["messenger", "messages"]);
  const [seenLink, setSeenLink] = useState<string | null>(null);
  if (linked && linked !== seenLink) {
    setSeenLink(linked);
    setWho(linked);
  }
  const [q, setQ] = useState("");
  const [only, setOnly] = useState<"all" | "unread">("all");
  // "#messenger/new" (a "Send a message" link) opens the person picker straight away.
  const [picking, setPicking] = useState(() => /^#(messenger|messages)\/new\b/.test(window.location.hash));
  const [problem, setProblem] = useState("");
  const rows = convs.data ?? [];
  const term = q.trim().toLowerCase();
  const list = rows.filter(
    (c) => displayName(c.other_participant ?? "").toLowerCase().includes(term) && (only === "all" || c.unread_count > 0),
  );
  const unread = rows.filter((c) => c.unread_count > 0).length;
  const cur = rows.find((c) => c.id === who) ?? (wide ? list[0] : undefined);
  // "?to=<user id>" or a profile's Message button opens that person's chat.
  useEffect(() => {
    let to = new URLSearchParams(window.location.search).get("to");
    try {
      to ||= sessionStorage.getItem("rap-contact-id");
      if (to) sessionStorage.removeItem("rap-contact-id");
    } catch {
      // Links with ?to= still work without session storage.
    }
    if (!to) return;
    startConversation(to)
      .then((id) => {
        convs.reload();
        setWho(id);
      })
      .catch((e) => setProblem(extractErrorMessage(e, "Couldn’t start that conversation. Try again from their profile.")));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const showList = wide || !cur;
  return (
    <div className="rap-ib" ref={pane} data-open={!!cur || undefined}>
      {showList && (
        <aside className="rap-ib-list" aria-label="Conversations">
          <header className="rap-ib-list-head">
            <h1>Messages</h1>
            <button className="rap-ib-new" onClick={() => setPicking(true)}>
              <Ic n="edit" s={17} /> New message
            </button>
          </header>
          <label className="rap-ib-find">
            <Ic n="search" s={16} />
            <input
              type="search"
              aria-label="Search conversations"
              placeholder="Search by name"
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
          </label>
          <div role="tablist" aria-label="Show chats" className="rap-ib-pills">
            <button role="tab" aria-selected={only === "all"} onClick={() => setOnly("all")}>
              All
            </button>
            <button role="tab" aria-selected={only === "unread"} onClick={() => setOnly("unread")}>
              Unread{unread ? <b>{unread}</b> : null}
            </button>
          </div>
          {problem && (
            <p role="alert" className="rap-ib-error">
              {problem}
            </p>
          )}
          <ul className="rap-ib-rows">
            {list.map((c) => {
              const name = displayName(c.other_participant ?? "");
              const when = c.last_message?.created_at || c.updated_at;
              return (
                <li key={c.id}>
                  <button
                    onClick={() => setWho(c.id)}
                    aria-current={cur?.id === c.id ? "true" : undefined}
                    data-unread={c.unread_count > 0 || undefined}
                  >
                    <Av name={name} src={c.other_participant?.avatar_url} s={48} />
                    <span className="rap-ib-row-text">
                      <span>
                        <b>{name}</b>
                        {when && <time dateTime={when}>{timeAgo(when)}</time>}
                      </span>
                      <small>
                        {c.last_message
                          ? `${c.last_message.sender_id === user?.id ? "You: " : ""}${c.last_message.content}`
                          : "No messages yet"}
                      </small>
                    </span>
                    {c.unread_count > 0 && (
                      <em aria-label={`${c.unread_count} unread`}>{c.unread_count}</em>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
          {convs.loading && !convs.data && <LoadingState text="Loading conversations…" />}
          {!!convs.error && !convs.data && <ErrorState text="We couldn’t load your conversations." retry={convs.reload} />}
          {convs.data && !list.length && (
            <div className="rap-ib-none">
              {rows.length ? (
                <p>{only === "unread" ? "You have read everything." : "No chat matches that name."}</p>
              ) : (
                <>
                  <span className="rap-ib-none-art" aria-hidden="true">
                    <Ic n="chat" s={30} />
                  </span>
                  <b>No conversations yet</b>
                  <p>Write to a connection or anyone on the platform.</p>
                  <button className="rap-ib-cta" onClick={() => setPicking(true)}>
                    <Ic n="edit" s={17} /> New message
                  </button>
                </>
              )}
            </div>
          )}
        </aside>
      )}
      {cur ? (
        <Conversation key={cur.id} conversation={cur} onBack={wide ? undefined : () => setWho(null)} onChanged={convs.reload} />
      ) : (
        wide && (
          <section className="rap-ib-chat rap-ib-empty">
            <span className="rap-ib-none-art" aria-hidden="true">
              <Ic n="chat" s={36} />
            </span>
            <b>{rows.length ? "Choose a chat" : "Start your first conversation"}</b>
            <p>Messages you send and receive show here.</p>
            <button className="rap-ib-cta" onClick={() => setPicking(true)}>
              <Ic n="edit" s={17} /> New message
            </button>
          </section>
        )
      )}
      {picking && (
        <PeoplePicker
          title="New message"
          action="Message"
          onClose={() => setPicking(false)}
          onPick={async (p) => {
            try {
              const id = await startConversation(p.id);
              setPicking(false);
              setOnly("all");
              setQ("");
              convs.reload();
              setWho(id);
            } catch (e) {
              setPicking(false);
              setProblem(extractErrorMessage(e, `Couldn’t start a conversation with ${p.name}.`));
            }
          }}
        />
      )}
    </div>
  );
}

/** Kept for links and tests that open Messages by its old name. */
export const Messenger = Messages;
