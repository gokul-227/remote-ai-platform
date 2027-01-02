import { Fragment, useEffect, useRef, useState } from "react";
import { MakeTask } from "../MakeTask";
import api, { extractErrorMessage } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { Av } from "../rap_kit";
import { Ic } from "../icons";
import { Composer, MessageText } from "../Composer";
import { AttachmentPicker, MessageAttachments, type Attachment } from "../ChannelAttachments";
import { MessageCreditNote } from "../rap_billing_extras";
import { ErrorState, LoadingState } from "../NetworkStates";
import { displayName, goRoute, timeAgo } from "../live";

export type Person = {
  id: string;
  full_name?: string | null;
  display_name?: string;
  avatar_url?: string | null;
  headline?: string | null;
  engineer_profile_id?: string | null;
};
export type ConversationRow = {
  id: string;
  participant_one_id: string;
  participant_two_id: string;
  other_participant?: Person | null;
  last_message?: { content: string; sender_id: string; created_at: string } | null;
  unread_count: number;
  updated_at?: string;
};
type Msg = { id: string; sender_id: string; content: string; created_at: string; attachments?: Attachment[] };

// Unsent text survives switching chats and failed sends until the page is closed.
const drafts = new Map<string, string>();

/** Hand a person to Meetings or Calls: they open the new meeting or call with this person added. */
export function meetWith(person: { id: string; name: string }, mode: "call" | "schedule") {
  try {
    sessionStorage.setItem("rap-meet-with", JSON.stringify({ ...person, mode }));
  } catch {
    // Without storage the meetings page still opens; the person is then picked there.
  }
  goRoute(mode === "call" ? "calls" : "meetings");
}

