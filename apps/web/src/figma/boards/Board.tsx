import { useState } from "react";
import { Btn, Ic, cx } from "../rap_kit";
import {
  Assignee,
  COLUMNS,
  type Issue,
  type Limits,
  PRIORITIES,
  Points,
  PriorityIcon,
  type Sprint,
  TypeIcon,
  isLate,
  priorityLabel,
  shortDate,
  sumPoints,
  usesPoints,
} from "./kit";

export type GroupBy = "none" | "assignee" | "epic" | "priority";

/** Splits the board into swimlanes. */
export function lanes(rows: Issue[], by: GroupBy): { name: string; rows: Issue[] }[] {
  if (by === "none") return [{ name: "", rows }];
  const name = (i: Issue) =>
    by === "assignee" ? i.assignee : by === "epic" ? i.epic || "No epic" : priorityLabel(i.priority);
  const order = PRIORITIES.map((p) => p[1]);
  const last = ["Unassigned", "No epic"];
  return [...new Set(rows.map(name))]
    .sort((a, b) =>
      by === "priority"
        ? order.indexOf(a) - order.indexOf(b)
        : Number(last.includes(a)) - Number(last.includes(b)) || a.localeCompare(b),
    )
    .map((n) => ({ name: n, rows: rows.filter((i) => name(i) === n) }));
}

function IssueCard({
  i,
  onOpen,
  onMove,
  onDrag,
}: {
  i: Issue;
  onOpen: () => void;
  onMove: (status: string) => void;
  onDrag: (id: string | null) => void;
}) {
  return (
    <article
      className="rap-bd-card"
      draggable
      onDragStart={(e) => {
        e.dataTransfer?.setData("text/plain", i.id);
        onDrag(i.id);
      }}
      onDragEnd={() => onDrag(null)}
      aria-label={`${i.key} ${i.title}`}
    >
      <button type="button" className="rap-bd-card-title" onClick={onOpen}>
        {i.title}
      </button>
      {(i.epic || i.status === "BLOCKED" || i.labels.length > 0) && (
        <div className="rap-bd-chips">
          {i.status === "BLOCKED" && <span data-tone="blocked">Blocked</span>}
          {i.epic && <span data-tone="epic">{i.epic}</span>}
          {i.labels.slice(0, 3).map((l) => (
            <span key={l}>{l}</span>
          ))}
        </div>
      )}
      {i.due && (
        <p className={cx("rap-bd-due", isLate(i) && "is-late")}>
          <Ic n="calendar" s={13} /> {shortDate(i.due)}
        </p>
      )}
      <footer>
        <TypeIcon type={i.type} />
        <span className={cx("rap-bd-key", i.column === "done" && "line-through")}>{i.key}</span>
        <select
          className="rap-bd-move"
          aria-label={`Move ${i.key}`}
          value={i.column}
          onChange={(e) => onMove(COLUMNS.find((c) => c[0] === e.target.value)![2])}
        >
          {COLUMNS.map((c) => (
            <option key={c[0]} value={c[0]}>
              {c[1]}
            </option>
          ))}
        </select>
        {i.hours > 0 && (
          <span className="rap-bd-hours" title="Estimate">
            {i.hours}h
          </span>
        )}
        <Points i={i} />
        <PriorityIcon priority={i.priority} />
        <Assignee i={i} />
      </footer>
    </article>
  );
}

/** Count in a column head. With a limit it reads "4/3" and says when there is too much in progress. */
function ColumnCount({ shown, total, limit }: { shown: number; total: number; limit?: number }) {
  if (!limit) return <span>{shown}</span>;
  const over = total - limit;
  return (
    <>
      <span title={`${total} in this column, limit ${limit}`}>
        {total}/{limit}
      </span>
      {over > 0 && (
        <em className="rap-pg-over">
          <Ic n="flag" s={12} /> {over} over limit
        </em>
      )}
    </>
  );
}

