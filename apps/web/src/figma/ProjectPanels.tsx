import { type FormEvent, useState } from "react";
import api, { extractErrorMessage } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { type Activity, COLUMNS, type Issue, type Limits, activityText, shortDate, statusLabel } from "./boards/kit";
import { displayName, goRoute, useApi } from "./live";
import { Av, Btn, Ic, Tag, inputCls } from "./rap_kit";
import { ErrorState, LoadingState } from "./rap_workkit";

/** The Members, Activity and Settings tabs of a project. */

const PROJECT_STATUSES = ["CREATED", "PLANNING", "ACTIVE", "REVIEW", "COMPLETED", "CANCELLED"];
export const projectStatus = (s: string) => {
  const text = s.toLowerCase().replace(/_/g, " ");
  return text === "review" ? "In review" : text.charAt(0).toUpperCase() + text.slice(1);
};

export type Person = {
  full_name?: string | null;
  headline?: string | null;
  avatar_url?: string | null;
  engineer_profile_id?: string | null;
};
export type People = Record<string, Person>;

/** A quiet "nothing here yet" block that fills its card. */
export function Nothing({ icon, title, children }: { icon: string; title: string; children?: React.ReactNode }) {
  return (
    <div className="rap-pg-nothing">
      <span aria-hidden="true">
        <Ic n={icon} s={24} />
      </span>
      <b>{title}</b>
      {children && <p>{children}</p>}
    </div>
  );
}

export function MembersPanel({ ids, people, items }: { ids: string[]; people: People; items: Issue[] }) {
  const { user } = useAuth();
  const [q, setQ] = useState("");
  const name = (id: string) => displayName(people[id]);
  const shown = ids
    .filter((id) => `${name(id)} ${people[id]?.headline ?? ""}`.toLowerCase().includes(q.trim().toLowerCase()))
    .sort((a, b) => name(a).localeCompare(name(b)));
  return (
    <section className="rap-pg-panel" aria-label="Members">
      <header>
        <div>
          <h2>
            Members <span>{ids.length}</span>
          </h2>
          <p>People join when the project is created or when they accept a task offer.</p>
        </div>
        {ids.length > 0 && (
          <label className="rap-bd-search">
            <Ic n="search" s={16} />
            <input
              type="search"
              aria-label="Search members"
              placeholder="Search members"
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
          </label>
        )}
      </header>
      {shown.length > 0 ? (
        <ul className="rap-pg-people">
          {shown.map((id) => {
            const open = items.filter((i) => i.assigneeId === id && i.column !== "done").length;
            const profile = people[id]?.engineer_profile_id;
            return (
              <li key={id}>
                <Av name={name(id)} s={60} src={people[id]?.avatar_url} />
                <div>
                  <p>
                    <b>{name(id)}</b> {id === user?.id && <Tag>You</Tag>}
                  </p>
                  {people[id]?.headline && <p>{people[id].headline}</p>}
                  <p>{open ? `${open} open ${open === 1 ? "item" : "items"}` : "No open items"}</p>
                </div>
                {profile && (
                  <Btn v="gray" onClick={() => goRoute(`engineer/${encodeURIComponent(profile)}`)}>
                    View profile
                  </Btn>
                )}
              </li>
            );
          })}
        </ul>
      ) : (
        <Nothing icon="users" title={ids.length ? "Nobody matches that search" : "No members yet"}>
          {ids.length ? "Try another name." : "Offer a task to a professional and they join when they accept."}
        </Nothing>
      )}
    </section>
  );
}

const KINDS: [label: string, test: RegExp][] = [
  ["All activity", /./],
  ["Work items", /^(TASK|WORK|AI_WORK)/],
  ["Sprints", /^SPRINT/],
  ["Project", /^(PROJECT|MILESTONE|AI_PLAN|PAYMENT)/],
];
const day = (iso: string) => {
  const date = new Date(iso);
  const days = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(iso).setHours(0, 0, 0, 0)) / 86_400_000);
  return days === 0 ? "Today" : days === 1 ? "Yesterday" : date.toLocaleDateString(undefined, { dateStyle: "full" });
};

