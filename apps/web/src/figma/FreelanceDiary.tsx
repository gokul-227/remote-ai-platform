"use client";
// Work diary: a week you can see at a glance, one button to log time, and every entry below.
import { useEffect, useState } from "react";
import api, { extractErrorMessage } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { goRoute, useApi } from "./live";
import { Btn, Ic, Modal, cx, inputCls, TitleBand } from "./rap_kit";
import { EmptyState, ErrorState, LoadingState } from "./States";

type Entry = {
  id: string;
  task_id: string;
  worker_id: string;
  project_id: string;
  duration_minutes: number;
  status: string;
  created_at: string;
  description?: string;
  void_reason?: string;
};
type MyTask = { project_id: string; project_title: string; task: { id: string; title: string } };
const QUICK = ["0.5", "1", "2", "4", "8"];

export function duration(minutes: number) {
  return (
    [minutes >= 60 && Math.floor(minutes / 60) + "h", minutes % 60 !== 0 && (minutes % 60) + "m"]
      .filter(Boolean)
      .join(" ") || "0m"
  );
}

export function WorkLedger() {
  const { user } = useAuth();
  return <MemberDiary key={user?.id} memberId={user?.id} />;
}

function MemberDiary({ memberId }: { memberId?: string }) {
  const tasksQ = useApi<MyTask[]>(memberId ? "/projects/my-tasks" : null);
  const [rows, setRows] = useState<Entry[] | null>(null);
  const [partial, setPartial] = useState(false);
  const [tick, setTick] = useState(0);
  const [logging, setLogging] = useState(false);
  const tasks = tasksQ.data ?? [];
  const title = (id: string) => tasks.find((t) => t.task.id === id)?.task.title || "Task";
  useEffect(() => {
    if (!tasksQ.data) return;
    let cancelled = false;
    let failed = false;
    const projects = [...new Set(tasksQ.data.map((t) => t.project_id))];
    void Promise.all(
      projects.map((p) =>
        api
          .get(`/projects/${p}/ledger`)
          .then((r): Entry[] => r.data.entries)
          .catch((): Entry[] => {
            failed = true;
            return [];
          }),
      ),
    ).then((all) => {
      if (cancelled) return;
      setPartial(failed);
      setRows(
        all
          .flat()
          .filter((e) => e.worker_id === memberId)
          .sort((a, b) => +new Date(b.created_at) - +new Date(a.created_at)),
      );
    });
    return () => {
      cancelled = true;
    };
  }, [tasksQ.data, tick, memberId]);
  const counted = (rows ?? []).filter((r) => r.status !== "VOID");
  return (
    <div className="rap-ct rap-gig">
      <TitleBand
        title="Work diary"
        tone="violet"
        art="work"
        action={
          tasks.length > 0 && (
            <Btn icon="plus" onClick={() => setLogging(true)}>
              Log time
            </Btn>
          )
        }
      />
      {!!tasksQ.error && !tasksQ.loading && (
        <ErrorState title="We couldn't load your tasks and time entries." onRetry={tasksQ.reload} />
      )}
      {partial && (
        <ErrorState
          title="Some projects' time entries couldn't be loaded, so the totals may be incomplete."
          onRetry={() => setTick((t) => t + 1)}
        />
      )}
      {!rows && !tasksQ.error && <LoadingState text="Loading your work log…" />}
      {rows && !tasksQ.error && rows.length > 0 && (
        <>
          <Week entries={counted} partial={partial} />
          <section aria-labelledby="diary-all">
            <h2 id="diary-all">
              {duration(counted.reduce((a, r) => a + r.duration_minutes, 0))} in total {partial && "(partial)"}
            </h2>
            <ul className="rap-gig-list rap-gig-log">
              {rows.map((r) => (
                <li key={r.id} className={cx("rap-gig-item", r.status === "VOID" && "is-void")}>
                  <strong>{duration(r.duration_minutes)}</strong>
                  <div>
                    <h3>{title(r.task_id)}</h3>
                    {r.description && <p>{r.description}</p>}
                    {r.status === "VOID" && <p>Not counted{r.void_reason ? `: ${r.void_reason}` : ""}</p>}
                  </div>
                  <time dateTime={r.created_at}>
                    {new Date(r.created_at).toLocaleDateString(undefined, {
                      weekday: "short",
                      day: "numeric",
                      month: "short",
                    })}
                  </time>
                </li>
              ))}
            </ul>
          </section>
        </>
      )}
      {rows && !partial && !rows.length && (
        <EmptyState
          icon="diary"
          title="No time logged yet"
          text={
            tasks.length
              ? "Log the first hours on your task."
              : "Hours are logged on project tasks. When a client gives you a task, log your time here. Contract steps are tracked on the contract."
          }
          action={
            tasks.length ? (
              <Btn onClick={() => setLogging(true)}>Log time</Btn>
            ) : (
              <Btn onClick={() => goRoute("taskmarket")}>See your offers</Btn>
            )
          }
          secondary={
            !tasks.length && (
              <Btn v="gray" onClick={() => goRoute("contracts")}>
                Contracts
              </Btn>
            )
          }
        />
      )}
      {logging && (
        <LogTime
          tasks={tasks}
          last={rows?.[0]?.task_id}
          onClose={() => setLogging(false)}
          onSaved={() => {
            setLogging(false);
            setTick((t) => t + 1);
          }}
        />
      )}
    </div>
  );
}

