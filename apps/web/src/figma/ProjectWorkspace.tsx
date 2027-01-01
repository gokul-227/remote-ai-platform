import {
  AboutProject,
  ActivityPanel,
  MembersPanel,
  type People,
  type Settings,
  SettingsPanel,
  projectStatus,
} from "./ProjectPanels";
import { type Issue, statusLabel } from "./boards/kit";
import { ProjectDemos } from "./ProjectDemos";
import { useState } from "react";
import api, { extractErrorMessage } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { dateTime, goRoute, useApi } from "./live";
import { ChannelView, Deliverables } from "./rap_collab";
import { Btn, Card, Ic, Tabs, Tag } from "./rap_kit";

const WORKSPACE_TABS = ["Overview", "Members", "Resources", "Demos", "Activity", "Settings"];
const WORK_STATES = ["TODO", "IN_PROGRESS", "BLOCKED", "REVIEW", "COMPLETED"];
type Detail = {
  project: Settings & { id: string; description: string; created_at: string; company_id: string };
  milestones: { id: string; title: string; status: string; due_date?: string | null }[];
  tasks: { id: string; status: string; assignee_id?: string | null }[];
  member_ids: string[];
  owner_id?: string | null;
  can_delete?: boolean;
  people: People;
};
type Workspace = {
  contracts: {
    id: string;
    title: string;
    status: string;
    client_id: string;
    worker_id: string;
    milestones: { id: string; title: string; status: string }[];
  }[];
  documents: { id: string; title: string; kind: string }[];
  channels: Parameters<typeof ChannelView>[0]["channel"][];
  meetings: { id: string; title: string; starts_at: string; status: string }[];
  limits: Record<string, number>;
};

