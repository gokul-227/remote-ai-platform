import { useCallback, useEffect, useRef, useState } from "react";
import api, { extractErrorMessage } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { PeoplePicker } from "./inbox/PeoplePicker";
import { Av, Ic } from "./rap_kit";
import { useApi, timeAgo, displayName } from "./live";
import { LoadingState } from "./NetworkStates";
import { Failed } from "./collab_shared";
import { MessageText } from "./Composer";
import { sure } from "./sure";

/* Slack-style extras for a channel: who is in it, pinned messages, and each member's saved messages. */

export type PinnedMsg = {
  id: string;
  author_name: string | null;
  body: string;
  created_at: string;
};

type Person = { user_id: string; name: string | null; avatar_url: string | null; role: "OWNER" | "MEMBER" };

type ChannelLike = { id: string; kind: "PROJECT" | "GROUP"; owner_id: string; name: string };

/**
 * Who is in the channel, in a pop-over from the header: the owner adds people they are
 * connected with and removes members; anyone else can leave. `cta` shows it as a button.
 */
export function ChannelPeople({
  channel,
  cta = false,
  onChange,
  onLeft,
}: {
  channel: ChannelLike;
  cta?: boolean;
  onChange?: () => void;
  onLeft?: () => void;
}) {
  const { user } = useAuth();
  const q = useApi<Person[]>(`/channels/${channel.id}/members`);
  const [adding, setAdding] = useState(false);
  const [problem, setProblem] = useState("");
  const n = q.data?.length;
  const owner = user?.id === channel.owner_id;
  const group = channel.kind === "GROUP";
  const changed = () => {
    q.reload();
    onChange?.();
  };
  const remove = async (p: Person) => {
    const self = p.user_id === user?.id;
    if (self && !(await sure(`Leave #${channel.name}?`, "Leave channel", "You can be added again later."))) return;
    try {
      await api.delete(`/channels/${channel.id}/members/${p.user_id}`);
      setProblem("");
      if (self) onLeft?.();
      else changed();
    } catch (e) {
      setProblem(extractErrorMessage(e, "That didn’t work. Try again."));
    }
  };
  const picker = adding && (
    <PeoplePicker
      title={`Add people to #${channel.name}`}
      action="Add"
      connectedOnly
      exclude={(q.data ?? []).map((p) => p.user_id)}
      onClose={() => setAdding(false)}
      onPick={async (p) => {
        try {
          await api.post(`/channels/${channel.id}/members`, { user_id: p.id });
          setProblem("");
          changed();
        } catch (e) {
          setProblem(extractErrorMessage(e, `${p.name} could not be added.`));
          setAdding(false);
        }
      }}
    />
  );
  if (cta)
    return (
      <>
        <button className="rap-ib-cta" onClick={() => setAdding(true)}>
          <Ic n="plus" s={17} /> Add people
        </button>
        {problem && <p role="alert">{problem}</p>}
        {picker}
      </>
    );
  return (
    <details className="rap-chat-settings">
      <summary className="rap-chat-icon rap-chat-count" aria-label={n ? `Members, ${n}` : "Members"}>
        <Ic n="users" s={18} />
        {!!n && <b aria-hidden="true">{n}</b>}
      </summary>
      <div className="rap-chat-pop rap-chat-people">
        <h3>Members{n ? ` · ${n}` : ""}</h3>
        {group && owner && (
          <button className="rap-ib-cta" onClick={() => setAdding(true)}>
            <Ic n="plus" s={17} /> Add people
          </button>
        )}
        {!group && <p className="rap-chat-filter">Everyone on the project is in this channel.</p>}
        {q.loading && !q.data && <LoadingState text="Loading members…" />}
        {!!q.error && <Failed retry={q.reload} />}
        <ul>
          {q.data?.map((p) => (
            <li key={p.user_id}>
              <Av name={displayName(p.name)} src={p.avatar_url} s={32} />
              <span>{p.user_id === user?.id ? "You" : displayName(p.name)}</span>
              {p.role === "OWNER" && <small>Owner</small>}
              {group && p.role !== "OWNER" && (owner || p.user_id === user?.id) && (
                <button className="rap-ib-link" onClick={() => remove(p)}>
                  {p.user_id === user?.id ? "Leave" : "Remove"}
                </button>
              )}
            </li>
          ))}
        </ul>
        {problem && <p role="alert">{problem}</p>}
      </div>
      {picker}
    </details>
  );
}

