import { ChannelThreads } from "./ChannelThreads";
import { AttachmentPicker, MessageAttachments, type Attachment } from "./ChannelAttachments";
import { ChannelSearch } from "./ChannelSearch";
import { ChannelPeople, ChannelPins, SavedMessages, TypingNow, useTypingReporter } from "./ChannelExtras";
import { Composer, MessageText } from "./Composer";
import { Fragment, useEffect, useRef, useState } from "react";
import { Ic, Av, Btn, Modal, Field, inputCls, cx } from "./rap_kit";
import api, { extractErrorMessage } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useApi, timeAgo, displayName, goRoute } from "./live";
import { LoadingState } from "./NetworkStates";
import { Page, Empty, Failed } from "./collab_shared";
import { CallRoom, type Meeting } from "./collab_meetings";
import { PageInsights } from "./PageInsights";

/* ---------------- Channels (Slack-style workspace with Facebook visuals) ---------------- */

interface ChannelRow {
  id: string;
  kind: "PROJECT" | "GROUP";
  name: string;
  topic: string | null;
  owner_id: string;
  muted: boolean;
  notify_level: "ALL" | "MENTIONS" | "NOTHING";
  unread: number;
  last_activity_at?: string | null;
}

/** The channel to open by default: the most recently active one (newest message or creation). */
export function latestChannel<T extends { id: string; last_activity_at?: string | null }>(rows: T[]): T | null {
  const at = (r: T) => Date.parse(r.last_activity_at ?? "") || 0;
  let best: T | null = null;
  for (const r of rows) if (!best || at(r) > at(best)) best = r;
  return best;
}
interface ChannelMsg {
  mentions?: string[];
  attachments?: Attachment[];
  id: string;
  author_id: string | null;
  author_name: string | null;
  parent_id: string | null;
  body: string;
  reply_count: number;
  reactions: Record<string, number>;
  my_reactions: string[];
  edited: boolean;
  deleted: boolean;
  pinned?: boolean;
  saved?: boolean;
  created_at: string;
}

const QUICK_EMOJI = ["👍", "🎉", "❤️", "👀", "✅", "🙏", "😂", "🚀"];

