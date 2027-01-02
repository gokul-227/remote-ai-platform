import { dateTime, useApi } from "../live";
import { useRef, useState } from "react";
import { Av, Btn, Ic, cx, useDialogFocus } from "../rap_kit";
import { PeoplePicker } from "../inbox/PeoplePicker";
import { addProjectMember } from "../ProjectPanels";
import {
  type Activity,
  type Detail,
  type Issue,
  PRIORITIES,
  PriorityIcon,
  type Sprint,
  StatusSelect,
  TYPES,
  TypeIcon,
  statusLabel,
} from "./kit";

const FIELD: Record<string, string> = {
  status: "the status",
  priority: "the priority",
  assigned_user_id: "the assignee",
  sprint_id: "the sprint",
  estimated_hours: "the estimate",
  story_points: "the story points",
  deadline: "the due date",
  item_type: "the type",
  labels: "the labels",
  milestone: "the epic",
  title: "the title",
  description: "the description",
};
const told = (a: Activity) => {
  if (a.action === "TASK_CREATED") return "created this item";
  if (a.action === "TASK_COMMENTED") return "commented";
  if (a.action === "TASK_DEPENDENCY_ADDED") return "linked an item that must finish first";
  const p = a.payload ?? {};
  const keys = Object.keys(p).filter((k) => k !== "task_id");
  if (keys.length === 1 && keys[0] === "status") return `changed the status to ${statusLabel(String(p.status))}`;
  return `changed ${keys.map((k) => FIELD[k] ?? k.replace(/_/g, " ")).join(", ") || "details"}`;
};

