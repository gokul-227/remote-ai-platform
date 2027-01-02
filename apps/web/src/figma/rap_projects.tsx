import { useState } from "react";
import { sure } from "./sure";
import { ErrorState, LoadingState } from "./rap_workkit";
import { ProjectWorkspace } from "./ProjectWorkspace";
import api, { extractErrorMessage } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { OrgSetup } from "./OrgSetup";
import { ProjectReports } from "./ProjectReports";
import { ActivityPanel, addProjectMember } from "./ProjectPanels";
import { PeoplePicker } from "./inbox/PeoplePicker";
import { useApi, dateTime, goRoute, isMember, statusOf } from "./live";
import { Ic, Av, Btn, Card, Modal, cx, Field, inputCls, Notice, TableScroll, TitleBand } from "./rap_kit";
import { BacklogView, type SprintDraft } from "./boards/Backlog";
import { BoardView, type GroupBy } from "./boards/Board";
import { Nothing } from "./boards/Nothing";
import { IssueDialog } from "./boards/IssueDialog";
import { useBackToClose } from "./boards/useBackToClose";
import { CalendarView, ListView, SummaryView, TimelineView } from "./boards/Views";
import {
  type Activity,
  type Detail,
  PRIORITIES,
  type Sprint,
  TYPES,
  projectKey,
  statusLabel,
  toIssues,
} from "./boards/kit";

const VIEWS: [key: string, label: string, icon: string][] = [
  ["summary", "Summary", "globe"],
  ["board", "Board", "columns"],
  ["activity", "Activity", "clock"],
  ["backlog", "Backlog", "list"],
  ["timeline", "Timeline", "timeline"],
  ["calendar", "Calendar", "calendar"],
  ["issues", "List", "layers"],
  ["reports", "Reports", "trend"],
  ["releases", "Releases", "tag"],
  ["workspace", "Team and resources", "users"],
];
// The project menu, grouped the way planning tools group it.
const PLANNING = ["summary", "timeline", "backlog", "board", "activity", "calendar", "issues", "reports", "releases"];
const NO_FILTERS = { people: [] as string[], type: "", priority: "", label: "", epic: "", sprint: "" };
const EMPTY = {
  title: "",
  desc: "",
  pri: "MEDIUM",
  ep: "",
  type: "TASK",
  labels: "",
  who: "",
  sprint: "",
  due: "",
  hours: "",
  points: "",
};

