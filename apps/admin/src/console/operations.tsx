"use client";

import { useState } from "react";
import { api } from "@/lib/client";
import { BarChart } from "./dashboard";
import { Ic } from "./icons";
import { Monogram } from "./illustrations";
import { ReasonDialog, Section, State, useLoad, when, At, Badge, human, Chips, useSort } from "./kit";

interface Operations {
  measured_at: string;
  projects_by_status: Record<string, number>;
  documents_by_kind: Record<string, number>;
  open_tasks: number;
  overdue_tasks: number;
  upcoming_meetings: number;
  support_active: number;
  email_pending: number;
  email_dead: number;
}

export function PlatformOperations() {
  const q = useLoad<Operations>("/admin/operations/summary");
  const metric = (label: string, value: number | undefined, accent: string, icon: string) => (
    <div className={`card kpi metric accent-${accent}`} key={label}>
      <span className="kpi-label">
        <Ic n={icon} s={16} />
        {label}
      </span>
      <strong>{value != null ? value.toLocaleString() : "—"}</strong>
    </div>
  );
  const projectRows = q.data
    ? Object.entries(q.data.projects_by_status).map(([status, count]) => ({
        name: human(status),
        value: count,
      }))
    : [];
  const docLabels: Record<string, string> = { DOC: "Documents", SHEET: "Spreadsheets", SLIDES: "Presentations" };
  const docRows = q.data
    ? Object.entries(q.data.documents_by_kind).map(([kind, count]) => ({
        name: docLabels[kind] ?? kind,
        value: count,
      }))
    : [];
  const quickLinks: [string, string, string, string][] = [
    ["tickets", "Open support queue", "inbox", "orange"],
    ["integrations", "Review integrations", "link", "slate"],
    ["status", "Service health", "zap", "green"],
    ["sources", "Job source activity", "globe", "teal"],
    ["audit", "Audit history", "list", "amber"],
  ];
  return (
    <Section
      title="Platform operations"
      action={
        <button className="btn" onClick={q.reload}>
          Refresh
        </button>
      }
    >
      <p className="muted">Delivery, collaboration and service queues across the platform.</p>
      <State loading={q.loading && !q.data} error={q.error} retry={q.reload} />
      {/* After a refusal or failure there are no figures: show the message, not empty cards. */}
      {!q.error && (
        <>
          <h3 className="section-label">Delivery workload</h3>
          <div className="kpi-grid">
            {metric("Open work items", q.data?.open_tasks, "violet", "layers")}
            {metric("Overdue work items", q.data?.overdue_tasks, q.data?.overdue_tasks ? "red" : "green", "clock")}
            {metric("Upcoming meetings", q.data?.upcoming_meetings, "blue", "users")}
          </div>
          <div className="dash-cols">
            <div className="card accent-violet card-accented">
              <div className="card-head">
                <div className="card-title-row">
                  <span className="nav-icon small accent-violet" aria-hidden>
                    <Ic n="briefcase" s={15} />
                  </span>
                  <h3>Project portfolio</h3>
                </div>
                <a href="#portfolio">Manage projects</a>
              </div>
              {q.data && projectRows.length === 0 && <p className="muted">No projects yet.</p>}
              {projectRows.length > 0 && <BarChart label="Projects by status" rows={projectRows} />}
            </div>
            <div className="card accent-teal card-accented">
              <div className="card-head">
                <div className="card-title-row">
                  <span className="nav-icon small accent-teal" aria-hidden>
                    <Ic n="file" s={15} />
                  </span>
                  <h3>Workspace documents</h3>
                </div>
              </div>
              {q.data && docRows.length === 0 && <p className="muted">No documents yet.</p>}
              {docRows.length > 0 && <BarChart label="Documents by kind" rows={docRows} />}
            </div>
          </div>
          <h3 className="section-label">Service queues</h3>
          <div className="kpi-grid">
            {metric("Active support tickets", q.data?.support_active, "orange", "inbox")}
            {metric("Emails awaiting delivery", q.data?.email_pending, "amber", "bell")}
            {metric("Email delivery failures", q.data?.email_dead, q.data?.email_dead ? "red" : "green", "alert")}
          </div>
        </>
      )}
      <div className="quick-tile-grid">
        {quickLinks.map(([href, label, icon, accent]) => (
          <a className={`card queue accent-${accent}`} key={href} href={`#${href}`}>
            <span className="nav-icon" aria-hidden>
              <Ic n={icon} s={18} />
            </span>
            <div>
              <strong>{label}</strong>
              <span>Open view</span>
            </div>
          </a>
        ))}
      </div>
      {q.data && <p className="muted">Measured {when(q.data.measured_at)}</p>}
    </Section>
  );
}

