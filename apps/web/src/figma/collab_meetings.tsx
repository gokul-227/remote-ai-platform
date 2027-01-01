import { MeetingAdmission } from "./MeetingAdmission";
import { useCallback, useEffect, useRef, useState } from "react";
import { Ic, Btn, Modal, Field, inputCls } from "./rap_kit";
import api, { extractErrorMessage } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useApi, statusOf, displayName } from "./live";
import { LoadingState } from "./NetworkStates";
import { Failed, fmt, human, openExternal } from "./collab_shared";

/* ---------------- Meetings ---------------- */

export interface Meeting {
  id: string;
  organizer_id: string;
  series_id?: string | null;
  recurrence?: string | null;
  recurrence_timezone?: string | null;
  channel_id?: string | null;
  audio_only?: boolean;
  waiting_room?: boolean;
  passcode_required?: boolean;
  title: string;
  agenda: string | null;
  starts_at: string;
  ends_at: string;
  provider: string;
  status: string;
  phase: "UPCOMING" | "JOINABLE" | "ENDED" | "CANCELLED";
  participants: { user_id: string; full_name: string | null; response: string; admission?: string }[];
}


/** Rows for one tab. Recent calls are a history: calls that started, newest first, with live ones included. */
export function meetingRows(items: Meeting[], calls: boolean, past: boolean, joining: boolean) {
  const over = (m: Meeting) => m.phase === "ENDED" || m.phase === "CANCELLED";
  return items
    .filter((m) => (joining ? m.phase === "JOINABLE" : calls && past ? m.phase !== "UPCOMING" : over(m) === past))
    .sort((a, b) => (past ? -1 : 1) * (Date.parse(a.starts_at) - Date.parse(b.starts_at)));
}

function MeetingLink({ meeting }: { meeting: Meeting }) {
  const [message, setMessage] = useState("");
  const copy = async (backup: boolean) => {
    try {
      let link = new URL("/#meetings/" + meeting.id, window.location.origin).href;
      if (backup) {
        const { data } = await api.get<{ url: string }>(`/meetings/${meeting.id}/join`);
        link = meeting.provider === "JITSI" ? data.url.split("#")[0] : data.url;
      }
      await navigator.clipboard.writeText(link);
      setMessage(backup ? "Room link copied. Use the backup room to meet there." : "Meeting link copied for invitees.");
    } catch (e) {
      setMessage(extractErrorMessage(e, "Couldn’t copy the meeting link."));
    }
  };
  return <div className="flex flex-wrap gap-2">
    <Btn sm v="gray" onClick={() => void copy(false)}>Copy meeting link</Btn>
    {meeting.phase === "JOINABLE" && !meeting.passcode_required && !meeting.waiting_room &&
      <Btn sm v="gray" onClick={() => void copy(true)}>Copy room link</Btn>}
    {message && <span role="status">{message}</span>}
  </div>;
}

export const MEETING_TEMPLATES = [
  {
    key: "one",
    label: "1:1 check-in",
    title: "1:1 check-in",
    mins: "30",
    agenda: "- Wins since last time\n- Blockers\n- Next steps",
  },
  {
    key: "standup",
    label: "Daily stand-up",
    title: "Stand-up",
    mins: "15",
    agenda: "- Yesterday\n- Today\n- Blockers",
  },
  {
    key: "interview",
    label: "Interview",
    title: "Interview",
    mins: "45",
    agenda: "- Introductions\n- Experience\n- Questions from the candidate",
  },
  {
    key: "review",
    label: "Client review",
    title: "Client review",
    mins: "60",
    agenda: "- Demo\n- Feedback\n- Agree next milestone",
  },
];

/* ---------------- In-app calls (WebRTC, browser to browser) ---------------- */

interface Signal {
  id: number;
  kind: "JOIN" | "LEAVE" | "OFFER" | "ANSWER" | "ICE";
  from_user_id: string;
  from_name: string | null;
  payload: any;
}

function VideoTile({ stream, name, muted, avatarName }: { avatarName?: string; stream: MediaStream | null; name: string; muted?: boolean }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    if (ref.current && ref.current.srcObject !== stream) ref.current.srcObject = stream;
  }, [stream]);
  return (
    <div className="rap-call-tile">
      <video ref={ref} autoPlay playsInline muted={muted} className="h-full w-full object-contain" />
      {!stream?.getVideoTracks().length && <b>{(avatarName || name).trim().split(/\s+/).slice(0, 2).map((part) => part[0]).join("").toUpperCase()}</b>}
      <span>{name}</span>
    </div>
  );
}