function Week({ entries, partial }: { entries: Entry[]; partial: boolean }) {
  const [offset, setOffset] = useState(0);
  const today = new Date();
  // Local calendar arithmetic keeps midnight boundaries stable across clock changes.
  const monday = new Date(
    today.getFullYear(),
    today.getMonth(),
    today.getDate() - ((today.getDay() + 6) % 7) + offset * 7,
  );
  const days = Array.from({ length: 7 }, (_, i) => {
    const date = new Date(monday);
    date.setDate(monday.getDate() + i);
    const minutes = entries
      .filter((row) => new Date(row.created_at).toDateString() === date.toDateString())
      .reduce((sum, row) => sum + row.duration_minutes, 0);
    return { date, minutes };
  });
  const total = days.reduce((sum, d) => sum + d.minutes, 0);
  const most = Math.max(480, ...days.map((d) => d.minutes));
  return (
    <section className="rap-gig-week" aria-label="Your week">
      <div className="rap-gig-week-top">
        <div aria-live="polite">
          <b>{duration(total)}</b>
          <span>
            {offset ? "" : "This week, "}
            {new Intl.DateTimeFormat("en", { day: "numeric", month: "short" }).formatRange(monday, days[6].date)}
            {partial && " (partial)"}
          </span>
        </div>
        <button type="button" aria-label="Previous week" onClick={() => setOffset(offset - 1)}>
          <Ic n="back" s={20} />
        </button>
        {offset < 0 && (
          <button type="button" onClick={() => setOffset(0)}>
            This week
          </button>
        )}
        <button type="button" aria-label="Next week" disabled={!offset} onClick={() => setOffset(offset + 1)}>
          <Ic n="right" s={20} />
        </button>
      </div>
      <ol>
        {days.map(({ date, minutes }) => (
          <li
            key={date.toDateString()}
            aria-current={date.toDateString() === today.toDateString() ? "date" : undefined}
          >
            <span>{minutes > 0 ? duration(minutes) : ""}</span>
            <i aria-hidden="true">
              <i style={{ height: `${(minutes / most) * 100}%` }} />
            </i>
            <strong>{date.toLocaleDateString("en", { weekday: "short" })}</strong>
            <small>{date.getDate()}</small>
          </li>
        ))}
      </ol>
    </section>
  );
}

function LogTime({
  tasks,
  last,
  onClose,
  onSaved,
}: {
  tasks: MyTask[];
  last?: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [task, setTask] = useState(
    tasks.length === 1 ? tasks[0].task.id : tasks.some((t) => t.task.id === last) ? last! : "",
  );
  const [hours, setHours] = useState("1");
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const save = async () => {
    const h = Number(hours);
    if (!task || !(h > 0) || h > 24) return setError("Choose a task and enter between 0 and 24 hours.");
    setBusy(true);
    setError("");
    try {
      await api.post(`/projects/tasks/${task}/ledger`, {
        duration_minutes: Math.round(h * 60),
        description: note.trim() || "Logged from the work log",
      });
      onSaved();
    } catch (e) {
      setError(extractErrorMessage(e, "Couldn't log that time."));
      setBusy(false);
    }
  };
  return (
    <Modal open onClose={onClose} title="Log time" w="max-w-xl rap-apply">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <section className="rap-apply-part">
          <h4>How long?</h4>
          <div className="rap-gig-time">
            {QUICK.map((h) => (
              <button key={h} type="button" aria-pressed={hours === h} onClick={() => setHours(h)}>
                {duration(Number(h) * 60)}
              </button>
            ))}
          </div>
          <input
            aria-label="Hours"
            type="number"
            min="0.25"
            max="24"
            step="0.25"
            className={inputCls}
            value={hours}
            onChange={(e) => setHours(e.target.value)}
          />
        </section>
        <section className="rap-apply-part">
          <h4>On which task?</h4>
          <select aria-label="Task" className={inputCls} value={task} onChange={(e) => setTask(e.target.value)}>
            <option value="">Choose a task…</option>
            {tasks.map((t) => (
              <option key={t.task.id} value={t.task.id}>
                {t.task.title} ({t.project_title})
              </option>
            ))}
          </select>
        </section>
        <section className="rap-apply-part">
          <h4>
            What did you do? <small>optional</small>
          </h4>
          <textarea
            aria-label="What did you do?"
            rows={3}
            className={cx(inputCls, "h-auto py-2")}
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
        </section>
        {error && (
          <p role="alert" className="rap-gig-error">
            {error}
          </p>
        )}
        <div className="rap-apply-foot">
          <div />
          <Btn disabled={busy}>{busy ? "Saving…" : "Save time"}</Btn>
        </div>
      </form>
    </Modal>
  );
}