/** Pinned messages, newest pin first. */
export function ChannelPins({ channelId, onUnpin }: { channelId: string; onUnpin: (id: string) => Promise<void> }) {
  const q = useApi<PinnedMsg[]>(`/channels/${channelId}/pins`);
  return (
    <section aria-label="Pinned messages" className="rap-thread-list">
      <h3>Pinned messages</h3>
      {q.loading && !q.data && <LoadingState text="Loading pinned messages…" />}
      {!!q.error && <Failed retry={q.reload} />}
      {q.data?.length === 0 && (
        <p className="rap-chat-filter">Nothing pinned yet. Use a message’s More actions to pin it for everyone.</p>
      )}
      {q.data?.map((m) => (
        <article key={m.id} className="rap-pin-row">
          <p className="rap-slack-meta">
            <b>{m.author_name || "Former member"}</b>
            <time dateTime={m.created_at}>{timeAgo(m.created_at)}</time>
          </p>
          <MessageText text={m.body} />
          <button onClick={() => onUnpin(m.id).then(q.reload)}>
            <Ic n="pin" s={14} /> Unpin
          </button>
        </article>
      ))}
    </section>
  );
}

type Saved = { channel_id: string; channel_name: string; saved_at: string; message: PinnedMsg };

/** The member's saved messages from every channel they can still open. */
export function SavedMessages({
  onOpen,
  onRemove,
  onBack,
}: {
  onBack: () => void;
  onOpen: (channelId: string) => void;
  onRemove: (channelId: string, messageId: string) => Promise<void>;
}) {
  const q = useApi<Saved[]>("/channels/saved");
  return (
    <section className="rap-chat-pane" aria-label="Saved messages">
      <header className="rap-chat-heading">
        <button className="rap-chat-back" aria-label="Back to channels" onClick={onBack}>
          <Ic n="right" s={20} c="rap-chat-flip" />
        </button>
        <div className="rap-chat-title">
          <h2>Saved messages</h2>
          <p>Only you can see what you saved.</p>
        </div>
      </header>
      <div className="rap-chat-scroll rap-chat-padded">
        <div className="rap-thread-list">
          {q.loading && !q.data && <LoadingState text="Loading saved messages…" />}
          {!!q.error && <Failed retry={q.reload} />}
          {q.data?.length === 0 && (
            <p className="rap-chat-filter">
              No saved messages. Use a message’s More actions and choose Save for later.
            </p>
          )}
          {q.data?.map((s) => (
            <article key={s.message.id} className="rap-pin-row">
              <p className="rap-slack-meta">
                <b>{s.message.author_name || "Former member"}</b>
                <span>in #{s.channel_name}</span>
                <time dateTime={s.message.created_at}>{timeAgo(s.message.created_at)}</time>
              </p>
              <MessageText text={s.message.body} />
              <div className="rap-pin-actions">
                <button onClick={() => onOpen(s.channel_id)}>
                  <Ic n="chat" s={14} /> Open #{s.channel_name}
                </button>
                <button onClick={() => onRemove(s.channel_id, s.message.id).then(q.reload)}>
                  <Ic n="bookmark" s={14} /> Remove
                </button>
              </div>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}

type Typer = { user_id: string; name: string | null };
const TYPING_EVERY_MS = 3000;

/** Tell the channel this member is typing, at most once every few seconds. */
export function useTypingReporter(channelId: string) {
  const last = useRef(0);
  return useCallback(
    (text: string) => {
      const now = Date.now();
      if (!text.trim() || now - last.current < TYPING_EVERY_MS) return;
      last.current = now;
      api.post(`/channels/${channelId}/typing`).catch(() => undefined); // a hint only
    },
    [channelId],
  );
}

export function typingLine(people: Typer[]): string {
  const names = people.map((p) => displayName(p.name ?? ""));
  if (names.length === 0) return "";
  if (names.length === 1) return `${names[0]} is typing…`;
  if (names.length === 2) return `${names[0]} and ${names[1]} are typing…`;
  return "Several people are typing…";
}

/** "Alex is typing…" under the messages, refreshed while the tab is visible. */
export function TypingNow({ channelId }: { channelId: string }) {
  const [people, setPeople] = useState<Typer[]>([]);
  useEffect(() => {
    let live = true;
    const tick = () => {
      if (document.visibilityState !== "visible") return;
      api
        .get<{ typing: Typer[] }>(`/channels/${channelId}/typing`)
        .then((r) => live && setPeople(Array.isArray(r?.data?.typing) ? r.data.typing : []))
        .catch(() => live && setPeople([]));
    };
    tick();
    const t = window.setInterval(tick, TYPING_EVERY_MS);
    return () => {
      live = false;
      window.clearInterval(t);
    };
  }, [channelId]);
  return (
    <p className="rap-chat-typing" aria-live="polite">
      {typingLine(people)}
    </p>
  );
}