/**
 * The call window: a dark stage with gallery or speaker view, side panels for people and chat, and one
 * control bar. `onEnd` is given only to a host who can end the call for everyone.
 */
export function CallRoom({ meeting, onLeave, onEnd }: { meeting: Meeting; onLeave: () => void; onEnd?: () => void }) {
  const { user } = useAuth();
  const me = user?.id ?? "";
  const [local, setLocal] = useState<MediaStream | null>(null);
  const [remotes, setRemotes] = useState<Record<string, { stream: MediaStream; name: string }>>({});
  const [micOn, setMicOn] = useState(true);
  const [camOn, setCamOn] = useState(!meeting.audio_only);
  const [screen, setScreen] = useState<MediaStream | null>(null);
  const screenRef = useRef<MediaStream | null>(null);
  const sharing = !!screen;
  const [panel, setPanel] = useState<"people" | "chat" | null>(null);
  const [speaker, setSpeaker] = useState<string | null>(null);
  const [reacting, setReacting] = useState(false);
  const channels = useRef<Record<string, RTCDataChannel>>({});
  const [connected, setConnected] = useState<string[]>([]);
  const [chat, setChat] = useState<{ name: string; text: string }[]>([]);
  const [draft, setDraft] = useState("");
  const [chatError, setChatError] = useState("");
  const [ended, setEnded] = useState(false);
  const roster = useApi<Meeting>(panel === "people" && !ended ? `/meetings/${meeting.id}` : null);
  const append = useCallback(
    (name: string, text: string) => setChat((lines) => [...lines.slice(-199), { name, text }]),
    [],
  );
  const broadcast = (text: string) => {
    const targets = Object.values(channels.current).filter((c) => c.readyState === "open");
    let sent = 0;
    for (const c of targets) {
      try {
        c.send(text);
        sent++;
      } catch {
        /* The peer may have just left. */
      }
    }
    setChatError(
      !sent
        ? "No one is connected to chat yet."
        : sent < targets.length
          ? "Some people disconnected before sending finished."
          : "",
    );
    if (sent) {
      append("You", text);
      if (text === draft.trim()) setDraft("");
    }
  };
  const [problem, setProblem] = useState("");
  const [failed, setFailed] = useState(false);
  const peers = useRef<Record<string, RTCPeerConnection>>({});
  const names = useRef<Record<string, string>>({});
  const ice = useRef<RTCIceServer[]>([{ urls: ["stun:stun.l.google.com:19302"] }]);
  const localRef = useRef<MediaStream | null>(null);
  const base = `/meetings/${meeting.id}/signals`;

  const send = useCallback(
    (kind: Signal["kind"], to: string | null, payload?: unknown) =>
      api.post(base, { kind, to_user_id: to, payload: payload ?? null }).catch(() => undefined),
    [base],
  );

  const peer = useCallback(
    (other: string) => {
      if (peers.current[other]) return peers.current[other];
      const pc = new RTCPeerConnection({ iceServers: ice.current });
      // Each admitted peer negotiates the same stream before its offer or answer.
      // Messages are transient and never sent to the signaling API.
      const channel = pc.createDataChannel("meeting-chat", { negotiated: true, id: 0 });
      channels.current[other] = channel;
      channel.onopen = () => setConnected((ids) => [...new Set([...ids, other])]);
      channel.onclose = () => {
        if (channels.current[other] !== channel) return;
        delete channels.current[other];
        setConnected((ids) => ids.filter((id) => id !== other));
      };
      channel.onmessage = ({ data }) => {
        if (channel.readyState === "open" && typeof data === "string" && data.trim() && data.length <= 1000)
          append(names.current[other] || "Participant", data);
      };
      localRef.current
        ?.getTracks()
        .forEach((t) =>
          pc.addTrack(
            t.kind === "video" && screenRef.current ? screenRef.current.getVideoTracks()[0] : t,
            localRef.current!,
          ),
        );
      pc.onicecandidate = (e) => e.candidate && send("ICE", other, e.candidate.toJSON());
      pc.ontrack = (e) =>
        setRemotes((r) => ({ ...r, [other]: { stream: e.streams[0], name: names.current[other] || "Participant" } }));
      pc.onconnectionstatechange = () => {
        if (pc.connectionState === "failed") setFailed(true);
        if (["closed", "disconnected"].includes(pc.connectionState))
          setRemotes((r) => {
            const next = { ...r };
            delete next[other];
            return next;
          });
      };
      peers.current[other] = pc;
      return pc;
    },
    [send, append],
  );

  useEffect(() => {
    let live = true;
    let cursor = 0;
    let timer: number | undefined;
    // A network route can arrive before the offer or answer it belongs to. Keep it until then; dropping it
    // sometimes left two people in the same call without sound or picture.
    const early: Record<string, RTCIceCandidateInit[]> = {};
    const describe = async (pc: RTCPeerConnection, from: string, description: RTCSessionDescriptionInit) => {
      await pc.setRemoteDescription(description);
      for (const candidate of early[from]?.splice(0) ?? []) await pc.addIceCandidate(candidate).catch(() => undefined);
    };
    const handle = async (s: Signal) => {
      names.current[s.from_user_id] = s.from_name || "Participant";
      if (s.kind === "JOIN") {
        // Whoever is already in the call calls the newcomer.
        const pc = peer(s.from_user_id);
        await pc.setLocalDescription(await pc.createOffer());
        await send("OFFER", s.from_user_id, pc.localDescription);
      } else if (s.kind === "OFFER") {
        const pc = peer(s.from_user_id);
        const collision = pc.signalingState !== "stable";
        const polite = me > s.from_user_id;
        if (collision && !polite) return;
        if (collision) await pc.setLocalDescription({ type: "rollback" });
        await describe(pc, s.from_user_id, s.payload);
        await pc.setLocalDescription(await pc.createAnswer());
        await send("ANSWER", s.from_user_id, pc.localDescription);
      } else if (s.kind === "ANSWER") {
        const pc = peers.current[s.from_user_id];
        if (pc && pc.signalingState === "have-local-offer") await describe(pc, s.from_user_id, s.payload);
      } else if (s.kind === "ICE") {
        const pc = peers.current[s.from_user_id];
        if (pc?.remoteDescription) await pc.addIceCandidate(s.payload).catch(() => undefined);
        else (early[s.from_user_id] ??= []).push(s.payload);
      } else if (s.kind === "LEAVE") {
        delete early[s.from_user_id];
        peers.current[s.from_user_id]?.close();
        delete peers.current[s.from_user_id];
        setRemotes((r) => {
          const next = { ...r };
          delete next[s.from_user_id];
          return next;
        });
      }
    };
    const poll = async () => {
      try {
        const r = await api.get<{ signals: Signal[]; cursor: number; ice_servers: RTCIceServer[] }>(base, {
          params: { after: cursor },
        });
        if (!live) return;
        ice.current = r.data.ice_servers;
        cursor = r.data.cursor;
        for (const s of r.data.signals) if (live) await handle(s).catch(() => undefined);
      } catch (e) {
        if ([403, 404, 409].includes(statusOf(e) ?? 0)) {
          live = false;
          setEnded(true);
          screenRef.current?.getTracks().forEach((t) => t.stop());
          screenRef.current = null;
          setScreen(null);
          setConnected([]);
          localRef.current?.getTracks().forEach((track) => track.stop());
          Object.values(peers.current).forEach((peer) => peer.close());
          setRemotes({});
          setProblem("Meeting access ended. Leave and request admission again if needed.");
        }
      }
      if (live) timer = window.setTimeout(poll, document.visibilityState === "visible" ? 1000 : 3000);
    };
    (async () => {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: !meeting.audio_only });
        if (!live) return stream.getTracks().forEach((t) => t.stop());
        localRef.current = stream;
        setLocal(stream);
      } catch {
        try {
          const audio = await navigator.mediaDevices.getUserMedia({ audio: true });
          if (!live) return audio.getTracks().forEach((t) => t.stop());
          localRef.current = audio;
          setLocal(audio);
          setCamOn(false);
          setProblem("Camera unavailable: you joined with audio only.");
        } catch {
          setProblem(
            "Allow microphone (and camera) access in your browser, then rejoin. You can still listen and watch.",
          );
        }
      }
      // Skip anything sent before we arrived, then announce ourselves.
      try {
        const r = await api.get<{ cursor: number }>(base, { params: { after: 0 } });
        cursor = r.data.cursor;
      } catch {
        /* handled by poll */
      }
      if (!live) return;
      await send("JOIN", null);
      poll();
    })();
    const leave = () => send("LEAVE", null);
    window.addEventListener("beforeunload", leave);
    return () => {
      live = false;
      window.clearTimeout(timer);
      window.removeEventListener("beforeunload", leave);
      leave();
      Object.values(peers.current).forEach((pc) => pc.close());
      peers.current = {};
      channels.current = {};
      screenRef.current?.getTracks().forEach((t) => t.stop());
      screenRef.current = null;
      localRef.current?.getTracks().forEach((t) => t.stop());
      localRef.current = null;
    };
  }, [base, me, peer, send, meeting.audio_only]);

  const toggleMic = () => {
    localRef.current?.getAudioTracks().forEach((t) => (t.enabled = !micOn));
    setMicOn(!micOn);
  };
  const toggleCam = () => {
    localRef.current?.getVideoTracks().forEach((t) => (t.enabled = !camOn));
    setCamOn(!camOn);
  };
  const replaceVideo = (track: MediaStreamTrack | null) =>
    Promise.all(
      Object.values(peers.current).map((pc) =>
        pc
          .getSenders()
          .find((s) => s.track?.kind === "video")
          ?.replaceTrack(track),
      ),
    );
  const stopSharing = () => {
    screenRef.current?.getTracks().forEach((t) => t.stop());
    screenRef.current = null;
    setScreen(null);
    void replaceVideo(localRef.current?.getVideoTracks()[0] ?? null).catch(() =>
      setProblem("Could not restore the camera. Rejoin to share video."),
    );
  };
  const toggleShare = async () => {
    if (sharing) return stopSharing();
    try {
      const screen = await navigator.mediaDevices.getDisplayMedia({ video: true });
      const track = screen.getVideoTracks()[0];
      if (!localRef.current || screenRef.current || !localRef.current.active) return track.stop();
      screenRef.current = screen;
      track.onended = stopSharing;
      await replaceVideo(track);
      if (screenRef.current === screen) setScreen(screen);
    } catch {
      stopSharing();
      setProblem("Screen sharing was cancelled or could not start.");
    }
  };
  const fallback = async () => {
    try {
      const r = await api.get<{ url: string }>(`/meetings/${meeting.id}/join`);
      openExternal(r.data.url);
    } catch (e) {
      setProblem(extractErrorMessage(e, "The backup room isn’t available."));
    }
  };
  const tiles = Object.entries(remotes);
  const people = [...new Set([...connected, ...Object.keys(remotes)])];
  const featured = speaker && remotes[speaker] ? speaker : tiles[0]?.[0];
  const latest = chat.at(-1);
  const canChat = connected.length > 0 && !ended;
  const hasCamera = !!local?.getVideoTracks().length;

  return (
    <Modal open onClose={onLeave} title={`Call: ${meeting.title}`} w="rap-call-dialog">
      <div className="rap-call-room" data-panel={!!panel}>
        <div className="rap-call-heading">
          <button aria-pressed={!speaker} onClick={() => setSpeaker(null)}>
            <Ic n="grid" />
            Gallery
          </button>
          <button aria-pressed={!!speaker} onClick={() => setSpeaker(featured || "auto")}>
            <Ic n="user" />
            Speaker
          </button>
          {meeting.organizer_id === me && !meeting.channel_id && <MeetingLink meeting={meeting} />}
          <button onClick={fallback}>
            <Ic n="external" />
            Backup room
          </button>
        </div>
        {problem && (
          <p role="status" className="rap-call-note">
            {problem}
          </p>
        )}
        {failed && (
          <p role="status" className="rap-call-note">
            Your networks can’t connect directly (common on strict office Wi-Fi).{" "}
            <button className="font-semibold underline" onClick={fallback}>
              Join the backup room instead
            </button>
            .
          </p>
        )}
        <div className="rap-call-layout">
          <div
            className="rap-call-grid"
            data-count={Math.min(tiles.length + 1, 10)}
            data-view={speaker && featured ? "speaker" : "gallery"}
          >
            <div>
              <VideoTile
                stream={screen || local}
                avatarName={user?.full_name || undefined}
                name={`You${micOn ? "" : " (muted)"}${sharing ? " · sharing screen" : ""}`}
                muted
              />
            </div>
            {tiles.map(([id, t]) => (
              <div key={id} data-featured={!!speaker && id === featured}>
                <VideoTile stream={t.stream} name={t.name} />
                {speaker && id !== featured && <button onClick={() => setSpeaker(id)}>Show {t.name}</button>}
              </div>
            ))}
          </div>
          {panel && (
            <aside className="rap-call-panel">
              <button className="rap-call-close" onClick={() => setPanel(null)}>
                <Ic n="x" s={16} /> Back to call
              </button>
              {panel === "people" ? (
                <>
                  <h3>In this call</h3>
                  <ul>
                    <li>You</li>
                    {people.map((id) => (
                      <li key={id}>{remotes[id]?.name || "Participant"}</li>
                    ))}
                  </ul>
                  {!people.length && <p>No one else has connected yet.</p>}
                  {roster.error ? (
                    <Failed retry={roster.reload} />
                  ) : roster.loading && !roster.data ? (
                    <LoadingState text="Loading participants…" />
                  ) : (
                    roster.data && (
                      <>
                        <h3>Invited</h3>
                        {!roster.data.participants.length && <p>No invitations.</p>}
                        {roster.data.participants.map((p) => (
                          <p key={p.user_id}>
                            {displayName(p)} · {human(p.response)}
                          </p>
                        ))}
                        {me === meeting.organizer_id && (
                          <MeetingAdmission meeting={roster.data} host onReload={roster.reload} />
                        )}
                      </>
                    )
                  )}
                </>
              ) : (
                <>
                  <h3>Call chat</h3>
                  <p>Only people connected to chat now can receive new messages. Chat clears when you leave.</p>
                  <div role="log">
                    {!chat.length && <p>No messages yet.</p>}
                    {chat.map(({ name, text }, i) => (
                      <p key={i}>
                        <strong>{name}</strong> {text}
                      </p>
                    ))}
                  </div>
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (draft.trim()) broadcast(draft.trim());
                    }}
                  >
                    <input
                      aria-label="Message"
                      className={inputCls}
                      placeholder="Message"
                      maxLength={1000}
                      value={draft}
                      onChange={(e) => setDraft(e.target.value)}
                    />
                    <Btn disabled={!canChat || !draft.trim()} onClick={() => broadcast(draft.trim())}>
                      Send
                    </Btn>
                  </form>
                  {!canChat && <p>Waiting for someone to connect to chat…</p>}
                </>
              )}
            </aside>
          )}
        </div>
        {!ended && !people.length && <p className="rap-call-wait">Waiting for others to join…</p>}
        {latest && panel !== "chat" && (
          <p role="status" className="rap-call-preview">
            {latest.name} · {latest.text}
          </p>
        )}
        {chatError && (
          <p role="alert" className="rap-call-note">
            {chatError}
          </p>
        )}
        {reacting && (
          <div className="rap-call-reactions">
            {["👍", "👏", "❤️", "😂", "🎉", "✋"].map((icon) => (
              <button
                key={icon}
                disabled={!canChat}
                onClick={() => {
                  broadcast(icon);
                  setReacting(false);
                }}
              >
                {icon}
              </button>
            ))}
          </div>
        )}
        <div className="rap-call-controls">
          <button data-off={!micOn} disabled={ended || !local} onClick={toggleMic}>
            <svg
              aria-hidden
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
            >
              <rect x="9" y="2" width="6" height="12" rx="3" />
              <path d="M5 10a7 7 0 0 0 14 0M12 17v5" />
              {!micOn && <path d="M3 3l18 18" />}
            </svg>
            {micOn ? "Mute" : "Unmute"}
          </button>
          {!meeting.audio_only && (
            <>
              <button data-off={!camOn} disabled={ended || !hasCamera || sharing} onClick={toggleCam}>
                <Ic n="video" />
                {camOn ? "Stop video" : "Start video"}
              </button>
              <button
                aria-pressed={sharing}
                disabled={ended || !hasCamera || !navigator.mediaDevices?.getDisplayMedia}
                onClick={toggleShare}
              >
                <Ic n="share" />
                {sharing ? "Stop sharing" : "Share screen"}
              </button>
            </>
          )}
          <button aria-pressed={panel === "people"} onClick={() => setPanel(panel === "people" ? null : "people")}>
            <Ic n="users" />
            Participants
          </button>
          <button aria-pressed={panel === "chat"} onClick={() => setPanel(panel === "chat" ? null : "chat")}>
            <Ic n="chat" />
            Chat
          </button>
          <button aria-expanded={reacting} disabled={!canChat} onClick={() => setReacting(!reacting)}>
            <Ic n="smile" />
            Reactions
          </button>
          <button className="rap-call-leave" onClick={onLeave}>
            <Ic n="phone" />
            Leave call
          </button>
          {onEnd && (
            <button className="rap-call-leave" onClick={onEnd}>
              <Ic n="x" />
              End for everyone
            </button>
          )}
        </div>
        <small>Audio and video go directly between browsers. Remote AI does not record this call.</small>
      </div>
    </Modal>
  );
}