export function ProjectWorkspace({
  projectId,
  items,
  onOpen,
  onChanged,
  onDelete,
  initialTab,
}: {
  /** The tab to open on, e.g. "Members" from the board's people button. */
  initialTab?: string;
  projectId: string;
  items: Issue[];
  onOpen: (id: string) => void;
  onChanged: () => void;
  /** Only for someone who may delete the project. */
  onDelete?: () => void;
}) {
  const { user } = useAuth();
  const q = useApi<Workspace>(`/projects/${projectId}/workspace`);
  const detail = useApi<Detail>(`/projects/${projectId}`);
  const [tab, setTab] = useState(() => {
    if (initialTab && WORKSPACE_TABS.includes(initialTab)) return initialTab;
    const t = new URLSearchParams(window.location.hash.split("?")[1] || "").get("tab");
    return t && WORKSPACE_TABS.includes(t) ? t : "Overview";
  });
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [channelId, setChannelId] = useState<string | null>(null);
  const [contractId, setContractId] = useState<string | null>(null);
  const openDocument = (id: string, kind = "DOC") => {
    try {
      sessionStorage.setItem("rap-doc-id", id);
      goRoute(
        `${kind === "SHEET" ? "sheets" : kind === "SLIDES" || kind === "SLIDE" ? "slides" : "docs"}/${encodeURIComponent(id)}`,
      );
    } catch {
      setMessage("Browser storage is unavailable. Open the document from Files.");
    }
  };
  const create = async (kind: "DOC" | "SHEET" | "SLIDE" | "CHANNEL") => {
    setBusy(true);
    setMessage("");
    try {
      if (kind === "CHANNEL") {
        const result = await api.post("/channels", {
          kind: "PROJECT",
          project_id: projectId,
          name: "Project discussion",
        });
        setChannelId(result.data.id);
        q.reload();
      } else {
        const result = await api.post("/documents", {
          kind: kind === "SLIDE" ? "SLIDES" : kind,
          project_id: projectId,
          title: "Untitled project document",
        });
        openDocument(result.data.id, kind);
      }
    } catch (error) {
      setMessage(extractErrorMessage(error, "Could not create the project resource."));
    } finally {
      setBusy(false);
    }
  };
  if (q.error)
    return (
      <div role="alert" className="mt-6">
        Could not load the workspace. <Btn onClick={q.reload}>Retry</Btn>
      </div>
    );
  if (!q.data)
    return (
      <p role="status" className="mt-6">
        Loading workspace…
      </p>
    );
  const data = q.data;
  const channel = data.channels.find((c) => c.id === channelId);
  const contract = data.contracts.find((c) => c.id === contractId);
  const dd = detail.data;
  const counts = (dd?.tasks ?? []).reduce<Record<string, number>>((acc, t) => {
    // New tasks are stored as "todo"; moved tasks carry the board's upper-case names.
    const k = (t.status || "TODO").toUpperCase() === "DONE" ? "COMPLETED" : (t.status || "TODO").toUpperCase();
    return { ...acc, [k]: (acc[k] ?? 0) + 1 };
  }, {});
  const total = (dd?.tasks ?? []).length;
  return (
    <div className="mt-6 space-y-5">
      <Tabs items={WORKSPACE_TABS} v={tab} set={setTab} />
      {tab === "Overview" && dd && (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card p={false} c="rap-pw-project overflow-hidden">
            <div className="rap-pw-cover" aria-hidden />
            <div className="p-5">
              <h2 className="text-xl font-bold">{dd.project.title}</h2>
              <p className="mt-1 whitespace-pre-line text-sm text-slate-600">{dd.project.description}</p>
              <p className="mt-3 text-sm">
                <Tag>{projectStatus(dd.project.status)}</Tag>{" "}
                <span className="text-slate-500">
                  since{" "}
                  {new Date(dd.project.created_at).toLocaleDateString(undefined, {
                    day: "numeric",
                    month: "long",
                    year: "numeric",
                  })}
                </span>
              </p>
            </div>
          </Card>
          <Card>
            <div className="flex items-baseline justify-between gap-2">
              <h2 className="font-semibold">Work</h2>
              <span className="text-sm text-slate-500">
                {total ? `${Math.round(((counts.COMPLETED ?? 0) / total) * 100)}% done` : "No tasks yet"}
              </span>
            </div>
            <div className="rap-pw-bar mt-3" aria-hidden>
              {WORK_STATES.map((s) =>
                counts[s] ? (
                  <span key={s} data-state={s} style={{ flexGrow: counts[s] }} title={`${s} ${counts[s]}`} />
                ) : null,
              )}
            </div>
            <ul className="mt-2 text-sm text-slate-700">
              {WORK_STATES.map((s) => (
                <li key={s} className="flex items-center justify-between py-1">
                  <span className="flex items-center gap-2">
                    <span className="rap-pw-dot" data-state={s} aria-hidden />
                    {statusLabel(s)}
                  </span>
                  <b>{counts[s] ?? 0}</b>
                </li>
              ))}
            </ul>
          </Card>
          <div className="rap-pw-figures lg:col-span-2" role="group" aria-label="Project at a glance">
            {(
              [
                ["users", "Members", dd.member_ids.length, 0],
                ["file", "Documents", data.documents.length, 1],
                ["chat", "Discussions", data.channels.length, 2],
                ["calendar", "Meetings", data.meetings.length, 3],
              ] as const
            ).map(([icon, label, n, tone]) => (
              <div key={label} className="rap-pw-figure">
                <span className="rap-nav-icon rap-tool-tile" data-tone={[0, 1, 4, 2][tone]} aria-hidden>
                  <Ic n={icon} s={18} />
                </span>
                <span>
                  <b>{n}</b>
                  <small>{label}</small>
                </span>
              </div>
            ))}
          </div>
          <Card c="lg:col-span-2">
            <h2 className="font-semibold">Milestones</h2>
            {!dd.milestones.length && <p className="text-sm text-slate-500">No milestones yet.</p>}
            {dd.milestones.map((m) => (
              <p key={m.id} className="flex justify-between py-1 text-sm">
                <span>{m.title}</span>
                <Tag>{m.status}</Tag>
              </p>
            ))}
          </Card>
        </div>
      )}
      {tab === "Demos" && <ProjectDemos projectId={projectId} />}
      {["Members", "Activity", "Settings"].includes(tab) && dd && (
        <div className="rap-pg-split">
          <div>
            {tab === "Members" && (
              <MembersPanel
                projectId={projectId}
                ids={dd.member_ids}
                people={dd.people}
                items={items}
                ownerId={dd.owner_id}
                canManage={!!dd.can_delete}
                onChange={() => {
                  detail.reload();
                  onChanged();
                }}
              />
            )}
            {tab === "Activity" && (
              <ActivityPanel projectId={projectId} people={dd.people} items={items} onOpen={onOpen} />
            )}
            {tab === "Settings" && (
              <SettingsPanel
                projectId={projectId}
                project={dd.project}
                example={items[0]?.key.split("-")[1] ?? "1"}
                onSaved={() => {
                  detail.reload();
                  onChanged();
                }}
                onDelete={onDelete}
              />
            )}
          </div>
          <AboutProject
            project={dd.project}
            figures={[
              ["board", "Work items", total],
              ["users", "Members", dd.member_ids.length],
              ["file", "Documents", data.documents.length],
              ["chat", "Discussions", data.channels.length],
              ["calendar", "Meetings", data.meetings.length],
            ]}
          />
        </div>
      )}
      {tab === "Resources" && (
        <>
          <p className="text-sm text-slate-500">
            Project documents, discussions and engagements. Only resources you can access are shown.
          </p>
          {message && <p role="alert">{message}</p>}
          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <h2 className="font-semibold">Files and documents</h2>
              <div className="my-3 flex flex-wrap gap-2">
                <Btn disabled={busy} onClick={() => create("DOC")}>
                  New document
                </Btn>
                <Btn disabled={busy} onClick={() => create("SHEET")}>
                  New sheet
                </Btn>
                <Btn disabled={busy} onClick={() => create("SLIDE")}>
                  New slides
                </Btn>
              </div>
              {!data.documents.length && <p>No project documents yet.</p>}
              {data.documents.map((doc) => (
                <button className="block py-2 text-link" key={doc.id} onClick={() => openDocument(doc.id, doc.kind)}>
                  {doc.title} · {doc.kind}
                </button>
              ))}
            </Card>
            <Card>
              <h2 className="font-semibold">Discussions</h2>
              <Btn disabled={busy} onClick={() => create("CHANNEL")}>
                New discussion
              </Btn>
              {!data.channels.length && <p>No project discussions yet.</p>}
              {data.channels.map((c) => (
                <button className="block py-2 text-link" key={c.id} onClick={() => setChannelId(c.id)}>
                  # {c.name}
                </button>
              ))}
            </Card>
            <Card>
              <h2 className="font-semibold">Contracts and deliverables</h2>
              {!data.contracts.length && <p>No linked contracts visible to you.</p>}
              {data.contracts.map((c) => (
                <div key={c.id} className="py-2">
                  <button className="text-link" onClick={() => setContractId(c.id)}>
                    {c.title} · {c.status}
                  </button>
                  <button className="ml-3 underline" onClick={() => goRoute(`contractsign/${c.id}`)}>
                    View contract
                  </button>
                </div>
              ))}
            </Card>
            <Card>
              <h2 className="font-semibold">Meetings</h2>
              {!data.meetings.length && <p>No linked meetings visible to you.</p>}
              {data.meetings.map((m) => (
                <p key={m.id} className="py-2">
                  {m.title} · {dateTime(m.starts_at)} ·{" "}
                  {m.status.charAt(0) + m.status.slice(1).toLowerCase().replaceAll("_", " ")}
                </p>
              ))}
              <Btn onClick={() => goRoute("meetings")}>Manage meetings</Btn>
            </Card>
          </div>
          {channel && <ChannelView key={channel.id} channel={channel} onRead={q.reload} />}
          {contract && (
            <section aria-label={`Deliverables for ${contract.title}`}>
              <h2 className="font-semibold">{contract.title} — deliverables and reviews</h2>
              <Deliverables
                key={contract.id}
                contractId={contract.id}
                active={contract.status === "ACTIVE"}
                party={user?.id === contract.client_id ? "client" : user?.id === contract.worker_id ? "worker" : null}
                milestones={contract.milestones}
              />
            </section>
          )}
          <p className="text-xs text-slate-500">
            Showing up to {data.limits.documents} documents and {data.limits.contracts} contracts, discussions and
            meetings. Use the individual apps for older resources.
          </p>
        </>
      )}
    </div>
  );
}