const token = () =>
  (globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random()}`).replace(/-/g, "").slice(0, 32);

type Conversation = {
  id: string;
  unread_count: number;
  other_participant: { display_name: string; avatar_url?: string } | null;
};
type DirectMessage = { id: string; sender_id: string; content: string; created_at: string; attachments?: Attachment[] };
type Section = "Messages" | "Threads" | "Mentions" | "Pinned" | "Files" | "Canvas";
const TABS: { key: Section; icon: string }[] = [
  { key: "Messages", icon: "chat" },
  { key: "Threads", icon: "comment" },
  { key: "Mentions", icon: "bell" },
  { key: "Pinned", icon: "pin" },
  { key: "Files", icon: "paperclip" },
  { key: "Canvas", icon: "file" },
];

/** Keeps a message list pinned to the newest message unless the reader scrolled up. */
function useLatest(last?: string) {
  const ref = useRef<HTMLDivElement>(null);
  const follow = useRef(true);
  useEffect(() => {
    const el = ref.current;
    if (el && follow.current) el.scrollTop = el.scrollHeight;
  }, [last]);
  return {
    ref,
    onScroll: () => {
      const el = ref.current;
      if (el) follow.current = el.scrollHeight - el.scrollTop - el.clientHeight < 60;
    },
  };
}

const clock = (iso: string) => new Date(iso).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });

/** Day divider and "same sender within 5 minutes" grouping, like Slack. */
function messageGroup(m: { created_at: string }, prev: { created_at: string } | undefined, same: boolean) {
  const date = new Date(m.created_at);
  const day = !prev || date.toDateString() !== new Date(prev.created_at).toDateString();
  return {
    heading: day ? (
      <li className="rap-chat-day">
        <time dateTime={m.created_at}>
          {date.toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" })}
        </time>
      </li>
    ) : null,
    grouped: !!prev && !day && same && date.getTime() - Date.parse(prev.created_at) < 300000,
  };
}

/** Sender line or, for a grouped follow-up, the time in the gutter (shown on hover). */
function MessageHead({ grouped, name, at, src }: { grouped: boolean; name: string; at: string; src?: string | null }) {
  return grouped ? (
    <>
      <time className="rap-slack-gutter" dateTime={at}>
        {clock(at)}
      </time>
      <p className="sr-only">
        {name} · {timeAgo(at)}
      </p>
    </>
  ) : (
    <>
      <span className="rap-slack-gutter">
        <Av name={name} src={src} s={36} />
      </span>
      <p className="rap-slack-meta">
        <b>{name}</b>
        <time dateTime={at} title={new Date(at).toLocaleString()}>
          {clock(at)}
        </time>
      </p>
    </>
  );
}

function DirectChat({
  conversation,
  onBack,
  onRead,
}: {
  conversation: Conversation;
  onBack: () => void;
  onRead: () => void;
}) {
  const { user } = useAuth();
  const name = displayName(conversation.other_participant);
  const path = `/conversations/${conversation.id}/messages`;
  const { data, error, loading, reload } = useApi<DirectMessage[]>(path);
  const [body, setBody] = useState("");
  const [ids, setIds] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const last = data?.at(-1)?.id;
  const scroll = useLatest(last);
  useEffect(() => {
    if (last) onRead();
  }, [last, onRead]);
  useEffect(() => {
    const t = setInterval(() => {
      if (!document.hidden) reload();
    }, 8000);
    return () => clearInterval(t);
  }, [reload]);
  const send = async () => {
    if (!body.trim() || busy) return;
    setBusy(true);
    try {
      await api.post(path, { content: body.trim(), attachment_ids: ids });
      setBody("");
      setIds([]);
      setProblem("");
      reload();
      onRead();
    } catch (e) {
      setProblem(extractErrorMessage(e, "Message not sent. Try again."));
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="rap-chat-pane" aria-label={`Chat with ${name}`}>
      <header className="rap-chat-heading">
        <button className="rap-chat-back" aria-label="Back to channels" onClick={onBack}>
          <Ic n="right" s={20} c="rap-chat-flip" />
        </button>
        <Av name={name} src={conversation.other_participant?.avatar_url} s={36} />
        <div className="rap-chat-title">
          <h2>{name}</h2>
          <p>Direct message</p>
        </div>
      </header>
      <div {...scroll} className="rap-chat-scroll">
        {loading && !data && <LoadingState text="Loading messages…" />}
        {!!error && <Failed retry={reload} />}
        <ol className="rap-slack-list" aria-live="polite">
          {!error && data?.length === 0 && (
            <li className="rap-chan-intro">
              <Av name={name} src={conversation.other_participant?.avatar_url} s={72} />
              <h3>{name}</h3>
              <p>This is the start of your direct messages with {name}.</p>
            </li>
          )}
          {!error &&
            data?.map((m, i) => {
              const mine = m.sender_id === user?.id;
              const prev = data[i - 1];
              const sender = mine ? "You" : name;
              const { grouped, heading } = messageGroup(m, prev, prev?.sender_id === m.sender_id);
              return (
                <Fragment key={m.id}>
                  {heading}
                  <li className="rap-slack-msg" data-grouped={grouped || undefined}>
                    <MessageHead
                      grouped={grouped}
                      name={sender}
                      at={m.created_at}
                      src={mine ? null : conversation.other_participant?.avatar_url}
                    />
                    <div className="rap-slack-body">
                      <MessageText text={m.content} />
                      <MessageAttachments
                        conversationId={conversation.id}
                        messageId={m.id}
                        attachments={m.attachments}
                      />
                    </div>
                  </li>
                </Fragment>
              );
            })}
        </ol>
      </div>
      <footer className="rap-chat-compose">
        <Composer
          label="Direct message"
          value={body}
          onChange={(v) => setBody(v.slice(0, 10000))}
          onSend={send}
          sending={busy}
          disabled={busy}
          placeholder={`Message ${name}`}
          attach={<AttachmentPicker selected={ids} onChange={setIds} disabled={busy} />}
        />
        {problem && (
          <p role="alert" className="rap-chat-error">
            {problem}
          </p>
        )}
      </footer>
    </section>
  );
}

export function Channels() {
  const { user } = useAuth();
  const list = useApi<ChannelRow[]>(user ? "/channels" : null);
  const conversations = useApi<Conversation[]>(user ? "/conversations" : null);
  const [dm, setDm] = useState<string | null>(null);
  const [savedView, setSavedView] = useState(false);
  const [section, setSection] = useState<Section>("Messages");
  const [sel, setSel] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [search, setSearch] = useState("");
  const [folded, setFolded] = useState<{ channels?: boolean; dms?: boolean }>({});
  // Desktop opens the most recently active channel once (like Slack); phones keep the list first.
  const [autoOpened, setAutoOpened] = useState(false);
  if (!autoOpened && !dm && !sel && list.data?.length) {
    setAutoOpened(true);
    if (typeof window !== "undefined" && window.matchMedia?.("(min-width: 1024px)").matches)
      setSel(latestChannel(list.data)?.id ?? null);
  }
  if (!user)
    return (
      <Page title="Channels" sub="Sign in to use channels.">
        <Empty icon="chat" title="Sign in first" text="Channels are for people who work together." />
      </Page>
    );
  const rows = list.data ?? [];
  const term = search.trim().toLowerCase();
  const current = rows.find((c) => c.id === sel) ?? null;
  const direct = conversations.data?.find((c) => c.id === dm);
  const shown = rows.filter((c) => c.name.toLowerCase().includes(term));
  const chats = conversations.data?.filter((c) => displayName(c.other_participant).toLowerCase().includes(term));
  const open = (id: string | null) => {
    setSel(id);
    setDm(null);
    setSavedView(false);
    setSection("Messages");
  };
  const shortcut = (item: Section) => {
    if (!current) open(latestChannel(rows)?.id ?? null);
    setSavedView(false);
    setSection(item);
  };
  return (
    <>
      <PageInsights title="Team conversations" note="Keep channels and direct messages moving across your workspace." stats={[
        { label: "Channels", value: rows.length, icon: "hash", tone: "blue" },
        { label: "Direct chats", value: conversations.data?.length ?? 0, icon: "message", tone: "green" },
        { label: "Current view", value: savedView ? "Saved" : section, icon: "bookmark", tone: "purple" },
      ]} links={[
        { label: "Plan a meeting", detail: "Bring the team together", icon: "calendar", route: "meetings", tone: "blue" },
        { label: "Shared files", detail: "Find team resources", icon: "file", route: "files", tone: "orange" },
      ]} />
      <div className="rap-channel-layout" data-open={savedView || !!current || !!direct}>
        <nav aria-label="Channels" className="rap-channel-list">
          <header className="rap-chan-head">
            <h1>Channels</h1>
            <button
              className="rap-chan-new"
              aria-label="New channel"
              title="New channel"
              onClick={() => setCreating(true)}
            >
              <Ic n="edit" s={18} />
            </button>
          </header>
          <label className="rap-chan-search">
            <Ic n="search" s={16} />
            <input
              type="search"
              aria-label="Search channels"
              placeholder="Find a channel or chat"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </label>
          <div className="rap-chat-shortcuts">
            {(["Threads", "Mentions"] as const).map((item) => (
              <button
                key={item}
                className="rap-chan-row"
                disabled={!rows.length}
                aria-pressed={!savedView && !!current && section === item}
                title={current ? `${item} in #${current.name}` : undefined}
                onClick={() => shortcut(item)}
              >
                <span className="rap-chan-hash" aria-hidden="true">
                  <Ic n={item === "Threads" ? "comment" : "bell"} s={16} />
                </span>
                <span className="min-w-0 flex-1 truncate">{item}</span>
              </button>
            ))}
            <button
              className="rap-chan-row"
              aria-pressed={savedView}
              onClick={() => {
                setSavedView(true);
                setDm(null);
              }}
            >
              <span className="rap-chan-hash" aria-hidden="true">
                <Ic n="bookmark" s={16} />
              </span>
              <span className="min-w-0 flex-1 truncate">Saved</span>
            </button>
          </div>
          <h2 className="rap-chan-section">
            <button
              aria-expanded={!folded.channels}
              onClick={() => setFolded({ ...folded, channels: !folded.channels })}
            >
              <Ic n="down" s={14} />
              Channels
            </button>
            <button className="rap-chan-add" aria-label="Add a channel" onClick={() => setCreating(true)}>
              <Ic n="plus" s={16} />
            </button>
          </h2>
          {!folded.channels && (
            <div>
              {!!list.error && <Failed retry={list.reload} />}
              {list.loading && !list.data && <LoadingState text="Loading channels…" />}
              {list.data && rows.length === 0 && (
                <button className="rap-chan-row" onClick={() => setCreating(true)}>
                  <span className="rap-chan-hash" aria-hidden="true">
                    <Ic n="plus" s={16} />
                  </span>
                  Create your first channel
                </button>
              )}
              {shown.map((c) => (
                <button
                  key={c.id}
                  onClick={() => open(c.id)}
                  aria-pressed={sel === c.id}
                  aria-label={`${c.name}${c.muted ? ", muted" : ""}${c.unread > 0 && !c.muted ? `, ${c.unread} unread` : ""}`}
                  className={cx(
                    "rap-chan-row",
                    c.unread > 0 && !c.muted && "rap-chan-unread",
                    c.muted && "rap-chan-muted",
                  )}
                >
                  <span className="rap-chan-hash" aria-hidden="true">
                    {c.kind === "PROJECT" ? <Ic n="briefcase" s={15} /> : "#"}
                  </span>
                  <span className="min-w-0 flex-1 truncate">{c.name}</span>
                  {c.muted && <small>Muted</small>}
                  {c.unread > 0 && !c.muted && <span className="rap-chan-badge">{c.unread}</span>}
                </button>
              ))}
              {rows.length > 0 && !shown.length && (
                <p className="rap-chan-note">No matching channels. Try a different name.</p>
              )}
            </div>
          )}
          <h2 className="rap-chan-section">
            <button aria-expanded={!folded.dms} onClick={() => setFolded({ ...folded, dms: !folded.dms })}>
              <Ic n="down" s={14} />
              Direct messages
            </button>
            <button className="rap-chan-add" aria-label="Start a direct message" onClick={() => goRoute("messenger")}>
              <Ic n="plus" s={16} />
            </button>
          </h2>
          {!folded.dms && (
            <div>
              {conversations.loading && !chats && <LoadingState text="Loading chats…" />}
              {!!conversations.error && <Failed retry={conversations.reload} />}
              {!conversations.error &&
                chats?.map((c) => (
                  <button
                    key={c.id}
                    onClick={() => {
                      setDm(c.id);
                      setSel(null);
                      setSavedView(false);
                    }}
                    className={cx("rap-chan-row", c.unread_count > 0 && "rap-chan-unread")}
                    aria-pressed={dm === c.id}
                  >
                    <Av name={displayName(c.other_participant)} src={c.other_participant?.avatar_url} s={24} />
                    <span className="min-w-0 flex-1 truncate">{displayName(c.other_participant)}</span>
                    {c.unread_count > 0 && (
                      <span className="rap-chan-badge">
                        {c.unread_count}
                        <span className="sr-only"> unread</span>
                      </span>
                    )}
                  </button>
                ))}
              {!conversations.error && chats?.length === 0 && (
                <p className="rap-chan-note">{search ? "No matching chats." : "No direct messages yet."}</p>
              )}
            </div>
          )}
        </nav>
        {savedView ? (
          <SavedMessages
            onBack={() => setSavedView(false)}
            onOpen={(id) => open(id)}
            onRemove={async (channelId, messageId) => {
              await api.delete(`/channels/${channelId}/messages/${messageId}/save`);
            }}
          />
        ) : direct ? (
          <DirectChat key={direct.id} conversation={direct} onBack={() => open(null)} onRead={conversations.reload} />
        ) : current ? (
          <ChannelView
            key={current.id}
            channel={current}
            onRead={list.reload}
            onBack={() => open(null)}
            section={section}
            onSection={setSection}
          />
        ) : (
          <section className="rap-chat-pane rap-chat-none">
            <Empty
              icon="chat"
              title={rows.length ? "No channel selected" : "No channels yet"}
              text={
                rows.length
                  ? "Choose a channel or a direct message from the list to read and reply."
                  : "Create a channel to keep project conversations, files and decisions together."
              }
              action={
                <Btn icon="plus" onClick={() => setCreating(true)}>
                  Create a channel
                </Btn>
              }
            />
          </section>
        )}
      </div>
      {creating && (
        <NewChannel
          onClose={() => setCreating(false)}
          onDone={(id) => {
            setCreating(false);
            open(id);
            list.reload();
          }}
        />
      )}
    </>
  );
}