export function RescheduleMeeting({
  meeting,
  onClose,
  onDone,
}: {
  meeting: Meeting;
  onClose: () => void;
  onDone: () => void;
}) {
  const [when, setWhen] = useState("");
  const [scope, setScope] = useState("occurrence");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <Modal open onClose={onClose} title="Reschedule meeting">
      <Field label="New start (your local time)">
        <input type="datetime-local" className={inputCls} value={when} onChange={(e) => setWhen(e.target.value)} />
      </Field>
      {meeting.series_id && (
        <Field label="Change">
          <select className={inputCls} value={scope} onChange={(e) => setScope(e.target.value)}>
            <option value="occurrence">Only this occurrence</option>
            <option value="future">This and following occurrences</option>
          </select>
        </Field>
      )}
      {err && <p role="alert">{err}</p>}
      <Btn
        disabled={busy || !when}
        onClick={async () => {
          setBusy(true);
          try {
            const start = new Date(when);
            await api.patch(`/meetings/${meeting.id}`, {
              starts_at: start.toISOString(),
              ends_at: new Date(
                start.getTime() + new Date(meeting.ends_at).getTime() - new Date(meeting.starts_at).getTime(),
              ).toISOString(),
              scope,
            });
            onDone();
          } catch (e) {
            setErr(extractErrorMessage(e, "Couldn’t reschedule meeting."));
          } finally {
            setBusy(false);
          }
        }}
      >
        Save new time
      </Btn>
    </Modal>
  );
}

