import { Av, Ic } from "./rap_kit";
import { useApi, timeAgo, displayName } from "./live";
import { LoadingState } from "./NetworkStates";
import { Failed } from "./collab_shared";
import { MessageText } from "./Composer";

/* Slack-style extras for a channel: who is in it, pinned messages, and each member's saved messages. */

export type PinnedMsg = {
  id: string;
  author_name: string | null;
  body: string;
  created_at: string;
};

type Person = { user_id: string; name: string | null; avatar_url: string | null; role: "OWNER" | "MEMBER" };

/** Everyone who can read the channel, in a pop-over from the header. */
export function ChannelPeople({ channelId }: { channelId: string }) {
  const q = useApi<Person[]>(`/channels/${channelId}/members`);
  const n = q.data?.length;
  return (
    <details className="rap-chat-settings">
      <summary className="rap-chat-icon rap-chat-count" aria-label={n ? `Members, ${n}` : "Members"}>
        <Ic n="users" s={18} />
        {!!n && <b aria-hidden="true">{n}</b>}
      </summary>
      <div className="rap-chat-pop rap-chat-people">
        <h3>Members{n ? ` · ${n}` : ""}</h3>
        {q.loading && !q.data && <LoadingState text="Loading members…" />}
        {!!q.error && <Failed retry={q.reload} />}
        <ul>
          {q.data?.map((p) => (
            <li key={p.user_id}>
              <Av name={displayName(p.name)} src={p.avatar_url} s={32} />
              <span>{displayName(p.name)}</span>
              {p.role === "OWNER" && <small>Owner</small>}
            </li>
          ))}
        </ul>
      </div>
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
