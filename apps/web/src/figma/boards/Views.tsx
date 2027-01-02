import { useEffect, useRef, useState } from "react";
import { Av, Ic, TableScroll, cx } from "../rap_kit";
import {
  type Activity,
  Assignee,
  COLUMNS,
  DAY,
  type Detail,
  type Issue,
  PRIORITIES,
  PriorityIcon,
  type Sprint,
  StatusSelect,
  TYPES,
  TypeIcon,
  isLate,
  shortDate,
  activityText,
  sumHours,
  sumPoints,
  usesPoints,
} from "./kit";

type Sort = "key" | "title" | "status" | "assignee" | "priority" | "due" | "points" | "hours";
const rank = (i: Issue) => PRIORITIES.findIndex((p) => p[0] === i.priority);
const by: Record<Sort, (a: Issue, b: Issue) => number> = {
  key: (a, b) => Number(a.key.split("-")[1]) - Number(b.key.split("-")[1]),
  title: (a, b) => a.title.localeCompare(b.title),
  status: (a, b) => COLUMNS.findIndex((c) => c[0] === a.column) - COLUMNS.findIndex((c) => c[0] === b.column),
  assignee: (a, b) => a.assignee.localeCompare(b.assignee),
  priority: (a, b) => rank(a) - rank(b),
  due: (a, b) => (a.due ? Date.parse(a.due) : Infinity) - (b.due ? Date.parse(b.due) : Infinity) || 0,
  points: (a, b) => (a.points ?? -1) - (b.points ?? -1),
  hours: (a, b) => a.hours - b.hours,
};

/** All work as a table with the common fields editable in place. */
export function ListView({
  rows,
  sprints,
  onOpen,
  onStatus,
  onPriority,
}: {
  rows: Issue[];
  sprints: Sprint[];
  onOpen: (id: string) => void;
  onStatus: (id: string, status: string) => void;
  onPriority: (id: string, priority: string) => void;
}) {
  const [sort, setSort] = useState<[Sort, 1 | -1]>(["key", 1]);
  const sorted = [...rows].sort((a, b) => by[sort[0]](a, b) * sort[1]);
  const head = (key: Sort, label: string) => (
    <th aria-sort={sort[0] === key ? (sort[1] === 1 ? "ascending" : "descending") : "none"}>
      <button type="button" onClick={() => setSort(([k, d]) => [key, k === key && d === 1 ? -1 : 1])}>
        {label}
        {sort[0] === key && <Ic n="down" s={14} c={sort[1] === 1 ? "rotate-180" : ""} />}
      </button>
    </th>
  );
  return (
    <div className="rap-bd-table">
      <TableScroll label="All work items">
        <table>
          <thead>
            <tr>
              <th>Type</th>
              {head("key", "Key")}
              {head("title", "Summary")}
              {head("status", "Status")}
              {head("assignee", "Assignee")}
              {head("priority", "Priority")}
              <th>Sprint</th>
              <th>Epic</th>
              {head("due", "Due date")}
              {head("points", "Points")}
              {head("hours", "Estimate")}
            </tr>
          </thead>
          <tbody>
            {sorted.map((i) => (
              <tr key={i.id}>
                <td>
                  <TypeIcon type={i.type} />
                </td>
                <td className={cx("rap-bd-key", i.column === "done" && "line-through")}>{i.key}</td>
                <td>
                  <button type="button" className="rap-bd-row-title" onClick={() => onOpen(i.id)}>
                    {i.title}
                  </button>
                </td>
                <td>
                  <StatusSelect i={i} onChange={(s) => onStatus(i.id, s)} />
                </td>
                <td>
                  <span className="flex items-center gap-2 whitespace-nowrap">
                    <Assignee i={i} /> {i.assignee}
                  </span>
                </td>
                <td>
                  <span className="flex items-center gap-1">
                    <PriorityIcon priority={i.priority} />
                    <select
                      className="rap-bd-inline"
                      aria-label={`Priority of ${i.key}`}
                      value={i.priority}
                      onChange={(e) => onPriority(i.id, e.target.value)}
                    >
                      {PRIORITIES.map(([v, l]) => (
                        <option key={v} value={v}>
                          {l}
                        </option>
                      ))}
                    </select>
                  </span>
                </td>
                <td className="whitespace-nowrap">{sprints.find((s) => s.id === i.sprintId)?.name ?? "Backlog"}</td>
                <td>{i.epic && <span className="rap-bd-epic">{i.epic}</span>}</td>
                <td className={cx("whitespace-nowrap", isLate(i) && "rap-bd-due is-late")}>{shortDate(i.due)}</td>
                <td className="tabular-nums">{i.points}</td>
                <td className="tabular-nums">{i.hours ? `${i.hours}h` : ""}</td>
              </tr>
            ))}
            {!rows.length && (
              <tr>
                <td colSpan={11} className="rap-bd-none">
                  No work items match these filters.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </TableScroll>
    </div>
  );
}

const TONES = [
  "var(--rap-chart-2)",
  "var(--rap-chart-5)",
  "var(--rap-chart-6)",
  "var(--rap-chart-4)",
  "var(--rap-chart-3)",
  "var(--rap-chart-1)",
];
const COLUMN_TONE: Record<string, string> = {
  todo: "var(--rap-border-strong, #8a8d91)",
  prog: "var(--rap-primary)",
  rev: "var(--rap-chart-5)",
  done: "var(--rap-success, #31a24c)",
};

function Donut({ parts, total }: { parts: { name: string; value: number; tone: string }[]; total: number }) {
  const R = 60;
  const C = 2 * Math.PI * R;
  return (
    <div className="rap-bd-donut">
      <svg viewBox="0 0 160 160" role="img" aria-label={parts.map((p) => `${p.name} ${p.value}`).join(", ")}>
        <circle cx="80" cy="80" r={R} fill="none" stroke="var(--rap-surface-2)" strokeWidth="22" />
        {parts.map((p, n) => {
          const before = parts.slice(0, n).reduce((a, x) => a + x.value, 0);
          return (
            p.value > 0 && (
              <circle
                key={p.name}
                cx="80"
                cy="80"
                r={R}
                fill="none"
                stroke={p.tone}
                strokeWidth="22"
                strokeDasharray={`${(p.value / total) * C} ${C}`}
                strokeDashoffset={(-before / total) * C}
                transform="rotate(-90 80 80)"
              />
            )
          );
        })}
        <text x="80" y="80" textAnchor="middle" className="rap-bd-donut-n">
          {total}
        </text>
        <text x="80" y="100" textAnchor="middle" className="rap-bd-donut-l">
          work items
        </text>
      </svg>
      <ul>
        {parts.map((p) => (
          <li key={p.name}>
            <i style={{ background: p.tone }} /> {p.name}: <b>{p.value}</b>
          </li>
        ))}
      </ul>
    </div>
  );
}

const since = (iso: string) => {
  const min = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60_000));
  return min < 60 ? `${min}m ago` : min < 1440 ? `${Math.floor(min / 60)}h ago` : shortDate(iso);
};

