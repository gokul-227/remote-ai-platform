import { Photo } from "@/components/Photo";
import { MeetingAdmission } from "./MeetingAdmission";
import { CalendarFeed } from "./CalendarFeed";
import { useCallback, useEffect, useRef, useState } from "react";
import { Ic, Btn, Card, Tag, Modal, Field, inputCls, Notice, cx } from "./rap_kit";
import api, { extractErrorMessage } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useApi, statusOf, displayName } from "./live";
import { LoadingState } from "./NetworkStates";
import { Empty, Failed, fmt, human, openExternal } from "./collab_shared";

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

const PHASE_TONE: Record<string, string> = { UPCOMING: "blue", JOINABLE: "green", ENDED: "gray", CANCELLED: "red" };

/** Rows for one tab. Recent calls are a history: calls that started, newest first, with live ones included. */
export function meetingRows(items: Meeting[], calls: boolean, past: boolean, joining: boolean) {
  const over = (m: Meeting) => m.phase === "ENDED" || m.phase === "CANCELLED";
  return items
    .filter((m) => (joining ? m.phase === "JOINABLE" : calls && past ? m.phase !== "UPCOMING" : over(m) === past))
    .sort((a, b) => (past ? -1 : 1) * (Date.parse(a.starts_at) - Date.parse(b.starts_at)));
}

/** Local time and date, as on a meeting app's home screen. */
function Clock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = window.setInterval(() => setNow(new Date()), 15_000);
    return () => window.clearInterval(t);
  }, []);
  return (
    <time className="rap-mtg-clock" dateTime={now.toISOString()}>
      <b>{now.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}</b>
      {now.toLocaleDateString([], { weekday: "long", day: "numeric", month: "long" })}
    </time>
  );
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