export function ActivityPanel({
  projectId,
  people,
  items,
  onOpen,
}: {
  projectId: string;
  people: People;
  items: Issue[];
  onOpen: (id: string) => void;
}) {
  const { user } = useAuth();
  const [limit, setLimit] = useState(50);
  const [kind, setKind] = useState(0);
  const query = useApi<Activity[]>(`/projects/${projectId}/activity`, { limit });
  // Asking for more is a new request: keep what is on screen until it arrives.
  const [kept, setKept] = useState<Activity[]>([]);
  const list = query.data ?? kept;
  const shown = list.filter((a) => KINDS[kind][1].test(a.action));
  const days = [...new Set(shown.map((a) => day(a.created_at)))];
  const who = (id: string | null) =>
    id && id === user?.id ? "You" : id && people[id] ? displayName(people[id]) : "A member";
  return (
    <section className="rap-pg-panel" aria-label="Activity">
      <header>
        <div>
          <h2>Activity</h2>
          <p>Everything that changed in this project, newest first.</p>
        </div>
        <select
          aria-label="Show activity"
          className="rap-bd-filter"
          value={kind}
          onChange={(e) => setKind(Number(e.target.value))}
        >
          {KINDS.map(([label], i) => (
            <option key={label} value={i}>
              {label}
            </option>
          ))}
        </select>
      </header>
      {query.loading && !list.length && <LoadingState label="Loading activity…" />}
      {!!query.error && !list.length && <ErrorState title="We couldn't load the activity." onRetry={query.reload} />}
      {days.map((d) => (
        <div key={d} className="rap-pg-day">
          <h3>{d}</h3>
          <ul>
            {shown
              .filter((a) => day(a.created_at) === d)
              .map((a) => {
                const p = a.payload ?? {};
                const item = items.find(
                  (i) => i.id === p.task_id || (a.action === "TASK_CREATED" && i.title === p.title),
                );
                const status = typeof p.status === "string" ? p.status : "";
                const about = [p.name, item ? "" : p.title].find((x) => typeof x === "string" && x) as
                  string | undefined;
                return (
                  <li key={a.id}>
                    <Av name={who(a.actor_id)} s={40} src={a.actor_id ? people[a.actor_id]?.avatar_url : null} />
                    <div>
                      <p>
                        <b>{who(a.actor_id)}</b> {activityText(a.action)}{" "}
                        {item && (
                          <button type="button" onClick={() => onOpen(item.id)}>
                            {item.key} {item.title}
                          </button>
                        )}
                        {about && <b>{about}</b>}
                        {status && (
                          <> to {a.action === "PROJECT_STATUS_UPDATED" ? projectStatus(status) : statusLabel(status)}</>
                        )}
                      </p>
                      <time dateTime={a.created_at}>
                        {new Date(a.created_at).toLocaleTimeString(undefined, { timeStyle: "short" })}
                      </time>
                    </div>
                  </li>
                );
              })}
          </ul>
        </div>
      ))}
      {query.data && !shown.length && (
        <Nothing icon="history" title="Nothing here yet">
          Changes to work items, sprints and the project appear here.
        </Nothing>
      )}
      {query.data?.length === limit && limit < 200 && (
        <Btn
          v="gray"
          full
          onClick={() => {
            setKept(query.data ?? []);
            setLimit(200);
          }}
        >
          Show older activity
        </Btn>
      )}
    </section>
  );
}

export type Settings = { title: string; status: string; key?: string | null; wip_limits?: Limits | null };

