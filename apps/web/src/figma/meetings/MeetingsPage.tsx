import { useEffect, useState } from "react";
import api, { extractErrorMessage } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { Art } from "@/components/Art";
import { countdown } from "../community/calendar";
import { Av, Modal, Notice, cx, inputCls } from "../rap_kit";
import { Ic } from "../icons";
import { displayName, useApi } from "../live";
import { LoadingState } from "../NetworkStates";
import { Failed, openExternal } from "../collab_shared";
import { CalendarFeed } from "../CalendarFeed";
import { MeetingAdmission } from "../MeetingAdmission";
import { Door, mustAsk } from "./Door";
import {
  CallRoom,
  MEETING_TEMPLATES,
  RecordingsLibrary,
  RescheduleMeeting,
  meetingRows,
  type Meeting,
} from "../collab_meetings";
import { PeoplePicker, type PickedPerson } from "../inbox/PeoplePicker";
import { sure } from "../sure";

type Tab = "upcoming" | "past" | "recordings";
type Handoff = { id: string; name: string; mode: "call" | "schedule" };

const time = (iso: string) => new Date(iso).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
const dayLabel = (iso: string) => {
  const d = new Date(iso);
  const today = new Date();
  const tomorrow = new Date(today.getTime() + 86400000);
  if (d.toDateString() === today.toDateString()) return "Today";
  if (d.toDateString() === tomorrow.toDateString()) return "Tomorrow";
  return d.toLocaleDateString(undefined, { weekday: "long", month: "short", day: "numeric" });
};
const minutes = (m: Meeting) => Math.round((Date.parse(m.ends_at) - Date.parse(m.starts_at)) / 60000);

/** Read (once) the person a chat handed over with its Call or Schedule button. */
function readHandoff(): Handoff | null {
  try {
    const raw = sessionStorage.getItem("rap-meet-with");
    return raw ? (JSON.parse(raw) as Handoff) : null;
  } catch {
    return null;
  }
}

/**
 * Meetings and Calls: what is happening now first, then the agenda by day. Every meeting is one
 * card with its time, people and one next step; everything else sits behind "More".
 */