type ChannelProps = {
  channel: ChannelRow;
  onRead: () => void;
  onBack?: () => void;
  section?: Section;
  onSection?: (section: Section) => void;
};
/** A channel: the message pane, plus the thread side panel when a thread is open. */
export function ChannelView(props: ChannelProps) {
  const [thread, setThread] = useState<ChannelMsg | null>(null);
  const [local, setLocal] = useState<Section>("Messages");
  const section = props.section ?? local;
  const switchTab = (tab: Section) => {
    setThread(null);
    (props.onSection ?? setLocal)(tab);
  };
  return (
    <div className="rap-chat-split" data-thread={!!thread}>
      <ChannelFeed {...props} section={section} onSection={switchTab} onThread={setThread} />
      {thread && (
        <ChannelFeed
          key={thread.id}
          channel={props.channel}
          onRead={props.onRead}
          thread={thread}
          onThread={setThread}
        />
      )}
    </div>
  );
}

function ChannelFeed({
  channel,
  onRead,
  onBack,
  section = "Messages",
  onSection,
  thread,
  onThread,
}: ChannelProps & { thread?: ChannelMsg; onThread: (root: ChannelMsg | null) => void }) {
  const { user } = useAuth();
  const [mentions, setMentions] = useState<Record<string, string>>({});
  const [menu, setMenu] = useState<{ id: string; kind: "react" | "more" } | null>(null);
  const [searching, setSearching] = useState(false);
  const [attachmentIds, setAttachmentIds] = useState<string[]>([]);
  const [sending, setSending] = useState(false);
  const sendToken = useRef<string | null>(null);
  const reportTyping = useTypingReporter(channel.id);
  const q = useApi<ChannelMsg[]>(`/channels/${channel.id}/messages`, thread ? { thread: thread.id } : undefined);
  const scope = thread?.id ?? "channel";
  useEffect(() => {
    sendToken.current = null;
  }, [scope]);
  const [history, setHistory] = useState<{ scope: string; messages: ChannelMsg[]; more: boolean } | null>(null);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const viewingHistory = history?.scope === scope;
  const messages = viewingHistory ? [...history.messages, ...(q.data ?? [])] : (q.data ?? []);
  const authors = new Map<string, string>();
  for (const m of thread ? [thread, ...messages] : messages)
    if (m.author_id && m.author_name) authors.set(m.author_id, m.author_name);
  const visible = messages.filter((m) =>
    section === "Mentions"
      ? !!user && m.mentions?.includes(user.id)
      : section === "Files"
        ? !!m.attachments?.length && !m.deleted
        : true,
  );
  const scroll = useLatest(visible.at(-1)?.id);
  const [body, setBody] = useState("");
  const [err, setErr] = useState("");
  const returnToLatest = () => {
    setHistory(null);
    q.reload();
  };
  const loadOlder = async () => {
    const first = messages[0];
    if (!first || loadingHistory) return;
    setLoadingHistory(true);
    try {
      const response = await api.get<ChannelMsg[]>(`/channels/${channel.id}/messages`, {
        params: { before: first.created_at, before_id: first.id, thread: thread?.id, limit: 50 },
      });
      setHistory((previous) => ({
        scope,
        messages: [...response.data, ...(previous?.scope === scope ? previous.messages : [])],
        more: response.data.length === 50,
      }));
      setErr("");
    } catch (e) {
      setErr(extractErrorMessage(e, "Earlier messages could not be loaded. Try again."));
    } finally {
      setLoadingHistory(false);
    }
  };
  const { reload } = q;
  // Poll every 15 s while the tab is visible; nothing while hidden.
  useEffect(() => {
    const t = window.setInterval(() => {
      if (document.visibilityState === "visible" && !viewingHistory) reload();
    }, 15000);
    return () => window.clearInterval(t);
  }, [reload, viewingHistory]);
  useEffect(() => {
    api
      .post(`/channels/${channel.id}/read`)
      .then(onRead)
      .catch((e) => setErr(extractErrorMessage(e, "Could not update this channel.")));
  }, [channel.id, q.data?.at(-1)?.id, onRead]);
  const send = async () => {
    const text = body.trim();
    if (!text || sending) return;
    setSending(true);
    sendToken.current ||= token();
    try {
      await api.post(`/channels/${channel.id}/messages`, {
        body: text,
        parent_id: thread?.id ?? null,
        client_token: sendToken.current,
        attachment_ids: attachmentIds,
        mentions: Object.keys(mentions),
      });
      setBody("");
      setMentions({});
      setAttachmentIds([]);
      sendToken.current = null;
      setErr("");
      returnToLatest();
    } catch (e) {
      setErr(extractErrorMessage(e, "Message not sent. Try again."));
    } finally {
      setSending(false);
    }
  };
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const msgAction = async (fn: () => Promise<unknown>) => {
    setMenu(null);
    try {
      await fn();
      setErr("");
      returnToLatest();
    } catch (e) {
      setErr(extractErrorMessage(e, "That didn’t work. Try again."));
    }
  };
  const react = (m: ChannelMsg, emoji: string) => {
    const url = `/channels/${channel.id}/messages/${m.id}/reactions/${encodeURIComponent(emoji)}`;
    return msgAction(() => (m.my_reactions.includes(emoji) ? api.delete(url) : api.put(url)));
  };
  const mute = async () => {
    await api
      .post(`/channels/${channel.id}/mute`, { muted: !channel.muted })
      .catch((e) => setErr(extractErrorMessage(e, "Could not update this channel.")));
    onRead();
  };
  const recent = Array.from(authors).slice(-4);
  const hasOlder = messages.length > 0 && (viewingHistory ? history.more : (q.data?.length ?? 0) === 50);
  const showList = section !== "Canvas" && section !== "Threads" && section !== "Pinned";
  return (
    <section className={cx("rap-chat-pane", thread && "rap-chat-thread")} aria-label={thread ? "Thread" : channel.name}>
      {thread ? (
        <header className="rap-chat-heading">
          <div className="rap-chat-title">
            <h2>Thread</h2>
            <p>#{channel.name}</p>
          </div>
          <button className="rap-chat-icon" aria-label="Close thread" onClick={() => onThread(null)}>
            <Ic n="x" s={18} />
          </button>
        </header>
      ) : (
        <>
          <header className="rap-chat-heading">
            {onBack && (
              <button className="rap-chat-back" aria-label="Back to channels" onClick={onBack}>
                <Ic n="right" s={20} c="rap-chat-flip" />
              </button>
            )}
            <div className="rap-chat-title">
              <h2>
                <span aria-hidden="true">#</span> {channel.name}
                {channel.muted && <small> · muted</small>}
              </h2>
              {channel.topic && <p>{channel.topic}</p>}
            </div>
            {recent.length > 0 && (
              <div className="rap-chat-faces" aria-label="Recent authors" title="Recent authors">
                {recent.map(([id, name]) => (
                  <span title={name} key={id}>
                    <Av name={name} s={24} />
                  </span>
                ))}
              </div>
            )}
            {user?.id === channel.owner_id && <button type="button" aria-label="Delete channel"
              className="rap-chat-icon" onClick={async () => {
                if (!window.confirm("Delete this channel for everyone?")) return;
                try {
                  await api.delete(`/channels/${channel.id}`);
                  onBack?.();
                  onRead();
                } catch (e) {
                  setErr(extractErrorMessage(e, "Could not delete this channel."));
                }
              }}><Ic n="trash" /></button>}
            <ChannelPeople channelId={channel.id} />
            <button
              className="rap-chat-icon"
              aria-label="Search this channel"
              aria-pressed={searching}
              onClick={() => setSearching(!searching)}
            >
              <Ic n="search" s={18} />
            </button>
            <details className="rap-chat-settings">
              <summary className="rap-chat-icon" aria-label="Notification settings">
                <Ic n="bell" s={18} />
              </summary>
              <div className="rap-chat-pop">
                <label>
                  Notify me about
                  <select
                    aria-label="Notify me about"
                    className={inputCls}
                    value={channel.notify_level}
                    disabled={channel.muted}
                    onChange={async (e) => {
                      await api
                        .post(`/channels/${channel.id}/notifications`, { level: e.target.value })
                        .catch((e) => setErr(extractErrorMessage(e, "Could not update this channel.")));
                      onRead();
                    }}
                  >
                    <option value="ALL">All new posts</option>
                    <option value="MENTIONS">Just mentions</option>
                    <option value="NOTHING">Nothing</option>
                  </select>
                </label>
                <Btn sm v="gray" onClick={mute}>
                  {channel.muted ? "Unmute channel" : "Mute channel"}
                </Btn>
              </div>
            </details>
            <ChannelHuddle key={channel.id} channelId={channel.id} />
          </header>
          <div className="rap-channel-tabs" role="tablist" aria-label="Channel views">
            {TABS.map((tab) => (
              <button key={tab.key} role="tab" aria-selected={section === tab.key} onClick={() => onSection?.(tab.key)}>
                <Ic n={tab.icon} s={16} />
                {tab.key}
              </button>
            ))}
          </div>
          {searching && (
            <div className="rap-chat-search">
              <ChannelSearch channelId={channel.id} />
            </div>
          )}
        </>
      )}
      {section === "Canvas" && !thread ? (
        <div className="rap-chat-scroll rap-chat-padded">
          <ChannelCanvas key={channel.id} channel={channel} />
        </div>
      ) : section === "Pinned" && !thread ? (
        <div className="rap-chat-scroll rap-chat-padded">
          <ChannelPins
            channelId={channel.id}
            onUnpin={async (id) => {
              await api.delete(`/channels/${channel.id}/messages/${id}/pin`);
              q.reload();
            }}
          />
        </div>
      ) : section === "Threads" && !thread ? (
        <div className="rap-chat-scroll rap-chat-padded">
          <ChannelThreads channelId={channel.id} onOpen={(root) => onThread(root)} />
        </div>
      ) : null}
      {(showList || thread) && (
        <>
          <div {...scroll} className="rap-chat-scroll">
            {thread && (
              <div className="rap-thread-root">
                <MessageHead grouped={false} name={displayName(thread.author_name)} at={thread.created_at} />
                <div className="rap-slack-body">
                  {thread.deleted ? (
                    <p className="rap-slack-deleted">This message was deleted.</p>
                  ) : (
                    <MessageText text={thread.body} />
                  )}
                  <MessageAttachments channelId={channel.id} messageId={thread.id} attachments={thread.attachments} />
                </div>
                <p className="rap-thread-count">
                  {messages.length} {messages.length === 1 ? "reply" : "replies"}
                </p>
              </div>
            )}
            {section !== "Messages" && !thread && (
              <p className="rap-chat-filter">Showing {section.toLowerCase()} from the loaded messages.</p>
            )}
            {q.loading && !q.data && <LoadingState text="Loading messages…" />}
            {!!q.error && <Failed retry={q.reload} />}
            {hasOlder || viewingHistory ? (
              <div className="rap-chat-history">
                {hasOlder && (
                  <Btn sm v="gray" onClick={loadOlder} disabled={loadingHistory}>
                    {loadingHistory ? "Loading earlier messages…" : "Load earlier messages"}
                  </Btn>
                )}
                {viewingHistory && (
                  <>
                    <span>Viewing history; live refresh is paused.</span>
                    <Btn sm v="soft" onClick={returnToLatest}>
                      Return to latest messages
                    </Btn>
                  </>
                )}
              </div>
            ) : null}
            <ol className="rap-slack-list" aria-live="polite">
              {!q.error && q.data && !thread && (section === "Messages" ? !hasOlder : !visible.length) && (
                <li className="rap-chan-intro">
                  <span className="rap-chan-intro-icon" aria-hidden="true">
                    #
                  </span>
                  <h3>{section === "Messages" ? `Welcome to #${channel.name}` : `No ${section.toLowerCase()} yet`}</h3>
                  <p>
                    {section === "Messages"
                      ? `This is the start of the channel.${visible.length ? "" : " Write the first message below."}`
                      : `No ${section.toLowerCase()} in the loaded messages.`}
                  </p>
                </li>
              )}
              {!q.error && q.data && !visible.length && thread && (
                <li className="rap-chat-filter">No replies yet. Start the thread below.</li>
              )}
              {!q.error &&
                visible.map((m, i) => {
                  const prev = visible[i - 1];
                  const { grouped, heading } = messageGroup(m, prev, !!m.author_id && m.author_id === prev?.author_id);
                  const canEdit = m.author_id === user?.id;
                  const canDelete = canEdit || channel.owner_id === user?.id;
                  const open = menu?.id === m.id ? menu.kind : null;
                  const name = m.author_name || "Former member";
                  return (
                    <Fragment key={m.id}>
                      {heading}
                      <li className="rap-slack-msg" data-grouped={grouped || undefined} data-menu={open || undefined}>
                        <MessageHead grouped={grouped} name={name} at={m.created_at} />
                        <div className="rap-slack-body">
                          {m.pinned && !m.deleted && (
                            <p className="rap-slack-pinned">
                              <Ic n="pin" s={12} /> Pinned
                            </p>
                          )}
                          {m.deleted ? (
                            <p className="rap-slack-deleted">This message was deleted.</p>
                          ) : editing === m.id ? (
                            <form
                              className="rap-slack-edit"
                              onSubmit={async (e) => {
                                e.preventDefault();
                                await msgAction(() =>
                                  api.patch(`/channels/${channel.id}/messages/${m.id}`, { body: draft }),
                                );
                                setEditing(null);
                              }}
                            >
                              <label className="sr-only" htmlFor={`edit-${m.id}`}>
                                Edit message
                              </label>
                              <input
                                id={`edit-${m.id}`}
                                className={inputCls}
                                value={draft}
                                onChange={(e) => setDraft(e.target.value)}
                              />
                              <Btn sm>Save</Btn>
                              <Btn sm v="gray" onClick={() => setEditing(null)}>
                                Cancel
                              </Btn>
                            </form>
                          ) : (
                            <div>
                              <MessageText text={m.body || ""} />
                              {m.edited && <span className="rap-slack-edited">(edited)</span>}
                            </div>
                          )}
                          {!m.deleted && (
                            <MessageAttachments channelId={channel.id} messageId={m.id} attachments={m.attachments} />
                          )}
                          {!m.deleted && Object.keys(m.reactions).length > 0 && (
                            <div className="rap-slack-reactions">
                              {Object.entries(m.reactions).map(([emoji, n]) => (
                                <button
                                  key={emoji}
                                  aria-pressed={m.my_reactions.includes(emoji)}
                                  aria-label={`${emoji} ${n}${m.my_reactions.includes(emoji) ? ", remove your reaction" : ", add your reaction"}`}
                                  onClick={() => react(m, emoji)}
                                >
                                  {emoji} <b>{n}</b>
                                </button>
                              ))}
                              <button
                                aria-label="Add a reaction"
                                onClick={() => setMenu(open === "react" ? null : { id: m.id, kind: "react" })}
                              >
                                <Ic n="smile" s={16} />
                              </button>
                            </div>
                          )}
                          {!thread && (!!m.reply_count || m.deleted) && (
                            <button className="rap-slack-replies" onClick={() => onThread(m)}>
                              <Ic n="comment" s={14} />
                              {m.reply_count
                                ? `${m.reply_count} repl${m.reply_count === 1 ? "y" : "ies"}`
                                : "Reply in thread"}
                            </button>
                          )}
                        </div>
                        {!m.deleted && (
                          <div className="rap-msg-actions" role="toolbar" aria-label="Message actions">
                            <button
                              aria-label="Add a reaction"
                              title="Add a reaction"
                              aria-expanded={open === "react"}
                              onClick={() => setMenu(open === "react" ? null : { id: m.id, kind: "react" })}
                            >
                              <Ic n="smile" s={18} />
                            </button>
                            {!thread && (
                              <button aria-label="Reply in thread" title="Reply in thread" onClick={() => onThread(m)}>
                                <Ic n="comment" s={18} />
                              </button>
                            )}
                            <button
                              aria-label="More actions"
                              title="More actions"
                              aria-expanded={open === "more"}
                              onClick={() => setMenu(open === "more" ? null : { id: m.id, kind: "more" })}
                            >
                              <Ic n="more" s={18} />
                            </button>
                          </div>
                        )}
                        {open === "react" && (
                          <div className="rap-chat-more rap-emoji-pop" role="group" aria-label="Pick a reaction">
                            {QUICK_EMOJI.map((e) => (
                              <button key={e} aria-label={`React with ${e}`} onClick={() => react(m, e)}>
                                {e}
                              </button>
                            ))}
                          </div>
                        )}
                        {open === "more" && (
                          <div className="rap-chat-more" role="group" aria-label="Message options">
                            <time dateTime={m.created_at}>{new Date(m.created_at).toLocaleString()}</time>
                            <button
                              onClick={() =>
                                msgAction(() =>
                                  m.pinned
                                    ? api.delete(`/channels/${channel.id}/messages/${m.id}/pin`)
                                    : api.put(`/channels/${channel.id}/messages/${m.id}/pin`),
                                )
                              }
                            >
                              <Ic n="pin" s={16} /> {m.pinned ? "Unpin from channel" : "Pin to channel"}
                            </button>
                            <button
                              onClick={() =>
                                msgAction(() =>
                                  m.saved
                                    ? api.delete(`/channels/${channel.id}/messages/${m.id}/save`)
                                    : api.put(`/channels/${channel.id}/messages/${m.id}/save`),
                                )
                              }
                            >
                              <Ic n="bookmark" s={16} /> {m.saved ? "Remove from saved" : "Save for later"}
                            </button>
                            {canEdit && (
                              <button
                                onClick={() => {
                                  setDraft(m.body);
                                  setEditing(m.id);
                                  setMenu(null);
                                }}
                              >
                                <Ic n="edit" s={16} /> Edit message
                              </button>
                            )}
                            {canDelete && (
                              <button
                                className="rap-chat-delete"
                                onClick={() => msgAction(() => api.delete(`/channels/${channel.id}/messages/${m.id}`))}
                              >
                                <Ic n="trash" s={16} /> Delete message
                              </button>
                            )}
                            {!canEdit && !canDelete && <span>Only the author can edit or delete this message.</span>}
                          </div>
                        )}
                      </li>
                    </Fragment>
                  );
                })}
            </ol>
          </div>
          <TypingNow channelId={channel.id} />
          <footer className="rap-chat-compose">
            <Composer
              label="Message"
              disabled={sending}
              attach={
                <>
                  <AttachmentPicker
                    selected={attachmentIds}
                    disabled={sending}
                    onChange={(ids) => {
                      setAttachmentIds(ids);
                      sendToken.current = null;
                    }}
                  />
                  <select
                    className="rap-chat-mention"
                    aria-label="Mention a recent author"
                    value=""
                    disabled={sending || Object.keys(mentions).length >= 20}
                    onChange={(e) => {
                      const id = e.target.value;
                      const name = authors.get(id);
                      if (!name) return;
                      const next = body + "@" + name + " ";
                      if (next.length > 10000) return;
                      setBody(next);
                      setMentions({ ...mentions, [id]: name });
                      sendToken.current = null;
                    }}
                  >
                    <option value="">@</option>
                    {Array.from(authors)
                      .filter(([id]) => id !== user?.id && !mentions[id])
                      .map(([id, name]) => (
                        <option key={id} value={id}>
                          {name}
                        </option>
                      ))}
                  </select>
                </>
              }
              value={body}
              sending={sending}
              onChange={(v) => {
                setBody(v.slice(0, 10000));
                reportTyping(v);
                setMentions(
                  Object.fromEntries(
                    Object.entries(mentions).filter(([, name]) => v.slice(0, 10000).includes("@" + name)),
                  ),
                );
                sendToken.current = null;
              }}
              onSend={send}
              placeholder={thread ? "Reply…" : `Message #${channel.name}`}
              sendLabel="Send"
            />
          </footer>
        </>
      )}
      {err && (
        <p role="alert" className="rap-chat-error">
          {err}
        </p>
      )}
    </section>
  );
}

