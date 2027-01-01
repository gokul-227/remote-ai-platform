import { Art, PLACE_CAT, type ArtName } from "@/components/Art";
import { HELP_FAQ } from "./legal_content";
import { useState, useEffect, type ReactNode } from "react";
import { Ic, Btn, Card, Modal, TableScroll } from "./rap_kit";
import api, { extractErrorMessage } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useApi, goRoute } from "./live";
import { ErrorState } from "./rap_workkit";
const go = (r: string) => {
  goRoute(r);
};
function Page({
  title,
  sub,
  action,
  children,
  art = "work",
}: {
  title: string;
  sub: string;
  action?: ReactNode;
  children: ReactNode;
  art?: ArtName;
}) {
  return (
    <div className="v2-page">
      <header className="v2-page-head rap-head-visual" data-cat={PLACE_CAT[art]}>
        <div className="rap-head-copy">
          <h1>{title}</h1>
          <p>{sub}</p>
        </div>
        {action && <div className="rap-head-actions">{action}</div>}
        <Art name={art} className="rap-head-art" />
      </header>
      {children}
    </div>
  );
}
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

/** Minutes as exact decimal hours, so 1h 45m reads 1.75 and not 1.8. */
const hoursOf = (minutes: number) => Number((minutes / 60).toFixed(2));
const plural = (n: number, word: string, s = "s") => `${n} ${word}${n === 1 ? "" : s}`;

function duration(minutes: number) {
  return (
    [minutes >= 60 && Math.floor(minutes / 60) + "h", minutes % 60 !== 0 && (minutes % 60) + "m"]
      .filter(Boolean)
      .join(" ") || "0m"
  );
}

function DiaryWeek({ entries, title, partial }: { entries: Entry[]; title: (id: string) => string; partial: boolean }) {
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
    const rows = entries.filter((row) => new Date(row.created_at).toDateString() === date.toDateString());
    return { date, rows, minutes: rows.reduce((sum, row) => sum + row.duration_minutes, 0) };
  });
  const minutes = days.reduce((sum, d) => sum + d.minutes, 0);
  return (
    <Card c="diary-week">
      <div className="diary-controls">
        <div aria-live="polite">
          <h2>
            {new Intl.DateTimeFormat("en", { day: "numeric", month: "short", year: "numeric" }).formatRange(
              monday,
              days[6].date,
            )}
          </h2>
          <strong>{duration(minutes)}</strong> logged {partial && "(partial)"}
        </div>
        <div className="flex gap-2">
          <Btn v="gray" aria-label="Previous week" icon="right" c="rotate-180" onClick={() => setOffset(offset - 1)} />
          <Btn v="soft" disabled={!offset} onClick={() => setOffset(0)}>
            This week
          </Btn>
          <Btn v="gray" aria-label="Next week" icon="right" disabled={!offset} onClick={() => setOffset(offset + 1)} />
        </div>
      </div>
      <div className="diary-grid">
        {days.map(({ date, rows, minutes }) => (
          <section
            key={date.toDateString()}
            aria-current={date.toDateString() === today.toDateString() ? "date" : undefined}
          >
            <h3>
              {date.toLocaleDateString("en", { weekday: "short" })} {date.getDate()}
            </h3>
            <strong>{duration(minutes)}</strong>
            {rows.map((row) => (
              <article key={row.id}>
                <b>{duration(row.duration_minutes)}</b> {title(row.task_id)}
              </article>
            ))}
          </section>
        ))}
      </div>
      {!minutes && !partial && <p>No time logged this week.</p>}
    </Card>
  );
}
function Empty() {
  return (
    <div className="v2-empty">
      <Ic n="search" s={28} c="mx-auto" />
      <h3>No results found</h3>
      <p>Try a different search or clear your filters.</p>
    </div>
  );
}
export function WorkLedger() {
  const { user } = useAuth();
  return <MemberDiary key={user?.id} memberId={user?.id} />;
}

