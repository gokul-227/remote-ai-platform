import { useRef, useState } from "react";
import { ProjectWorkspace } from "./ProjectWorkspace";
import { SprintBar } from "./rap_collab";
import api, { extractErrorMessage } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useApi, goRoute, isMember } from "./live";
import {
  Ic,
  Av,
  Btn,
  Card,
  Tag,
  Modal,
  Bar,
  cx,
  Field,
  inputCls,
  TableScroll,
  useDialogFocus,
  Notice,
} from "./rap_kit";

type Issue = {
  id: string;
  k: string;
  t: string;
  type: string;
  pri: string;
  as: string;
  asId: string | null;
  sp: number;
  st: string;
  raw: string;
  ep: string;
  d: string;
  updated: string;
  created: string;
  deadline?: string;
  labels: string[];
  version?: number;
  sprintId: string | null;
};
const COLS = [
  ["todo", "TO DO"],
  ["prog", "IN PROGRESS"],
  ["rev", "IN REVIEW"],
  ["done", "DONE"],
];
const COL_OF: Record<string, string> = {
  TODO: "todo",
  BLOCKED: "todo",
  IN_PROGRESS: "prog",
  REVIEW: "rev",
  COMPLETED: "done",
};
const STATUS_OF: Record<string, string> = { todo: "TODO", prog: "IN_PROGRESS", rev: "REVIEW", done: "COMPLETED" };
const TC: Record<string, string> = {
  story: "var(--rap-chart-2)",
  bug: "var(--rap-chart-4)",
  task: "var(--rap-chart-6)",
  epic: "var(--rap-chart-5)",
};
const PC: Record<string, string> = {
  highest: "var(--rap-danger)",
  high: "var(--rap-chart-4)",
  medium: "var(--rap-chart-3)",
  low: "var(--rap-chart-2)",
};
const PRI: Record<string, string> = {
  URGENT: "highest",
  CRITICAL: "highest",
  HIGH: "high",
  MEDIUM: "medium",
  LOW: "low",
};
function TI({ t }: { t: string }) {
  return (
    <span
      className="inline-flex h-4 w-4 items-center justify-center rounded-[3px] text-white"
      style={{ background: TC[t] || "var(--rap-chart-6)" }}
    >
      <Ic n={t === "bug" ? "bug" : t === "story" ? "bookmark" : "check"} s={11} />
    </span>
  );
}
function PI({ p }: { p: string }) {
  return (
    <span style={{ color: PC[p] }} className="inline-flex">
      <Ic n="down" s={14} c={p === "low" ? "" : "rotate-180"} />
    </span>
  );
}
const days = (iso?: string) => (iso ? (Date.now() - new Date(iso).getTime()) / 86400000 : Infinity);

function Side({ page, setPage, projects, pid, setPid, risk, onRisk, busy }: any) {
  const items = [
    ["workspace", "Workspace", "layers"],
    ["summary", "Summary", "chart"],
    ["timeline", "Timeline", "timeline"],
    ["backlog", "Backlog", "list"],
    ["board", "Board", "columns"],
    ["issues", "All work", "layers"],
    ["reports", "Reports", "trend"],
  ];
  const cur = projects.find((p: any) => p.id === pid);
  return (
    <aside className="hidden w-60 shrink-0 border-r border-slate-200 bg-slate-50 p-3 md:block">
      <div className="mb-4 flex items-center gap-2 px-2">
        <span className="flex h-8 w-8 items-center justify-center rounded bg-brand text-white">
          <Ic n="bolt" s={16} />
        </span>
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold">{cur?.title || "No project"}</p>
          <p className="text-xs text-slate-500">{(cur?.status || "").toLowerCase() || "Software project"}</p>
        </div>
      </div>
      {projects.length > 1 && (
        <select
          aria-label="Project"
          value={pid || ""}
          onChange={(e) => setPid(e.target.value)}
          className="mb-3 h-8 w-full rounded border border-slate-300 bg-surface px-2 text-sm"
        >
          {projects.map((p: any) => (
            <option key={p.id} value={p.id}>
              {p.title}
            </option>
          ))}
        </select>
      )}
      <p className="px-2 pb-1 text-[11px] font-bold uppercase text-slate-500">Planning</p>
      {items.map((i) => (
        <button
          key={i[0]}
          onClick={() => setPage(i[0])}
          className={cx(
            "mb-0.5 flex w-full items-center gap-2 rounded px-2 py-2 text-left text-sm font-medium",
            page === i[0] ? "bg-brand-soft text-link" : "text-slate-700 hover:bg-slate-200/60",
          )}
        >
          <Ic n={i[2]} s={16} />
          {i[1]}
        </button>
      ))}
      {cur && (
        <div className="mt-4 rounded-lg bg-accent-soft p-3 text-xs text-accent">
          <p className="mb-1 flex items-center gap-1 font-bold">
            <Ic n="spark" s={14} />
            AI risk analysis
          </p>
          {risk ? (
            <p className="whitespace-pre-line">{risk}</p>
          ) : (
            <p>Ask AI to review delivery risk across tasks and milestones.</p>
          )}
          <button onClick={onRisk} className="mt-2 font-bold underline">
            {busy ? "Analysing…" : risk ? "Refresh" : "Analyse risks"}
          </button>
        </div>
      )}
    </aside>
  );
}

