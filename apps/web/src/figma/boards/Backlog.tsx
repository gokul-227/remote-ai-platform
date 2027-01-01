import { useState } from "react";
import { Nothing } from "./Nothing";
import { Btn, Field, Ic, Modal, cx, inputCls } from "../rap_kit";
import {
  Assignee,
  type Issue,
  Points,
  PriorityIcon,
  type Sprint,
  StatusSelect,
  Totals,
  TypeIcon,
  isLate,
  shortDate,
} from "./kit";

export type SprintDraft = { name: string; goal: string; starts_on: string; ends_on: string };

export function BacklogView({
  rows,
  sprints,
  onOpen,
  onStatus,
  onSprint,
  onCreate,
  onCreateSprint,
  onStart,
  onComplete,
}: {
  rows: Issue[];
  sprints: Sprint[];
  onOpen: (id: string) => void;
  onStatus: (id: string, status: string) => void;
  /** Moves items into a sprint, or to the backlog with null. */
  onSprint: (ids: string[], sprint: string | null) => void;
  onCreate: (title: string, sprint: string | null) => Promise<boolean>;
  onCreateSprint: (s: SprintDraft) => Promise<boolean>;
  onStart: (s: Sprint) => void;
  onComplete: (s: Sprint) => void;
}) {
  const [picked, setPicked] = useState<string[]>([]);
  const [drag, setDrag] = useState<string | null>(null);
  const [over, setOver] = useState("");
  const [closed, setClosed] = useState<Record<string, boolean>>({ done: true });
  const [adding, setAdding] = useState("");
  const [title, setTitle] = useState("");
  const [draft, setDraft] = useState<SprintDraft | null>(null);
  const open = sprints
    .filter((s) => s.status !== "COMPLETED")
    .sort((a, b) => Number(b.status === "ACTIVE") - Number(a.status === "ACTIVE"));
  const active = open.some((s) => s.status === "ACTIVE");
  const known = new Set(open.map((s) => s.id));
  const loose = rows.filter((i) => !(i.sprintId && known.has(i.sprintId)));
  const groups: { id: string; name: string; sprint?: Sprint; rows: Issue[] }[] = [
    ...open.map((s) => ({ id: s.id, name: s.name, sprint: s, rows: rows.filter((i) => i.sprintId === s.id) })),
    { id: "backlog", name: "Backlog", rows: loose.filter((i) => i.column !== "done") },
    { id: "done", name: "Completed", rows: loose.filter((i) => i.column === "done") },
  ];
  const move = (ids: string[], group: string) => {
    if (ids.length) onSprint(ids, group === "backlog" ? null : group);
    setPicked([]);
  };
  const newSprint = () => {
    const iso = (d: Date) => d.toISOString().slice(0, 10);
    setDraft({
      name: `Sprint ${sprints.length + 1}`,
      goal: "",
      starts_on: iso(new Date()),
      ends_on: iso(new Date(Date.now() + 14 * 86_400_000)),
    });
  };
  return (
    <div className="rap-bd-backlog">
      {picked.length > 0 && (
        <div className="rap-bd-bulk" role="region" aria-label="Selected items">
          <b>{picked.length} selected</b>
          <select aria-label="Move selected items" value="" onChange={(e) => move(picked, e.target.value)}>
            <option value="" disabled>
              Move to…
            </option>
            {open.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
            <option value="backlog">Backlog</option>
          </select>
          <button type="button" onClick={() => setPicked([])}>
            Clear
          </button>
        </div>
      )}
      {groups.map((g) => (
        <section
          key={g.id}
          aria-label={g.name}
          className={cx("rap-bd-group", over === g.id && "is-over")}
          onDragOver={(e) => {
            if (g.id === "done") return;
            e.preventDefault();
            setOver(g.id);
          }}
          onDragLeave={() => setOver("")}
          onDrop={(e) => {
            e.preventDefault();
            setOver("");
            if (!drag || g.id === "done" || g.rows.some((i) => i.id === drag)) return;
            move(picked.includes(drag) ? picked : [drag], g.id);
            setDrag(null);
          }}
        >
          <header>
            <button
              type="button"
              aria-expanded={!closed[g.id]}
              aria-label={`${closed[g.id] ? "Show" : "Hide"} ${g.name}`}
              onClick={() => setClosed((c) => ({ ...c, [g.id]: !c[g.id] }))}
            >
              <Ic n="down" s={18} c={closed[g.id] ? "-rotate-90" : ""} />
            </button>
            <h2>{g.name}</h2>
            {g.sprint?.status === "ACTIVE" && <span className="rap-bd-live">Active</span>}
            <span className="rap-bd-sub">
              {g.sprint?.starts_on && g.sprint.ends_on
                ? `${shortDate(g.sprint.starts_on)} – ${shortDate(g.sprint.ends_on)} · `
                : ""}
              {g.rows.length} {g.rows.length === 1 ? "item" : "items"}
            </span>
            <span className="ml-auto flex items-center gap-2">
              {g.id !== "done" && <Totals rows={g.rows} />}
              {g.sprint?.status === "PLANNED" && (
                <Btn
                  sm
                  v={active ? "gray" : "primary"}
                  disabled={active || !g.rows.length}
                  onClick={() => onStart(g.sprint!)}
                >
                  Start sprint
                </Btn>
              )}
              {g.sprint?.status === "ACTIVE" && (
                <Btn sm v="gray" onClick={() => onComplete(g.sprint!)}>
                  Complete sprint
                </Btn>
              )}
              {g.id === "backlog" && (
                <Btn sm v="gray" onClick={newSprint}>
                  Create sprint
                </Btn>
              )}
            </span>
          </header>
          {!closed[g.id] && (
            <>
              {g.sprint?.goal && <p className="rap-bd-goal">{g.sprint.goal}</p>}
              <ul>
                {g.rows.map((i) => (
                  <li
                    key={i.id}
                    draggable
                    onDragStart={(e) => {
                      e.dataTransfer?.setData("text/plain", i.id);
                      setDrag(i.id);
                    }}
                    onDragEnd={() => setDrag(null)}
                    className={cx("rap-bd-row", picked.includes(i.id) && "is-picked")}
                  >
                    <input
                      type="checkbox"
                      aria-label={`Select ${i.key}`}
                      checked={picked.includes(i.id)}
                      onChange={(e) =>
                        setPicked((p) => (e.target.checked ? [...p, i.id] : p.filter((x) => x !== i.id)))
                      }
                    />
                    <TypeIcon type={i.type} />
                    <span className={cx("rap-bd-key", i.column === "done" && "line-through")}>{i.key}</span>
                    <button type="button" className="rap-bd-row-title" onClick={() => onOpen(i.id)}>
                      {i.title}
                    </button>
                    {i.epic && (
                      <span className="rap-bd-epic" title={i.epic}>
                        {i.epic}
                      </span>
                    )}
                    {i.due && (
                      <span className={cx("rap-bd-due", isLate(i) && "is-late")}>
                        <Ic n="calendar" s={13} /> {shortDate(i.due)}
                      </span>
                    )}
                    <StatusSelect i={i} onChange={(s) => onStatus(i.id, s)} />
                    <span className="rap-pg-estimate">
                      {i.hours > 0 && (
                        <span className="rap-bd-hours" title="Estimate">
                          {i.hours}h
                        </span>
                      )}
                      <Points i={i} />
                    </span>
                    <PriorityIcon priority={i.priority} />
                    <Assignee i={i} />
                  </li>
                ))}
              </ul>
              {!g.rows.length && g.id === "backlog" && (
                <Nothing art="backlog" title="Your backlog is empty">
                  <p>Add the next piece of work below.</p>
                </Nothing>
              )}
              {!g.rows.length && g.id !== "backlog" && (
                <p className="rap-bd-drop">
                  {g.sprint
                    ? "Plan this sprint: drag items here, or select them and choose Move to."
                    : "Finished work appears here."}
                </p>
              )}
              {g.id !== "done" &&
                (adding === g.id ? (
                  <form
                    className="rap-bd-quickrow"
                    onSubmit={async (e) => {
                      e.preventDefault();
                      if (title.trim() && (await onCreate(title.trim(), g.sprint ? g.id : null))) setTitle("");
                    }}
                  >
                    <input
                      autoFocus
                      aria-label={`New item in ${g.name}`}
                      placeholder="What needs to be done?"
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      onKeyDown={(e) => e.key === "Escape" && setAdding("")}
                    />
                    <button type="submit">Create</button>
                    <button type="button" onClick={() => setAdding("")}>
                      Cancel
                    </button>
                  </form>
                ) : (
                  <button
                    type="button"
                    className="rap-bd-add"
                    onClick={() => {
                      setTitle("");
                      setAdding(g.id);
                    }}
                  >
                    <Ic n="plus" s={16} /> Create
                  </button>
                ))}
            </>
          )}
        </section>
      ))}
      <Modal open={!!draft} onClose={() => setDraft(null)} title="Create sprint">
        {draft && (
          <form
            className="space-y-3"
            onSubmit={async (e) => {
              e.preventDefault();
              if (draft.name.trim() && (await onCreateSprint(draft))) setDraft(null);
            }}
          >
            <Field label="Sprint name">
              <input
                className={inputCls}
                required
                maxLength={120}
                value={draft.name}
                onChange={(e) => setDraft({ ...draft, name: e.target.value })}
              />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Start date">
                <input
                  type="date"
                  className={inputCls}
                  value={draft.starts_on}
                  onChange={(e) => setDraft({ ...draft, starts_on: e.target.value })}
                />
              </Field>
              <Field label="End date">
                <input
                  type="date"
                  className={inputCls}
                  min={draft.starts_on}
                  value={draft.ends_on}
                  onChange={(e) => setDraft({ ...draft, ends_on: e.target.value })}
                />
              </Field>
            </div>
            <Field label="Sprint goal">
              <textarea
                rows={3}
                className={cx(inputCls, "h-auto py-2")}
                placeholder="What should be true when this sprint ends?"
                value={draft.goal}
                onChange={(e) => setDraft({ ...draft, goal: e.target.value })}
              />
            </Field>
            <div className="flex justify-end gap-2">
              <button type="button" className="rap-bd-btn" onClick={() => setDraft(null)}>
                Cancel
              </button>
              <button type="submit" className="rap-bd-btn is-primary">
                Create sprint
              </button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