function MemberDiary({ memberId }: { memberId?: string }) {
  const tasksQ = useApi<{ project_id: string; project_title: string; task: { id: string; title: string } }[]>(
    memberId ? "/projects/my-tasks" : null,
  );
  const [rows, setRows] = useState<Entry[] | null>(null);
  const [tick, setTick] = useState(0);
  const [open, setOpen] = useState(false);
  const [task, setTask] = useState("");
  const [hours, setHours] = useState("1");
  const [note, setNote] = useState("");
  const [err, setErr] = useState("");
  const [partial, setPartial] = useState(false);
  const tasks = tasksQ.data ?? [];
  const title = (id: string) => tasks.find((t) => t.task.id === id)?.task.title || "Task";
  useEffect(() => {
    if (!tasksQ.data) {
      return;
    }
    const pids = Array.from(new Set(tasksQ.data.map((t) => t.project_id)));
    let cancelled = false;
    let failed = false;
    Promise.all(
      pids.map((p) =>
        api
          .get(`/projects/${p}/ledger`)
          .then((r): Entry[] => r.data.entries)
          .catch(() => {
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
  const live = (rows ?? []).filter((r) => r.status !== "VOID");
  const total = live.reduce((a, r) => a + r.duration_minutes, 0);
  const projects = new Set(live.map((r) => r.project_id)).size;
  const submit = async (e: any) => {
    e.preventDefault();
    const h = Number(hours);
    if (!task || h <= 0 || h > 24) {
      setErr("Choose a task and enter between 0 and 24 hours.");
      return;
    }
    try {
      await api.post(`/projects/tasks/${task}/ledger`, {
        duration_minutes: Math.round(h * 60),
        description: note.trim() || "Logged from the work log",
      });
      setOpen(false);
      setNote("");
      setErr("");
      setTick(tick + 1);
    } catch (x) {
      setErr(extractErrorMessage(x, "Couldn't log that time."));
    }
  };
  return (
    <Page
      title="Work diary"
      sub="Time logged on your tasks, grouped by the local date you logged it."
      action={
        <Btn disabled={!tasks.length} icon="plus" onClick={() => setOpen(true)}>
          Log time
        </Btn>
      }
    >
      {!!tasksQ.error && !tasksQ.loading && (
        <ErrorState title="We couldn't load your tasks and time entries." onRetry={tasksQ.reload} />
      )}
      {partial && (
        <ErrorState
          title="Some projects' time entries couldn't be loaded, so the totals may be incomplete."
          onRetry={() => setTick((t) => t + 1)}
        />
      )}
      {!tasksQ.error && rows && (!partial || rows.length > 0) && (
        <>
          <DiaryWeek entries={live} title={title} partial={partial} />
          <Card p={false} c="diary-log">
            <div className="p-4">
              <h2>All entries {partial && "(partial)"}</h2>
              <p>
                {[
                  plural(hoursOf(total), "hour"),
                  plural(live.length, live.length === 1 ? "entry" : "entries", ""),
                  plural(projects, "project"),
                ].join(" · ")}
              </p>
            </div>
            <TableScroll label="Work log">
              <table className="v2-table">
                <thead>
                  <tr>
                    {["Date", "Task", "Notes", "Hours"].map((x) => (
                      <th key={x}>{x}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {(rows ?? []).map((r) => (
                    <tr key={r.id} className={r.status === "VOID" ? "opacity-50 line-through" : ""}>
                      <td>{new Date(r.created_at).toLocaleDateString()}</td>
                      <td>{title(r.task_id)}</td>
                      <td>
                        {r.description}
                        {r.status === "VOID" && r.void_reason ? ` (voided: ${r.void_reason})` : ""}
                      </td>
                      <td>{hoursOf(r.duration_minutes)}</td>
                    </tr>
                  ))}
                  {!partial && !rows.length && (
                    <tr>
                      <td colSpan={4}>
                        <div className="v2-empty">
                          <Ic n="clock" s={28} c="mx-auto" />
                          <h3>No time logged yet</h3>
                          <p>
                            {tasks.length
                              ? "Choose an assigned task to log your first entry."
                              : "Accept a task offer first. Then you can log time here."}
                          </p>
                          {tasks.length ? (
                            <Btn c="mt-3" icon="plus" onClick={() => setOpen(true)}>
                              Log time
                            </Btn>
                          ) : (
                            <Btn c="mt-3" onClick={() => go("taskmarket")}>
                              View offers
                            </Btn>
                          )}
                        </div>
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </TableScroll>
          </Card>
        </>
      )}
      {!rows && !tasksQ.error && (
        <Card>
          <p role="status">Loading your work log…</p>
        </Card>
      )}
      <Modal open={open} onClose={() => setOpen(false)} title="Log work">
        <form onSubmit={submit}>
          <label className="v2-field">
            Task
            <select required value={task} onChange={(e) => setTask(e.target.value)}>
              <option value="">Choose a task…</option>
              {tasks.map((t) => (
                <option key={t.task.id} value={t.task.id}>
                  {t.task.title} — {t.project_title}
                </option>
              ))}
            </select>
          </label>
          <label className="v2-field">
            Hours
            <input
              type="number"
              min="0.25"
              max="24"
              step="0.25"
              required
              value={hours}
              onChange={(e) => setHours(e.target.value)}
            />
          </label>
          <label className="v2-field">
            What did you work on?
            <textarea rows={3} value={note} onChange={(e) => setNote(e.target.value)} />
          </label>
          {err && (
            <p role="alert" className="text-sm text-red-600">
              {err}
            </p>
          )}
          <button className="auth-submit w-full" type="submit">
            Log time
          </button>
        </form>
      </Modal>
    </Page>
  );
}

export function HelpCenter() {
  const { user } = useAuth();
  const [q, setQ] = useState("");
  const articles = HELP_FAQ;
  const results = articles.filter((a) => a.join(" ").toLowerCase().includes(q.toLowerCase()));
  return (
    <Page art="help" title="Help center" sub="Answers for your account, your opportunities and your work.">
      <Card c="mb-4">
        <h2>Find the answer you need</h2>
        <p className="mb-3 mt-1 text-sm text-slate-500">Search guidance or choose a frequently visited setting.</p>
        <input
          className="h-10 w-full rounded-full bg-slate-100 px-4 text-sm"
          aria-label="Search help articles"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search help articles"
        />
        <div className="rap-setting-tiles">
          {(
            [
              ["explore", "compass", "Explore everything", "Every feature and what it is for"],
              ["settings", "settings", "Account preferences", "Name, theme and notifications"],
              ["security", "lock", "Security & verification", "Sessions, devices and blocking"],
              ["support", "chat", "Support tickets", "Ask our team and follow replies"],
            ] as const
          ).map(([to, icon, label, desc]) => (
            <button key={to} onClick={() => go(to)}>
              <span className="rap-fb-chip" aria-hidden>
                <Ic n={icon} s={18} />
              </span>
              <span>
                {label}
                <small className="rap-fb-desc">{desc}</small>
              </span>
              <Ic n="right" s={16} />
            </button>
          ))}
        </div>
      </Card>
      <Card>
        <h2 className="mb-2">Help articles</h2>
        <div className="v2-help-list">
          {results.map(([title, body]) => (
            <details key={title} className="border-b border-slate-200">
              <summary className="cursor-pointer py-3 font-semibold">{title}</summary>
              <p className="pb-3 text-slate-600">{body}</p>
            </details>
          ))}
          {!results.length && (
            <div className="py-4">
              <p className="text-sm text-slate-500">No matching articles. Try a different search or contact support.</p>
              <Btn c="mt-3" onClick={() => setQ("")}>
                Clear search
              </Btn>
            </div>
          )}
        </div>
      </Card>
      <div className="v2-section mt-6">
        <h2>Manage your account</h2>
        <div className="v2-row-actions">
          <Btn v="outline" onClick={() => go("security")}>
            Security
          </Btn>
          <Btn v="outline" onClick={() => go("settings")}>
            Preferences
          </Btn>
          {!user && <Btn v="outline" onClick={() => go("login")}>Sign in</Btn>}
        </div>
      </div>
    </Page>
  );
}