type Recording = {
  id: string;
  meeting_id: string;
  meeting_title: string;
  file_id: string;
  title: string;
  organizer_id: string;
  availability: string;
};
/**
 * Recordings: every recording you may open. `only` shows just the form to add a recording to
 * that one meeting (from its card), with the meeting's title filled in.
 */
export function RecordingsLibrary({ meetings, only, onAdded }: { meetings: Meeting[]; only?: string; onAdded?: () => void }) {
  const { user } = useAuth();
  const q = useApi<Recording[]>(only ? null : "/meetings/recordings");
  const files = useApi<{ id: string; name: string; mime: string | null; owner_id: string; kind: string }[]>("/files");
  const [meetingId, setMeetingId] = useState(only ?? "");
  const [fileId, setFileId] = useState("");
  const [title, setTitle] = useState(only ? (meetings.find((m) => m.id === only)?.title ?? "") : "");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [search, setSearch] = useState("");
  const matches = (q.data ?? []).filter((r) =>
    `${r.title} ${r.meeting_title}`.toLowerCase().includes(search.toLowerCase()),
  );
  const attach = async (id: string) => {
    await api.post(`/meetings/${meetingId}/recordings`, { file_id: id, title: title.trim() });
    q.reload();
    setTitle("");
    setFileId("");
  };
  const run = async (fn: () => Promise<unknown>) => {
    if (busy) return;
    setBusy(true);
    setErr("");
    try {
      await fn();
    } catch (e) {
      setErr(extractErrorMessage(e, "Couldn’t update recordings."));
    } finally {
      setBusy(false);
    }
  };
  const own = (files.data || []).filter((f) => f.owner_id === user?.id && /^(audio|video)\//.test(f.mime || ""));
  const upload = (file: File | undefined) => {
    if (!file) return;
    run(async () => {
      const body = new FormData();
      body.append("file", file);
      const r = await api.post<{ id: string }>("/files/upload", body);
      files.reload();
      await attach(r.data.id);
      onAdded?.();
    });
  };
  const form = (
    <div className="rap-rec-form">
      {!only && (
        <select aria-label="Recording meeting" className={inputCls} value={meetingId} onChange={(e) => setMeetingId(e.target.value)}>
          <option value="">Choose one of your meetings</option>
          {meetings
            .filter((m) => m.organizer_id === user?.id)
            .map((m) => (
              <option key={m.id} value={m.id}>
                {m.title} · {fmt(m.starts_at)}
              </option>
            ))}
        </select>
      )}
      <input
        aria-label="Recording title"
        className={inputCls}
        maxLength={255}
        placeholder="Recording title"
        value={title}
        onChange={(e) => setTitle(e.target.value)}
      />
      <label className="rap-rec-upload" data-disabled={busy || !meetingId || !title.trim() || undefined}>
        <Ic n="upload" s={18} /> Upload an audio or video file
        <input
          type="file"
          accept="audio/*,video/*"
          className="sr-only"
          disabled={busy || !meetingId || !title.trim()}
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            upload(file);
          }}
        />
      </label>
      {files.error ? (
        <Failed retry={files.reload} />
      ) : (
        own.length > 0 && (
          <div className="rap-rec-pick">
            <select aria-label="Recording file" className={inputCls} value={fileId} onChange={(e) => setFileId(e.target.value)}>
              <option value="">…or choose a file you already have</option>
              {own.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                </option>
              ))}
            </select>
            <Btn
              disabled={busy || !meetingId || !fileId || !title.trim()}
              onClick={() =>
                run(async () => {
                  await attach(fileId);
                  onAdded?.();
                })
              }
            >
              Add to library
            </Btn>
          </div>
        )
      )}
      <p className="rap-rec-note">Only the organizer adds recordings. Removing one keeps the file in Files.</p>
    </div>
  );
  return (
    <section aria-label="Recordings library" className="rap-rec">
      {only ? (
        form
      ) : (
        <>
          {!!q.data?.length && (
            <input
              aria-label="Search recordings"
              className={inputCls}
              placeholder="Search recordings"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          )}
          {q.error ? (
            <Failed retry={q.reload} />
          ) : q.loading && !q.data ? (
            <p>Loading recordings…</p>
          ) : !q.data?.length ? (
            <div className="rap-rec-empty">
              <span aria-hidden="true">
                <Ic n="play" s={26} />
              </span>
              <b>No recordings yet</b>
              <p>Calls are not recorded automatically. Add a recording file to a past meeting from its card.</p>
            </div>
          ) : (
            <ul className="rap-rec-list">
              {!matches.length && <li>No recording matches that search.</li>}
              {matches.map((r) => (
                <li key={r.id}>
                  <button
                    className="rap-rec-play"
                    disabled={busy}
                    aria-label={`Open recording ${r.title}`}
                    onClick={() =>
                      run(async () => {
                        const result = await api.get<{ url: string }>(`/meetings/${r.meeting_id}/recordings/${r.id}/download`);
                        openExternal(result.data.url);
                      })
                    }
                  >
                    <Ic n="play" s={18} />
                  </button>
                  <span>
                    <b>{r.title}</b>
                    <small>{r.meeting_title}</small>
                  </span>
                  {r.organizer_id === user?.id && (
                    <button
                      className="rap-ib-link"
                      disabled={busy}
                      onClick={() =>
                        run(async () => {
                          await api.delete(`/meetings/${r.meeting_id}/recordings/${r.id}`);
                          q.reload();
                        })
                      }
                    >
                      Remove
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
          <details className="rap-rec-add">
            <summary>Add a recording to one of your meetings</summary>
            {form}
          </details>
        </>
      )}
      {err && (
        <p role="alert" className="text-sm text-red-600">
          {err} Uploaded files stay in Files if adding fails.
        </p>
      )}
    </section>
  );
}