interface Project {
  id: string;
  title: string;
  organisation: string;
  status: string;
  contract_id: string | null;
  task_count: number;
  created_at: string;
}
const STATUSES = ["CREATED", "PLANNING", "ACTIVE", "REVIEW", "COMPLETED", "CANCELLED"];

export function ProjectPortfolio({ writable }: { writable: boolean }) {
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("");
  const [skip, setSkip] = useState(0);
  const [change, setChange] = useState<{ project: Project; status: string } | null>(null);
  const params = new URLSearchParams({ query, skip: String(skip), limit: "30" });
  if (status) params.set("project_status", status);
  const q = useLoad<Project[]>(`/admin/operations/projects?${params}`);
  const sort = useSort(q.data, {
    project: (p) => p.title,
    organisation: (p) => p.organisation,
    status: (p) => STATUSES.indexOf(p.status),
    items: (p) => p.task_count,
    created: (p) => p.created_at,
  });
  return (
    <Section
      title="Project portfolio"
      action={
        <button className="btn" onClick={q.reload}>
          Refresh
        </button>
      }
    >
      <p className="muted">
        Delivery across all organisations. Changes require an audit reason and the current project state.
      </p>
      <form
        className="toolbar"
        onSubmit={(event) => {
          event.preventDefault();
          setQuery(search.trim());
          setSkip(0);
        }}
      >
        <Chips
          label="Project status filter"
          value={status}
          onChange={(v) => {
            setStatus(v);
            setSkip(0);
          }}
          options={[["", "All"], ...STATUSES.map((v): [string, string] => [v, human(v)])]}
        />
        <input
          className="input"
          aria-label="Search projects"
          placeholder="Project title"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
        <button className="btn">Search</button>
      </form>
      <State
        loading={q.loading && !q.data}
        error={q.error}
        empty={q.data?.length === 0}
        retry={q.reload}
        emptyTitle={query ? "No projects match" : status ? "No projects in this view" : "No projects yet"}
        emptyHint={
          query
            ? "Try a different project title."
            : status
              ? "Pick All to widen the list."
              : "Delivery projects appear here once members start one."
        }
      />
      {!!q.data?.length && (
        <div className="card">
          <table aria-label="Project portfolio">
            <thead>
              <tr>
                {sort.th("project", "Project")}
                {sort.th("organisation", "Organisation")}
                {sort.th("status", "Status")}
                {sort.th("items", "Work items", "num")}
                {sort.th("created", "Created")}
                <th>Manage</th>
              </tr>
            </thead>
            <tbody>
              {sort.sorted.map((project) => (
                <tr key={project.id}>
                  <td>
                    <div className="person-cell">
                      <Monogram name={project.title} size={30} />
                      <div>
                        <strong>{project.title}</strong>
                        {project.contract_id && <p className="muted" style={{ margin: 0 }}>Linked contract</p>}
                      </div>
                    </div>
                  </td>
                  <td>{project.organisation}</td>
                  <td>
                    <Badge status={project.status} />
                  </td>
                  <td className="num">{project.task_count.toLocaleString()}</td>
                  <td className="time">
                    <At iso={project.created_at} />
                  </td>
                  <td>
                    <select
                      aria-label={`Change status for ${project.title}`}
                      className="input"
                      disabled={!writable || q.loading}
                      value={project.status}
                      onChange={(event) => setChange({ project, status: event.target.value })}
                    >
                      {STATUSES.map((value) => (
                        <option key={value} value={value}>
                          {human(value)}
                        </option>
                      ))}
                    </select>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div className="pager">
        <span className="muted">{q.total?.toLocaleString() ?? "—"} projects</span>
        <div className="row">
          <button className="btn" disabled={skip === 0 || q.loading} onClick={() => setSkip(Math.max(0, skip - 30))}>
            Previous
          </button>
          <button
            className="btn"
            disabled={q.loading || skip + 30 >= (q.total ?? 0)}
            onClick={() => setSkip(skip + 30)}
          >
            Next
          </button>
        </div>
      </div>
      {change && (
        <ReasonDialog
          title={`Change ${change.project.title} to ${human(change.status)}`}
          confirmWord={change.status === "CANCELLED" ? change.project.title : undefined}
          danger={change.status === "CANCELLED"}
          onCancel={() => setChange(null)}
          onConfirm={async (reason) => {
            await api(`/admin/operations/projects/${change.project.id}/status`, {
              method: "PATCH",
              json: { status: change.status, expected_status: change.project.status, reason },
            });
            setChange(null);
            q.reload();
          }}
        />
      )}
    </Section>
  );
}