export function SummaryView({
  rows,
  sprints,
  detail,
  activity,
  onOpen,
  onView,
}: {
  rows: Issue[];
  sprints: Sprint[];
  detail: Detail;
  activity: Activity[];
  onOpen: (id: string) => void;
  onView: (v: string) => void;
}) {
  const [now] = useState(() => Date.now());
  const recent = (iso?: string | null) => !!iso && now - Date.parse(iso) <= 7 * DAY;
  const updated = new Set(
    activity.filter((a) => recent(a.created_at) && a.payload?.task_id).map((a) => a.payload!.task_id as string),
  ).size;
  const dueSoon = rows.filter((i) => i.due && i.column !== "done" && Date.parse(i.due) - now <= 7 * DAY);
  const epics = [...new Set(rows.map((i) => i.epic).filter(Boolean))];
  const people = [...new Set(rows.map((i) => i.assignee))]
    .map((n) => ({ name: n, rows: rows.filter((i) => i.assignee === n && i.column !== "done") }))
    .sort((a, b) => b.rows.length - a.rows.length);
  const openWork = rows.filter((i) => i.column !== "done").length;
  const points = usesPoints(rows);
  const size = points ? sumPoints : sumHours;
  const velocity = sprints.slice(-8).map((s) => {
    const its = rows.filter((i) => i.sprintId === s.id);
    return { id: s.id, name: s.name, done: size(its.filter((i) => i.column === "done")), all: size(its) };
  });
  const top = Math.max(1, ...velocity.map((v) => v.all));
  const bars = (list: { name: string; value: number; tone?: string; icon?: React.ReactNode }[]) => {
    const max = Math.max(1, ...list.map((x) => x.value));
    return (
      <ul className="rap-bd-bars">
        {list.map((x) => (
          <li key={x.name}>
            <span>
              {x.icon}
              {x.name}
            </span>
            <i>
              <i style={{ width: `${(x.value / max) * 100}%`, background: x.tone }} />
            </i>
            <b>{x.value}</b>
          </li>
        ))}
      </ul>
    );
  };
  return (
    <div className="rap-bd-summary">
      <div className="rap-bd-stats">
        {(
          [
            ["check", `${rows.filter((i) => recent(i.completed)).length} completed`, "in the last 7 days"],
            ["edit", `${updated} updated`, "in the last 7 days"],
            ["plus", `${rows.filter((i) => recent(i.created)).length} created`, "in the last 7 days"],
            ["calendar", `${dueSoon.length} due`, "late or in the next 7 days"],
          ] as const
        ).map(([icon, value, sub]) => (
          <div key={icon} className="rap-bd-stat" data-tone={icon}>
            <span>
              <Ic n={icon} s={20} />
            </span>
            <p>
              <b>{value}</b>
              {sub}
            </p>
          </div>
        ))}
      </div>
      <section>
        <h2>Status overview</h2>
        <p>
          A snapshot of all work.{" "}
          <button type="button" onClick={() => onView("issues")}>
            View all work items
          </button>
        </p>
        <Donut
          total={rows.length}
          parts={COLUMNS.map((c) => ({
            name: c[1],
            value: rows.filter((i) => i.column === c[0]).length,
            tone: COLUMN_TONE[c[0]],
          }))}
        />
      </section>
      <section>
        <h2>Recent activity</h2>
        <p>What changed in this project.</p>
        <ul className="rap-bd-feed">
          {activity.slice(0, 7).map((a) => {
            const item = rows.find((i) => i.id === a.payload?.task_id || i.title === a.payload?.title);
            const who = (a.actor_id && detail.people?.[a.actor_id]?.full_name) || "A member";
            return (
              <li key={a.id}>
                <Av name={who} s={32} src={a.actor_id ? detail.people?.[a.actor_id]?.avatar_url : null} />
                <p>
                  <b>{who}</b> {activityText(a.action)}{" "}
                  {item && (
                    <button type="button" onClick={() => onOpen(item.id)}>
                      {item.key} {item.title}
                    </button>
                  )}
                  <small>{since(a.created_at)}</small>
                </p>
              </li>
            );
          })}
          {!activity.length && <li>Nothing has happened yet. Create a work item to begin.</li>}
        </ul>
      </section>
      <section>
        <h2>Priority breakdown</h2>
        <p>How open work is prioritised.</p>
        {bars(
          PRIORITIES.map(([v, l]) => ({
            name: l,
            value: rows.filter((i) => i.priority === v && i.column !== "done").length,
            icon: <PriorityIcon priority={v} />,
          })),
        )}
      </section>
      <section>
        <h2>Types of work</h2>
        <p>Work items by type.</p>
        {bars(
          TYPES.map(([v, l]) => ({
            name: l,
            value: rows.filter((i) => i.type === v).length,
            icon: <TypeIcon type={v} />,
          })),
        )}
      </section>
      <section>
        <h2>Team workload</h2>
        <p>{openWork} open work items.</p>
        {bars(
          people.slice(0, 8).map((p) => ({ name: p.name, value: p.rows.length, icon: <Av name={p.name} s={24} /> })),
        )}
      </section>
      <section>
        <h2>Epic progress</h2>
        <p>Done compared with everything in the epic.</p>
        <ul className="rap-bd-epics">
          {epics.map((e, n) => {
            const its = rows.filter((i) => i.epic === e);
            const done = its.filter((i) => i.column === "done").length;
            return (
              <li key={e}>
                <span>
                  {e}
                  <small>
                    {done} of {its.length} done
                  </small>
                </span>
                <i>
                  <i style={{ width: `${(done / its.length) * 100}%`, background: TONES[n % TONES.length] }} />
                </i>
              </li>
            );
          })}
          {!epics.length && <li>Give work items an epic to follow a larger goal here.</li>}
        </ul>
      </section>
      <section className="rap-bd-wide">
        <h2>Sprint velocity</h2>
        <p>{points ? "Story points" : "Estimated hours"} completed in each sprint.</p>
        {velocity.length ? (
          <ul className="rap-bd-velocity" aria-label="Sprint velocity">
            {velocity.map((v) => (
              <li key={v.id}>
                <span>
                  {v.done}/{v.all}
                  {points ? " pts" : "h"}
                </span>
                <i>
                  <i style={{ height: `${(v.all / top) * 100}%` }} />
                  <i style={{ height: `${(v.done / top) * 100}%` }} />
                </i>
                <small title={v.name}>{v.name}</small>
              </li>
            ))}
          </ul>
        ) : (
          <p className="rap-bd-none">Create a sprint in the backlog to see velocity.</p>
        )}
      </section>
    </div>
  );
}