export function Projects({ initial = "workspace" }: { initial?: string } = {}) {
  const { user } = useAuth();
  const company = isMember(user);
  const list = useApi<{ id: string; title: string; status?: string; key?: string | null }[]>(user ? "/projects" : null);
  const projects = list.data ?? [];
  const [pidSel, setPidState] = useState<string | null>(() => {
    const id = window.location.hash.split("/")[1]?.split("?")[0];
    return id && /^[0-9a-f-]{36}$/i.test(id) ? id : null;
  });
  // The open project lives in the address, so a reload or a shared link opens the same board.
  const setPid = (id: string | null) => {
    setPidState(id);
    const root = window.location.hash.replace(/^#/, "").split(/[/?]/)[0] || "projects";
    if (id) window.history.replaceState(null, "", `#${root}/${id}`);
  };
  const [wsTab, setWsTab] = useState<string | undefined>(undefined);
  const [more, setMore] = useState(false);
  const [adding, setAdding] = useState(false);
  const pid = pidSel || projects[0]?.id || null;
  const dq = useApi<Detail>(pid ? `/projects/${pid}` : null);
  const sprintsQ = useApi<Sprint[]>(pid ? `/projects/${pid}/sprints` : null);
  const activityQ = useApi<Activity[]>(pid ? `/projects/${pid}/activity` : null, { limit: 200 });
  const [page, setPage] = useState(initial);
  const [side, setSide] = useState(true);
  const [openId, setOpenId] = useState<string | null>(() =>
    new URLSearchParams(window.location.hash.split("?")[1]).get("item"),
  );
  const [create, setCreate] = useState(false);
  const [newProject, setNewProject] = useState(false);
  const [nt, setNt] = useState(EMPTY);
  const [np, setNp] = useState({ title: "", desc: "" });
  const [q, setQ] = useState("");
  const [f, setF] = useState(NO_FILTERS);
  const [group, setGroup] = useState<GroupBy>("none");
  // A dropped card stays where it was dropped while the change is being saved.
  const [moving, setMoving] = useState<Record<string, string>>({});
  const [ending, setEnding] = useState<Sprint | null>(null);
  const [risk, setRisk] = useState("");
  const [riskOpen, setRiskOpen] = useState(false);
  const [aiOpen, setAiOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [missingOrg, setNeedsOrg] = useState(false);
  // Members create boards without an organization: the first one opens a private personal
  // workspace (owner decision 2026-12-20). Only an explicit "organization required" answer gates.
  const needsOrg = missingOrg;
  const d = dq.data;
  const sprints = Array.isArray(sprintsQ.data) ? sprintsQ.data : [];
  const activity = Array.isArray(activityQ.data) ? activityQ.data : [];
  const COLUMN: Record<string, string> = {
    TODO: "todo",
    BLOCKED: "todo",
    IN_PROGRESS: "prog",
    REVIEW: "rev",
    COMPLETED: "done",
  };
  const all = toIssues(d).map((i) => (moving[i.id] ? { ...i, status: moving[i.id], column: COLUMN[moving[i.id]] } : i));
  const active = sprints.find((s) => s.status === "ACTIVE");
  const needle = q.trim().toLowerCase();
  const shown = all.filter(
    (i) =>
      (!needle ||
        `${i.key} ${i.title} ${i.assignee} ${i.epic} ${i.type} ${i.labels.join(" ")}`.toLowerCase().includes(needle)) &&
      (!f.people.length || f.people.includes(i.assigneeId ?? "none")) &&
      (!f.type || i.type === f.type) &&
      (!f.priority || i.priority === f.priority) &&
      (!f.label || i.labels.includes(f.label)) &&
      (!f.epic || i.epic === f.epic),
  );
  // Like any sprint board: the active sprint by default, everything when there is none.
  const boardScope = f.sprint || (active && all.some((i) => i.sprintId === active.id) ? active.id : "all");
  const onBoard = boardScope === "all" ? shown : shown.filter((i) => i.sprintId === boardScope);
  const open = all.find((i) => i.id === openId) || null;
  useBackToClose(!!open, () => setOpenId(null), "item");
  const people = d?.people ?? {};
  const memberIds = d?.member_ids ?? [];
  const name = (id?: string | null) => (id && people[id]?.full_name) || "Member";
  const faces = [...new Set(all.map((i) => i.assigneeId).filter((x): x is string => !!x))];
  const epics = [...new Set(all.map((i) => i.epic).filter(Boolean))];
  const labels = [...new Set(all.flatMap((i) => i.labels))].sort();
  const reload = () => {
    dq.reload();
    sprintsQ.reload();
    activityQ.reload();
  };
  const act = async (fn: () => Promise<unknown>, ok?: string) => {
    try {
      await fn();
      reload();
      if (ok) setNotice(ok);
      return true;
    } catch (e) {
      setNotice(extractErrorMessage(e, "That didn't work. Please try again."));
      return false;
    }
  };
  // Edits carry the version they were made against; a 409 means someone else changed it first.
  const patch = (id: string, body: Record<string, unknown>, ok?: string) =>
    act(() => {
      const v = all.find((x) => x.id === id)?.version;
      return api.patch(`/projects/tasks/${id}`, v ? { ...body, expected_version: v } : body);
    }, ok);
  const setStatus = async (id: string, status: string) => {
    setMoving((m) => ({ ...m, [id]: status }));
    const ok = await patch(id, { status }, "Task moved");
    // Keep the new place until the reload shows it; a refused move goes straight back.
    setTimeout(() => setMoving((m) => Object.fromEntries(Object.entries(m).filter(([k]) => k !== id))), ok ? 1500 : 0);
  };
  const setDue = (id: string, deadline: string | null) => void patch(id, { deadline }, "Due date saved");
  const addTask = (body: Record<string, unknown>) =>
    act(() => api.post("/projects/tasks", { project_id: pid, ...body }), "Task created");
  const add = async () => {
    if (!nt.title.trim() || !pid) {
      setNotice("Enter a summary.");
      return;
    }
    const done = await addTask({
      title: nt.title.trim(),
      description: nt.desc.trim() || undefined,
      priority: nt.pri,
      item_type: nt.type,
      labels: nt.labels
        .split(",")
        .map((l) => l.trim())
        .filter(Boolean),
      milestone: nt.ep.trim() || undefined,
      assigned_user_id: nt.who || undefined,
      sprint_id: nt.sprint || undefined,
      deadline: nt.due ? `${nt.due}T12:00:00Z` : undefined,
      estimated_hours: nt.hours ? Number(nt.hours) : undefined,
      story_points: nt.points ? Number(nt.points) : undefined,
    });
    if (!done) return;
    setNt(EMPTY);
    setCreate(false);
  };
  const addSprint = (s: SprintDraft) =>
    act(
      () =>
        api.post(`/projects/${pid}/sprints`, {
          name: s.name.trim(),
          goal: s.goal.trim() || undefined,
          starts_on: s.starts_on ? `${s.starts_on}T00:00:00Z` : undefined,
          ends_on: s.ends_on ? `${s.ends_on}T23:59:00Z` : undefined,
        }),
      "Sprint created",
    );
  const addProject = () => {
    // A silent no-op on a missing description left members stuck in the dialog:
    // ask for a name, and let the description default to it.
    if (!np.title.trim()) {
      setNotice("Enter a project name.");
      return;
    }
    void (async () => {
      try {
        const r = await api.post("/projects", {
          title: np.title.trim(),
          description: np.desc.trim() || np.title.trim(),
        });
        list.reload();
        setPid(r.data.id);
        setPage("board");
        setNewProject(false);
        setNp({ title: "", desc: "" });
        setNotice("Project created");
      } catch (e) {
        // Projects belong to an organisation page; say so and offer the way there.
        const msg = extractErrorMessage(e, "That didn't work. Please try again.");
        if (/company profile required/i.test(msg)) {
          setNewProject(false);
          setNeedsOrg(true);
        } else setNotice(msg);
      }
    })();
  };
  const analyse = async () => {
    if (!pid) return;
    setBusy(true);
    try {
      const r = await api.post(`/projects/${pid}/ai/risk-analysis`);
      const p = r.data?.payload || r.data;
      setRisk(
        p?.summary ||
          (p?.risks || [])
            .map((x: { description?: string; title?: string } | string) =>
              typeof x === "string" ? `• ${x}` : `• ${x.description || x.title}`,
            )
            .join("\n") ||
          "No significant risks found.",
      );
    } catch (e) {
      setRisk(extractErrorMessage(e, "AI analysis is unavailable right now."));
    } finally {
      setBusy(false);
    }
  };
  const share = async () => {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/#projects/${pid}`);
      setNotice("Board link copied");
    } catch {
      setNotice("Copy the page address to share this board");
    }
  };
  const projectDialog = needsOrg ? (
    <Modal open={newProject} onClose={() => setNewProject(false)} title="Create project">
      <OrgSetup what="Project boards" />
    </Modal>
  ) : (
    <Modal open={newProject} onClose={() => setNewProject(false)} title="Create project">
      <div className="space-y-3">
        <Field label="Project name">
          <input value={np.title} onChange={(e) => setNp({ ...np, title: e.target.value })} className={inputCls} />
        </Field>
        <Field label="Description">
          <textarea
            rows={3}
            value={np.desc}
            onChange={(e) => setNp({ ...np, desc: e.target.value })}
            className={cx(inputCls, "h-auto py-2")}
          />
        </Field>
      </div>
      <div className="mt-5 flex justify-end gap-2">
        <Btn v="gray" onClick={() => setNewProject(false)}>
          Cancel
        </Btn>
        <Btn v="primary" onClick={addProject}>
          Create
        </Btn>
      </div>
    </Modal>
  );

  if (!user)
    return (
      <div className="p-10 text-center">
        <h2>Sign in to see your projects</h2>
        <Btn
          c="mt-4"
          onClick={() => {
            goRoute("login");
          }}
        >
          Sign in
        </Btn>
      </div>
    );
  if (list.loading && !list.data) return <LoadingState label="Loading projects…" />;
  if (list.error && !list.data)
    return (
      <div className="v2-page">
        <ErrorState title="We couldn't load your projects." onRetry={list.reload} />
      </div>
    );

  const title = VIEWS.find((v) => v[0] === page)?.[1] ?? "Projects";
  if (!projects.length)
    return (
      <div className="rap-pj-start">
        <TitleBand title="Projects" tone="violet" art="projects" />
        {needsOrg ? (
          <OrgSetup what="Project boards" />
        ) : company ? (
          <form
            className="rap-pj-start-form"
            onSubmit={(e) => {
              e.preventDefault();
              addProject();
            }}
          >
            <label htmlFor="rap-pj-name">Name your first project</label>
            <div>
              <input
                id="rap-pj-name"
                required
                maxLength={200}
                placeholder="For example: Mobile app"
                value={np.title}
                onChange={(e) => setNp({ ...np, title: e.target.value })}
              />
              <button type="submit" className="rap-pj-primary">
                <Ic n="plus" s={18} /> Create project
              </button>
            </div>
            <p>It stays private until you add people. You can add tasks straight away.</p>
          </form>
        ) : (
          <div className="rap-pj-start-form">
            <p>Projects you’re added to, or whose tasks you accept, appear here.</p>
            <Btn onClick={() => goRoute("taskmarket")}>View task offers</Btn>
          </div>
        )}
        <Notice text={notice} onDismiss={() => setNotice("")} />
      </div>
    );

  const weeks = Array.from({ length: 8 }, (_, i) => {
    const s = new Date();
    s.setDate(s.getDate() - (7 - i) * 7);
    return s;
  });
  const perWeek = (when: (i: (typeof all)[number]) => string | null | undefined) =>
    weeks.map(
      (w, n) =>
        all.filter((x) => {
          const t = when(x);
          return !!t && new Date(t) >= w && (n === 7 || new Date(t) < weeks[n + 1]);
        }).length,
    );
  const created = perWeek((i) => i.created);
  const completed = perWeek((i) => i.completed);
  const peak = Math.max(1, ...created, ...completed);
  const filtered = !!q || JSON.stringify(f) !== JSON.stringify(NO_FILTERS);
  const select = (key: "type" | "priority" | "label" | "epic", label: string, options: [string, string][]) =>
    options.length > 0 && (
      <select
        aria-label={label}
        className={cx("rap-bd-filter", f[key] && "is-on")}
        value={f[key]}
        onChange={(e) => setF({ ...f, [key]: e.target.value })}
      >
        <option value="">{label}</option>
        {options.map(([v, l]) => (
          <option key={v} value={v}>
            {l}
          </option>
        ))}
      </select>
    );
  const viewButton = ([key, label, icon]: (typeof VIEWS)[number]) => (
    <button
      key={key}
      type="button"
      aria-current={page === key ? "page" : undefined}
      onClick={() => {
        setWsTab(undefined);
        setPage(key);
      }}
    >
      <Ic n={icon} s={18} />
      {label}
    </button>
  );
  const switcher = (label: string) => (
    <select
      aria-label={label}
      value={pid || ""}
      onChange={(e) => {
        setPid(e.target.value);
        setRisk("");
        setF(NO_FILTERS);
      }}
    >
      {projects.map((p) => (
        <option key={p.id} value={p.id}>
          {p.title}
        </option>
      ))}
    </select>
  );
  const removeProject = async () => {
    if (!(await sure("Delete this project?", "Delete project", "Its board and tasks are removed for everyone.")))
      return;
    try {
      await api.delete(`/projects/${pid}`);
      setPid(null);
      list.reload();
      goRoute("projects");
      setNotice("Project deleted");
    } catch (e) {
      setNotice(extractErrorMessage(e, "Could not delete the project."));
    }
  };
  // The create form asks for a summary; who and which sprint sit beside it, the rest is optional.
  const pickers: ["type" | "pri" | "who" | "sprint", string, [string, string][]][] = [
    ["who", "Assignee", [["", "Unassigned"], ...memberIds.map((m): [string, string] => [m, name(m)])]],
    [
      "sprint",
      "Sprint",
      [
        ["", "Backlog"],
        ...sprints.filter((s) => s.status !== "COMPLETED").map((s): [string, string] => [s.id, s.name]),
      ],
    ],
    ["type", "Type", TYPES],
    ["pri", "Priority", PRIORITIES],
  ];
  const pickerField = ([key, label, options]: (typeof pickers)[number]) => (
    <Field key={key} label={label}>
      <select value={nt[key]} onChange={(e) => setNt({ ...nt, [key]: e.target.value })} className={inputCls}>
        {options.map(([v, l]) => (
          <option key={v} value={v}>
            {l}
          </option>
        ))}
      </select>
    </Field>
  );
  const detailsOpen = !!(nt.desc || nt.due || nt.points || nt.hours || nt.labels || nt.ep);
  const listed = projects.find((p) => p.id === pid);
  const pkey = d?.project?.key || listed?.key || projectKey(d?.project?.title ?? listed?.title);
  return (
    <div className={cx("rap-project-page", !side && "is-wide")}>
      <div className={cx("rap-bd", !side && "is-wide")}>
        {side && (
          <aside className="rap-bd-side" aria-label="Project">
            <div className="rap-bd-project">
              <span className="rap-bd-badge" aria-hidden="true">
                {pkey.slice(0, 2)}
              </span>
              <span className="rap-pg-switch">
                {switcher("Project")}
                <small>Software project · {pkey}</small>
              </span>
            </div>
            <nav aria-label="Project views" className="rap-pg-menu">
              <p>Planning</p>
              {VIEWS.filter((v) => PLANNING.includes(v[0])).map(viewButton)}
              <p>Development</p>
              <button type="button" onClick={() => goRoute("repos")}>
                <Ic n="code" s={18} />
                Code
              </button>
              <button type="button" onClick={() => goRoute("quality")}>
                <Ic n="shieldcheck" s={18} />
                Code review
              </button>
              <p>Project</p>
              {VIEWS.filter((v) => !PLANNING.includes(v[0])).map(viewButton)}
            </nav>
            {company && (
              <button type="button" className="rap-bd-add" onClick={() => setNewProject(true)}>
                <Ic n="plus" s={16} /> New project
              </button>
            )}
          </aside>
        )}
        <div className="rap-bd-main">
          <header className="rap-bd-head rap-pj-head">
            <button
              type="button"
              className="rap-bd-toggle"
              aria-label={side ? "Hide project menu" : "Show project menu"}
              aria-expanded={side}
              onClick={() => setSide(!side)}
            >
              <Ic n="menu" s={20} />
            </button>
            <div className="min-w-0">
              <nav aria-label="Breadcrumbs" className="rap-pg-crumbs">
                <span>Projects</span>
                <span aria-hidden="true">/</span>
                <button type="button" onClick={() => setPage("summary")}>
                  {d?.project?.title || "…"}
                </button>
                {/* The project menu is hidden on phones, so switching happens here. */}
                {switcher("Switch project")}
              </nav>
              <h1>{title}</h1>
            </div>
            <div className="rap-pj-actions">
              {d && (
                <button
                  type="button"
                  className="rap-pj-faces"
                  aria-label={`People on this project: ${memberIds.length}`}
                  onClick={() => {
                    setWsTab("Members");
                    setPage("workspace");
                  }}
                >
                  {memberIds.slice(0, 3).map((id) => (
                    <Av key={id} name={name(id)} s={30} src={people[id]?.avatar_url} />
                  ))}
                  {memberIds.length > 3 && <span className="rap-pj-faces-more">+{memberIds.length - 3}</span>}
                </button>
              )}
              {d?.can_delete && (
                <button type="button" className="rap-pj-add-people" onClick={() => setAdding(true)}>
                  <Ic n="plus" s={16} /> <span>Add people</span>
                </button>
              )}
              <button type="button" className="rap-pj-primary" onClick={() => setCreate(true)}>
                <Ic n="plus" s={18} /> Create
              </button>
              <div className="rap-pj-more">
                <button
                  type="button"
                  aria-label="More project actions"
                  aria-expanded={more}
                  onClick={() => setMore(!more)}
                >
                  <Ic n="more" s={18} />
                </button>
                {more && (
                  <div className="rap-pj-menu" onClick={() => setMore(false)}>
                    <button type="button" onClick={() => setRiskOpen(true)}>
                      <Ic n="spark" s={16} /> Risks
                    </button>
                    <button type="button" onClick={() => setAiOpen(true)}>
                      <Ic n="file" s={16} /> AI reports
                    </button>
                    <button type="button" onClick={share}>
                      <Ic n="share" s={16} /> Copy board link
                    </button>
                    {company && (
                      <button type="button" onClick={() => setNewProject(true)}>
                        <Ic n="plus" s={16} /> New project
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>
          </header>
          <div className="rap-bd-tabs">
            <nav aria-label="Project views">
              {VIEWS.map(viewButton)}
              <button type="button" onClick={() => goRoute("repos")}>
                Code
              </button>
              <button type="button" onClick={() => goRoute("quality")}>
                Code review
              </button>
            </nav>
          </div>
          {["board", "backlog", "timeline", "calendar", "issues"].includes(page) && (
            <div className="rap-bd-tools">
              <label className="rap-bd-search">
                <Ic n="search" s={16} />
                <input
                  type="search"
                  aria-label={
                    page === "board" ? "Search board" : page === "backlog" ? "Search backlog" : "Search work items"
                  }
                  placeholder="Search"
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                />
              </label>
              {faces.length > 0 && (
                <div className="rap-bd-faces" role="group" aria-label="Filter by assignee">
                  {[...faces.slice(0, 6), "none"].map((id) => (
                    <button
                      key={id}
                      type="button"
                      aria-pressed={f.people.includes(id)}
                      aria-label={id === "none" ? "Unassigned" : name(id)}
                      title={id === "none" ? "Unassigned" : name(id)}
                      onClick={() =>
                        setF({
                          ...f,
                          people: f.people.includes(id) ? f.people.filter((x) => x !== id) : [...f.people, id],
                        })
                      }
                    >
                      {id === "none" ? (
                        <Ic n="user" s={18} />
                      ) : (
                        <Av name={name(id)} s={30} src={people[id]?.avatar_url} />
                      )}
                    </button>
                  ))}
                </div>
              )}
              <button
                type="button"
                className={cx("rap-bd-filter", f.people.length === 1 && f.people[0] === user.id && "is-on")}
                aria-pressed={f.people.length === 1 && f.people[0] === user.id}
                onClick={() =>
                  setF({ ...f, people: f.people.length === 1 && f.people[0] === user.id ? [] : [user.id] })
                }
              >
                Only my items
              </button>
              {select("type", "Type", TYPES)}
              {select("priority", "Priority", PRIORITIES)}
              {select(
                "epic",
                "Epic",
                epics.map((e) => [e, e]),
              )}
              {select(
                "label",
                "Label",
                labels.map((l) => [l, l]),
              )}
              {filtered && (
                <button
                  type="button"
                  className="rap-bd-clear"
                  onClick={() => {
                    setQ("");
                    setF(NO_FILTERS);
                  }}
                >
                  Clear filters
                </button>
              )}
              {page === "board" && (
                <span className="rap-bd-tools-end">
                  {sprints.length > 0 && (
                    <label>
                      Sprint
                      <select
                        aria-label="Sprint on the board"
                        className="rap-bd-filter"
                        value={boardScope}
                        onChange={(e) => setF({ ...f, sprint: e.target.value })}
                      >
                        <option value="all">All work</option>
                        {sprints
                          .filter((s) => s.status !== "COMPLETED")
                          .map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.name}
                            </option>
                          ))}
                      </select>
                    </label>
                  )}
                  <label>
                    Group by
                    <select
                      aria-label="Group by"
                      className="rap-bd-filter"
                      value={group}
                      onChange={(e) => setGroup(e.target.value as GroupBy)}
                    >
                      <option value="none">None</option>
                      <option value="assignee">Assignee</option>
                      <option value="epic">Epic</option>
                      <option value="priority">Priority</option>
                    </select>
                  </label>
                </span>
              )}
            </div>
          )}
          <div className="rap-bd-body">
            {dq.loading && !d && <LoadingState label="Loading board…" />}
            {!!dq.error && !d && <ErrorState title="We couldn't load this project." onRetry={dq.reload} />}
            {page === "activity" && pid && d && (
              <ActivityPanel key={pid} projectId={pid} people={people} items={all} onOpen={setOpenId} bare />
            )}
            {page === "workspace" && pid && (
              <ProjectWorkspace
                key={`${pid}-${wsTab ?? ""}-${memberIds.length}`}
                initialTab={wsTab}
                projectId={pid}
                items={all}
                onOpen={setOpenId}
                onChanged={() => {
                  reload();
                  list.reload();
                }}
                onDelete={d?.can_delete ? removeProject : undefined}
              />
            )}
            {page === "board" && d && (
              <BoardView
                rows={onBoard}
                scope={boardScope === "all" ? all : all.filter((i) => i.sprintId === boardScope)}
                limits={d.project?.wip_limits}
                by={group}
                sprint={sprints.find((s) => s.id === boardScope)}
                onOpen={setOpenId}
                onStatus={setStatus}
                onCreate={(t, status) =>
                  addTask({ title: t, status, sprint_id: boardScope === "all" ? undefined : boardScope })
                }
                onComplete={setEnding}
                startAdding={all.length === 0}
              />
            )}
            {page === "backlog" && d && (
              <BacklogView
                rows={shown}
                sprints={sprints}
                onOpen={setOpenId}
                onStatus={setStatus}
                onSprint={(ids, sprint_id) =>
                  void act(
                    async () => {
                      for (const id of ids)
                        await api.patch(`/projects/tasks/${id}`, {
                          sprint_id,
                          expected_version: all.find((x) => x.id === id)?.version,
                        });
                    },
                    ids.length === 1 ? "Item moved" : `${ids.length} items moved`,
                  )
                }
                onCreate={(t, sprint_id) => addTask({ title: t, sprint_id: sprint_id ?? undefined })}
                onCreateSprint={addSprint}
                onStart={(s) => void act(() => api.post(`/projects/sprints/${s.id}/start`), `${s.name} started`)}
                onComplete={setEnding}
              />
            )}
            {page === "timeline" && d && (
              <TimelineView key={pid} rows={shown} sprints={sprints} detail={d} onOpen={setOpenId} onDue={setDue} />
            )}
            {page === "calendar" && d && (
              <CalendarView rows={shown} sprints={sprints} detail={d} onOpen={setOpenId} onDue={setDue} />
            )}
            {page === "issues" && d && (
              <ListView
                rows={shown}
                sprints={sprints}
                onOpen={setOpenId}
                onStatus={setStatus}
                onPriority={(id, priority) => void patch(id, { priority }, "Priority updated")}
              />
            )}
            {page === "summary" && d && (
              <SummaryView
                rows={all}
                sprints={sprints}
                detail={d}
                activity={activity}
                onOpen={setOpenId}
                onView={setPage}
              />
            )}
            {page === "releases" && d && pid && (
              <ProjectReleases
                key={pid}
                projectId={pid}
                tasks={(d.tasks ?? []).map((t) => ({ id: t.id, title: t.title, status: t.status ?? "TODO" }))}
              />
            )}
            {page === "reports" && d && (
              <div className="rap-bd-reports">
                <ProjectBurndown key={pid} sprints={sprints} />
                <Card c="rounded-lg">
                  <h2 className="font-semibold">Created compared with completed</h2>
                  <p className="text-sm text-slate-500">
                    <i className="rap-bd-key-dot" data-tone="created" /> Created{" "}
                    <i className="rap-bd-key-dot" data-tone="done" /> Completed, by week
                  </p>
                  <ul className="rap-bd-weeks" aria-label="Work items created and completed each week">
                    {weeks.map((w, i) => (
                      <li key={w.toISOString()}>
                        <span>
                          <i
                            data-tone="created"
                            title={`${created[i]} created`}
                            style={{ height: `${(created[i] / peak) * 100}%` }}
                          />
                          <i
                            data-tone="done"
                            title={`${completed[i]} completed`}
                            style={{ height: `${(completed[i] / peak) * 100}%` }}
                          />
                        </span>
                        <small>{w.toLocaleDateString(undefined, { month: "short", day: "numeric" })}</small>
                      </li>
                    ))}
                  </ul>
                </Card>
              </div>
            )}
          </div>
        </div>

        {open && d && (
          <IssueDialog
            key={open.id}
            i={open}
            rows={all}
            sprints={sprints}
            detail={d}
            activity={activity}
            canAssign={company}
            me={{ name: user.full_name || "You", photo: user.avatar_url }}
            subItems={
              <ProjectSubItems
                key={open.id}
                taskId={open.id}
                parentDone={open.status === "COMPLETED"}
                onChange={() => dq.reload()}
              />
            }
            onDelete={
              d.can_delete
                ? async () => {
                    if (!(await sure("Delete this task?", "Delete task"))) return;
                    if (await act(() => api.delete(`/projects/tasks/${open.id}`), "Task deleted")) setOpenId(null);
                  }
                : undefined
            }
            onClose={() => setOpenId(null)}
            onOpen={setOpenId}
            onPatch={(body, ok) => void patch(open.id, body, ok)}
            onComment={(content) => act(() => api.post(`/projects/tasks/${open.id}/comments`, { content }))}
            onLink={(id) =>
              void act(
                () => api.post(`/projects/tasks/${open.id}/dependencies`, { depends_on_task_id: id }),
                "Items linked",
              )
            }
            onWatch={(on) =>
              void act(
                () =>
                  on ? api.post(`/projects/tasks/${open.id}/watch`) : api.delete(`/projects/tasks/${open.id}/watch`),
                on ? "You’ll be notified about changes" : "Stopped watching",
              )
            }
          />
        )}
        {aiOpen && pid && (
          <Modal open onClose={() => setAiOpen(false)} title="AI reports">
            <ProjectReports
              projectId={pid}
              canPlan={company && !!d && !d.tasks?.length && !d.milestones?.length}
              onApproved={() => {
                setAiOpen(false);
                setNotice("Plan approved. Its milestones and tasks are on the board.");
                dq.reload();
              }}
            />
          </Modal>
        )}
        <Modal open={riskOpen} onClose={() => setRiskOpen(false)} title="AI risk analysis">
          <p className="whitespace-pre-line">
            {risk || "Ask AI to review delivery risk across this project’s tasks and milestones."}
          </p>
          <div className="mt-5 flex justify-end">
            <Btn icon="spark" disabled={busy} onClick={analyse}>
              {busy ? "Analysing…" : risk ? "Refresh" : "Analyse risks"}
            </Btn>
          </div>
        </Modal>
        <Modal open={!!ending} onClose={() => setEnding(null)} title={`Complete ${ending?.name ?? "sprint"}`}>
          {ending && (
            <>
              <p>
                {all.filter((i) => i.sprintId === ending.id && i.column === "done").length} completed items stay with
                the sprint. {all.filter((i) => i.sprintId === ending.id && i.column !== "done").length} open items move
                back to the backlog.
              </p>
              <div className="mt-5 flex justify-end gap-2">
                <Btn v="gray" onClick={() => setEnding(null)}>
                  Cancel
                </Btn>
                <Btn
                  onClick={async () => {
                    if (
                      await act(() => api.post(`/projects/sprints/${ending.id}/complete`), `${ending.name} completed`)
                    ) {
                      setEnding(null);
                      setF((x) => ({ ...x, sprint: "" }));
                    }
                  }}
                >
                  Complete sprint
                </Btn>
              </div>
            </>
          )}
        </Modal>
        <Modal open={create} onClose={() => setCreate(false)} title="Create work item">
          <form
            className="rap-pj-create"
            onSubmit={(e) => {
              e.preventDefault();
              void add();
            }}
          >
            <Field label="Summary">
              <input
                autoFocus
                required
                value={nt.title}
                onChange={(e) => setNt({ ...nt, title: e.target.value })}
                className={inputCls}
                placeholder="What needs to be done?"
              />
            </Field>
            <div className="grid grid-cols-2 gap-3">{pickers.slice(0, 2).map(pickerField)}</div>
            <details className="rap-pj-details" open={detailsOpen}>
              <summary>More details: description, type, priority, due date, points, labels, epic</summary>
              <div className="space-y-3 pt-3">
                <Field label="Description">
                  <textarea
                    rows={4}
                    value={nt.desc}
                    onChange={(e) => setNt({ ...nt, desc: e.target.value })}
                    className={cx(inputCls, "h-auto py-2")}
                  />
                </Field>
                <div className="grid grid-cols-2 gap-3">
                  {pickers.slice(2).map(pickerField)}
                  <Field label="Due date">
                    <input
                      type="date"
                      value={nt.due}
                      onChange={(e) => setNt({ ...nt, due: e.target.value })}
                      className={inputCls}
                    />
                  </Field>
                  <Field label="Story points">
                    <input
                      type="number"
                      inputMode="numeric"
                      min="0"
                      max="100"
                      step="1"
                      value={nt.points}
                      onChange={(e) => setNt({ ...nt, points: e.target.value })}
                      className={inputCls}
                    />
                  </Field>
                  <Field label="Estimate (hours)">
                    <input
                      type="number"
                      min="0"
                      step="0.25"
                      value={nt.hours}
                      onChange={(e) => setNt({ ...nt, hours: e.target.value })}
                      className={inputCls}
                    />
                  </Field>
                  <Field label="Labels (comma separated)">
                    <input
                      value={nt.labels}
                      onChange={(e) => setNt({ ...nt, labels: e.target.value })}
                      className={inputCls}
                    />
                  </Field>
                  <Field label="Epic">
                    <input
                      value={nt.ep}
                      onChange={(e) => setNt({ ...nt, ep: e.target.value })}
                      className={inputCls}
                      list="rap-epics"
                    />
                    <datalist id="rap-epics">
                      {epics.map((e) => (
                        <option key={e} value={e} />
                      ))}
                    </datalist>
                  </Field>
                </div>
              </div>
            </details>
            <div className="rap-pj-create-foot">
              <Btn v="gray" onClick={() => setCreate(false)}>
                Cancel
              </Btn>
              <button type="submit" className="rap-pj-primary">
                Create
              </button>
            </div>
          </form>
        </Modal>
        {adding && pid && (
          <PeoplePicker
            title="Add people to this project"
            action="Add"
            connectedOnly
            exclude={memberIds}
            onClose={() => setAdding(false)}
            onPick={async (p) => {
              await act(() => addProjectMember(pid, p.id), `${p.name} added. They have been told.`);
              setAdding(false);
            }}
          />
        )}
        {projectDialog}
        <Notice text={notice} onDismiss={() => setNotice("")} />
      </div>
    </div>
  );
}

// These tools stay inside Projects so existing board/backlog/timeline routes remain intact.
type SubItem = { id: string; title: string; completed: boolean; version: number };
export function ProjectSubItems({
  taskId,
  parentDone,
  onChange,
}: {
  taskId: string;
  parentDone: boolean;
  onChange: () => void;
}) {
  const query = useApi<SubItem[]>(`/projects/tasks/${taskId}/sub-items`);
  const [title, setTitle] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const mutate = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    setError("");
    try {
      await fn();
      query.reload();
      onChange();
    } catch (e) {
      setError(extractErrorMessage(e, "Could not save sub-item. Reload and try again."));
      query.reload();
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="mt-5" aria-label="Sub-items">
      <h3 className="font-semibold">Sub-items</h3>
      <p className="text-xs text-slate-500">
        {(query.data ?? []).filter((i) => i.completed).length} of {(query.data ?? []).length} complete. All sub-items
        must be done before completing the parent.
      </p>
      {(!!error || !!query.error) && (
        <p role="alert" className="mt-2 text-sm text-red-700">
          {error || "Could not load sub-items."}
        </p>
      )}
      {query.loading && <p role="status">Loading sub-items…</p>}
      <ul className="mt-2 space-y-2">
        {(query.data ?? []).map((item) => (
          <SubItemRow
            key={`${item.id}-${item.version}`}
            item={item}
            busy={busy}
            parentDone={parentDone}
            save={(title, completed) =>
              mutate(() =>
                api.patch(`/projects/tasks/${taskId}/sub-items/${item.id}`, {
                  title,
                  completed,
                  expected_version: item.version,
                }),
              )
            }
            remove={() =>
              mutate(() =>
                api.delete(`/projects/tasks/${taskId}/sub-items/${item.id}`, {
                  data: { expected_version: item.version },
                }),
              )
            }
          />
        ))}
      </ul>
      {!parentDone && (
        <form
          className="mt-2 flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (title.trim())
              void mutate(async () => {
                await api.post(`/projects/tasks/${taskId}/sub-items`, { title: title.trim() });
                setTitle("");
              });
          }}
        >
          <input
            aria-label="New sub-item"
            value={title}
            maxLength={255}
            onChange={(e) => setTitle(e.target.value)}
            className={inputCls}
            placeholder="Break down this task"
          />
          <Btn disabled={busy || !title.trim()}>Add sub-item</Btn>
        </form>
      )}
    </section>
  );
}
function SubItemRow({
  item,
  busy,
  parentDone,
  save,
  remove,
}: {
  item: SubItem;
  busy: boolean;
  parentDone: boolean;
  save: (title: string, done: boolean) => Promise<void>;
  remove: () => Promise<void>;
}) {
  const [title, setTitle] = useState(item.title);
  return (
    <li className="flex flex-wrap items-center gap-2">
      <input
        type="checkbox"
        aria-label={`Complete ${item.title}`}
        checked={item.completed}
        disabled={busy || parentDone}
        onChange={(e) => void save(item.title, e.target.checked)}
      />
      <input
        aria-label={`Sub-item title: ${item.title}`}
        className={`${inputCls} !w-auto min-w-0 flex-1`}
        value={title}
        maxLength={255}
        onChange={(e) => setTitle(e.target.value)}
        disabled={busy || parentDone}
      />
      {title.trim() !== item.title && (
        <Btn sm disabled={busy || parentDone || !title.trim()} onClick={() => void save(title.trim(), item.completed)}>
          Save
        </Btn>
      )}
      <Btn sm v="ghost" disabled={busy || parentDone} onClick={() => void remove()}>
        Remove
      </Btn>
    </li>
  );
}