export function Meetings({ calls = false }: { calls?: boolean } = {}) {
  const { user } = useAuth();
  const [past, setPast] = useState(calls);
  const [library, setLibrary] = useState(false);
  const q = useApi<Meeting[]>(user ? "/meetings" : null, { include_past: past || library });
  const linkedId = window.location.hash.match(/^#meetings\/([a-f0-9-]{36})$/i)?.[1];
  const linked = useApi<Meeting>(user && linkedId ? `/meetings/${linkedId}` : null);
  // A chat's Call or Schedule button hands over the person: open the form with them added.
  const [withPerson] = useState<{ id: string; name: string; mode: "call" | "schedule" } | null>(() => {
    try {
      const raw = sessionStorage.getItem("rap-meet-with");
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  });
  const [mode, setMode] = useState<"now" | "schedule" | null>(
    withPerson ? (withPerson.mode === "call" ? "now" : "schedule") : null,
  );
  const [joining, setJoining] = useState(false);
  useEffect(() => {
    try {
      sessionStorage.removeItem("rap-meet-with");
    } catch {
      // Nothing to clear without storage.
    }
  }, []);

  const [reschedule, setReschedule] = useState<Meeting | null>(null);
  const [msg, setMsg] = useState("");
  const act = async (fn: () => Promise<unknown>, ok: string) => {
    try {
      await fn();
      setMsg(ok);
      q.reload();
    } catch (e) {
      setMsg(extractErrorMessage(e, "That didn’t work. Please try again."));
    }
  };
  const [inCall, setInCall] = useState<Meeting | null>(null);
  const join = (m: Meeting) => {
    if (
      m.provider === "EXTERNAL" ||
      typeof RTCPeerConnection === "undefined" ||
      !navigator.mediaDevices?.getUserMedia
    ) {
      // Browsers without WebRTC use the external room.
      api
        .get<{ url: string }>(`/meetings/${m.id}/join`)
        .then((r) => openExternal(r.data.url))
        .catch((e) => setMsg(extractErrorMessage(e, "You can’t join this meeting right now.")));
      return;
    }
    api
      .get(`/meetings/${m.id}/join`)
      .then(() => setInCall(m))
      .catch((e) => setMsg(extractErrorMessage(e, "Request admission before joining.")));
  };
  // Meetings: Upcoming is the agenda, Past keeps meetings that ended or were cancelled.
  const agenda = meetingRows(q.data ?? [], calls, past, joining);
  const rows = linked.data && !past && !joining ? [linked.data, ...agenda.filter((m) => m.id !== linkedId)] : agenda;
  return (
    <section className="rap-mtg-home" data-calls={calls}>
      {!!linked.error && <p role="alert">This meeting is unavailable. Check that you were invited.</p>}
      <aside className="rap-mtg-launch" aria-label={calls ? "Start a call" : "Start a meeting"}>
        <Photo name={calls ? "pair" : "boardroom"} sizes="1100px" />
        <div className="rap-mtg-now">
          <h1>{calls ? "Calls" : "Meetings"}</h1>
          <Clock />
          <p>
            {calls
              ? "Talk to your connections."
              : "See your people, wherever they are."}
          </p>
        </div>
        <div className="rap-mtg-tiles">
          <button className="rap-mtg-start" onClick={() => setMode("now")}>
            <span>
              <Ic n={calls ? "phone" : "video"} s={28} />
            </span>
            {calls ? "New call" : "New meeting"}
          </button>
          <button
            aria-pressed={joining}
            onClick={() => {
              setJoining(!joining);
              setPast(false);
              setLibrary(false);
            }}
          >
            <span>
              <Ic n="plus" s={28} />
            </span>
            Join
          </button>
          <button onClick={() => setMode("schedule")}>
            <span>
              <Ic n="calendar" s={28} />
            </span>
            Schedule
          </button>
          <button
            aria-pressed={library}
            onClick={() => {
              setJoining(false);
              setLibrary(true);
            }}
          >
            <span>
              <Ic n="play" s={28} />
            </span>
            Recordings
          </button>
        </div>
        <details className="rap-mtg-more">
          <summary>
            <Ic n="calendar" s={16} /> {calls ? "Tips" : "Calendar and tips"}
          </summary>
          <p className="rap-mtg-tip">
            <Ic n="share" s={16} /> Share your screen from inside any video call.
          </p>
          {!calls && <CalendarFeed />}
        </details>
      </aside>
      <div className="rap-mtg-list">
        {joining && (
          <div className="flex items-center justify-between">
            <h2>Ready to join</h2>
            <Btn v="gray" onClick={() => setJoining(false)}>
              Back
            </Btn>
          </div>
        )}
        {msg && <Notice text={msg} onDismiss={() => setMsg("")} />}
        {/* One tab strip: agenda (upcoming / past) and recordings, Zoom-portal style. */}
        <div role="tablist" aria-label={calls ? "Calls" : "Meetings"} className="rap-tabs">
          {(
            [
              ["upcoming", "Upcoming"],
              ["past", calls ? "Recent" : "Past"],
              ["recordings", "Recordings"],
            ] as const
          ).map(([k, label]) => {
            const on = k === "recordings" ? library : !library && past === (k === "past");
            return (
              <button
                key={k}
                role="tab"
                aria-selected={on && !joining}
                onClick={() => {
                  setJoining(false);
                  setLibrary(k === "recordings");
                  if (k !== "recordings") setPast(k === "past");
                }}
              >
                {label}
              </button>
            );
          })}
        </div>
        {library ? (
          <>
            {!!q.error && <Failed retry={q.reload} />}
            {q.loading && !q.data && <LoadingState text="Loading meetings…" />}
            <RecordingsLibrary meetings={q.data ?? []} />
          </>
        ) : (
          <>
            {!!q.error && !q.data ? (
              <Failed retry={q.reload} />
            ) : q.loading && !q.data ? (
              <LoadingState text={calls ? "Loading calls…" : "Loading meetings…"} />
            ) : rows.length === 0 ? (
              <div className="rap-mtg-empty">
                <Empty
                  icon={calls ? "video" : "calendar"}
                  title={
                    joining
                      ? "No meetings ready to join"
                      : calls
                        ? past
                          ? "No recent calls"
                          : "No upcoming calls"
                        : past
                          ? "No past meetings"
                          : "No upcoming meetings"
                  }
                  text={
                    joining
                      ? "Check Upcoming for start times."
                      : calls
                        ? "Calls you start or join appear here."
                        : "Meetings you schedule or are invited to appear here."
                  }
                  action={
                    past && !calls ? (
                      <Btn v="line" onClick={() => setPast(false)}>
                        View upcoming meetings
                      </Btn>
                    ) : undefined
                  }
                />
              </div>
            ) : (
              <div>
                {rows.map((m, i) => {
                  const mine = m.organizer_id === user?.id;
                  const me = m.participants.find((p) => p.user_id === user?.id);
                  const day = new Date(m.starts_at).toLocaleDateString(undefined, {
                    weekday: "long",
                    month: "short",
                    day: "numeric",
                  });
                  const prevDay =
                    i > 0
                      ? new Date(rows[i - 1].starts_at).toLocaleDateString(undefined, {
                          weekday: "long",
                          month: "short",
                          day: "numeric",
                        })
                      : "";
                  return (
                    <div key={m.id}>
                      {day !== prevDay && <h3 className="rap-mtg-day">{day}</h3>}
                      <article className={cx("rap-mtg-row", m.phase === "JOINABLE" && "rap-mtg-live")}>
                        <div className="rap-mtg-line">
                          <div className="rap-mtg-date" aria-hidden>
                            {calls ? (
                              <Ic n={m.audio_only ? "phone" : "video"} s={23} />
                            ) : (
                              <>
                                <span>{new Date(m.starts_at).toLocaleString(undefined, { month: "short" })}</span>
                                <b>{new Date(m.starts_at).getDate()}</b>
                              </>
                            )}
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <h3 className="font-bold">{m.title}</h3>
                              <Tag t={PHASE_TONE[m.phase]}>{human(m.phase)}</Tag>
                              {m.provider === "EXTERNAL" && <Tag>External link</Tag>}
                              {m.series_id && (
                                <Tag t="blue">
                                  <Ic n="history" s={12} /> {human(m.recurrence || "Recurring")} series ·{" "}
                                  {m.recurrence_timezone}
                                </Tag>
                              )}
                              {m.audio_only && <Tag>Audio huddle</Tag>}
                            </div>
                            <p className="text-sm text-slate-600">
                              {fmt(m.starts_at)} –{" "}
                              {new Date(m.ends_at).toLocaleTimeString(undefined, { timeStyle: "short" })}
                            </p>
                            <ul className="mt-1 flex flex-wrap gap-2 text-sm text-slate-500">
                              {m.participants.map((p) => (
                                <li key={p.user_id} className="rap-meeting-person">
                                  {displayName(p)} ({human(p.response)})
                                  {mine && ["UPCOMING", "JOINABLE"].includes(m.phase) && (
                                    <button
                                      className="rap-meeting-remove"
                                      aria-label={`Remove ${p.full_name || "member"} from ${m.title}`}
                                      onClick={() =>
                                        act(
                                          () => api.delete(`/meetings/${m.id}/participants/${p.user_id}`),
                                          "Participant removed.",
                                        )
                                      }
                                    >
                                      remove
                                    </button>
                                  )}
                                </li>
                              ))}
                            </ul>
                            {m.agenda && <p className="mt-2 whitespace-pre-line text-sm">{m.agenda}</p>}
                          </div>
                          <div className="rap-mtg-acts">
                            {mine && !m.channel_id && ["JOINABLE", "UPCOMING"].includes(m.phase) && <MeetingLink meeting={m} />}
                            {m.phase === "JOINABLE" && me?.response !== "DECLINED" && (
                              <Btn sm icon="video" onClick={() => join(m)}>
                                {mine ? "Start" : "Join"}
                              </Btn>
                            )}
                            {me && ["UPCOMING", "JOINABLE"].includes(m.phase) && (
                              <>
                                {me.response !== "ACCEPTED" && (
                                  <Btn
                                    sm
                                    v="soft"
                                    onClick={() =>
                                      act(
                                        () => api.post(`/meetings/${m.id}/respond`, { response: "ACCEPTED" }),
                                        "You accepted the meeting.",
                                      )
                                    }
                                  >
                                    Accept
                                  </Btn>
                                )}
                                {me.response !== "DECLINED" && (
                                  <Btn
                                    sm
                                    v="ghost"
                                    onClick={() =>
                                      act(
                                        () => api.post(`/meetings/${m.id}/respond`, { response: "DECLINED" }),
                                        "You declined the meeting.",
                                      )
                                    }
                                  >
                                    Decline
                                  </Btn>
                                )}
                              </>
                            )}
                            {mine && ["UPCOMING", "JOINABLE"].includes(m.phase) && (
                              <>
                                <Btn sm v="gray" onClick={() => setReschedule(m)}>
                                  Reschedule
                                </Btn>
                                {m.series_id && (
                                  <Btn
                                    sm
                                    v="ghost"
                                    onClick={() =>
                                      act(
                                        () =>
                                          api.post(`/meetings/${m.id}/cancel`, null, { params: { scope: "future" } }),
                                        "This and following occurrences cancelled.",
                                      )
                                    }
                                  >
                                    Cancel this and following
                                  </Btn>
                                )}
                                <Btn
                                  sm
                                  v="ghost"
                                  onClick={() => act(() => api.post(`/meetings/${m.id}/cancel`), "Meeting cancelled.")}
                                >
                                  Cancel
                                </Btn>
                              </>
                            )}
                          </div>
                        </div>
                        {["UPCOMING", "JOINABLE"].includes(m.phase) && (
                          <MeetingAdmission meeting={m} host={mine} onReload={q.reload} />
                        )}
                        {m.phase === "UPCOMING" && (
                          <p className="mt-2 text-xs text-slate-500">
                            The join button appears 15 minutes before the start.
                          </p>
                        )}
                      </article>
                    </div>
                  );
                })}
              </div>
            )}
          </>
        )}
      </div>
      {reschedule && (
        <RescheduleMeeting
          meeting={reschedule}
          onClose={() => setReschedule(null)}
          onDone={() => {
            setReschedule(null);
            q.reload();
          }}
        />
      )}
      {inCall && <CallRoom meeting={inCall} onLeave={() => setInCall(null)} />}
      <ScheduleMeeting
        key={mode}
        open={mode !== null}
        instant={mode === "now"}
        withPerson={withPerson}
        onClose={() => setMode(null)}
        onDone={(m) => {
          setMode(null);
          q.reload();
          if (mode === "now" && m) join(m);
          else setMsg("Meeting scheduled and invitations sent.");
        }}
      />
    </section>
  );
}

const MEETING_TEMPLATES = [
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

function ScheduleMeeting({
  open,
  instant = false,
  withPerson = null,
  onClose,
  onDone,
}: {
  open: boolean;
  instant?: boolean;
  withPerson?: { id: string; name: string } | null;
  onClose: () => void;
  onDone: (m?: Meeting) => void;
}) {
  const { user } = useAuth();
  const conns = useApi<any[]>(open && user ? "/connections" : null, { status: "ACCEPTED", limit: 200 });
  const [title, setTitle] = useState(withPerson ? `${instant ? "Call" : "Meeting"} with ${withPerson.name}` : "");
  const [agenda, setAgenda] = useState("");
  const [when, setWhen] = useState("");
  const [mins, setMins] = useState("30");
  const [link, setLink] = useState("");
  const [picked, setPicked] = useState<string[]>(withPerson ? [withPerson.id] : []);
  const [err, setErr] = useState("");
  // Zoom-style options (inventory gap 6): repeat, template, waiting room, passcode.
  const [repeat, setRepeat] = useState<"none" | "daily" | "weekly">("none");
  const [times, setTimes] = useState("4");
  const [busy, setBusy] = useState(false);
  const [waiting, setWaiting] = useState(false);
  const [passcode, setPasscode] = useState("");
  const applyTemplate = (key: string) => {
    const t = MEETING_TEMPLATES.find((x) => x.key === key);
    if (!t) return;
    setTitle(t.title);
    setMins(t.mins);
    setAgenda(t.agenda);
  };
  const people = (conns.data ?? []).map((c) => (c.sender_id === user?.id ? c.receiver : c.sender)).filter(Boolean);
  const submit = async () => {
    setErr("");
    if (!instant && (!title.trim() || !when)) {
      setErr("Add a title and a start time.");
      return;
    }
    if (passcode && passcode.length < 6) {
      setErr("Use a passcode of at least 6 characters, or leave it empty.");
      return;
    }
    if (busy) return;
    const first = instant ? new Date() : new Date(when);
    if (!Number.isFinite(first.getTime())) {
      setErr("Choose a valid start time.");
      return;
    }
    const count = Number(times);
    if (repeat !== "none" && (!Number.isInteger(count) || count < 2 || count > 12)) {
      setErr("Choose 2 to 12 occurrences.");
      return;
    }
    setBusy(true);
    try {
      const created = await api.post<Meeting>("/meetings", {
        title: title.trim() || "Call",
        agenda: agenda || null,
        starts_at: first.toISOString(),
        ends_at: new Date(first.getTime() + Number(mins) * 60000).toISOString(),
        participant_ids: picked,
        external_url: link.trim() || null,
        waiting_room: waiting,
        passcode: passcode || null,
        recurrence:
          !instant && repeat !== "none"
            ? {
                frequency: repeat.toUpperCase(),
                count,
                timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC",
              }
            : null,
      });
      setTitle("");
      setAgenda("");
      setWhen("");
      setLink("");
      setPicked([]);
      setRepeat("none");
      setPasscode("");
      setWaiting(false);
      onDone(created.data);
    } catch (e) {
      setErr(extractErrorMessage(e, "Couldn’t schedule the meeting."));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal open={open} onClose={onClose} title={instant ? "Start a call" : "Schedule a meeting"}>
      <div className="grid gap-3">
        {!instant && (
          <Field label="Template">
            <select className={inputCls} defaultValue="" onChange={(e) => applyTemplate(e.target.value)}>
              <option value="">No template</option>
              {MEETING_TEMPLATES.map((t) => (
                <option key={t.key} value={t.key}>
                  {t.label}
                </option>
              ))}
            </select>
          </Field>
        )}
        <Field label={instant ? "Topic (optional)" : "Title"}>
          <input className={inputCls} value={title} onChange={(e) => setTitle(e.target.value)} maxLength={255} />
        </Field>
        <div className={cx("grid grid-cols-2 gap-3", instant && "hidden")}>
          <Field label="Starts (your local time)">
            <input type="datetime-local" className={inputCls} value={when} onChange={(e) => setWhen(e.target.value)} />
          </Field>
          <Field label="Length">
            <select className={inputCls} value={mins} onChange={(e) => setMins(e.target.value)}>
              {["15", "30", "45", "60", "90", "120"].map((m) => (
                <option key={m} value={m}>
                  {m} minutes
                </option>
              ))}
            </select>
          </Field>
        </div>
        <Field label="Invite">
          {conns.error ? (
            <Failed retry={conns.reload} />
          ) : conns.loading && !conns.data ? (
            <p className="text-sm text-slate-500">Loading your connections…</p>
          ) : people.length === 0 ? (
            <p className="text-sm text-slate-500">You can start alone. Add connections here or share the meeting link.</p>
          ) : (
            <div className="max-h-40 overflow-y-auto rounded-lg border border-slate-200 p-2">
              {people.map((p: any) => (
                <label key={p.id} className="flex items-center gap-2 py-1 text-sm">
                  <input
                    type="checkbox"
                    checked={picked.includes(p.id)}
                    onChange={(e) => setPicked((x) => (e.target.checked ? [...x, p.id] : x.filter((i) => i !== p.id)))}
                  />
                  {displayName(p)}
                </label>
              ))}
            </div>
          )}
        </Field>
        <Field label="Agenda (optional)">
          <textarea className={`${inputCls} h-20 py-2`} value={agenda} onChange={(e) => setAgenda(e.target.value)} />
        </Field>
        {!instant && (
          <div className="grid grid-cols-2 gap-3">
            <Field label="Repeat">
              <select className={inputCls} value={repeat} onChange={(e) => setRepeat(e.target.value as typeof repeat)}>
                <option value="none">Does not repeat</option>
                <option value="daily">Daily</option>
                <option value="weekly">Weekly</option>
              </select>
            </Field>
            {repeat !== "none" && (
              <Field label="Occurrences">
                <input
                  type="number"
                  min={2}
                  max={12}
                  className={inputCls}
                  value={times}
                  onChange={(e) => setTimes(e.target.value)}
                />
              </Field>
            )}
          </div>
        )}
        <fieldset className="grid gap-2 rounded-lg border border-slate-200 p-3">
          <legend className="px-1 text-sm font-semibold">Security</legend>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={waiting} onChange={(e) => setWaiting(e.target.checked)} />
            Waiting room: you admit people before they join
          </label>
          <label className="grid gap-1 text-sm">
            Passcode (optional, 6+ characters)
            <input className={inputCls} value={passcode} maxLength={64} onChange={(e) => setPasscode(e.target.value)} />
          </label>
        </fieldset>
        <Field label="Your own meeting link (optional, https)">
          <input
            className={inputCls}
            placeholder="Leave empty to get a free Jitsi Meet room"
            value={link}
            onChange={(e) => setLink(e.target.value)}
          />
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
          <Btn disabled={busy} onClick={submit}>
            {busy ? "Scheduling…" : instant ? "Call now" : "Schedule"}
          </Btn>
        </div>
      </div>
    </Modal>
  );
}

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

function RescheduleMeeting({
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
export function RecordingsLibrary({ meetings }: { meetings: Meeting[] }) {
  const { user } = useAuth();
  const q = useApi<Recording[]>("/meetings/recordings");
  const files = useApi<{ id: string; name: string; mime: string | null; owner_id: string; kind: string }[]>("/files");
  const [meetingId, setMeetingId] = useState("");
  const [fileId, setFileId] = useState("");
  const [title, setTitle] = useState("");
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
  return (
    <section aria-label="Recordings library" className="grid gap-3">
      <p className="text-sm text-slate-500">
        Calls are not automatically recorded. Manage existing or uploaded audio/video files you are authorized to use.
        Playback requires both meeting access and file access. Share files from Files when needed.
      </p>
      <input
        aria-label="Search recordings"
        className={inputCls}
        placeholder="Search recordings"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
      />
      {q.error ? (
        <Failed retry={q.reload} />
      ) : q.loading && !q.data ? (
        <p>Loading recordings…</p>
      ) : (
        <>
          {!q.data?.length && <p>No authorized recordings available.</p>}
          {!!q.data?.length && !matches.length && <p>No matching recordings.</p>}
          {matches.map((r) => (
            <Card key={r.id}>
              <h3>{r.title}</h3>
              <p className="text-sm text-slate-500">{r.meeting_title} · Stored file available</p>
              <Btn
                sm
                disabled={busy}
                onClick={() =>
                  run(async () => {
                    const result = await api.get<{ url: string }>(
                      `/meetings/${r.meeting_id}/recordings/${r.id}/download`,
                    );
                    openExternal(result.data.url);
                  })
                }
              >
                Open recording
              </Btn>
              {r.organizer_id === user?.id && (
                <Btn
                  sm
                  v="ghost"
                  disabled={busy}
                  onClick={() =>
                    run(async () => {
                      await api.delete(`/meetings/${r.meeting_id}/recordings/${r.id}`);
                      q.reload();
                    })
                  }
                >
                  Remove from library
                </Btn>
              )}
            </Card>
          ))}
        </>
      )}
      <Card>
        <h3>Add an authorized recording</h3>
        <p className="mb-2 text-sm text-slate-500">
          Only the meeting organizer can attach files they own. Removing an entry keeps the original file.
        </p>
        <div className="grid gap-2">
          <select
            aria-label="Recording meeting"
            className={inputCls}
            value={meetingId}
            onChange={(e) => setMeetingId(e.target.value)}
          >
            <option value="">Choose your meeting</option>
            {meetings
              .filter((m) => m.organizer_id === user?.id)
              .map((m) => (
                <option key={m.id} value={m.id}>
                  {m.title} · {fmt(m.starts_at)}
                </option>
              ))}
          </select>
          <input
            aria-label="Recording title"
            className={inputCls}
            maxLength={255}
            placeholder="Recording title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
          {files.error ? (
            <Failed retry={files.reload} />
          ) : files.loading && !files.data ? (
            <p>Loading files…</p>
          ) : (
            !files.data?.some((f) => f.owner_id === user?.id && /^(audio|video)\//.test(f.mime || "")) && (
              <p>No matching files. Upload a recording below.</p>
            )
          )}
          <select
            aria-label="Recording file"
            className={inputCls}
            value={fileId}
            onChange={(e) => setFileId(e.target.value)}
          >
            <option value="">Choose an existing file</option>
            {(files.data || [])
              .filter((f) => f.owner_id === user?.id && /^(audio|video)\//.test(f.mime || ""))
              .map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                </option>
              ))}
          </select>
          <Btn disabled={busy || !meetingId || !fileId || !title.trim()} onClick={() => run(() => attach(fileId))}>
            Add to library
          </Btn>
          <label className="grid gap-1 text-sm">
            Upload an audio/video recording
            <input
              type="file"
              accept="audio/*,video/*"
              disabled={busy || !meetingId || !title.trim()}
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (!file) return;
                run(async () => {
                  const body = new FormData();
                  body.append("file", file);
                  const r = await api.post<{ id: string }>("/files/upload", body);
                  files.reload();
                  await attach(r.data.id);
                });
              }}
            />
          </label>
        </div>
      </Card>
      {err && (
        <p role="alert" className="text-sm text-red-600">
          {err} Uploaded files remain in Files if attaching fails.
        </p>
      )}
    </section>
  );
}