export function BoardView({
  rows,
  scope = rows,
  limits,
  by,
  sprint,
  onOpen,
  onStatus,
  onCreate,
  onComplete,
  startAdding = false,
}: {
  /** An empty board opens with the first task's box ready in To do. */
  startAdding?: boolean;
  rows: Issue[];
  /** Everything on this board before filters; limits count this, so a filter never hides an overload. */
  scope?: Issue[];
  limits?: Limits | null;
  by: GroupBy;
  sprint?: Sprint;
  onOpen: (id: string) => void;
  onStatus: (id: string, status: string) => void;
  onCreate: (title: string, status: string) => Promise<boolean>;
  onComplete: (s: Sprint) => void;
}) {
  const [drag, setDrag] = useState<string | null>(null);
  const [over, setOver] = useState("");
  const [adding, setAdding] = useState(() => (startAdding && by === "none" ? "/todo" : ""));
  const [title, setTitle] = useState("");
  const [closed, setClosed] = useState<Record<string, boolean>>({});
  const [now] = useState(() => Date.now());
  const left = sprint?.ends_on ? Math.ceil((new Date(sprint.ends_on).getTime() - now) / 86_400_000) : null;
  const groups = lanes(rows, by);
  const held = (column: string) => scope.filter((i) => i.column === column).length;
  const isOver = (c: (typeof COLUMNS)[number]) => !!limits?.[c[2]] && held(c[0]) > limits[c[2]];
  return (
    <>
      {sprint && (
        <div className="rap-bd-sprintbar">
          <div className="min-w-0">
            <b>{sprint.name}</b>
            <span>
              {[
                sprint.starts_on && sprint.ends_on
                  ? `${shortDate(sprint.starts_on)} – ${shortDate(sprint.ends_on)}`
                  : "",
                left === null ? "" : left < 0 ? "past its end date" : `${left} ${left === 1 ? "day" : "days"} left`,
                usesPoints(scope)
                  ? `${sumPoints(scope.filter((i) => i.column === "done"))} of ${sumPoints(scope)} points done`
                  : "",
                sprint.goal ?? "",
              ]
                .filter(Boolean)
                .join(" · ")}
            </span>
          </div>
          {sprint.status === "ACTIVE" && (
            <Btn v="gray" sm onClick={() => onComplete(sprint)}>
              Complete sprint
            </Btn>
          )}
        </div>
      )}
      <div className="rap-bd-board" role="group" aria-label="Board">
        <div className="rap-bd-cols rap-bd-heads">
          {COLUMNS.map((c) => (
            <h2 key={c[0]} data-col={c[0]} className={cx(isOver(c) && "is-over-limit")}>
              {c[1]}{" "}
              <ColumnCount
                shown={rows.filter((i) => i.column === c[0]).length}
                total={held(c[0])}
                limit={limits?.[c[2]]}
              />
              {c[0] === "done" && <Ic n="check" s={14} c="rap-pg-donemark" />}
            </h2>
          ))}
        </div>
        {groups.map((g) => (
          <section key={g.name || "all"} aria-label={g.name || undefined} className="rap-bd-lane">
            {g.name && (
              <button
                type="button"
                className="rap-bd-lane-head"
                aria-expanded={!closed[g.name]}
                onClick={() => setClosed((c) => ({ ...c, [g.name]: !c[g.name] }))}
              >
                <Ic n="down" s={16} c={closed[g.name] ? "-rotate-90" : ""} />
                <b>{g.name}</b>
                <span>
                  {g.rows.length} {g.rows.length === 1 ? "item" : "items"}
                </span>
              </button>
            )}
            {!closed[g.name] && (
              <div className="rap-bd-cols">
                {COLUMNS.map((c) => {
                  const id = `${g.name}/${c[0]}`;
                  return (
                    <div
                      key={c[0]}
                      data-col={c[0]}
                      className={cx("rap-bd-col", over === id && "is-over", isOver(c) && "is-over-limit")}
                      onDragOver={(e) => {
                        e.preventDefault();
                        setOver(id);
                      }}
                      onDragLeave={() => setOver("")}
                      onDrop={(e) => {
                        e.preventDefault();
                        const moved = rows.find((i) => i.id === drag);
                        if (moved && moved.column !== c[0]) onStatus(moved.id, c[2]);
                        setDrag(null);
                        setOver("");
                      }}
                    >
                      <p className="rap-bd-col-name">
                        {c[1]}{" "}
                        <ColumnCount
                          shown={g.rows.filter((i) => i.column === c[0]).length}
                          total={held(c[0])}
                          limit={limits?.[c[2]]}
                        />
                      </p>
                      {g.rows
                        .filter((i) => i.column === c[0])
                        .map((i) => (
                          <IssueCard
                            key={i.id}
                            i={i}
                            onOpen={() => onOpen(i.id)}
                            onMove={(s) => onStatus(i.id, s)}
                            onDrag={setDrag}
                          />
                        ))}
                      {adding === id ? (
                        <form
                          className="rap-bd-quick"
                          onSubmit={async (e) => {
                            e.preventDefault();
                            if (title.trim() && (await onCreate(title.trim(), c[2]))) setTitle("");
                          }}
                        >
                          <textarea
                            autoFocus
                            rows={2}
                            aria-label={`New item in ${c[1]}`}
                            placeholder="What needs to be done?"
                            value={title}
                            onChange={(e) => setTitle(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter" && !e.shiftKey) {
                                e.preventDefault();
                                e.currentTarget.form?.requestSubmit();
                              }
                              if (e.key === "Escape") setAdding("");
                            }}
                          />
                          <div>
                            <button type="submit">Create</button>
                            <button type="button" onClick={() => setAdding("")}>
                              Cancel
                            </button>
                          </div>
                        </form>
                      ) : (
                        c[0] !== "done" && (
                          <button
                            type="button"
                            className="rap-bd-add"
                            onClick={() => {
                              setTitle("");
                              setAdding(id);
                            }}
                          >
                            <Ic n="plus" s={16} /> Create
                          </button>
                        )
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        ))}
      </div>
    </>
  );
}
