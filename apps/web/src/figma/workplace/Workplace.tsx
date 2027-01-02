"use client";
// The Workplace start page: make something, carry on, open a tool, see what is due.
import { useEffect, useState } from "react";
import { Art } from "@/components/Art";
import api, { extractErrorMessage } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { DocArt } from "../files/art";
import type { DocPreview } from "../files/model";
import { displayName, goRoute, isMember, useApi } from "../live";
import { SlideView } from "../office/SlideView";
import { Btn, Ic, Lg, Notice } from "../rap_kit";
import { WORKSPACE_GROUPS, catalog } from "../rap_shell";
import { TEMPLATES, previewOf, type TemplateKind } from "../workspace_templates";
import { WORKSPACE_APPS } from "../WorkspaceBar";
import { Pills } from "../community/parts";

const greeting = () => {
  const h = new Date().getHours();
  return h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
};
type WsDoc = {
  id: string;
  kind: "DOC" | "SHEET" | "SLIDES";
  title: string;
  owner_id: string;
  updated_at: string;
  my_role: string;
  preview?: DocPreview | null;
};
const KIND: Record<string, [name: string, icon: string, tone: string]> = {
  DOC: ["Document", "file", "docs"],
  SHEET: ["Spreadsheet", "grid", "sheets"],
  SLIDES: ["Presentation", "play", "slides"],
};
const ago = (iso: string) => {
  const m = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (m < 1) return "Just now";
  if (m < 60) return `${m} min ago`;
  if (m < 1440) return `${Math.round(m / 60)} h ago`;
  return new Date(iso).toLocaleDateString();
};
const plural = (k: number, one: string) => `${k} ${one}${k === 1 ? "" : "s"}`;

/** One line per Workplace tool. A test fails if a tool in the navigation catalog has no description. */
export const WORKSPACE_TOOL_BLURBS: Record<string, string> = {
  projects: "Plan work on boards",
  backlog: "Plan sprints and prioritise work",
  timeline: "Milestones and dates on a timeline",
  docs: "Write together",
  sheets: "Budgets, lists, formulas",
  slides: "Build and present",
  files: "Keep and share files",
  repos: "Code, commits and issues",
  quality: "Check a pull request",
  browser: "Browse with tabs",
};
export const workspaceTools = () =>
  catalog.Workplace.groups
    .filter((g) => WORKSPACE_GROUPS.includes(g.label))
    .map((g) => ({ label: g.label, items: g.items.filter(([route]) => route !== "workspace") }))
    .filter((g) => g.items.length);

const openDoc = (id: string, kind: string) => {
  try {
    sessionStorage.setItem("rap-doc-id", id);
  } catch {
    /* storage unavailable */
  }
  goRoute(`${kind === "SHEET" ? "sheets" : kind === "SLIDES" ? "slides" : "docs"}/${encodeURIComponent(id)}`);
};

/** Time worked on a task, logged to its work diary. */
function Timer({ tasks, say }: { tasks: { id: string; title: string }[]; say: (m: string) => void }) {
  const [run, setRun] = useState(false);
  const [secs, setSecs] = useState(0);
  const [taskId, setTaskId] = useState("");
  const [note, setNote] = useState("");
  useEffect(() => {
    if (!run) return;
    const t = setInterval(() => setSecs((x) => x + 1), 1000);
    return () => clearInterval(t);
  }, [run]);
  const two = (n: number) => String(Math.floor(n)).padStart(2, "0");
  const logTime = async () => {
    const minutes = Math.max(1, Math.round(secs / 60));
    if (!taskId) return say("Choose the task you worked on.");
    try {
      await api.post(`/projects/tasks/${taskId}/ledger`, {
        duration_minutes: Math.min(minutes, 1440),
        description: note.trim() || "Tracked with the workspace timer",
      });
      setRun(false);
      setSecs(0);
      setNote("");
      say(`Logged ${plural(minutes, "minute")}`);
    } catch (e) {
      say(extractErrorMessage(e, "Couldn't log that time."));
    }
  };
  return (
    <section className="rap-wp-timer" aria-label="Time tracker" data-run={run || undefined}>
      <h2>Time tracker</h2>
      <p role="timer">
        {two(secs / 3600)}:{two((secs % 3600) / 60)}:{two(secs % 60)}
      </p>
      <select aria-label="Task" value={taskId} onChange={(e) => setTaskId(e.target.value)}>
        <option value="">Choose a task…</option>
        {tasks.map((t) => (
          <option key={t.id} value={t.id}>
            {t.title}
          </option>
        ))}
      </select>
      {secs > 0 && (
        <input
          aria-label="What did you work on?"
          placeholder="What did you work on?"
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
      )}
      <div>
        <Btn icon={run ? "clock" : "play"} onClick={() => setRun(!run)}>
          {run ? "Pause" : secs ? "Resume" : "Start timer"}
        </Btn>
        {secs > 0 && <Btn onClick={logTime}>Log time</Btn>}
      </div>
    </section>
  );
}

