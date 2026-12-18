import { Av, Ic } from "../rap_kit";

/** A work item as the board screens use it, built from the API's task. */
export type Issue = {
  id: string;
  key: string;
  title: string;
  type: string;
  priority: string;
  assignee: string;
  assigneeId: string | null;
  photo?: string | null;
  hours: number;
  column: string;
  status: string;
  epic: string;
  description: string;
  completed?: string | null;
  created: string;
  due?: string | null;
  labels: string[];
  version?: number;
  sprintId: string | null;
  blockedBy: string[];
};
export type Sprint = {
  id: string;
  name: string;
  goal?: string | null;
  status: string;
  starts_on?: string | null;
  ends_on?: string | null;
};
export type Person = { full_name?: string | null; avatar_url?: string | null };
type Task = {
  id: string;
  title: string;
  description?: string | null;
  milestone?: string | null;
  status?: string | null;
  assigned_user_id?: string | null;
  priority?: string | null;
  item_type?: string | null;
  labels?: string[] | null;
  sprint_id?: string | null;
  version?: number;
  deadline?: string | null;
  estimated_hours?: number | null;
  completed_at?: string | null;
  created_at: string;
};
export type Detail = {
  project?: { id: string; title: string; description?: string; status?: string };
  tasks?: Task[];
  milestones?: { id: string; title: string; status: string; due_date?: string | null }[];
  dependencies?: { task_id: string; depends_on_task_id: string }[];
  comments?: { id: string; task_id: string; author_id: string; content: string; created_at: string }[];
  people?: Record<string, Person>;
  member_ids?: string[];
};
export type Activity = {
  id: string;
  actor_id: string | null;
  action: string;
  payload?: Record<string, unknown> | null;
  created_at: string;
};

export const COLUMNS: [key: string, label: string, status: string][] = [
  ["todo", "To do", "TODO"],
  ["prog", "In progress", "IN_PROGRESS"],
  ["rev", "In review", "REVIEW"],
  ["done", "Done", "COMPLETED"],
];
export const STATUSES: [string, string][] = [
  ["TODO", "To do"],
  ["IN_PROGRESS", "In progress"],
  ["BLOCKED", "Blocked"],
  ["REVIEW", "In review"],
  ["COMPLETED", "Done"],
];
export const PRIORITIES: [string, string][] = [
  ["URGENT", "Urgent"],
  ["HIGH", "High"],
  ["MEDIUM", "Medium"],
  ["LOW", "Low"],
];
export const TYPES: [string, string][] = [
  ["STORY", "Story"],
  ["TASK", "Task"],
  ["BUG", "Bug"],
  ["EPIC", "Epic"],
];
const COLUMN_OF: Record<string, string> = {
  TODO: "todo",
  BLOCKED: "todo",
  IN_PROGRESS: "prog",
  REVIEW: "rev",
  COMPLETED: "done",
};
export const statusLabel = (s: string) => STATUSES.find((x) => x[0] === s)?.[1] ?? "To do";
export const priorityLabel = (s: string) => PRIORITIES.find((x) => x[0] === s)?.[1] ?? "Medium";

/** A short project key from the project name, as a planning tool shows it ("Booking app relaunch" → "BAR"). */
export function projectKey(title?: string | null): string {
  const words = (title ?? "").toUpperCase().match(/[A-Z0-9]+/g) ?? [];
  const key = words.length > 1 ? words.map((w) => w[0]).join("") : (words[0] ?? "").slice(0, 3);
  return key.slice(0, 4) || "T";
}