const ZOOM = { Weeks: 34, Months: 14, Quarters: 5 } as const;

/** Dated work on a scrollable time axis: sprints, milestones, then items by epic. */
export function TimelineView({
  rows,
  sprints,
  detail,
  onOpen,
  onDue,
}: {
  rows: Issue[];
  sprints: Sprint[];
  detail: Detail;
  onOpen: (id: string) => void;
  onDue: (id: string, iso: string | null) => void;
}) {
  const [zoom, setZoom] = useState<keyof typeof ZOOM>("Months");
  const [closed, setClosed] = useState<Record<string, boolean>>({});
  const [now] = useState(() => new Date().setHours(0, 0, 0, 0));
  const px = ZOOM[zoom];
  const milestones = (detail.milestones ?? []).filter((m) => m.due_date);
  const dated = sprints.filter((s) => s.starts_on && s.ends_on);
  const times = [
    now - 14 * DAY,
    now + 60 * DAY,
    ...rows.flatMap((i) => (i.due ? [Date.parse(i.due), Math.min(Date.parse(i.created), Date.parse(i.due))] : [])),
    ...milestones.map((m) => Date.parse(m.due_date!)),
    ...dated.flatMap((s) => [Date.parse(s.starts_on!), Date.parse(s.ends_on!)]),
  ];
  const first = new Date(Math.max(Math.min(...times), now - 400 * DAY));
  first.setDate(1);
  first.setHours(0, 0, 0, 0);
  const days = Math.min(900, Math.ceil((Math.max(...times) - first.getTime()) / DAY) + 21);
  const months: { name: string; days: number }[] = [];
  for (let n = 0; n < days;) {
    const d = new Date(first.getFullYear(), first.getMonth() + months.length, 1);
    const len = Math.min(new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate(), days - n);
    months.push({ name: d.toLocaleDateString(undefined, { month: "long", year: "numeric" }), days: len });
    n += len;
  }
  const x = (t: number) => Math.max(0, Math.min(days, (t - first.getTime()) / DAY)) * px;
  // Open with today in view; on a phone the first of the month can be a screen away.
  const scroller = useRef<HTMLDivElement>(null);
  const today = x(now);
  useEffect(() => {
    const box = scroller.current;
    const names = box?.querySelector<HTMLElement>(".rap-bd-tl-name")?.offsetWidth ?? 0;
    if (box) box.scrollLeft = Math.max(0, today - (box.clientWidth - names) * 0.3);
  }, [today]);
  const epics = [...new Set(rows.map((i) => i.epic))].sort((a, b) => Number(!a) - Number(!b) || a.localeCompare(b));
  const row = (key: string, label: React.ReactNode, bar: React.ReactNode) => (
    <div key={key} className="rap-bd-tl-row">
      <div className="rap-bd-tl-name">{label}</div>
      <div className="rap-bd-tl-track" style={{ width: days * px }}>
        {bar}
      </div>
    </div>
  );
  return (
    <div className="rap-bd-timeline">
      <div className="rap-bd-tl-tools">
        <span>Bars run from the day an item was created to its due date.</span>
        <div role="group" aria-label="Zoom">
          {(Object.keys(ZOOM) as (keyof typeof ZOOM)[]).map((z) => (
            <button key={z} type="button" aria-pressed={zoom === z} onClick={() => setZoom(z)}>
              {z}
            </button>
          ))}
        </div>
      </div>
      <div ref={scroller} className="rap-bd-tl-scroll" tabIndex={0} role="region" aria-label="Timeline">
        <div className="rap-bd-tl-row is-head">
          <div className="rap-bd-tl-name">Work</div>
          <div className="rap-bd-tl-track" style={{ width: days * px }}>
            {months.map((m) => (
              <span key={m.name} style={{ width: m.days * px }}>
                {m.name}
              </span>
            ))}
          </div>
        </div>
        <div className="rap-bd-tl-body">
          <i className="rap-bd-tl-today" style={{ left: `calc(var(--tl-name) + ${x(now)}px)` }} title="Today" />
          {dated.length > 0 &&
            row(
              "sprints",
              <b>Sprints</b>,
              dated.map((s) => (
                <span
                  key={s.id}
                  className="rap-bd-tl-sprint"
                  data-status={s.status}
                  title={`${s.name}: ${shortDate(s.starts_on)} – ${shortDate(s.ends_on)}`}
                  style={{
                    left: x(Date.parse(s.starts_on!)),
                    width: Math.max(px, x(Date.parse(s.ends_on!)) - x(Date.parse(s.starts_on!))),
                  }}
                >
                  {s.name}
                </span>
              )),
            )}
          {milestones.length > 0 &&
            row(
              "milestones",
              <b>Milestones</b>,
              milestones.map((m) => (
                <span
                  key={m.id}
                  className="rap-bd-tl-mile"
                  title={`${m.title}: ${shortDate(m.due_date)}`}
                  style={{ left: x(Date.parse(m.due_date!)) }}
                >
                  <i />
                  {m.title}
                </span>
              )),
            )}
          {epics.map((e, n) => {
            const its = rows.filter((i) => i.epic === e);
            const name = e || "No epic";
            const due = its.filter((i) => i.due);
            const from = Math.min(...due.map((i) => Math.min(Date.parse(i.created), Date.parse(i.due!))));
            const to = Math.max(...due.map((i) => Date.parse(i.due!)));
            const tone = TONES[n % TONES.length];
            return (
              <div key={name}>
                {row(
                  `epic-${name}`,
                  <button
                    type="button"
                    aria-expanded={!closed[name]}
                    onClick={() => setClosed((c) => ({ ...c, [name]: !c[name] }))}
                  >
                    <Ic n="down" s={16} c={closed[name] ? "-rotate-90" : ""} />
                    <b>{name}</b>
                    <small>
                      {its.filter((i) => i.column === "done").length}/{its.length}
                    </small>
                  </button>,
                  due.length > 0 && (
                    <span
                      className="rap-bd-tl-epic"
                      style={{ left: x(from), width: Math.max(px, x(to) - x(from)), background: tone }}
                    />
                  ),
                )}
                {!closed[name] &&
                  its.map((i) => {
                    const start = i.due ? Math.min(Date.parse(i.created), Date.parse(i.due) - DAY) : 0;
                    return row(
                      i.id,
                      <>
                        <TypeIcon type={i.type} />
                        <button type="button" className="rap-bd-row-title" onClick={() => onOpen(i.id)}>
                          {i.title}
                        </button>
                      </>,
                      i.due ? (
                        <button
                          type="button"
                          className={cx("rap-bd-tl-bar", i.column === "done" && "is-done", isLate(i) && "is-late")}
                          style={{
                            left: x(start),
                            width: Math.max(px, x(Date.parse(i.due) + DAY) - x(start)),
                            borderColor: tone,
                          }}
                          title={`${i.title}: due ${shortDate(i.due)}`}
                          onClick={() => onOpen(i.id)}
                        >
                          {i.key} · {shortDate(i.due)}
                          {i.blockedBy.length > 0 &&
                            ` · after ${i.blockedBy.map((b) => rows.find((r) => r.id === b)?.key ?? "another item").join(", ")}`}
                        </button>
                      ) : (
                        <label className="rap-bd-tl-set" style={{ left: x(now) + 8 }}>
                          Set due date
                          <input
                            type="date"
                            aria-label={`Due date of ${i.key}`}
                            onChange={(ev) => ev.target.value && onDue(i.id, `${ev.target.value}T12:00:00Z`)}
                          />
                        </label>
                      ),
                    );
                  })}
              </div>
            );
          })}
          {!rows.length && (
            <p className="rap-bd-none">
              No work items to show. Create one with a due date, or clear the filters above.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

const dayKey = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

export function CalendarView({
  rows,
  detail,
  sprints,
  onOpen,
  onDue,
}: {
  rows: Issue[];
  detail: Detail;
  sprints: Sprint[];
  onOpen: (id: string) => void;
  onDue: (id: string, iso: string | null) => void;
}) {
  const [month, setMonth] = useState(() => new Date(new Date().getFullYear(), new Date().getMonth(), 1));
  const [drag, setDrag] = useState<string | null>(null);
  const [over, setOver] = useState("");
  const start = new Date(month);
  start.setDate(1 - ((month.getDay() + 6) % 7));
  const cells = Array.from(
    { length: 42 },
    (_, n) => new Date(start.getFullYear(), start.getMonth(), start.getDate() + n),
  );
  const weeks = cells[35].getMonth() === month.getMonth() ? cells : cells.slice(0, 35);
  const shift = (n: number) => setMonth(new Date(month.getFullYear(), month.getMonth() + n, 1));
  const on = (d: Date) => rows.filter((i) => i.due && dayKey(new Date(i.due)) === dayKey(d));
  const scheduled = rows
    .filter((i) => i.due && dayKey(new Date(i.due)).slice(0, 7) === dayKey(month).slice(0, 7))
    .sort((a, b) => a.due!.localeCompare(b.due!));
  const loose = rows.filter((i) => !i.due && i.column !== "done");
  const today = dayKey(new Date());
  return (
    <div className="rap-bd-calendar">
      <div>
        <header>
          <h2>{month.toLocaleDateString(undefined, { month: "long", year: "numeric" })}</h2>
          <button type="button" onClick={() => setMonth(new Date(new Date().getFullYear(), new Date().getMonth(), 1))}>
            Today
          </button>
          <button type="button" aria-label="Previous month" onClick={() => shift(-1)}>
            <Ic n="down" s={18} c="rotate-90" />
          </button>
          <button type="button" aria-label="Next month" onClick={() => shift(1)}>
            <Ic n="down" s={18} c="-rotate-90" />
          </button>
        </header>
        <div className="rap-bd-cal-grid">
          {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => (
            <b key={d}>{d}</b>
          ))}
          {weeks.map((d) => {
            const key = dayKey(d);
            return (
              <div
                key={key}
                className={cx(
                  "rap-bd-day",
                  d.getMonth() !== month.getMonth() && "is-out",
                  key === today && "is-today",
                  over === key && "is-over",
                )}
                onDragOver={(e) => {
                  e.preventDefault();
                  setOver(key);
                }}
                onDragLeave={() => setOver("")}
                onDrop={(e) => {
                  e.preventDefault();
                  if (drag) onDue(drag, `${key}T12:00:00Z`);
                  setDrag(null);
                  setOver("");
                }}
              >
                <time dateTime={key}>{d.getDate()}</time>
                {sprints
                  .filter((s) => s.ends_on && dayKey(new Date(s.ends_on)) === key)
                  .map((s) => (
                    <span key={s.id} className="rap-bd-cal-note" title={`${s.name} ends`}>
                      {s.name} ends
                    </span>
                  ))}
                {(detail.milestones ?? [])
                  .filter((m) => m.due_date && dayKey(new Date(m.due_date)) === key)
                  .map((m) => (
                    <span key={m.id} className="rap-bd-cal-note" title={`Milestone: ${m.title}`}>
                      ◆ {m.title}
                    </span>
                  ))}
                {on(d).map((i) => (
                  <button
                    key={i.id}
                    type="button"
                    draggable
                    onDragStart={() => setDrag(i.id)}
                    onClick={() => onOpen(i.id)}
                    className={cx("rap-bd-cal-item", i.column === "done" && "is-done", isLate(i) && "is-late")}
                    aria-label={i.title}
                    title={`${i.key} ${i.title}`}
                  >
                    <TypeIcon type={i.type} />
                    <span>{i.title}</span>
                  </button>
                ))}
              </div>
            );
          })}
        </div>
        {scheduled.length > 0 && (
          <ul className="rap-calendar-agenda" aria-label="Tasks due this month">
            {scheduled.map((i) => (
              <li key={i.id}>
                <button type="button" onClick={() => onOpen(i.id)}>
                  <time dateTime={dayKey(new Date(i.due!))}>
                    {new Date(i.due!).toLocaleDateString(undefined, { month: "short", day: "numeric" })}
                  </time>
                  <span>{i.title}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      <aside aria-label="Unscheduled work">
        <h2>Unscheduled</h2>
        <p>{loose.length ? "Drag an item to a day, or pick a date." : "Every open item has a due date."}</p>
        <ul>
          {loose.map((i) => (
            <li key={i.id} draggable onDragStart={() => setDrag(i.id)}>
              <TypeIcon type={i.type} />
              <button type="button" className="rap-bd-row-title" onClick={() => onOpen(i.id)}>
                {i.title}
              </button>
              <input
                type="date"
                aria-label={`Due date of ${i.key}`}
                onChange={(e) => e.target.value && onDue(i.id, `${e.target.value}T12:00:00Z`)}
              />
            </li>
          ))}
        </ul>
      </aside>
    </div>
  );
}