export function Workspace() {
  const { user } = useAuth();
  const member = isMember(user);
  const docsQ = useApi<WsDoc[]>(user ? "/documents" : null, { preview: true });
  const projectsQ = useApi<any[]>(user ? "/projects" : null);
  const tasksQ = useApi<any[]>(member ? "/projects/my-tasks" : null);
  const offersQ = useApi<any[]>(member ? "/projects/my-offers" : null);
  const contractsQ = useApi<any[]>(user ? "/contracts/me" : null);
  const repQ = useApi<any>(member ? `/projects/reputation/${user!.id}` : null);
  const [notice, setNotice] = useState("");
  const [expanded, setExpanded] = useState(false);
  const [kind, setKind] = useState("DOC");
  const [making, setMaking] = useState(false);

  const create = async (k: TemplateKind, title?: string, content?: Record<string, unknown>) => {
    if (making) return;
    // A visitor sees what the tool does and signs in there.
    if (!user) return goRoute({ DOC: "docs", SHEET: "sheets", SLIDES: "slides" }[k]);
    setMaking(true);
    try {
      const r = await api.post<WsDoc>("/documents", {
        kind: k,
        title: title ?? `Untitled ${KIND[k][0].toLowerCase()}`,
        ...(content ? { content } : {}),
      });
      openDoc(r.data.id, k);
    } catch (e) {
      setNotice(extractErrorMessage(e, "Couldn’t create the file."));
    } finally {
      setMaking(false);
    }
  };
  const docs = docsQ.data ?? [];
  const projects = projectsQ.data ?? [];
  const tasks = (tasksQ.data ?? []).filter((t) => t.task.status !== "COMPLETED");
  const contracts = contractsQ.data ?? [];
  const active = contracts.filter((c) => c.status === "ACTIVE");
  const unsigned = contracts.filter((c) => ["OFFERED", "SIGNED", "DRAFT"].includes(c.status)).length;
  const offers = (offersQ.data ?? []).filter((o) => o.offer.status === "OFFERED").length;
  const due = [
    ...tasks.filter((t) => t.task.deadline).map((t) => [t.task.title, t.task.deadline, "taskmarket"]),
    ...active.flatMap((c) =>
      (c.milestones || [])
        .filter((m: any) => m.due_date && !["APPROVED", "PAID"].includes(m.status))
        .map((m: any) => [`${m.title} · ${c.title}`, m.due_date, "contracts"]),
    ),
  ]
    .sort((a, b) => Date.parse(a[1]) - Date.parse(b[1]))
    .slice(0, 5) as [string, string, string][];
  const n = (k: string) => docs.filter((d) => d.kind === k).length;
  const live: Record<string, string> = {
    projects: projects.length ? plural(projects.length, "board") : "",
    docs: n("DOC") ? plural(n("DOC"), "document") : "",
    sheets: n("SHEET") ? plural(n("SHEET"), "spreadsheet") : "",
    slides: n("SLIDES") ? plural(n("SLIDES"), "presentation") : "",
  };
  const done = (c: any) =>
    c.milestones?.length
      ? Math.round(
          (c.milestones.filter((m: any) => ["APPROVED", "PAID"].includes(m.status)).length / c.milestones.length) * 100,
        )
      : 0;
  // Figures appear once they say something; a wall of zeros helps nobody.
  const figures = [
    [offers, "New offers", "taskmarket"],
    [tasks.length, "Open tasks", "taskmarket"],
    [active.length, "Active contracts", "contracts"],
    [unsigned, "To sign", "contracts"],
    [repQ.data?.rating_count ? repQ.data.average_rating?.toFixed(1) : 0, "Client rating", "reviews"],
    [tasks.length && repQ.data?.completion_rate ? `${repQ.data.completion_rate}%` : 0, "Tasks done", "worklog"],
  ].filter(([v]) => v) as [string | number, string, string][];
  const make: [string, string, string, () => void][] = [
    ["Document", "file", "docs", () => create("DOC")],
    ["Spreadsheet", "grid", "sheets", () => create("SHEET")],
    ["Presentation", "play", "slides", () => create("SLIDES")],
    ["Board", "columns", "boards", () => goRoute("projects")],
    ["Meeting", "video", "review", () => goRoute("meetings/new")],
  ];
  const shared = docs.filter((d) => d.owner_id !== user?.id);
  const first = user ? displayName(user as any).split(" ")[0] : "";
  return (
    <div className="rap-gig rap-ac rap-wp">
      <header className="rap-ac-hero" data-tone="green">
        <div>
          <h1>Workplace</h1>
          <p>
            {greeting()}
            {first && `, ${first}`}. What are you making?
          </p>
          <section aria-label="Create new" className="rap-wp-make">
            {make.map(([label, icon, tone, go]) => (
              <button
                key={label}
                type="button"
                onClick={go}
                disabled={making}
                aria-label={`New ${label.toLowerCase()}`}
              >
                <span data-app={tone} aria-hidden="true">
                  <Ic n={icon} s={24} />
                </span>
                {label}
              </button>
            ))}
          </section>
        </div>
        <Art name="projects" className="rap-ac-art" />
      </header>

      {!!docsQ.error && (
        <div role="alert" className="rap-wp-alert">
          <span>Couldn’t load your files.</span>
          <Btn onClick={docsQ.reload}>Retry files</Btn>
        </div>
      )}
      {docs.length > 0 && (
        <section aria-label="Recent work" className="rap-wp-block">
          <div>
            <h2>Carry on</h2>
            {docs.length > 4 && (
              <button type="button" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
                {expanded ? "Show fewer files" : `Show all ${Math.min(12, docs.length)} recent files`}
              </button>
            )}
          </div>
          <ul className="rap-wp-files">
            {docs.slice(0, expanded ? 12 : 4).map((d) => (
              <li key={d.id}>
                <button
                  type="button"
                  data-app={KIND[d.kind]?.[2]}
                  onClick={() => openDoc(d.id, d.kind)}
                  aria-label={`Open ${d.title}`}
                >
                  <span className="rap-wp-paper">
                    <DocArt kind={d.kind} preview={d.preview} name={d.title} />
                  </span>
                  <b>{d.title}</b>
                  <small>
                    {d.owner_id === user?.id ? "" : "Shared with you · "}
                    {ago(d.updated_at)}
                  </small>
                </button>
              </li>
            ))}
          </ul>
          {shared.length > 0 && (
            <p className="rap-wp-shared">
              {plural(shared.length, "file")} shared with you.{" "}
              <button type="button" onClick={() => goRoute("files")}>
                See in Files
              </button>
            </p>
          )}
        </section>
      )}

      <section aria-label="Your apps" className="rap-wp-apps">
        {WORKSPACE_APPS.filter((a) => a.route !== "workspace").map((a) => (
          <button key={a.route} type="button" data-app={a.tone} onClick={() => goRoute(a.route)}>
            <span aria-hidden="true">
              <Ic n={a.icon} s={38} />
            </span>
            <b>{a.label}</b>
            <small>{live[a.route] || WORKSPACE_TOOL_BLURBS[a.route]}</small>
          </button>
        ))}
      </section>

      <section aria-label="Your work" className="rap-wp-block" hidden={!user}>
        <div>
          <h2>Your work</h2>
          <button type="button" onClick={() => goRoute("work")}>
            Find work
          </button>
        </div>
        {figures.length > 0 && (
          <ul className="rap-wp-figures">
            {figures.map(([value, label, route], k) => (
              <li key={label}>
                <button type="button" data-tone={k} onClick={() => goRoute(route)}>
                  <b>{value}</b>
                  {label}
                </button>
              </li>
            ))}
          </ul>
        )}
        <div className="rap-wp-now">
          {(tasks.length > 0 || projects.length > 0 || active.length > 0) && (
            <ul className="rap-wp-rows">
              {tasks.map((t) => (
                <li key={t.task.id}>
                  <button type="button" onClick={() => goRoute("taskmarket")}>
                    <span data-app="docs" aria-hidden="true">
                      <Ic n="check" s={22} />
                    </span>
                    <span>
                      <b>{t.task.title}</b>
                      <small>
                        {t.project_title} ·{" "}
                        {(t.latest_submission?.status ?? t.task.status).replace(/_/g, " ").toLowerCase()}
                      </small>
                    </span>
                  </button>
                </li>
              ))}
              {active.map((c) => (
                <li key={c.id}>
                  <button type="button" onClick={() => goRoute(`contracts/${c.id}`)}>
                    <Lg name={(c.client_id === user?.id ? c.worker : c.client)?.full_name || c.title} s={48} r={16} />
                    <span>
                      <b>{c.title}</b>
                      <progress max={100} value={done(c)} aria-label={`${done(c)}% of the steps are finished`} />
                    </span>
                  </button>
                </li>
              ))}
              {projects.slice(0, 5).map((p) => (
                <li key={p.id}>
                  <button type="button" onClick={() => goRoute(`project/${p.id}`)}>
                    <Lg name={p.title || p.name || "Project"} s={48} r={16} />
                    <span>
                      <b>{p.title || p.name}</b>
                      <small>Board</small>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {due.length > 0 && (
            <section className="rap-wp-due" aria-label="Upcoming">
              <h2>Due next</h2>
              <ul>
                {due.map(([title, date, route]) => (
                  <li key={title + date}>
                    <button type="button" onClick={() => goRoute(route)}>
                      <time dateTime={date}>
                        {new Date(date).toLocaleDateString(undefined, { day: "numeric", month: "short" })}
                      </time>
                      {title}
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {member && <Timer tasks={tasks.map((t) => t.task)} say={setNotice} />}
        </div>
      </section>

      <section aria-label="Start from a template" className="rap-wp-block">
        <div>
          <h2>Start from a template</h2>
          <Pills
            label="Kind of template"
            items={[
              ["DOC", "Documents"],
              ["SHEET", "Spreadsheets"],
              ["SLIDES", "Presentations"],
            ]}
            value={kind}
            onPick={setKind}
          />
        </div>
        <ul className="rap-wp-files" data-row="">
          {TEMPLATES.filter((t) => t.kind === kind).map((t) => (
            <li key={t.id}>
              <button
                type="button"
                disabled={making}
                data-app={KIND[t.kind][2]}
                onClick={() => create(t.kind, t.title, t.content)}
                title={t.blurb}
              >
                <span className="rap-wp-paper">
                  {t.kind === "SLIDES" ? (
                    <SlideView slide={(t.content as any).slides[0]} theme={(t.content as any).theme} />
                  ) : (
                    <DocArt kind={t.kind} preview={previewOf(t)} name={t.title} />
                  )}
                </span>
                <b>{t.title}</b>
              </button>
            </li>
          ))}
        </ul>
      </section>

      <details className="rap-wp-all">
        <summary>All tools</summary>
        <section aria-label="All tools">
          {workspaceTools().map((g) => (
            <div key={g.label}>
              <h3>{g.label}</h3>
              <ul>
                {g.items.map(([route, label, icon]) => (
                  <li key={route}>
                    <button type="button" title={WORKSPACE_TOOL_BLURBS[route]} onClick={() => goRoute(route)}>
                      <Ic n={icon} s={20} /> {label}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </section>
      </details>
      <Notice text={notice} onDismiss={() => setNotice("")} />
    </div>
  );
}