export function Meetings({ calls = false }: { calls?: boolean } = {}) {
  const { user } = useAuth();
  const [tab, setTab] = useState<Tab>(calls ? "past" : "upcoming");
  const q = useApi<Meeting[]>(user ? "/meetings" : null, { include_past: tab !== "upcoming" || calls });
  const linkedId = window.location.hash.match(/^#(?:meetings|calls)\/([a-f0-9-]{36})$/i)?.[1];
  const linked = useApi<Meeting>(user && linkedId ? `/meetings/${linkedId}` : null);
  const [handoff] = useState(readHandoff);
  const [form, setForm] = useState<null | "schedule" | "call">(() =>
    handoff
      ? handoff.mode === "call"
        ? "call"
        : "schedule"
      : /^#meetings\/new$/.test(window.location.hash)
        ? "schedule"
        : null,
  );
  useEffect(() => {
    try {
      sessionStorage.removeItem("rap-meet-with");
    } catch {
      // Nothing to clear without storage.
    }
  }, []);
  const [msg, setMsg] = useState("");
  const [inCall, setInCall] = useState<Meeting | null>(null);
  const [reschedule, setReschedule] = useState<Meeting | null>(null);
  const [recordFor, setRecordFor] = useState<Meeting | null>(null);
  const act = async (fn: () => Promise<unknown>, ok: string) => {
    try {
      await fn();
      setMsg(ok);
      q.reload();
    } catch (e) {
      setMsg(extractErrorMessage(e, "That didn’t work. Please try again."));
    }
  };
  const join = (m: Meeting) => {
    const external =
      m.provider === "EXTERNAL" || typeof RTCPeerConnection === "undefined" || !navigator.mediaDevices?.getUserMedia;
    api
      .get<{ url: string }>(`/meetings/${m.id}/join`)
      .then((r) => (external ? openExternal(r.data.url) : setInCall(m)))
      .catch((e) => setMsg(extractErrorMessage(e, "You can’t join this yet. Ask the host to let you in.")));
  };
  const all = q.data ?? [];
  const live = all.filter((m) => m.phase === "JOINABLE");
  const listed = linked.data && !all.some((m) => m.id === linked.data?.id) ? [linked.data, ...all] : all;
  const rows = meetingRows(listed, calls, tab === "past", false).filter((m) => m.phase !== "JOINABLE");
  const card = (m: Meeting) => (
    <MeetingCard
      key={m.id}
      m={m}
      me={user?.id ?? ""}
      calls={calls}
      onJoin={() => join(m)}
      act={act}
      onReschedule={() => setReschedule(m)}
      onRecord={() => setRecordFor(m)}
      reload={q.reload}
    />
  );
  return (
    <section className="rap-gig rap-ac rap-mt" data-calls={calls || undefined}>
      <header className="rap-ac-hero rap-mt-head" data-tone={calls ? "teal" : "pink"}>
        <div>
          <h1>{calls ? "Calls" : "Meetings"}</h1>
          <p>
            {live.length
              ? `${live.length} happening now`
              : calls
                ? "Video or audio, right here."
                : "Plan it, share it, join it here."}
          </p>
          <div className="rap-mt-actions">
            {calls ? (
              <button className="rap-mt-primary" onClick={() => setForm("call")}>
                <Ic n="phone" s={18} /> Call someone
              </button>
            ) : (
              <>
                <button className="rap-mt-primary" onClick={() => setForm("schedule")}>
                  <Ic n="calendar" s={18} /> Schedule
                </button>
                <button className="rap-mt-second" onClick={() => setForm("call")}>
                  <Ic n="video" s={18} /> Meet now
                </button>
              </>
            )}
          </div>
        </div>
        <Art name={calls ? "inbox" : "events"} className="rap-ac-art" />
      </header>
      {msg && <Notice text={msg} onDismiss={() => setMsg("")} />}
      {!!linked.error && (
        <p role="alert" className="rap-mt-alert">
          This meeting is unavailable. Check that you were invited.
        </p>
      )}
      {live.length > 0 && (
        <section className="rap-mt-now" aria-label="Happening now">
          <h2>
            <span className="rap-mt-pulse" aria-hidden="true" /> Happening now
          </h2>
          {live.map(card)}
        </section>
      )}
      <div role="tablist" aria-label={calls ? "Calls" : "Meetings"} className="rap-mt-tabs">
        {(
          [
            ...(calls ? [] : ([["upcoming", "Upcoming"]] as const)),
            ["past", calls ? "Recent" : "Past"],
            ["recordings", "Recordings"],
          ] as const
        ).map(([k, label]) => (
          <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)}>
            {label}
          </button>
        ))}
      </div>
      {tab === "recordings" ? (
        <RecordingsLibrary meetings={all} />
      ) : q.error && !q.data ? (
        <Failed retry={q.reload} />
      ) : q.loading && !q.data ? (
        <LoadingState text={calls ? "Loading calls…" : "Loading meetings…"} />
      ) : rows.length === 0 ? (
        <div className="rap-mt-empty">
          <span className="rap-mt-empty-art" aria-hidden="true">
            <Ic n={calls ? "phone" : "calendar"} s={30} />
          </span>
          <b>
            {tab === "past"
              ? calls
                ? "No calls yet"
                : "No past meetings"
              : live.length
                ? "Nothing else planned"
                : "Nothing planned yet"}
          </b>
          <p>
            {calls
              ? "Calls you make or join show here, with who was in them."
              : tab === "past"
                ? "Meetings that ended or were cancelled show here."
                : "Meetings you schedule or are invited to show here, with a Join button when they start."}
          </p>
          <button className="rap-mt-primary" onClick={() => setForm(calls ? "call" : "schedule")}>
            <Ic n={calls ? "phone" : "calendar"} s={18} /> {calls ? "Call someone" : "Schedule a meeting"}
          </button>
        </div>
      ) : (
        <div className="rap-mt-agenda">
          {rows.map((m, i) => (
            <div key={m.id} data-next={(!calls && tab === "upcoming" && i === 0) || undefined}>
              {(i === 0 || dayLabel(rows[i - 1].starts_at) !== dayLabel(m.starts_at)) && (
                <h2 className="rap-mt-day">{dayLabel(m.starts_at)}</h2>
              )}
              {card(m)}
            </div>
          ))}
        </div>
      )}
      {!calls && tab === "upcoming" && (
        <details className="rap-mt-cal">
          <summary>
            <Ic n="calendar" s={16} /> Add your meetings to your own calendar
          </summary>
          <CalendarFeed />
        </details>
      )}
      {form === "schedule" && (
        <ScheduleForm
          withPerson={handoff}
          onClose={() => setForm(null)}
          onDone={() => {
            setForm(null);
            setTab("upcoming");
            q.reload();
            setMsg("Meeting scheduled. Everyone you added has an invitation.");
          }}
        />
      )}
      {form === "call" && (
        <CallForm
          calls={calls}
          withPerson={handoff?.mode === "call" ? handoff : null}
          onClose={() => setForm(null)}
          onStarted={(m) => {
            setForm(null);
            q.reload();
            join(m);
          }}
        />
      )}
      {reschedule && (
        <RescheduleMeeting
          meeting={reschedule}
          onClose={() => setReschedule(null)}
          onDone={() => {
            setReschedule(null);
            q.reload();
            setMsg("New time saved. Everyone sees the change.");
          }}
        />
      )}
      {recordFor && (
        <Modal open onClose={() => setRecordFor(null)} title={`Add a recording to “${recordFor.title}”`}>
          <RecordingsLibrary meetings={[recordFor]} only={recordFor.id} onAdded={() => setRecordFor(null)} />
        </Modal>
      )}
      {inCall && (
        <CallRoom
          meeting={inCall}
          onLeave={() => {
            setInCall(null);
            q.reload();
          }}
        />
      )}
    </section>
  );
}