export function IssueDialog({
  i,
  rows,
  sprints,
  detail,
  activity,
  canAssign,
  me,
  subItems,
  onDelete,
  onClose,
  onOpen,
  onPatch,
  onComment,
  onLink,
  onWatch,
}: {
  i: Issue;
  rows: Issue[];
  sprints: Sprint[];
  detail: Detail;
  activity: Activity[];
  canAssign: boolean;
  me: { name: string; photo?: string | null };
  subItems: React.ReactNode;
  onDelete?: () => void;
  onClose: () => void;
  onOpen: (id: string) => void;
  onPatch: (body: Record<string, unknown>, ok?: string) => void;
  onComment: (text: string) => Promise<boolean>;
  onLink: (id: string) => void;
  onWatch: (on: boolean) => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  useDialogFocus(box, true, onClose);
  const [tab, setTab] = useState<"All" | "Comments" | "History">("All");
  const [text, setText] = useState("");
  const [edit, setEdit] = useState<string | null>(null);
  const [linking, setLinking] = useState(false);
  // "Someone else…" in the assignee list: add a connection to the board and give them the item in one go.
  const [picking, setPicking] = useState(false);
  const [pickError, setPickError] = useState("");
  const saved = useApi<{ watching: boolean }>(`/projects/tasks/${i.id}/watch`);
  const [watch, setWatch] = useState<boolean | null>(null);
  const watching = watch ?? saved.data?.watching ?? false;
  const people = detail.people ?? {};
  const name = (id?: string | null) => (id && people[id]?.full_name) || "A member";
  const comments = (detail.comments ?? []).filter((c) => c.task_id === i.id);
  const history = activity.filter(
    (a) =>
      (a.payload?.task_id === i.id && a.action !== "TASK_COMMENTED") ||
      (a.action === "TASK_CREATED" && a.payload?.title === i.title),
  );
  const stream = [
    ...(tab === "History"
      ? []
      : comments.map((c) => ({ id: c.id, at: c.created_at, who: c.author_id, text: c.content, note: "" }))),
    ...(tab === "Comments"
      ? []
      : history.map((a) => ({ id: a.id, at: a.created_at, who: a.actor_id, text: "", note: told(a) }))),
  ].sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
  // Who created the item and when it last changed both come from the project's activity log.
  const created = history.find((a) => a.action === "TASK_CREATED");
  const changed = [...history, ...activity.filter((a) => a.action === "TASK_COMMENTED" && a.payload?.task_id === i.id)]
    .map((a) => a.created_at)
    .sort()
    .at(-1);
  const [details, setDetails] = useState(true);
  const before = rows.filter((r) => i.blockedBy.includes(r.id));
  const after = rows.filter((r) => r.blockedBy.includes(i.id));
  const link = (r: Issue) => (
    <li key={r.id}>
      <TypeIcon type={r.type} />
      <button type="button" className="rap-bd-row-title" onClick={() => onOpen(r.id)}>
        <span className="rap-bd-key">{r.key}</span> {r.title}
      </button>
      <span className="rap-bd-pill" data-col={r.column}>
        {statusLabel(r.status)}
      </span>
    </li>
  );
  const blurText =
    (key: string, was: string, ok: string) => (e: React.FocusEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      const next = e.target.value.trim();
      if (next !== was && (next || key !== "title")) onPatch({ [key]: next || null }, ok);
    };
  return (
    <div className="rap-bd-scrim" onClick={onClose}>
      <div
        ref={box}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={i.title}
        className="rap-bd-issue"
        onClick={(e) => e.stopPropagation()}
      >
        <header>
          <nav aria-label="Work item path" className="rap-pg-path">
            {detail.project?.title && <span>{detail.project.title}</span>}
            {detail.project?.title && <span aria-hidden="true">/</span>}
            {i.epic && <span className="rap-bd-epic">{i.epic}</span>}
            {i.epic && <span aria-hidden="true">/</span>}
            <TypeIcon type={i.type} />
            <b>{i.key}</b>
          </nav>
          <span className="ml-auto flex gap-1">
            <button
              type="button"
              className="rap-bd-btn"
              aria-pressed={watching}
              onClick={() => {
                setWatch(!watching);
                onWatch(!watching);
              }}
            >
              {watching ? "Watching" : "Watch"}
            </button>
            {onDelete && (
              <button type="button" onClick={onDelete}>
                Delete task
              </button>
            )}
            <button type="button" aria-label="Close" className="rap-bd-x" onClick={onClose}>
              <Ic n="x" s={20} />
            </button>
          </span>
        </header>
        <div className="rap-bd-issue-body">
          <div>
            <textarea
              key={`t${i.id}${i.version}`}
              className="rap-bd-issue-title"
              aria-label="Title"
              rows={1}
              defaultValue={i.title}
              onBlur={blurText("title", i.title, "Title saved")}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  e.currentTarget.blur();
                }
              }}
            />
            <h3>Description</h3>
            {edit === null ? (
              <button
                type="button"
                className={cx("rap-bd-desc", !i.description && "is-empty")}
                onClick={() => setEdit(i.description)}
              >
                {i.description || "Add a description…"}
              </button>
            ) : (
              <div className="rap-bd-edit">
                <textarea
                  autoFocus
                  rows={6}
                  aria-label="Description"
                  value={edit}
                  onChange={(e) => setEdit(e.target.value)}
                />
                <div>
                  <Btn
                    sm
                    onClick={() => {
                      onPatch({ description: edit.trim() || null }, "Description saved");
                      setEdit(null);
                    }}
                  >
                    Save
                  </Btn>
                  <Btn sm v="gray" onClick={() => setEdit(null)}>
                    Cancel
                  </Btn>
                </div>
              </div>
            )}
            {subItems}
            <div className="rap-bd-links">
              <h3>Linked work items</h3>
              {before.length > 0 && <p>is blocked by</p>}
              <ul>{before.map(link)}</ul>
              {after.length > 0 && <p>blocks</p>}
              <ul>{after.map(link)}</ul>
              {linking ? (
                <select
                  autoFocus
                  aria-label="Item that must finish first"
                  value=""
                  onChange={(e) => {
                    onLink(e.target.value);
                    setLinking(false);
                  }}
                  onBlur={() => setLinking(false)}
                >
                  <option value="" disabled>
                    Choose the item that must finish first…
                  </option>
                  {rows
                    .filter((r) => r.id !== i.id && !i.blockedBy.includes(r.id))
                    .map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.key} {r.title}
                      </option>
                    ))}
                </select>
              ) : (
                <button type="button" className="rap-bd-add" onClick={() => setLinking(true)}>
                  <Ic n="link" s={16} /> Link an item that must finish first
                </button>
              )}
            </div>
            <div className="rap-bd-act-head">
              <h3>Activity</h3>
              <div role="tablist" aria-label="Activity">
                {(["All", "Comments", "History"] as const).map((t) => (
                  <button key={t} type="button" role="tab" aria-selected={tab === t} onClick={() => setTab(t)}>
                    {t}
                  </button>
                ))}
              </div>
            </div>
            {tab !== "History" && (
              <form
                className="rap-bd-comment"
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (text.trim() && (await onComment(text.trim()))) setText("");
                }}
              >
                <Av name={me.name} s={32} src={me.photo} />
                <textarea
                  aria-label="Add a comment"
                  rows={text ? 3 : 1}
                  placeholder="Add a comment…"
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                />
                {text.trim() && (
                  <button type="submit" className="rap-bd-btn is-primary">
                    Save
                  </button>
                )}
              </form>
            )}
            <ul className="rap-bd-stream">
              {stream.map((s) => (
                <li key={s.id}>
                  <Av name={name(s.who)} s={32} src={s.who ? people[s.who]?.avatar_url : null} />
                  <div>
                    <p>
                      <b>{name(s.who)}</b> {s.note} <small>{dateTime(s.at)}</small>
                    </p>
                    {s.text && <p className="whitespace-pre-line">{s.text}</p>}
                  </div>
                </li>
              ))}
              {!stream.length && <li className="rap-bd-none">No {tab === "History" ? "history" : "comments"} yet.</li>}
            </ul>
          </div>
          <aside>
            <div className="rap-pg-statusrow">
              <StatusSelect i={i} full onChange={(status) => onPatch({ status })} />
            </div>
            <section>
              <h3>
                <button type="button" aria-expanded={details} onClick={() => setDetails(!details)}>
                  Details
                  <Ic n="down" s={16} c={details ? "" : "-rotate-90"} />
                </button>
              </h3>
              {details && (
                <>
                  <label>
                    <span>Assignee</span>
                    {canAssign ? (
                      <select
                        aria-label="Assignee"
                        value={i.assigneeId ?? ""}
                        onChange={(e) =>
                          e.target.value === "__add"
                            ? setPicking(true)
                            : onPatch({ assigned_user_id: e.target.value || null })
                        }
                      >
                        <option value="">Unassigned</option>
                        {[...new Set([...(detail.member_ids ?? []), ...(i.assigneeId ? [i.assigneeId] : [])])].map(
                          (m) => (
                            <option key={m} value={m}>
                              {name(m)}
                            </option>
                          ),
                        )}
                        {detail.project?.id && <option value="__add">Someone else…</option>}
                      </select>
                    ) : (
                      <b>{i.assignee}</b>
                    )}
                  </label>
                  {pickError && (
                    <p role="alert" className="rap-pg-muted">
                      {pickError}
                    </p>
                  )}
                  {picking && detail.project?.id && (
                    <PeoplePicker
                      title="Add to this board and assign?"
                      action="Add & Assign"
                      connectedOnly
                      exclude={detail.member_ids ?? []}
                      onClose={() => setPicking(false)}
                      onPick={async (p) => {
                        setPicking(false);
                        setPickError("");
                        try {
                          await addProjectMember(detail.project!.id, p.id);
                          onPatch({ assigned_user_id: p.id }, `${p.name} joined the board and has this item.`);
                        } catch {
                          setPickError(`Couldn’t add ${p.name} to the board. Try again from People on this project.`);
                        }
                      }}
                    />
                  )}
                  <div className="rap-pg-field">
                    <span>Reporter</span>
                    {created?.actor_id ? (
                      <b>
                        <Av name={name(created.actor_id)} s={24} src={people[created.actor_id]?.avatar_url} />
                        {name(created.actor_id)}
                      </b>
                    ) : (
                      <b className="rap-pg-muted">Not recorded</b>
                    )}
                  </div>
                  <label>
                    <span>
                      Priority <PriorityIcon priority={i.priority} />
                    </span>
                    <select
                      aria-label="Priority"
                      value={i.priority}
                      onChange={(e) => onPatch({ priority: e.target.value })}
                    >
                      {PRIORITIES.map(([v, l]) => (
                        <option key={v} value={v}>
                          {l}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    <span>Type</span>
                    <select
                      aria-label="Work item type"
                      value={i.type}
                      onChange={(e) => onPatch({ item_type: e.target.value })}
                    >
                      {TYPES.map(([v, l]) => (
                        <option key={v} value={v}>
                          {l}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    <span>Sprint</span>
                    <select
                      aria-label="Sprint"
                      value={i.sprintId ?? ""}
                      onChange={(e) => onPatch({ sprint_id: e.target.value || null }, "Sprint updated")}
                    >
                      <option value="">Backlog</option>
                      {sprints
                        .filter((s) => s.status !== "COMPLETED" || s.id === i.sprintId)
                        .map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.name}
                          </option>
                        ))}
                    </select>
                  </label>
                  <label>
                    <span>Epic</span>
                    <input
                      key={`e${i.id}${i.version}`}
                      aria-label="Epic"
                      list="rap-bd-epic-names"
                      placeholder="None"
                      defaultValue={i.epic}
                      onBlur={blurText("milestone", i.epic, "Epic saved")}
                    />
                  </label>
                  <label>
                    <span>Labels</span>
                    <input
                      key={`l${i.id}${i.version}`}
                      aria-label="Labels, comma separated"
                      placeholder="None"
                      defaultValue={i.labels.join(", ")}
                      onBlur={(e) => {
                        const next = e.target.value
                          .split(",")
                          .map((l) => l.trim())
                          .filter(Boolean);
                        if (next.join() !== i.labels.join()) onPatch({ labels: next }, "Labels saved");
                      }}
                    />
                  </label>
                  <label>
                    <span>Due date</span>
                    <input
                      type="date"
                      key={`d${i.id}${i.version}`}
                      aria-label="Due date"
                      defaultValue={i.due?.slice(0, 10) ?? ""}
                      onChange={(e) => {
                        if (e.target.value !== (i.due?.slice(0, 10) ?? ""))
                          onPatch(
                            { deadline: e.target.value ? `${e.target.value}T12:00:00Z` : null },
                            "Due date saved",
                          );
                      }}
                    />
                  </label>
                  <label>
                    <span>Story points</span>
                    <input
                      key={`p${i.id}${i.version}`}
                      aria-label="Story points"
                      type="number"
                      inputMode="numeric"
                      min="0"
                      max="100"
                      step="1"
                      placeholder="None"
                      defaultValue={i.points ?? ""}
                      onBlur={(e) => {
                        const value = e.target.value === "" ? null : Number(e.target.value);
                        if (value === i.points) return;
                        // Half points or more than 100 are not saved; put back what is stored.
                        if (e.target.validity.valid) onPatch({ story_points: value }, "Story points saved");
                        else e.target.value = i.points === null ? "" : String(i.points);
                      }}
                    />
                  </label>
                  <label>
                    <span>Estimate (hours)</span>
                    <input
                      key={`h${i.id}${i.version}`}
                      aria-label="Estimate hours"
                      type="number"
                      min="0"
                      step="0.25"
                      placeholder="None"
                      defaultValue={i.hours || ""}
                      onBlur={(e) => {
                        const value = e.target.value === "" ? null : Number(e.target.value);
                        if (value !== (i.hours || null) && (value === null || (Number.isFinite(value) && value >= 0)))
                          onPatch({ estimated_hours: value }, "Estimate updated");
                      }}
                    />
                  </label>
                </>
              )}
            </section>
            <p className="rap-bd-dates">
              Created {dateTime(i.created)}
              {changed && (
                <>
                  <br />
                  Updated {dateTime(changed)}
                </>
              )}
              {i.completed && (
                <>
                  <br />
                  Completed {dateTime(i.completed)}
                </>
              )}
            </p>
          </aside>
        </div>
        <datalist id="rap-bd-epic-names">
          {[...new Set(rows.map((r) => r.epic).filter(Boolean))].map((e) => (
            <option key={e} value={e} />
          ))}
        </datalist>
      </div>
    </div>
  );
}