/** One direct conversation: who it is with, the messages, and a message box that is always in view. */
export function Conversation({
  conversation,
  onBack,
  onChanged,
}: {
  conversation: ConversationRow;
  onBack?: () => void;
  onChanged?: () => void;
}) {
  const { user } = useAuth();
  const id = conversation.id;
  const other = conversation.other_participant;
  const name = displayName(other ?? "");
  const [msgs, setMsgs] = useState<Msg[] | null>(null);
  const [asTask, setAsTask] = useState<Msg | null>(null);
  const [failed, setFailed] = useState(false);
  const [draft, setDraftState] = useState(() => drafts.get(id) ?? "");
  const [files, setFiles] = useState<string[]>([]);
  const [sending, setSending] = useState(false);
  const [err, setErr] = useState("");
  const [reload, setReload] = useState(0);
  const scroller = useRef<HTMLDivElement>(null);
  const setDraft = (v: string) => {
    const text = v.slice(0, 10000);
    drafts.set(id, text);
    setDraftState(text);
  };
  useEffect(() => {
    let live = true;
    let request = 0;
    const load = () => {
      const current = ++request;
      api
        .get<Msg[]>(`/conversations/${id}/messages`)
        .then((r) => {
          if (!live || current !== request) return;
          setMsgs(r.data);
          setFailed(false);
        })
        .catch(() => live && current === request && setFailed(true));
    };
    load();
    const t = setInterval(() => !document.hidden && load(), 8000);
    return () => {
      live = false;
      clearInterval(t);
    };
  }, [id, reload]);
  const last = msgs?.at(-1)?.id;
  useEffect(() => {
    const el = scroller.current;
    if (el) el.scrollTop = el.scrollHeight;
    if (last) onChanged?.();
  }, [last]); // eslint-disable-line react-hooks/exhaustive-deps
  const send = async () => {
    const text = draft.trim();
    if (!text || sending) return;
    setSending(true);
    setErr("");
    try {
      const r = await api.post<Msg>(`/conversations/${id}/messages`, {
        content: text,
        attachment_ids: files,
        share_attachments: files.length > 0,
      });
      setMsgs((old) => (old && !old.some((m) => m.id === r.data.id) ? [...old, r.data] : old));
      if ((drafts.get(id) ?? "") === draft) setDraft("");
      setFiles([]);
      setReload((k) => k + 1);
      onChanged?.();
    } catch (e) {
      setErr(extractErrorMessage(e, "Message not sent. Your text is kept; try again."));
    } finally {
      setSending(false);
    }
  };
  const person = { id: other?.id ?? "", name };
  return (
    <section className="rap-ib-chat" aria-label={`Chat with ${name}`}>
      <header className="rap-ib-chat-head">
        {onBack && (
          <button className="rap-ib-icon" aria-label="Back to all chats" onClick={onBack}>
            <Ic n="back" s={20} />
          </button>
        )}
        <button
          className="rap-ib-who"
          disabled={!other?.engineer_profile_id}
          onClick={() => goRoute(`engineer/${encodeURIComponent(String(other?.engineer_profile_id))}`)}
          title={other?.engineer_profile_id ? `Open ${name}’s profile` : undefined}
        >
          <Av name={name} src={other?.avatar_url} s={40} />
          <span>
            <b>{name}</b>
            <small>{other?.headline || "Direct message"}</small>
          </span>
        </button>
        {other?.id && (
          <div className="rap-ib-chat-tools">
            <button className="rap-ib-icon" aria-label={`Call ${name}`} title="Call" onClick={() => meetWith(person, "call")}>
              <Ic n="video" s={19} />
            </button>
            <button
              className="rap-ib-icon"
              aria-label={`Schedule a meeting with ${name}`}
              title="Schedule a meeting"
              onClick={() => meetWith(person, "schedule")}
            >
              <Ic n="calendar" s={19} />
            </button>
          </div>
        )}
      </header>
      <div ref={scroller} className="rap-ib-log" role="log" aria-live="polite" aria-label={`Messages with ${name}`}>
        {!msgs && !failed && <LoadingState text="Loading messages…" />}
        {failed && !msgs && <ErrorState text="We couldn’t load these messages." retry={() => setReload((k) => k + 1)} />}
        {msgs && !msgs.length && (
          <div className="rap-ib-hello">
            <Av name={name} src={other?.avatar_url} s={80} />
            <b>{name}</b>
            {other?.headline && <small>{other.headline}</small>}
            <p>This is the start of your conversation. Say hello below.</p>
          </div>
        )}
        {msgs?.map((m, i) => {
          const mine = m.sender_id === user?.id;
          const day = new Date(m.created_at).toDateString();
          const prev = msgs[i - 1];
          const newDay = !prev || new Date(prev.created_at).toDateString() !== day;
          const grouped = !newDay && prev?.sender_id === m.sender_id;
          return (
            <Fragment key={m.id}>
              {newDay && (
                <p className="rap-ib-day" role="separator">
                  <span>
                    {new Date(m.created_at).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" })}
                  </span>
                </p>
              )}
              <div className="rap-ib-msg" data-mine={mine || undefined} data-grouped={grouped || undefined}>
                {!mine && <span className="rap-ib-face">{!grouped && <Av name={name} src={other?.avatar_url} s={30} />}</span>}
                <div className="rap-ib-bubble-wrap">
                  <div className="rap-ib-bubble" title={timeAgo(m.created_at)}>
                    <MessageText text={m.content || ""} />
                  </div>
                  <MessageAttachments conversationId={id} messageId={m.id} attachments={m.attachments} />
                  <time dateTime={m.created_at}>
                    {new Date(m.created_at).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}
                  </time>
                  {!!m.content?.trim() && (
                    <button type="button" className="rap-ib-task" onClick={() => setAsTask(m)} aria-label="Make a task from this message">
                      <Ic n="board" s={15} /> <span>Make a task</span>
                    </button>
                  )}
                </div>
              </div>
            </Fragment>
          );
        })}
      </div>
      {asTask && (
        <MakeTask
          text={asTask.content || ""}
          from={asTask.sender_id === user?.id ? undefined : name}
          onClose={() => setAsTask(null)}
        />
      )}
      <footer className="rap-ib-compose">
        {err && (
          <p role="alert" className="rap-ib-error">
            {err}
          </p>
        )}
        <MessageCreditNote
          participants={[String(conversation.participant_one_id), String(conversation.participant_two_id)]}
          conversationId={String(id)}
          refresh={msgs?.length ?? 0}
        />
        <Composer
          compact
          label={`Message ${name}`}
          placeholder={`Message ${name}`}
          value={draft}
          onChange={setDraft}
          onSend={send}
          sending={sending}
          sendLabel="Send message"
          attach={<AttachmentPicker selected={files} onChange={setFiles} disabled={sending} />}
        />
        {files.length > 0 && <p className="rap-ib-share-note">{name} will be able to open the attached files.</p>}
      </footer>
    </section>
  );
}