export function Projects({ initial = "workspace" }: { initial?: string } = {}) {
  const { user } = useAuth();
  const company = isMember(user);
  const list = useApi<any[]>(user ? "/projects" : null);
  const projects = list.data ?? [];
  const [pidSel, setPid] = useState<string | null>(() => {
    const id = window.location.hash.split("/")[1]?.split("?")[0];
    return id && /^[0-9a-f-]{36}$/i.test(id) ? id : null;
  });
  const pid = pidSel || projects[0]?.id || null;
  const dq = useApi<any>(pid ? `/projects/${pid}` : null);
  const sprintsQ = useApi<any[]>(pid ? `/projects/${pid}/sprints` : null);
  const [page, setPage] = useState(initial);
  const [drag, setDrag] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [create, setCreate] = useState(false);
  const [newProject, setNewProject] = useState(false);
  const [nt, setNt] = useState({ title: "", desc: "", pri: "MEDIUM", ep: "", type: "TASK", labels: "" });
  const [np, setNp] = useState({ title: "", desc: "" });
  const [q, setQ] = useState("");
  const [comment, setComment] = useState("");
  const [risk, setRisk] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [needsOrg, setNeedsOrg] = useState(false);
  const d = dq.data;
  const people = d?.people ?? {};
  const name = (id?: string | null) => (id && people[id]?.full_name) || "Unassigned";
  const iss: Issue[] = (d?.tasks ?? []).map((t: any, i: number) => ({
    id: t.id,
    k: `T-${i + 1}`,
    t: t.title,
    type: (t.item_type || "TASK").toLowerCase(),
    labels: (t.labels as string[]) || [],
    version: t.version as number | undefined,
    sprintId: (t.sprint_id as string | null) ?? null,
    pri: PRI[(t.priority || "MEDIUM").toUpperCase()] || "medium",
    as: name(t.assigned_user_id),
    asId: t.assigned_user_id,
    sp: t.estimated_hours || 0,
    st: COL_OF[t.status] || "todo",
    raw: t.status,
    ep: t.milestone || "—",
    d: t.description || "",
    updated: t.updated_at,
    created: t.created_at,
    deadline: t.deadline,
  }));
  const shown = iss.filter((i) =>
    (i.t + i.as + i.ep + i.type + i.labels.join(" ")).toLowerCase().includes(q.toLowerCase()),
  );
  const [activityTab, setActivityTab] = useState<"Comments" | "History">("Comments");
  const activityQ = useApi<any[]>(openId && pid ? `/projects/${pid}/activity` : null, { limit: 200 });
  const open = iss.find((i) => i.id === openId) || null;
  const issueBox = useRef<HTMLDivElement>(null);
  useDialogFocus(issueBox, !!open, () => setOpenId(null));
  const done = iss.filter((i) => i.st === "done").length;
  const members: string[] = d?.member_ids ?? [];
  const act = async (fn: () => Promise<unknown>, ok?: string) => {
    try {
      await fn();
      dq.reload();
      if (ok) setNotice(ok);
    } catch (e) {
      setNotice(extractErrorMessage(e, "That didn't work. Please try again."));
    }
  };
  // Edits carry the version they were made against; a 409 means someone else changed it first.
  const patch = (id: string, body: any, ok?: string) =>
    act(() => {
      const v = iss.find((x) => x.id === id)?.version;
      return api.patch(`/projects/tasks/${id}`, v ? { ...body, expected_version: v } : body);
    }, ok);
  const watch = (id: string, on: boolean) =>
    act(
      () => (on ? api.post(`/projects/tasks/${id}/watch`) : api.delete(`/projects/tasks/${id}/watch`)),
      on ? "You’ll be notified about changes" : "Stopped watching",
    );
  const move = (id: string, col: string) => {
    const i = iss.find((x) => x.id === id);
    if (i && i.st !== col) patch(id, { status: STATUS_OF[col] }, "Task moved");
  };
  const add = () => {
    if (!nt.title.trim() || !pid) return;
    act(async () => {
      await api.post("/projects/tasks", {
        project_id: pid,
        title: nt.title.trim(),
        description: nt.desc.trim() || undefined,
        priority: nt.pri,
        item_type: nt.type,
        labels: nt.labels
          .split(",")
          .map((l) => l.trim())
          .filter(Boolean),
        milestone: nt.ep.trim() || undefined,
      });
      setNt({ title: "", desc: "", pri: "MEDIUM", ep: "", type: "TASK", labels: "" });
      setCreate(false);
    }, "Task created");
  };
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
          (p?.risks || []).map((x: any) => `• ${x.description || x.title || x}`).join("\n") ||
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
  if (list.loading && !list.data) return <div className="p-10 text-center text-slate-500">Loading projects…</div>;
  if (!projects.length)
    return (
      <div className="mx-auto max-w-xl p-10 text-center">
        <span className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-full bg-brand-soft text-link">
          <Ic n="board" s={26} />
        </span>
        <h2>No projects yet</h2>
        <p className="mt-2 text-slate-500">
          {company
            ? "Create a project to plan tasks and milestones with your team."
            : "Projects you’re added to, or whose tasks you accept, appear here."}
        </p>
        {needsOrg ? (
          <div role="status" className="mt-4 rounded-lg border border-slate-200 bg-surface p-4 text-left">
            <b>Set up your organisation page first</b>
            <p className="mt-1 text-sm text-slate-500">
              Project boards belong to an organisation so you can invite your team. It takes a minute.
            </p>
            <Btn c="mt-3" onClick={() => goRoute("coprofile")}>
              Set up organisation page
            </Btn>
          </div>
        ) : (
          company && (
            <Btn c="mt-4" icon="plus" onClick={() => setNewProject(true)}>
              Create project
            </Btn>
          )
        )}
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
        <Notice text={notice} onDismiss={() => setNotice("")} />
      </div>
    );

  const epics = Array.from(new Set(iss.map((i) => i.ep).filter((e) => e && e !== "—")));
  const weeks = Array.from({ length: 8 }, (_, i) => {
    const s = new Date();
    s.setDate(s.getDate() - (7 - i) * 7);
    return s;
  });
  const perWeek = weeks.map(
    (w, i) =>
      iss.filter((x) => x.st === "done" && new Date(x.updated) >= w && (i === 7 || new Date(x.updated) < weeks[i + 1]))
        .length,
  );
  return (
    <div className="flex flex-col min-h-[calc(100vh-130px)] bg-surface md:flex-row">
      <div className="border-b border-slate-200 bg-surface p-3 md:hidden">
        <select
          value={page}
          onChange={(e) => setPage(e.target.value)}
          className="h-9 w-full rounded-md border border-slate-300 px-2 text-sm"
        >
          {[
            ["workspace", "Workspace"],
            ["summary", "Summary"],
            ["timeline", "Timeline"],
            ["backlog", "Backlog"],
            ["board", "Board"],
            ["issues", "All work"],
            ["reports", "Reports"],
          ].map((i) => (
            <option key={i[0]} value={i[0]}>
              {i[1]}
            </option>
          ))}
        </select>
      </div>
      <Side
        page={page}
        setPage={setPage}
        projects={projects}
        pid={pid}
        setPid={(v: string) => {
          setPid(v);
          setRisk("");
        }}
        risk={risk}
        onRisk={analyse}
        busy={busy}
      />
      <div className="min-w-0 flex-1 p-6">
        <p className="text-xs text-slate-500">Projects / {d?.project?.title || "…"}</p>
        <div className="mt-1 flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-2xl font-semibold capitalize">{page === "issues" ? "All work" : page}</h1>
          <div className="flex items-center gap-2">
            <div className="flex -space-x-2">
              {members.slice(0, 5).map((m) => (
                <Av key={m} name={name(m)} s={30} />
              ))}
            </div>
            <Btn v="gray" icon="share" onClick={share}>
              Share
            </Btn>
            {company && (
              <Btn v="gray" onClick={() => setNewProject(true)}>
                New project
              </Btn>
            )}
            <Btn v="primary" icon="plus" onClick={() => setCreate(true)} c="!bg-brand">
              Create
            </Btn>
          </div>
        </div>
        {dq.loading && !d && <p className="mt-6 text-sm text-slate-500">Loading board…</p>}

        {page === "workspace" && pid && <ProjectWorkspace key={pid} projectId={pid} />}

        {page === "board" && d && (
          <>
            {pid && (
              <SprintBar
                projectId={pid}
                onChange={() => {
                  dq.reload();
                  sprintsQ.reload();
                }}
              />
            )}
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <div className="flex h-8 items-center gap-2 rounded border border-slate-300 px-2">
                <Ic n="search" s={14} c="text-slate-500" />
                <input
                  aria-label="Search board"
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  placeholder="Search board"
                  className="w-36 text-sm outline-none"
                />
              </div>
              <span className="ml-auto text-xs text-slate-500">
                {done}/{iss.length} done
              </span>
            </div>
            <div className="rap-board mt-4">
              {COLS.map((c) => {
                const col = shown.filter((i) => i.st === c[0]);
                return (
                  <div
                    key={c[0]}
                    onDragOver={(e) => {
                      e.preventDefault();
                      setOver(c[0]);
                    }}
                    onDragLeave={() => setOver(null)}
                    onDrop={() => {
                      if (drag) move(drag, c[0]);
                      setDrag(null);
                      setOver(null);
                    }}
                    className={cx("rounded-lg bg-slate-100 p-2 transition", over === c[0] && "ring-2 ring-brand")}
                  >
                    <p className="rap-board-head px-2 py-2 text-xs font-bold uppercase text-slate-600">
                      {c[1]} <span className="ml-1 font-normal">{col.length}</span>
                    </p>
                    {col.map((i) => (
                      <div
                        key={i.id}
                        draggable
                        onDragStart={() => setDrag(i.id)}
                        onClick={() => setOpenId(i.id)}
                        className="mb-2 cursor-grab rounded bg-surface p-3 shadow-sm hover:bg-slate-50"
                      >
                        <p className="text-sm text-slate-800">{i.t}</p>
                        {i.ep !== "—" && (
                          <span className="mt-2 inline-block rounded bg-accent-soft px-1.5 py-0.5 text-[11px] font-bold text-accent">
                            {i.ep}
                          </span>
                        )}
                        {i.raw === "BLOCKED" && (
                          <span className="ml-1 mt-2 inline-block rounded bg-red-50 px-1.5 py-0.5 text-[11px] font-bold text-red-700">
                            Blocked
                          </span>
                        )}
                        <div className="mt-3 flex items-center justify-between">
                          <div className="flex items-center gap-2">
                            <TI t={i.type} />
                            <span
                              className={cx("text-xs font-semibold text-slate-500", i.st === "done" && "line-through")}
                            >
                              {i.k}
                            </span>
                          </div>
                          <div className="flex items-center gap-2">
                            {i.sp > 0 && (
                              <span className="rounded-full bg-slate-200 px-1.5 text-[11px] font-bold text-slate-600">
                                {i.sp}h
                              </span>
                            )}
                            <PI p={i.pri} />
                            <Av name={i.as} s={22} />
                          </div>
                        </div>
                      </div>
                    ))}
                    <button
                      onClick={() => setCreate(true)}
                      className="flex w-full items-center gap-1 rounded px-2 py-2 text-sm text-slate-500 hover:bg-slate-200/70"
                    >
                      <Ic n="plus" s={14} />
                      Create task
                    </button>
                  </div>
                );
              })}
            </div>
          </>
        )}

        {page === "backlog" && d && (
          <div className="mt-4 space-y-4">
            {[
              ["Open work", "", iss.filter((i) => i.st !== "done")],
              ["Completed", "", iss.filter((i) => i.st === "done")],
            ].map((s) => (
              <div key={String(s[0])} className="rounded-lg border border-slate-200">
                <div className="flex items-center justify-between bg-slate-50 p-3">
                  <p className="font-semibold">
                    {s[0] as string}{" "}
                    <span className="ml-2 text-xs font-normal text-slate-500">{(s[2] as Issue[]).length} tasks</span>
                  </p>
                </div>
                {(s[2] as Issue[]).map((i) => (
                  <div
                    key={i.id}
                    onClick={() => setOpenId(i.id)}
                    className="flex cursor-pointer items-center gap-3 border-t border-slate-100 px-3 py-2 text-sm hover:bg-slate-50"
                  >
                    <TI t={i.type} />
                    <span className="w-16 text-xs text-slate-500">{i.k}</span>
                    <span className="flex-1">{i.t}</span>
                    {i.ep !== "—" && (
                      <span className="hidden rounded bg-accent-soft px-1.5 text-[11px] font-bold text-accent md:inline">
                        {i.ep}
                      </span>
                    )}
                    <Tag t="gray">{COLS.find((c) => c[0] === i.st)![1]}</Tag>
                    <PI p={i.pri} />
                    <Av name={i.as} s={22} />
                  </div>
                ))}
              </div>
            ))}
          </div>
        )}

        {page === "timeline" &&
          d &&
          (() => {
            const ms = (d.milestones ?? []).filter((m: any) => m.due_date);
            const start = new Date();
            start.setDate(start.getDate() - 14);
            const wk = Array.from({ length: 12 }, (_, i) => {
              const x = new Date(start);
              x.setDate(x.getDate() + i * 7);
              return x;
            });
            return (
              <div className="mt-4 overflow-x-auto rounded-lg border border-slate-200">
                <div className="grid min-w-[800px] grid-cols-[220px_repeat(12,1fr)] border-b bg-slate-50 text-xs font-semibold text-slate-500">
                  <div className="p-3">Milestone</div>
                  {wk.map((w) => (
                    <div key={w.toISOString()} className="border-l p-3">
                      {w.toLocaleDateString("en-US", { month: "short", day: "2-digit" })}
                    </div>
                  ))}
                </div>
                {ms.map((m: any, idx: number) => {
                  const due = (new Date(m.due_date).getTime() - start.getTime()) / (7 * 86400000);
                  const left = Math.max(0, Math.min(11, due - 2));
                  const color = [
                    "var(--rap-chart-5)",
                    "var(--rap-chart-4)",
                    "var(--rap-chart-2)",
                    "var(--rap-chart-6)",
                    "var(--rap-chart-3)",
                    "var(--rap-chart-1)",
                  ][idx % 6];
                  const pct = ["COMPLETED", "DONE"].includes(m.status)
                    ? 100
                    : m.status === "IN_REVIEW"
                      ? 80
                      : m.status === "IN_PROGRESS"
                        ? 40
                        : 0;
                  return (
                    <div key={m.id} className="grid min-w-[800px] grid-cols-[220px_1fr] border-b border-slate-100">
                      <div className="flex items-center gap-2 p-3 text-sm font-medium">
                        <span className="h-3 w-3 rounded-sm" style={{ background: color }} />
                        {m.title}
                      </div>
                      <div className="relative h-12">
                        <div
                          className="absolute top-3 flex h-6 items-center overflow-hidden rounded px-2 text-xs font-semibold text-white"
                          style={{ left: (left / 12) * 100 + "%", width: (2.5 / 12) * 100 + "%", background: color }}
                        >
                          {pct}%
                        </div>
                      </div>
                    </div>
                  );
                })}
                {!ms.length && (
                  <p className="p-6 text-sm text-slate-500">
                    Add milestones with due dates to see them on the timeline.
                  </p>
                )}
              </div>
            );
          })()}

        {page === "summary" && d && (
          <div className="mt-4 grid gap-4 grid-cols-1 md:grid-cols-4">
            {[
              ["Completed", `${done} tasks`, "check"],
              ["Updated", `${iss.filter((i) => days(i.updated) <= 7).length} in the last 7 days`, "edit"],
              ["Created", `${iss.filter((i) => days(i.created) <= 7).length} in the last 7 days`, "plus"],
              [
                "Due soon",
                `${iss.filter((i) => i.deadline && i.st !== "done" && -days(i.deadline) <= 7 && -days(i.deadline) >= 0).length} next 7 days`,
                "clock",
              ],
            ].map((s) => (
              <div key={s[0]} className="flex items-center gap-3 rounded-lg border border-slate-200 p-4">
                <span className="flex h-10 w-10 items-center justify-center rounded-full bg-brand-soft text-link">
                  <Ic n={s[2]} s={18} />
                </span>
                <div>
                  <p className="font-semibold">{s[1]}</p>
                  <p className="text-xs text-slate-500">{s[0]}</p>
                </div>
              </div>
            ))}
            <Card c="md:col-span-2 rounded-lg">
              <p className="mb-3 font-semibold">Status overview</p>
              {COLS.map((c) => (
                <div key={c[0]} className="mb-2 flex items-center gap-3 text-sm">
                  <span className="w-28 text-xs text-slate-500">{c[1]}</span>
                  <div className="flex-1">
                    <Bar
                      v={iss.length ? (iss.filter((i) => i.st === c[0]).length / iss.length) * 100 : 0}
                      c="bg-brand"
                    />
                  </div>
                  <b className="w-4">{iss.filter((i) => i.st === c[0]).length}</b>
                </div>
              ))}
            </Card>
            <Card c="md:col-span-2 rounded-lg">
              <p className="mb-3 font-semibold">Team workload</p>
              {Array.from(new Set(iss.map((i) => i.as))).map((n) => {
                const mine = iss.filter((i) => i.as === n && i.st !== "done").length;
                return (
                  <div key={n} className="mb-2 flex items-center gap-3 text-sm">
                    <Av name={n} s={24} />
                    <span className="w-32 truncate">{n}</span>
                    <div className="flex-1">
                      <Bar v={iss.length ? (mine / iss.length) * 100 : 0} c="bg-accent" />
                    </div>
                    <b className="w-4">{mine}</b>
                  </div>
                );
              })}
              {!iss.length && <p className="text-sm text-slate-500">No tasks yet.</p>}
            </Card>
            {/* Reports (inventory gap 9): velocity per sprint from existing sprint and task data. */}
            <Card c="md:col-span-4 rounded-lg">
              <p className="mb-1 font-semibold">Sprint velocity</p>
              <p className="mb-3 text-xs text-slate-500">Estimated hours completed in each sprint.</p>
              {(() => {
                const sprints = (Array.isArray(sprintsQ.data) ? sprintsQ.data : []).slice(-8);
                const rows = sprints.map((sp: any) => {
                  const its = iss.filter((i) => i.sprintId === sp.id);
                  const done = its.filter((i) => i.st === "done").reduce((a, i) => a + (Number(i.sp) || 0), 0);
                  const total = its.reduce((a, i) => a + (Number(i.sp) || 0), 0);
                  return { id: sp.id, name: sp.name, done, total, status: sp.status };
                });
                const max = Math.max(1, ...rows.map((r) => r.total));
                return rows.length ? (
                  <ul className="flex h-40 items-end gap-3" aria-label="Sprint velocity">
                    {rows.map((r) => (
                      <li key={r.id} className="flex flex-1 flex-col items-center gap-1 text-xs">
                        <span className="tabular-nums">
                          {r.done}/{r.total}h
                        </span>
                        <span className="relative w-full max-w-12 flex-1">
                          <span
                            className="absolute bottom-0 w-full rounded-t bg-slate-200"
                            style={{ height: `${(r.total / max) * 100}%` }}
                          />
                          <span
                            className="absolute bottom-0 w-full rounded-t bg-brand"
                            style={{ height: `${(r.done / max) * 100}%` }}
                          />
                        </span>
                        <span className="w-full truncate text-center text-slate-500" title={r.name}>
                          {r.name}
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-sm text-slate-500">Create a sprint in the backlog to see velocity.</p>
                );
              })()}
            </Card>
          </div>
        )}

        {page === "issues" && d && (
          <div className="mt-4 overflow-hidden rounded-lg border border-slate-200">
            <TableScroll label="Tasks">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 text-left text-xs uppercase text-slate-500">
                  <tr>
                    {["Type", "Key", "Summary", "Status", "Assignee", "Priority", "Estimate"].map((h) => (
                      <th key={h} className="px-3 py-2">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {shown.map((i) => (
                    <tr
                      key={i.id}
                      onClick={() => setOpenId(i.id)}
                      className="cursor-pointer border-t border-slate-100 hover:bg-slate-50"
                    >
                      <td className="px-3 py-2">
                        <TI t={i.type} />
                      </td>
                      <td className="px-3 py-2 text-link">{i.k}</td>
                      <td className="px-3 py-2">{i.t}</td>
                      <td className="px-3 py-2">
                        <Tag t="gray">{COLS.find((c) => c[0] === i.st)![1]}</Tag>
                      </td>
                      <td className="px-3 py-2">{i.as}</td>
                      <td className="px-3 py-2">
                        <PI p={i.pri} />
                      </td>
                      <td className="px-3 py-2">{i.sp ? `${i.sp}h` : "—"}</td>
                    </tr>
                  ))}
                  {!shown.length && (
                    <tr>
                      <td colSpan={7} className="px-3 py-6 text-center text-slate-500">
                        No tasks.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </TableScroll>
          </div>
        )}

        {page === "reports" && d && (
          <div className="mt-4 grid gap-4 grid-cols-1 md:grid-cols-2">
            <Card c="rounded-lg">
              <p className="font-semibold">Completed per week</p>
              <div className="mt-4 flex h-40 items-end gap-3">
                {perWeek.map((v, i) => (
                  <div key={i} className="flex flex-1 flex-col items-center justify-end gap-1">
                    <div
                      className="w-full rounded-t bg-brand"
                      style={{ height: Math.max(2, (v / Math.max(1, ...perWeek)) * 140) }}
                    />
                    <span className="text-[10px] text-slate-500">
                      {weeks[i].toLocaleDateString("en-US", { month: "short", day: "2-digit" })}
                    </span>
                  </div>
                ))}
              </div>
              <p className="mt-2 text-xs text-slate-500">Tasks moved to done, by week</p>
            </Card>
            <Card c="rounded-lg">
              <p className="font-semibold">Open work by status</p>
              {COLS.slice(0, 3).map((c) => (
                <div key={c[0]} className="mt-3 flex items-center gap-3 text-sm">
                  <span className="w-28 text-xs text-slate-500">{c[1]}</span>
                  <div className="flex-1">
                    <Bar v={iss.length ? (iss.filter((i) => i.st === c[0]).length / iss.length) * 100 : 0} />
                  </div>
                  <b className="w-4">{iss.filter((i) => i.st === c[0]).length}</b>
                </div>
              ))}
              <p className="mt-3 text-xs text-slate-500">
                {iss.filter((i) => i.raw === "BLOCKED").length} blocked · {epics.length} milestone group
                {epics.length === 1 ? "" : "s"}
              </p>
            </Card>
          </div>
        )}
      </div>

      {open && (
        <div className="fixed inset-0 z-[90] flex justify-end bg-black/50" onClick={() => setOpenId(null)}>
          <div
            ref={issueBox}
            tabIndex={-1}
            role="dialog"
            aria-modal="true"
            aria-label={open.t}
            className="rap-issue-drawer h-full w-full max-w-3xl overflow-y-auto bg-surface shadow-menu"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-200 p-4">
              <div className="flex items-center gap-2 text-sm text-slate-600">
                {open.ep !== "—" && (
                  <>
                    <span className="rounded bg-accent-soft px-1.5 text-xs font-bold text-accent">{open.ep}</span>/
                  </>
                )}
                <TI t={open.type} />
                <b>{open.k}</b>
              </div>
              <button aria-label="Close" onClick={() => setOpenId(null)} className="rounded p-1.5 hover:bg-slate-100">
                <Ic n="x" />
              </button>
            </div>
            <div className="grid gap-6 p-6 grid-cols-1 md:grid-cols-[1fr_280px]">
              <div>
                <h2 className="text-2xl font-semibold">{open.t}</h2>
                <p className="mt-5 font-semibold">Description</p>
                <p className="mt-1 whitespace-pre-line text-sm leading-6 text-slate-700">
                  {open.d || "No description."}
                </p>
                <div className="mt-5 flex items-center gap-3">
                  <p className="font-semibold">Activity</p>
                  <div role="tablist" aria-label="Activity" className="rap-segmented">
                    {(["Comments", "History"] as const).map((t) => (
                      <button key={t} role="tab" aria-selected={activityTab === t} onClick={() => setActivityTab(t)}>
                        {t}
                      </button>
                    ))}
                  </div>
                </div>
                {activityTab === "History" ? (
                  <ul className="mt-3 space-y-3 text-sm">
                    {(Array.isArray(activityQ.data) ? activityQ.data : [])
                      .filter(
                        (a: any) =>
                          a.payload?.task_id === open.id ||
                          (a.action === "TASK_CREATED" && a.payload?.title === open.t),
                      )
                      .map((a: any) => (
                        <li key={a.id} className="flex gap-3">
                          <Av name={name(a.actor_id)} s={28} />
                          <p>
                            <b>{name(a.actor_id)}</b>{" "}
                            {a.action === "TASK_CREATED"
                              ? "created this item"
                              : a.action === "TASK_COMMENTED"
                                ? "commented"
                                : a.action === "TASK_DEPENDENCY_ADDED"
                                  ? "linked a prerequisite"
                                  : `changed ${
                                      Object.keys(a.payload || {})
                                        .filter((k) => k !== "task_id")
                                        .map((k) => k.replace(/_/g, " "))
                                        .join(", ") || "details"
                                    }`}{" "}
                            <span className="text-xs text-slate-500">{new Date(a.created_at).toLocaleString()}</span>
                          </p>
                        </li>
                      ))}
                    {activityQ.loading && <li className="text-slate-500">Loading history…</li>}
                  </ul>
                ) : (
                  <>
                    <form
                      className="mt-2 flex gap-3"
                      onSubmit={(e) => {
                        e.preventDefault();
                        if (!comment.trim()) return;
                        act(async () => {
                          await api.post(`/projects/tasks/${open.id}/comments`, { content: comment.trim() });
                          setComment("");
                        });
                      }}
                    >
                      <Av name={user.full_name || "You"} s={32} />
                      <input
                        aria-label="Add a comment"
                        value={comment}
                        onChange={(e) => setComment(e.target.value)}
                        placeholder="Add a comment..."
                        className="h-10 flex-1 rounded border border-slate-300 px-3 text-sm outline-none"
                      />
                    </form>
                    {(d?.comments ?? [])
                      .filter((c: any) => c.task_id === open.id)
                      .slice()
                      .reverse()
                      .map((c: any) => (
                        <div key={c.id} className="mt-4 flex gap-3 text-sm">
                          <Av name={name(c.author_id)} s={32} />
                          <div>
                            <p>
                              <b>{name(c.author_id)}</b>{" "}
                              <span className="text-xs text-slate-500">{new Date(c.created_at).toLocaleString()}</span>
                            </p>
                            <p className="whitespace-pre-line text-slate-700">{c.content}</p>
                          </div>
                        </div>
                      ))}
                  </>
                )}
              </div>
              <div>
                <select
                  aria-label="Status"
                  value={open.raw}
                  onChange={(e) => patch(open.id, { status: e.target.value })}
                  className="h-9 w-full rounded bg-brand-soft px-3 text-sm font-bold text-link"
                >
                  {[
                    ["TODO", "TO DO"],
                    ["IN_PROGRESS", "IN PROGRESS"],
                    ["BLOCKED", "BLOCKED"],
                    ["REVIEW", "IN REVIEW"],
                    ["COMPLETED", "DONE"],
                  ].map((c) => (
                    <option key={c[0]} value={c[0]}>
                      {c[1]}
                    </option>
                  ))}
                </select>
                <div className="mt-4 rounded-lg border border-slate-200 text-sm">
                  <div className="flex items-center justify-between border-b border-slate-100 p-3">
                    <span className="text-slate-500">Assignee</span>
                    {company ? (
                      <select
                        aria-label="Assignee"
                        value={open.asId || ""}
                        onChange={(e) => patch(open.id, { assigned_user_id: e.target.value || null })}
                        className="max-w-[150px] rounded border border-slate-200 px-1 text-sm"
                      >
                        <option value="">Unassigned</option>
                        {members.map((m) => (
                          <option key={m} value={m}>
                            {name(m)}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <span className="font-medium">{open.as}</span>
                    )}
                  </div>
                  <div className="flex items-center justify-between border-b border-slate-100 p-3">
                    <span className="text-slate-500">Priority</span>
                    <select
                      aria-label="Priority"
                      value={Object.keys(PRI).find((k) => PRI[k] === open.pri && k !== "CRITICAL") || "MEDIUM"}
                      onChange={(e) => patch(open.id, { priority: e.target.value })}
                      className="rounded border border-slate-200 px-1 text-sm"
                    >
                      {["LOW", "MEDIUM", "HIGH", "URGENT"].map((p) => (
                        <option key={p} value={p}>
                          {p.charAt(0) + p.slice(1).toLowerCase()}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="flex items-center justify-between border-b border-slate-100 p-3">
                    <span className="text-slate-500">Sprint</span>
                    <select
                      aria-label="Sprint"
                      value={open.sprintId ?? ""}
                      onChange={(e) => patch(open.id, { sprint_id: e.target.value || null }, "Sprint updated")}
                      className="max-w-[150px] rounded border border-slate-200 px-1 text-sm"
                    >
                      <option value="">Backlog</option>
                      {(sprintsQ.data ?? [])
                        .filter((sp: any) => sp.status !== "COMPLETED" || sp.id === open.sprintId)
                        .map((sp: any) => (
                          <option key={sp.id} value={sp.id}>
                            {sp.name}
                          </option>
                        ))}
                    </select>
                  </div>
                  <div className="flex items-center justify-between border-b border-slate-100 p-3">
                    <span className="text-slate-500">Type</span>
                    <select
                      aria-label="Work item type"
                      value={open.type.toUpperCase()}
                      onChange={(e) => patch(open.id, { item_type: e.target.value })}
                      className="rounded border border-slate-200 px-1 text-sm"
                    >
                      {["TASK", "BUG", "STORY", "EPIC"].map((t) => (
                        <option key={t} value={t}>
                          {t.charAt(0) + t.slice(1).toLowerCase()}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="flex items-center justify-between gap-2 border-b border-slate-100 p-3">
                    <span className="text-slate-500">Labels</span>
                    <input
                      aria-label="Labels, comma separated"
                      key={`${open.id}-${open.version}`}
                      defaultValue={open.labels.join(", ")}
                      onBlur={(e) => {
                        const next = e.target.value
                          .split(",")
                          .map((l) => l.trim())
                          .filter(Boolean);
                        if (next.join(",") !== open.labels.join(",")) patch(open.id, { labels: next }, "Labels saved");
                      }}
                      className="w-40 rounded border border-slate-200 px-1 text-sm"
                    />
                  </div>
                  <div className="flex items-center justify-between border-b border-slate-100 p-3">
                    <span className="text-slate-500">Notifications</span>
                    <span className="flex gap-1">
                      <button className="text-link underline" onClick={() => watch(open.id, true)}>
                        Watch
                      </button>
                      <span className="text-slate-400">/</span>
                      <button className="text-slate-600 underline" onClick={() => watch(open.id, false)}>
                        Unwatch
                      </button>
                    </span>
                  </div>
                  {[
                    ["Estimate", open.sp ? `${open.sp} hours` : "—"],
                    ["Due", open.deadline ? new Date(open.deadline).toLocaleDateString() : "—"],
                    ["Milestone", open.ep],
                  ].map((r) => (
                    <div key={r[0]} className="flex justify-between border-b border-slate-100 p-3 last:border-0">
                      <span className="text-slate-500">{r[0]}</span>
                      <span className="font-medium">{r[1]}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
      <Modal open={create} onClose={() => setCreate(false)} title="Create task">
        <div className="space-y-3">
          <Field label="Summary">
            <input
              value={nt.title}
              onChange={(e) => setNt({ ...nt, title: e.target.value })}
              className={inputCls}
              placeholder="What needs to be done?"
            />
          </Field>
          <Field label="Description">
            <textarea
              rows={3}
              value={nt.desc}
              onChange={(e) => setNt({ ...nt, desc: e.target.value })}
              className={cx(inputCls, "h-auto py-2")}
            />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Priority">
              <select value={nt.pri} onChange={(e) => setNt({ ...nt, pri: e.target.value })} className={inputCls}>
                {["LOW", "MEDIUM", "HIGH", "URGENT"].map((p) => (
                  <option key={p} value={p}>
                    {p.charAt(0) + p.slice(1).toLowerCase()}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Type">
              <select value={nt.type} onChange={(e) => setNt({ ...nt, type: e.target.value })} className={inputCls}>
                {["TASK", "BUG", "STORY", "EPIC"].map((t) => (
                  <option key={t} value={t}>
                    {t.charAt(0) + t.slice(1).toLowerCase()}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Labels (comma separated)">
              <input
                value={nt.labels}
                onChange={(e) => setNt({ ...nt, labels: e.target.value })}
                className={inputCls}
              />
            </Field>
            <Field label="Milestone / epic">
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
        <div className="mt-5 flex justify-end gap-2">
          <Btn v="gray" onClick={() => setCreate(false)}>
            Cancel
          </Btn>
          <Btn v="primary" onClick={add}>
            Create
          </Btn>
        </div>
      </Modal>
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
      <Notice text={notice} onDismiss={() => setNotice("")} />
    </div>
  );
}