export function SettingsPanel({
  projectId,
  project,
  example,
  onSaved,
  onDelete,
}: {
  projectId: string;
  project: Settings;
  /** Number of an existing item, to show what a key looks like. */
  example: string;
  onSaved: () => void;
  onDelete?: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [told, setTold] = useState<{ at: string; text: string; bad?: boolean } | null>(null);
  const [key, setKey] = useState(project.key ?? "");
  const [limits, setLimits] = useState(() =>
    Object.fromEntries(COLUMNS.map((c) => [c[2], String(project.wip_limits?.[c[2]] ?? "")])),
  );
  const save = async (at: string, request: () => Promise<unknown>, done: string) => {
    setBusy(true);
    setTold(null);
    try {
      await request();
      setTold({ at, text: done });
      onSaved();
    } catch (error) {
      setTold({ at, text: extractErrorMessage(error, "Could not save. Please try again."), bad: true });
    } finally {
      setBusy(false);
    }
  };
  const settings = (at: string, body: Record<string, unknown>, done: string) =>
    save(at, () => api.patch(`/projects/${projectId}/settings`, body), done);
  const changed = COLUMNS.filter((c) => limits[c[2]] !== String(project.wip_limits?.[c[2]] ?? ""));
  const result = (at: string) =>
    told?.at === at && (
      <p role={told.bad ? "alert" : "status"} className="rap-pg-result" data-bad={told.bad || undefined}>
        {told.text}
      </p>
    );
  return (
    <div className="rap-pg-settings">
      <section className="rap-pg-panel" aria-label="Project key">
        <header>
          <div>
            <h2>Project key</h2>
            <p>The short name in front of every item number, like {`${key || "WEB"}-${example}`}.</p>
          </div>
        </header>
        <form
          onSubmit={(e: FormEvent) => {
            e.preventDefault();
            void settings("key", { key }, `Key saved. Items now start with ${key}.`);
          }}
        >
          <label>
            Key
            <input
              className={inputCls}
              value={key}
              required
              minLength={2}
              maxLength={10}
              pattern="[A-Z][A-Z0-9]+"
              title="2 to 10 letters and numbers, starting with a letter"
              autoCapitalize="characters"
              autoComplete="off"
              spellCheck={false}
              onChange={(e) => setKey(e.target.value.toUpperCase())}
            />
          </label>
          <small>
            2 to 10 letters and numbers, starting with a letter. Changing it renames every item; changing the project
            name does not.
          </small>
          {result("key")}
          <button type="submit" className="rap-bd-btn is-primary" disabled={busy || key === (project.key ?? "")}>
            Save key
          </button>
        </form>
      </section>
      <section className="rap-pg-panel" aria-label="Project status">
        <header>
          <div>
            <h2>Status</h2>
            <p>Where the project is now. Every change is kept in Activity.</p>
          </div>
        </header>
        <form onSubmit={(e) => e.preventDefault()}>
          <label>
            Status
            <select
              className={inputCls}
              value={project.status}
              disabled={busy}
              onChange={(e) => {
                const status = e.target.value;
                void save(
                  "status",
                  () => api.patch(`/projects/${projectId}/status`, { status }),
                  `Project marked ${projectStatus(status).toLowerCase()}.`,
                );
              }}
            >
              {PROJECT_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {projectStatus(s)}
                </option>
              ))}
            </select>
          </label>
          <small>Cancelling a project does not end its contracts.</small>
          {result("status")}
        </form>
      </section>
      <section className="rap-pg-panel is-wide" aria-label="Column limits">
        <header>
          <div>
            <h2>Column limits</h2>
            <p>
              The most items you want in a column at once. The board warns when a column goes over; people can still
              move items. Leave a box empty for no limit.
            </p>
          </div>
        </header>
        <form
          onSubmit={(e: FormEvent) => {
            e.preventDefault();
            const body = Object.fromEntries(changed.map((c) => [c[2], limits[c[2]] ? Number(limits[c[2]]) : null]));
            void settings("limits", { wip_limits: body }, "Column limits saved.");
          }}
        >
          <div className="rap-pg-limits">
            {COLUMNS.map((c) => (
              <label key={c[0]}>
                {c[1]}
                <input
                  className={inputCls}
                  type="number"
                  inputMode="numeric"
                  min="1"
                  max="100"
                  step="1"
                  placeholder="No limit"
                  value={limits[c[2]]}
                  onChange={(e) => setLimits({ ...limits, [c[2]]: e.target.value })}
                />
              </label>
            ))}
          </div>
          <small>From 1 to 100. Blocked items count as To do.</small>
          {result("limits")}
          <button type="submit" className="rap-bd-btn is-primary" disabled={busy || !changed.length}>
            Save limits
          </button>
        </form>
      </section>
      {onDelete && (
        <section className="rap-pg-panel is-wide" aria-label="Delete project">
          <header>
            <div>
              <h2>Delete this project</h2>
              <p>
                Removes the board and its work items for everyone in the project. Contracts and shared files are kept.
              </p>
            </div>
          </header>
          <Btn v="danger" onClick={onDelete}>
            Delete project
          </Btn>
        </section>
      )}
    </div>
  );
}

/** What this project is, beside every tab. */
export function AboutProject({
  project,
  figures,
}: {
  project: Settings & { description: string; created_at: string };
  figures: [icon: string, label: string, n: number][];
}) {
  return (
    <aside className="rap-pg-about" aria-label="About this project">
      <section className="rap-pg-panel">
        <h2>About</h2>
        <p className="whitespace-pre-line">{project.description}</p>
        <dl>
          <dt>Key</dt>
          <dd>{project.key ?? "Not set"}</dd>
          <dt>Status</dt>
          <dd>{projectStatus(project.status)}</dd>
          <dt>Created</dt>
          <dd>{shortDate(project.created_at)}</dd>
        </dl>
      </section>
      <section className="rap-pg-panel">
        <h2>At a glance</h2>
        <ul>
          {figures.map(([icon, label, n]) => (
            <li key={label}>
              <Ic n={icon} s={20} /> {label} <b>{n}</b>
            </li>
          ))}
        </ul>
      </section>
    </aside>
  );
}