function NewChannel({ onClose, onDone }: { onClose: () => void; onDone: (id: string) => void }) {
  const { user } = useAuth();
  const projects = useApi<any[]>("/projects");
  const conns = useApi<any[]>("/connections", { status: "ACCEPTED", limit: 200 });
  const [kind, setKind] = useState<"GROUP" | "PROJECT">("GROUP");
  const [name, setName] = useState("");
  const [topic, setTopic] = useState("");
  const [project, setProject] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  const [err, setErr] = useState("");
  const people = (conns.data ?? []).map((c) => (c.sender_id === user?.id ? c.receiver : c.sender)).filter(Boolean);
  const submit = async () => {
    try {
      const r = await api.post<ChannelRow>("/channels", {
        kind,
        name,
        topic: topic || null,
        project_id: kind === "PROJECT" ? project : null,
        member_ids: kind === "GROUP" ? picked : [],
      });
      onDone(r.data.id);
    } catch (e) {
      setErr(extractErrorMessage(e, "Couldn’t create the channel."));
    }
  };
  return (
    <Modal open onClose={onClose} title="New channel">
      <div className="grid gap-3">
        <Field label="Type">
          <select className={inputCls} value={kind} onChange={(e) => setKind(e.target.value as "GROUP" | "PROJECT")}>
            <option value="GROUP">Group — people you choose</option>
            <option value="PROJECT">Project — everyone on a project</option>
          </select>
        </Field>
        <Field label="Name">
          <input className={inputCls} value={name} onChange={(e) => setName(e.target.value)} maxLength={80} />
        </Field>
        <Field label="Topic (optional)">
          <input className={inputCls} value={topic} onChange={(e) => setTopic(e.target.value)} maxLength={255} />
        </Field>
        {kind === "PROJECT" ? (
          <Field label="Project">
            <select className={inputCls} value={project} onChange={(e) => setProject(e.target.value)}>
              <option value="">Choose…</option>
              {(projects.data ?? []).map((p: any) => (
                <option key={p.id} value={p.id}>
                  {p.title}
                </option>
              ))}
            </select>
          </Field>
        ) : (
          <Field label="Members">
            {conns.loading && !conns.data ? (
              <p className="text-sm text-slate-500">Loading your connections…</p>
            ) : conns.error ? (
              <p role="alert" className="text-sm text-red-600">
                Couldn’t load your connections. <button onClick={conns.reload}>Retry</button>
              </p>
            ) : people.length === 0 ? (
              <p className="text-sm text-slate-500">Connect with people to add them.</p>
            ) : (
              <div className="max-h-40 overflow-y-auto rounded-lg border border-slate-200 p-2">
                {people.map((p: any) => (
                  <label key={p.id} className="flex items-center gap-2 py-1 text-sm">
                    <input
                      type="checkbox"
                      checked={picked.includes(p.id)}
                      onChange={(e) =>
                        setPicked((x) => (e.target.checked ? [...x, p.id] : x.filter((i) => i !== p.id)))
                      }
                    />
                    {displayName(p)}
                  </label>
                ))}
              </div>
            )}
          </Field>
        )}
        {err && (
          <p role="alert" className="text-sm text-red-600">
            {err}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <Btn v="gray" onClick={onClose}>
            Cancel
          </Btn>
          <Btn onClick={submit}>Create</Btn>
        </div>
      </div>
    </Modal>
  );
}

/** Canvas identity belongs to the channel; editing and grants stay in Docs. */
export function ChannelCanvas({
  channel,
}: {
  channel: { id: string; name: string; owner_id: string; project_id?: string | null };
}) {
  const { user } = useAuth();
  const q = useApi<{ document: { id: string; title: string } | null; linked: boolean }>(
    `/channels/${channel.id}/canvas`,
  );
  const docs = useApi<
    { id: string; title: string; owner_id: string; project_id: string | null; contract_id: string | null }[]
  >(user?.id === channel.owner_id ? "/documents" : null, {
    kind: "DOC",
    ...(channel.project_id ? { project_id: channel.project_id } : {}),
  });
  const [selected, setSelected] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const open = (id: string) => {
    try {
      sessionStorage.setItem("rap-doc-id", id);
    } catch {}
    goRoute(`docs/${encodeURIComponent(id)}`);
  };
  const link = async (create: boolean) => {
    if (busy) return;
    setBusy(true);
    setErr("");
    try {
      const id = create
        ? (
            await api.post<{ id: string }>("/documents", {
              kind: "DOC",
              title: `Canvas · #${channel.name}`,
              project_id: channel.project_id || null,
            })
          ).data.id
        : selected;
      await api.put(`/channels/${channel.id}/canvas`, { document_id: id });
      q.reload();
      docs.reload();
      open(id);
    } catch (e) {
      setErr(extractErrorMessage(e, "Couldn’t link the canvas. Any created document remains in Docs."));
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="rap-chat-card" aria-label="Channel canvas">
      <h3>Channel canvas</h3>
      <p>
        Notes and decisions for #{channel.name}. Opens in the document editor. Document access is checked separately;
        the document owner can share it from Docs.
      </p>
      {q.error ? (
        <Failed retry={q.reload} />
      ) : q.loading && !q.data ? (
        <p>Loading canvas…</p>
      ) : q.data?.document ? (
        <Btn c="mt-3" onClick={() => open(q.data!.document!.id)}>
          Open canvas
        </Btn>
      ) : (
        <p className="mt-3">
          {q.data?.linked
            ? "The linked document is unavailable to you. Ask its owner for access."
            : "No canvas linked yet."}
        </p>
      )}
      {user?.id === channel.owner_id && !q.error && (
        <div className="mt-3 flex flex-wrap gap-2">
          <Btn disabled={busy || q.loading} onClick={() => link(true)}>
            Create canvas
          </Btn>
          <select
            aria-label="Existing canvas document"
            className={cx(inputCls, "max-w-xs")}
            value={selected}
            onChange={(e) => setSelected(e.target.value)}
          >
            <option value="">Choose your document</option>
            {(docs.data || [])
              .filter(
                (d) =>
                  d.owner_id === user.id && (d.project_id || null) === (channel.project_id || null) && !d.contract_id,
              )
              .map((d) => (
                <option key={d.id} value={d.id}>
                  {d.title}
                </option>
              ))}
          </select>
          <Btn v="soft" disabled={busy || !selected} onClick={() => link(false)}>
            Link document
          </Btn>
          {q.data?.linked && (
            <Btn
              v="gray"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                try {
                  await api.delete(`/channels/${channel.id}/canvas`);
                  q.reload();
                } catch (e) {
                  setErr(extractErrorMessage(e, "Couldn’t unlink canvas."));
                } finally {
                  setBusy(false);
                }
              }}
            >
              Unlink canvas
            </Btn>
          )}
        </div>
      )}
      {err && (
        <p role="alert" className="mt-2 text-sm text-red-600">
          {err}
        </p>
      )}
    </section>
  );
}

/** Audio huddle for a channel: joins the channel's meeting room. */
export function ChannelHuddle({ channelId }: { channelId: string }) {
  const { user } = useAuth();
  const [meeting, setMeeting] = useState<Meeting | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const start = async () => {
    if (busy) return;
    setBusy(true);
    setErr("");
    try {
      const r = await api.post<Meeting>(`/channels/${channelId}/huddle`);
      await api.get(`/meetings/${r.data.id}/join`);
      if (typeof RTCPeerConnection === "undefined" || !navigator.mediaDevices?.getUserMedia) {
        setErr("Audio huddles need a browser with microphone and WebRTC support.");
        return;
      }
      setMeeting(r.data);
    } catch (e) {
      setErr(extractErrorMessage(e, "Couldn’t join the channel huddle."));
    } finally {
      setBusy(false);
    }
  };
  const end = async () => {
    if (!meeting) return;
    try {
      await api.post(`/meetings/${meeting.id}/cancel`);
      setMeeting(null);
    } catch (e) {
      setErr(extractErrorMessage(e, "Couldn’t end the huddle."));
    }
  };
  return (
    <div className="rap-chat-huddle">
      <Btn sm v="soft" icon="phone" disabled={busy} onClick={start}>
        {busy ? "Joining…" : "Huddle"}
      </Btn>
      {meeting && (
        <CallRoom
          meeting={meeting}
          onLeave={() => setMeeting(null)}
          onEnd={meeting.organizer_id === user?.id ? end : undefined}
        />
      )}
      {err && (
        <p role="alert" className="rap-chat-pop rap-chat-error">
          {err}
        </p>
      )}
    </div>
  );
}