const STEPS = ["Planned", "Live", "Ended"] as const;

/** One meeting: time, title, a path (planned, live, ended), people with their answers, one next step. */
function MeetingCard({
  m,
  me,
  calls,
  onJoin,
  act,
  onReschedule,
  onRecord,
  reload,
}: {
  m: Meeting;
  me: string;
  calls: boolean;
  onJoin: () => void;
  act: (fn: () => Promise<unknown>, ok: string) => Promise<void>;
  onReschedule: () => void;
  onRecord: () => void;
  reload: () => void;
}) {
  const mine = m.organizer_id === me;
  const mineRow = m.participants.find((p) => p.user_id === me);
  const open = m.phase === "UPCOMING" || m.phase === "JOINABLE";
  const step = m.phase === "JOINABLE" ? 1 : m.phase === "UPCOMING" ? 0 : 2;
  const [copied, setCopied] = useState("");
  const copy = async (room: boolean) => {
    try {
      let link = new URL("/#meetings/" + m.id, window.location.origin).href;
      if (room) {
        const { data } = await api.get<{ url: string }>(`/meetings/${m.id}/join`);
        link = m.provider === "JITSI" ? data.url.split("#")[0] : data.url;
      }
      await navigator.clipboard.writeText(link);
      setCopied(room ? "Room link copied." : "Invite link copied.");
    } catch (e) {
      setCopied(extractErrorMessage(e, "Couldn’t copy the link."));
    }
  };
  const respond = (response: "ACCEPTED" | "DECLINED") =>
    act(
      () => api.post(`/meetings/${m.id}/respond`, { response }),
      response === "ACCEPTED" ? "You’re going." : "You declined.",
    );
  let primary: React.ReactNode = null;
  if (m.phase === "JOINABLE" && mineRow?.response !== "DECLINED" && !mustAsk(m, me))
    primary = (
      <button className="rap-mt-join" onClick={onJoin}>
        <Ic n={m.audio_only ? "phone" : "video"} s={18} /> {mine ? "Start" : "Join"}
      </button>
    );
  else if (mineRow && m.phase === "UPCOMING" && mineRow.response === "INVITED")
    primary = (
      <span className="rap-mt-answer">
        <button className="rap-mt-join" onClick={() => respond("ACCEPTED")}>
          Accept
        </button>
        <button className="rap-mt-second" onClick={() => respond("DECLINED")}>
          Decline
        </button>
      </span>
    );
  else if (mine && m.phase === "UPCOMING" && !m.channel_id)
    primary = (
      <button className="rap-mt-second" onClick={() => void copy(false)}>
        <Ic n="link" s={16} /> Copy meeting link
      </button>
    );
  else if (mine && m.phase === "ENDED" && !calls)
    primary = (
      <button className="rap-mt-second" onClick={onRecord}>
        <Ic n="play" s={16} /> Add recording
      </button>
    );
  const inlineReply = !mine && !!mineRow && m.phase === "UPCOMING";
  const changeReply = (
    <>
      {mineRow && mineRow.response === "ACCEPTED" && (
        <button className={inlineReply ? "rap-mt-second" : undefined} onClick={() => respond("DECLINED")}>
          <Ic n="x" s={16} /> I can’t make it
        </button>
      )}
      {mineRow && mineRow.response === "DECLINED" && (
        <button className={inlineReply ? "rap-mt-second" : undefined} onClick={() => respond("ACCEPTED")}>
          <Ic n="check" s={16} /> I can make it after all
        </button>
      )}
    </>
  );
  const more = open && (mine || mineRow) && (
    <details className="rap-mt-more">
      <summary aria-label={`More for ${m.title}`}>
        <Ic n="more" s={18} />
      </summary>
      <div
        className="rap-mt-menu"
        onClickCapture={(e) => {
          const t = e.target as HTMLElement;
          // A menu choice closes the menu; the access settings inside it stay open while used.
          if (t.closest("button") && !t.closest(".rap-mt-menu details"))
            e.currentTarget.closest("details")?.removeAttribute("open");
        }}
      >
        {mine && m.phase === "JOINABLE" && !m.channel_id && (
          <button onClick={() => void copy(false)}>
            <Ic n="link" s={16} /> Copy meeting link
          </button>
        )}
        {mine && m.phase === "JOINABLE" && !m.passcode_required && !m.waiting_room && (
          <button onClick={() => void copy(true)}>
            <Ic n="external" s={16} /> Copy room link
          </button>
        )}
        {mine && !calls && (
          <button onClick={onRecord}>
            <Ic n="play" s={16} /> Add recording
          </button>
        )}
        {mine && (
          <button onClick={onReschedule}>
            <Ic n="clock" s={16} /> Reschedule
          </button>
        )}
        {changeReply}
        {mine && m.series_id && (
          <button
            className="rap-mt-danger"
            onClick={() =>
              act(
                () => api.post(`/meetings/${m.id}/cancel`, null, { params: { scope: "future" } }),
                "This and following occurrences cancelled.",
              )
            }
          >
            <Ic n="trash" s={16} /> Cancel this and following
          </button>
        )}
        {mine && (
          <button
            className="rap-mt-danger"
            onClick={async () => {
              if (await sure(`Cancel “${m.title}” for everyone?`, `Cancel ${calls ? "call" : "meeting"}`))
                void act(() => api.post(`/meetings/${m.id}/cancel`), `${calls ? "Call" : "Meeting"} cancelled.`);
            }}
          >
            <Ic n="trash" s={16} /> Cancel {calls ? "call" : "meeting"}
          </button>
        )}
        {mine && <MeetingAdmission meeting={m} onReload={reload} />}
      </div>
    </details>
  );
  return (
    <article className={cx("rap-mt-card", m.phase === "JOINABLE" && "rap-mt-live")} data-phase={m.phase}>
      <div className="rap-mt-when" aria-hidden="true">
        {calls ? <Ic n={m.audio_only ? "phone" : "video"} s={22} /> : <b>{time(m.starts_at)}</b>}
        <small>{calls ? time(m.starts_at) : `${minutes(m)} min`}</small>
      </div>
      <div className="rap-mt-body">
        {!calls && m.phase === "UPCOMING" && <em className="rap-mt-in">{countdown(m)}</em>}
        <h3>{m.title}</h3>
        <p className="rap-mt-sub">
          {dayLabel(m.starts_at)}, {time(m.starts_at)}–{time(m.ends_at)}
          {m.series_id && ` · repeats ${(m.recurrence || "").toLowerCase()}`}
          {m.provider === "EXTERNAL" && " · own link"}
          {m.audio_only && " · audio huddle"}
        </p>
        {inlineReply && (
          <div className="rap-mt-acts rap-mt-reply">
            {primary}
            {changeReply}
          </div>
        )}
        {m.phase !== "CANCELLED" ? (
          <ol className="rap-mt-path" aria-label={`Status: ${STEPS[step]}`}>
            {STEPS.map((s, i) => (
              <li key={s} data-state={i < step ? "done" : i === step ? "now" : undefined}>
                {s}
              </li>
            ))}
          </ol>
        ) : (
          <p className="rap-mt-cancelled">Cancelled</p>
        )}
        {m.participants.length > 0 && (
          <ul className="rap-mt-people" aria-label="People">
            {m.participants.map((p) => (
              <li key={p.user_id} data-response={p.response}>
                <Av name={displayName(p)} s={28} />
                <span>
                  {p.user_id === me ? "You" : displayName(p)}
                  <small>
                    {p.response === "ACCEPTED" ? "going" : p.response === "DECLINED" ? "can’t come" : "invited"}
                  </small>
                </span>
                {mine && open && (
                  <button
                    aria-label={`Remove ${displayName(p)} from ${m.title}`}
                    onClick={() =>
                      act(() => api.delete(`/meetings/${m.id}/participants/${p.user_id}`), "Removed from the meeting.")
                    }
                  >
                    <Ic n="x" s={13} />
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
        <Door m={m} me={me} reload={reload} />
        {m.agenda && <p className="rap-mt-agenda-text">{m.agenda}</p>}
        {m.phase === "UPCOMING" && <p className="rap-mt-hint">Join opens 15 minutes before the start.</p>}
        {copied && (
          <p role="status" className="rap-mt-hint">
            {copied}
          </p>
        )}
      </div>
      {!inlineReply && (
        <div className="rap-mt-acts">
          {primary}
          {more}
        </div>
      )}
    </article>
  );
}

/** Chips for the people in a meeting, and a picker to add more connections. */
function PeopleField({ people, onChange }: { people: PickedPerson[]; onChange: (p: PickedPerson[]) => void }) {
  const [picking, setPicking] = useState(false);
  return (
    <div className="rap-mt-field">
      <span className="rap-mt-label">People</span>
      <div className="rap-mt-chips">
        {people.map((p) => (
          <span key={p.id} className="rap-mt-chip">
            <Av name={p.name} src={p.avatar_url} s={24} /> {p.name}
            <button
              type="button"
              aria-label={`Remove ${p.name}`}
              onClick={() => onChange(people.filter((x) => x.id !== p.id))}
            >
              <Ic n="x" s={13} />
            </button>
          </span>
        ))}
        <button type="button" className="rap-mt-add" onClick={() => setPicking(true)}>
          <Ic n="plus" s={15} /> Add people
        </button>
      </div>
      {picking && (
        <PeoplePicker
          title="Add people"
          action="Add"
          connectedOnly
          exclude={people.map((p) => p.id)}
          onClose={() => setPicking(false)}
          onPick={(p) => {
            onChange([...people, p]);
            setPicking(false);
          }}
        />
      )}
    </div>
  );
}

const pad = (n: number) => String(n).padStart(2, "0");
const localInput = (d: Date) =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
const soon = () => {
  const d = new Date(Date.now() + 15 * 60000);
  d.setMinutes(Math.ceil(d.getMinutes() / 15) * 15, 0, 0);
  return d;
};
const tomorrowAt10 = () => {
  const d = new Date(Date.now() + 86400000);
  d.setHours(10, 0, 0, 0);
  return d;
};

/** Schedule: title, time, length, people and agenda; the rest is under "More options". */
function ScheduleForm({
  withPerson,
  onClose,
  onDone,
}: {
  withPerson: Handoff | null;
  onClose: () => void;
  onDone: () => void;
}) {
  const [title, setTitle] = useState(withPerson ? `Meeting with ${withPerson.name}` : "");
  const [when, setWhen] = useState(() => localInput(soon()));
  const [mins, setMins] = useState("30");
  const [people, setPeople] = useState<PickedPerson[]>(
    withPerson ? [{ id: withPerson.id, name: withPerson.name }] : [],
  );
  const [agenda, setAgenda] = useState("");
  const [repeat, setRepeat] = useState<"none" | "daily" | "weekly">("none");
  const [times, setTimes] = useState("4");
  const [waiting, setWaiting] = useState(false);
  const [passcode, setPasscode] = useState("");
  const [link, setLink] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    setErr("");
    const first = new Date(when);
    if (!title.trim()) return setErr("Give the meeting a title.");
    if (!Number.isFinite(first.getTime())) return setErr("Choose a start time.");
    if (passcode && passcode.length < 6) return setErr("Use a passcode of at least 6 characters, or leave it empty.");
    const count = Number(times);
    if (repeat !== "none" && (!Number.isInteger(count) || count < 2 || count > 12))
      return setErr("Choose 2 to 12 occurrences.");
    setBusy(true);
    try {
      await api.post<Meeting>("/meetings", {
        title: title.trim(),
        agenda: agenda || null,
        starts_at: first.toISOString(),
        ends_at: new Date(first.getTime() + Number(mins) * 60000).toISOString(),
        participant_ids: people.map((p) => p.id),
        external_url: link.trim() || null,
        waiting_room: waiting,
        passcode: passcode || null,
        recurrence:
          repeat !== "none"
            ? {
                frequency: repeat.toUpperCase(),
                count,
                timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC",
              }
            : null,
      });
      onDone();
    } catch (e) {
      setErr(extractErrorMessage(e, "Couldn’t schedule the meeting. Your details are kept; try again."));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal open onClose={onClose} title="Schedule a meeting">
      <form
        className="rap-mt-form"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <label className="rap-mt-field">
          <span className="rap-mt-label">Title</span>
          <input
            className={inputCls}
            value={title}
            maxLength={255}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="What is it about?"
          />
        </label>
        <div className="rap-mt-field">
          <label className="rap-mt-label" htmlFor="rap-mt-when">
            When (your time)
          </label>
          <input
            id="rap-mt-when"
            type="datetime-local"
            className={inputCls}
            value={when}
            onChange={(e) => setWhen(e.target.value)}
          />
          <div className="rap-mt-quick">
            <button type="button" onClick={() => setWhen(localInput(soon()))}>
              Soon
            </button>
            <button type="button" onClick={() => setWhen(localInput(tomorrowAt10()))}>
              Tomorrow 10:00
            </button>
          </div>
        </div>
        <div className="rap-mt-field" role="group" aria-label="Length">
          <span className="rap-mt-label">Length</span>
          <div className="rap-mt-quick">
            {["15", "30", "45", "60", "90"].map((v) => (
              <button type="button" key={v} aria-pressed={mins === v} onClick={() => setMins(v)}>
                {v} min
              </button>
            ))}
          </div>
        </div>
        <PeopleField people={people} onChange={setPeople} />
        <label className="rap-mt-field">
          <span className="rap-mt-label">Agenda (optional)</span>
          <textarea className={`${inputCls} h-20 py-2`} value={agenda} onChange={(e) => setAgenda(e.target.value)} />
        </label>
        <details className="rap-mt-options">
          <summary>More options: template, repeat, waiting room, own link</summary>
          <label className="rap-mt-field">
            <span className="rap-mt-label">Start from a template</span>
            <select
              className={inputCls}
              defaultValue=""
              onChange={(e) => {
                const t = MEETING_TEMPLATES.find((x) => x.key === e.target.value);
                if (!t) return;
                setTitle(t.title);
                setMins(t.mins);
                setAgenda(t.agenda);
              }}
            >
              <option value="">No template</option>
              {MEETING_TEMPLATES.map((t) => (
                <option key={t.key} value={t.key}>
                  {t.label}
                </option>
              ))}
            </select>
          </label>
          <label className="rap-mt-field">
            <span className="rap-mt-label">Repeat</span>
            <select className={inputCls} value={repeat} onChange={(e) => setRepeat(e.target.value as typeof repeat)}>
              <option value="none">Does not repeat</option>
              <option value="daily">Daily</option>
              <option value="weekly">Weekly</option>
            </select>
          </label>
          {repeat !== "none" && (
            <label className="rap-mt-field">
              <span className="rap-mt-label">Occurrences (2–12)</span>
              <input
                type="number"
                min={2}
                max={12}
                className={inputCls}
                value={times}
                onChange={(e) => setTimes(e.target.value)}
              />
            </label>
          )}
          <label className="rap-mt-tick">
            <input type="checkbox" checked={waiting} onChange={(e) => setWaiting(e.target.checked)} /> Waiting room: you
            let people in
          </label>
          <label className="rap-mt-field">
            <span className="rap-mt-label">Passcode (optional, 6+ characters)</span>
            <input className={inputCls} value={passcode} maxLength={64} onChange={(e) => setPasscode(e.target.value)} />
          </label>
          <label className="rap-mt-field">
            <span className="rap-mt-label">Your own meeting link (optional, https)</span>
            <input
              className={inputCls}
              placeholder="Leave empty to meet here"
              value={link}
              onChange={(e) => setLink(e.target.value)}
            />
          </label>
        </details>
        {err && (
          <p role="alert" className="rap-mt-alert">
            {err}
          </p>
        )}
        <div className="rap-mt-foot">
          <button type="button" className="rap-mt-second" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="rap-mt-primary" disabled={busy}>
            {busy ? "Scheduling…" : people.length ? `Schedule and invite ${people.length}` : "Schedule"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

/** Start a call now: pick who to call (or nobody, and share the link), then you are in. */
function CallForm({
  calls,
  withPerson,
  onClose,
  onStarted,
}: {
  calls: boolean;
  withPerson: { id: string; name: string } | null;
  onClose: () => void;
  onStarted: (m: Meeting) => void;
}) {
  const [people, setPeople] = useState<PickedPerson[]>(
    withPerson ? [{ id: withPerson.id, name: withPerson.name }] : [],
  );
  const [audio, setAudio] = useState(false);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const start = async () => {
    setBusy(true);
    setErr("");
    try {
      const now = new Date();
      const r = await api.post<Meeting>("/meetings", {
        title: people.length ? `Call with ${people.map((p) => p.name).join(", ")}` : calls ? "Call" : "Meeting",
        agenda: null,
        starts_at: now.toISOString(),
        ends_at: new Date(now.getTime() + 60 * 60000).toISOString(),
        participant_ids: people.map((p) => p.id),
        audio_only: audio,
      });
      onStarted(r.data);
    } catch (e) {
      setErr(extractErrorMessage(e, "Couldn’t start the call. Try again."));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal open onClose={onClose} title={calls ? "Call someone" : "Meet now"}>
      <div className="rap-mt-form">
        <PeopleField people={people} onChange={setPeople} />
        <div className="rap-mt-field" role="group" aria-label="Call type">
          <span className="rap-mt-label">With</span>
          <div className="rap-mt-quick">
            <button type="button" aria-pressed={!audio} onClick={() => setAudio(false)}>
              <Ic n="video" s={15} /> Video
            </button>
            <button type="button" aria-pressed={audio} onClick={() => setAudio(true)}>
              <Ic n="phone" s={15} /> Audio only
            </button>
          </div>
        </div>
        <p className="rap-mt-hint">
          {people.length
            ? "They get a notification and can join from Meetings."
            : "You can start alone and copy the link from the call."}
        </p>
        {err && (
          <p role="alert" className="rap-mt-alert">
            {err}
          </p>
        )}
        <div className="rap-mt-foot">
          <button type="button" className="rap-mt-second" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="rap-mt-primary" disabled={busy} onClick={start}>
            <Ic n={audio ? "phone" : "video"} s={18} /> {busy ? "Starting…" : "Call now"}
          </button>
        </div>
      </div>
    </Modal>
  );
}