export function toIssues(d?: Detail): Issue[] {
  const people = d?.people ?? {};
  const prefix = d?.project ? projectKey(d.project.title) : "T";
  return (d?.tasks ?? []).map((t, i) => {
    const raw = (t.status || "TODO").toUpperCase();
    const status = COLUMN_OF[raw] ? raw : raw === "DONE" ? "COMPLETED" : "TODO";
    const person = t.assigned_user_id ? people[t.assigned_user_id] : undefined;
    const priority = (t.priority || "MEDIUM").toUpperCase();
    return {
      id: t.id,
      key: `${prefix}-${i + 1}`,
      title: t.title,
      type: (t.item_type || "TASK").toUpperCase(),
      priority: priority === "CRITICAL" ? "URGENT" : priority,
      assignee: person?.full_name || (t.assigned_user_id ? "Member" : "Unassigned"),
      assigneeId: t.assigned_user_id ?? null,
      photo: person?.avatar_url,
      hours: t.estimated_hours || 0,
      column: COLUMN_OF[status],
      status,
      epic: t.milestone || "",
      description: t.description || "",
      completed: t.completed_at,
      created: t.created_at,
      due: t.deadline,
      labels: Array.isArray(t.labels) ? t.labels : [],
      version: t.version,
      sprintId: t.sprint_id ?? null,
      blockedBy: (d?.dependencies ?? []).filter((x) => x.task_id === t.id).map((x) => x.depends_on_task_id),
    };
  });
}

export const DAY = 86_400_000;
export const shortDate = (iso?: string | Date | null) =>
  iso ? new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short" }) : "";
export const isLate = (i: Issue) => !!i.due && i.column !== "done" && new Date(i.due).getTime() < Date.now() - DAY;
export const sumHours = (rows: Issue[]) => Math.round(rows.reduce((n, i) => n + i.hours, 0) * 100) / 100;

const TYPE_ICON: Record<string, string> = { BUG: "bug", STORY: "bookmark", EPIC: "bolt", TASK: "check" };
export function TypeIcon({ type }: { type: string }) {
  const label = TYPES.find((t) => t[0] === type)?.[1] ?? "Task";
  return (
    <span className="rap-bd-type" data-type={type} role="img" aria-label={label} title={label}>
      <Ic n={TYPE_ICON[type] ?? "check"} s={12} />
    </span>
  );
}
export function PriorityIcon({ priority }: { priority: string }) {
  const label = `${priorityLabel(priority)} priority`;
  return (
    <span className="rap-bd-pri" data-pri={priority} role="img" aria-label={label} title={label}>
      {priority === "MEDIUM" ? (
        <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true">
          <path d="M2 6h12M2 10h12" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        </svg>
      ) : (
        <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true">
          <path
            d={
              priority === "LOW"
                ? "M3 6l5 5 5-5"
                : priority === "URGENT"
                  ? "M3 8l5-5 5 5M3 13l5-5 5 5"
                  : "M3 10l5-5 5 5"
            }
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      )}
    </span>
  );
}
export function Assignee({ i, s = 24 }: { i: Issue; s?: number }) {
  return i.assigneeId ? (
    <span title={i.assignee} className="inline-flex">
      <Av name={i.assignee} s={s} src={i.photo} />
    </span>
  ) : (
    <span
      className="rap-bd-nobody"
      style={{ width: s, height: s }}
      role="img"
      aria-label="Unassigned"
      title="Unassigned"
    >
      <Ic n="user" s={Math.round(s * 0.6)} />
    </span>
  );
}
export function StatusSelect({ i, onChange, full }: { i: Issue; onChange: (status: string) => void; full?: boolean }) {
  return (
    <select
      className={full ? "rap-bd-status is-full" : "rap-bd-status"}
      data-col={i.status === "BLOCKED" ? "blocked" : i.column}
      aria-label={full ? "Status" : `Status of ${i.key}`}
      value={i.status}
      onClick={(e) => e.stopPropagation()}
      onChange={(e) => onChange(e.target.value)}
    >
      {STATUSES.map(([v, l]) => (
        <option key={v} value={v}>
          {l}
        </option>
      ))}
    </select>
  );
}
/** To do / In progress / Done totals in hours, as on a sprint header. */
export function Totals({ rows }: { rows: Issue[] }) {
  return (
    <span className="rap-bd-totals">
      {(
        [
          ["todo", "To do", ["todo"]],
          ["prog", "In progress", ["prog", "rev"]],
          ["done", "Done", ["done"]],
        ] as const
      ).map(([key, label, cols]) => {
        const hours = sumHours(rows.filter((i) => (cols as readonly string[]).includes(i.column)));
        return (
          <span key={key} data-col={key} title={`${label}: ${hours} hours`} aria-label={`${label}: ${hours} hours`}>
            {hours}h
          </span>
        );
      })}
    </span>
  );
}