type BurnPoint = {
  id: number;
  observed_at: string;
  total_tasks: number;
  remaining_tasks: number;
  total_hours: number;
  remaining_hours: number;
  unestimated_tasks: number;
};
export function ProjectBurndown({
  sprints,
}: {
  sprints: { id: string; name: string; status: string; starts_on?: string | null; ends_on?: string | null }[];
}) {
  const [selected, setSelected] = useState("");
  const sprint =
    sprints.find((s) => s.id === selected) ?? sprints.find((s) => s.status === "ACTIVE") ?? sprints[0] ?? null;
  const query = useApi<{ points: BurnPoint[]; history_note: string }>(
    sprint ? `/projects/sprints/${sprint.id}/burndown` : null,
  );
  const points = query.data?.points ?? [];
  const max = Math.max(1, ...points.map((p) => p.total_tasks));
  const at = (p: BurnPoint) => new Date(p.observed_at).getTime();
  const first = points.length ? at(points[0]) : 0;
  const last = points.length ? at(points[points.length - 1]) : 1;
  const from = sprint?.starts_on ? Math.min(first, new Date(sprint.starts_on).getTime()) : first;
  const to = Math.max(from + 1, last, sprint?.ends_on ? new Date(sprint.ends_on).getTime() : 0);
  const x = (t: number) => 34 + ((t - from) / (to - from)) * 636;
  const y = (n: number) => 200 - (n / max) * 180;
  const day = (t: number) => new Date(t).toLocaleDateString(undefined, { month: "short", day: "numeric" });
  // Work stays level until the next change, so the line moves in steps.
  const path = points
    .map((p, n) => (n ? `H${x(at(p))} V${y(p.remaining_tasks)}` : `M${x(at(p))} ${y(p.remaining_tasks)}`))
    .join(" ");
  return (
    <section className="rap-bd-burn">
      <header>
        <div>
          <h2>Sprint burndown</h2>
          <p>Items left to finish. Adding work to the sprint moves the line up.</p>
        </div>
        <select
          aria-label="Burndown sprint"
          value={sprint?.id ?? ""}
          onChange={(e) => setSelected(e.target.value)}
          className="rap-bd-filter"
        >
          {!sprints.length && <option value="">No sprints</option>}
          {sprints.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
        <button type="button" className="rap-bd-btn" onClick={() => query.reload()} disabled={!sprint || query.loading}>
          Refresh
        </button>
      </header>
      {query.loading && <p role="status">Loading burndown…</p>}
      {query.error ? (
        <p role="alert">Could not load burndown. Try refreshing.</p>
      ) : !query.loading && !points.length ? (
        <Nothing art="burndown" title="Nothing recorded yet">
          <p>Start a sprint and the line falls as work is done.</p>
        </Nothing>
      ) : null}
      {!!points.length && (
        <>
          <svg
            viewBox="0 0 680 228"
            role="img"
            aria-label={`${points[points.length - 1].remaining_tasks} of ${points[points.length - 1].total_tasks} items left`}
          >
            {[0, Math.ceil(max / 2), max]
              .filter((n, k, all) => all.indexOf(n) === k)
              .map((n) => (
                <g key={n}>
                  <path d={`M34 ${y(n)} H670`} className="rap-bd-burn-grid" />
                  <text x="26" y={y(n) + 4} textAnchor="end">
                    {n}
                  </text>
                </g>
              ))}
            {sprint?.ends_on && <path d={`M${x(from)} ${y(max)} L${x(to)} ${y(0)}`} className="rap-bd-burn-guide" />}
            <path d={path} className="rap-bd-burn-line" />
            <circle cx={x(last)} cy={y(points[points.length - 1].remaining_tasks)} r="5" className="rap-bd-burn-dot" />
            <text x="34" y="222">
              {day(from)}
            </text>
            <text x="670" y="222" textAnchor="end">
              {day(to)}
            </text>
          </svg>
          <details>
            <summary>Show every change ({points.length})</summary>
            <TableScroll label="Burndown changes">
              <table>
                <thead>
                  <tr>
                    <th>When</th>
                    <th>Items left</th>
                    <th>Items in sprint</th>
                    <th>Hours left</th>
                    <th>Without an estimate</th>
                  </tr>
                </thead>
                <tbody>
                  {points.map((p) => (
                    <tr key={p.id}>
                      <td>{dateTime(p.observed_at)}</td>
                      <td>{p.remaining_tasks}</td>
                      <td>{p.total_tasks}</td>
                      <td>
                        {p.remaining_hours} / {p.total_hours}h
                      </td>
                      <td>{p.unestimated_tasks}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </TableScroll>
          </details>
        </>
      )}
    </section>
  );
}

type Release = {
  id: string;
  name: string;
  notes: string;
  target_date: string | null;
  status: "PLANNED" | "RELEASED";
  version: number;
  released_at: string | null;
  tasks: { id: string; title: string; status: string }[];
  completed_tasks: number;
  total_tasks: number;
};
export function ProjectReleases({
  projectId,
  tasks,
}: {
  projectId: string;
  tasks: { id: string; title: string; status: string }[];
}) {
  const query = useApi<{ can_manage: boolean; releases: Release[] }>(`/projects/${projectId}/releases`);
  const [editing, setEditing] = useState<Release | "new" | null>(null);
  const [name, setName] = useState("");
  const [notes, setNotes] = useState("");
  const [date, setDate] = useState("");
  const [ids, setIds] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const edit = (r: Release | "new") => {
    setEditing(r);
    setName(r === "new" ? "" : r.name);
    setNotes(r === "new" ? "" : r.notes);
    setDate(r === "new" ? "" : (r.target_date?.slice(0, 10) ?? ""));
    setIds(r === "new" ? [] : r.tasks.map((t) => t.id));
    setError("");
  };
  const save = async (status: "PLANNED" | "RELEASED") => {
    if (!editing || !name.trim() || busy) return;
    setBusy(true);
    setError("");
    const body = {
      name: name.trim(),
      notes,
      target_date: date ? new Date(`${date}T00:00:00Z`).toISOString() : null,
      task_ids: ids,
    };
    try {
      if (editing === "new") await api.post(`/projects/${projectId}/releases`, body);
      else
        await api.patch(`/projects/${projectId}/releases/${editing.id}`, {
          ...body,
          status,
          expected_version: editing.version,
        });
      setEditing(null);
      query.reload();
    } catch (e) {
      setError(extractErrorMessage(e, "Could not save release. Reload before retrying a conflict."));
      query.reload();
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="rap-bd-releases" aria-label="Project releases">
      <header>
        <p>Group work items into a version, set a date, and publish it when everything in it is done.</p>
        {query.data?.can_manage && !!query.data.releases.length && !editing && (
          <button type="button" className="rap-bd-btn is-primary" onClick={() => edit("new")}>
            Create version
          </button>
        )}
      </header>
      {query.loading && <p role="status">Loading releases…</p>}
      {query.error ? (
        <p role="alert">
          Could not load releases. <button onClick={() => query.reload()}>Retry</button>
        </p>
      ) : null}
      {error && (
        <p role="alert" className="text-red-700">
          {error}
        </p>
      )}
      {editing && (
        <form
          className="space-y-3 rounded-lg border border-slate-200 p-4"
          onSubmit={(e) => {
            e.preventDefault();
            void save("PLANNED");
          }}
        >
          <label className="block text-sm">
            Version name
            <input
              required
              maxLength={120}
              className={inputCls}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </label>
          <label className="block text-sm">
            Target date
            <input type="date" className={inputCls} value={date} onChange={(e) => setDate(e.target.value)} />
          </label>
          <label className="block text-sm">
            What’s in it
            <textarea maxLength={20000} className={inputCls} value={notes} onChange={(e) => setNotes(e.target.value)} />
          </label>
          <fieldset>
            <legend className="text-sm font-semibold">Included work items</legend>
            <div className="max-h-64 space-y-2 overflow-y-auto">
              {tasks.map((t) => (
                <label key={t.id} className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={ids.includes(t.id)}
                    onChange={(e) => setIds(e.target.checked ? [...ids, t.id] : ids.filter((id) => id !== t.id))}
                  />
                  {t.title} · {statusLabel(t.status)}
                </label>
              ))}
            </div>
          </fieldset>
          <div className="flex flex-wrap gap-2">
            <Btn disabled={busy || !name.trim()}>Save version</Btn>
            {editing !== "new" && (
              <button
                type="button"
                className="rounded-full bg-brand px-4 py-2 font-semibold text-white disabled:opacity-50"
                disabled={
                  busy ||
                  !name.trim() ||
                  !ids.length ||
                  tasks.some((t) => ids.includes(t.id) && t.status !== "COMPLETED")
                }
                onClick={() => void save("RELEASED")}
              >
                Publish version
              </button>
            )}
            <button
              type="button"
              disabled={busy}
              onClick={() => setEditing(null)}
              className="rounded-full bg-slate-100 px-4 py-2 font-semibold"
            >
              Cancel
            </button>
          </div>
        </form>
      )}
      {!query.loading && query.data && !query.data.releases.length && !editing && (
        <Nothing art="release" title="No versions yet">
          <p>Ship finished work together, such as “1.0” or “March launch”.</p>
          {query.data.can_manage && (
            <button type="button" className="rap-pj-primary" onClick={() => edit("new")}>
              Create version
            </button>
          )}
        </Nothing>
      )}
      {!!query.data?.releases.length && (
        <div className="rap-bd-table">
          <TableScroll label="Versions">
            <table>
              <thead>
                <tr>
                  <th>Version</th>
                  <th>Status</th>
                  <th>Progress</th>
                  <th>Release date</th>
                  <th>What’s in it</th>
                  <th>
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {query.data.releases.map((r) => {
                  const done = r.total_tasks ? Math.round((r.completed_tasks / r.total_tasks) * 100) : 0;
                  const when = r.released_at ?? r.target_date;
                  return (
                    <tr key={r.id}>
                      <td>
                        <b>{r.name}</b>
                      </td>
                      <td>
                        <span className="rap-bd-pill" data-col={r.status === "RELEASED" ? "done" : "todo"}>
                          {r.status === "RELEASED" ? "Released" : "Unreleased"}
                        </span>
                      </td>
                      <td>
                        <span
                          className="rap-bd-meter"
                          role="img"
                          aria-label={`${r.completed_tasks} of ${r.total_tasks} done`}
                        >
                          <i style={{ width: `${done}%` }} />
                        </span>
                        {r.completed_tasks} of {r.total_tasks}
                      </td>
                      <td>
                        {when
                          ? new Date(when).toLocaleDateString(undefined, {
                              month: "short",
                              day: "numeric",
                              year: "numeric",
                              timeZone: r.released_at ? undefined : "UTC",
                            })
                          : "Not set"}
                      </td>
                      <td>
                        <details>
                          <summary>{r.notes ? r.notes.split("\n")[0] : `${r.total_tasks} work items`}</summary>
                          {r.notes.includes("\n") && <p className="whitespace-pre-wrap">{r.notes}</p>}
                          <ul>
                            {r.tasks.map((t) => (
                              <li key={t.id}>
                                {t.title} · {statusLabel(t.status)}
                              </li>
                            ))}
                          </ul>
                        </details>
                      </td>
                      <td>
                        {query.data?.can_manage && r.status === "PLANNED" && (
                          <button
                            type="button"
                            className="rap-bd-btn"
                            aria-label={`Edit ${r.name}`}
                            disabled={busy}
                            onClick={() => edit(r)}
                          >
                            Edit
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </TableScroll>
        </div>
      )}
    </section>
  );
}
