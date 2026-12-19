"use client";

import { useState, type FormEvent } from "react";
import { api } from "@/lib/client";
import { Monogram } from "./illustrations";
import {
  Chips,
  DetailHeader,
  Drawer,
  Facts,
  ReasonDialog,
  Section,
  State,
  useLoad,
  when,
  At,
  Badge,
  human,
  useSort,
} from "./kit";

interface Incident {
  id: string;
  title: string;
  description: string;
  service: string;
  severity: string;
  status: string;
  assignee_id: string | null;
  version: number;
  created_at: string;
  resolved_at: string | null;
}
interface Activity {
  id: string;
  actor_id: string | null;
  action: string;
  created_at: string;
  payload: { reason?: string; body?: string; before?: unknown; after?: unknown };
}
const severities = ["SEV1", "SEV2", "SEV3", "SEV4"];
const transitions: Record<string, string[]> = {
  OPEN: ["ACKNOWLEDGED"],
  ACKNOWLEDGED: ["INVESTIGATING", "RESOLVED"],
  INVESTIGATING: ["MONITORING", "RESOLVED"],
  MONITORING: ["INVESTIGATING", "RESOLVED"],
  RESOLVED: ["OPEN"],
};
type Action = { title: string; run: (reason: string) => Promise<void> };

export function Incidents({ writable }: { writable: boolean }) {
  const [status, setStatus] = useState("");
  const [severity, setSeverity] = useState("");
  const [offset, setOffset] = useState(0);
  const [selected, setSelected] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [dialog, setDialog] = useState<Action | null>(null);
  const list = useLoad<Incident[]>(
    `/admin/incidents?limit=25&offset=${offset}${status ? `&status=${status}` : ""}${severity ? `&severity=${severity}` : ""}`,
  );
  const sort = useSort(list.data, {
    title: (i) => i.title,
    service: (i) => i.service,
    severity: (i) => i.severity,
    status: (i) => i.status,
    created: (i) => i.created_at,
  });
  const create = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fields = new FormData(e.currentTarget);
    const body = Object.fromEntries(fields);
    setDialog({
      title: "Create incident",
      run: async (reason) => {
        const result = await api<Incident>("/admin/incidents", { method: "POST", json: { ...body, reason } });
        setCreating(false);
        setSelected(result.data.id);
        list.reload();
      },
    });
  };
  return (
    <Section
      title="Incidents"
      action={
        <div className="row">
          <button className="btn" onClick={list.reload}>
            Refresh incidents
          </button>
          <button className="btn primary" disabled={!writable} onClick={() => setCreating(!creating)}>
            New incident
          </button>
        </div>
      }
    >
      {creating && (
        <Drawer title="New incident" onClose={() => setCreating(false)}>
          <form className="panel-form" onSubmit={create}>
            <label>
              Title
              <input className="input" name="title" required maxLength={160} />
            </label>
            <label>
              Service
              <input className="input" name="service" required maxLength={120} />
            </label>
            <label>
              Description
              <textarea className="input" name="description" required maxLength={10000} />
            </label>
            <label>
              Severity
              <select className="input" name="severity" defaultValue="SEV3">
                {severities.map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            </label>
            <button className="btn primary" disabled={!writable}>
              Create
            </button>
          </form>
        </Drawer>
      )}
      <div className="toolbar">
        <Chips
          label="Status"
          value={status}
          onChange={(v) => {
            setStatus(v);
            setOffset(0);
          }}
          options={[["", "All"], ...Object.keys(transitions).map((s): [string, string] => [s, human(s)])]}
        />
        <Chips
          label="Severity filter"
          value={severity}
          onChange={(v) => {
            setSeverity(v);
            setOffset(0);
          }}
          options={[["", "Any severity"], ...severities.map((s): [string, string] => [s, s])]}
        />
      </div>
      <State
        loading={list.loading && !list.data}
        error={list.error}
        empty={list.data?.length === 0}
        retry={list.reload}
        emptyTitle="No incidents"
        emptyHint="Nothing is open. Incidents you declare appear here with their timeline."
      />
      {!!list.data?.length && (
        <div className="card">
          <table>
            <thead>
              <tr>
                {sort.th("title", "Incident")}
                {sort.th("service", "Service")}
                {sort.th("severity", "Severity")}
                {sort.th("status", "Status")}
                {sort.th("created", "Created")}
              </tr>
            </thead>
            <tbody>
              {sort.sorted.map((i) => (
                <tr key={i.id}>
                  <td>
                    <button className="linkish" onClick={() => setSelected(i.id)}>
                      {i.title}
                    </button>
                  </td>
                  <td>
                    <div className="person-cell">
                      <Monogram name={i.service} size={28} />
                      <span>{i.service}</span>
                    </div>
                  </td>
                  <td>
                    <Badge status={i.severity} />
                  </td>
                  <td>
                    <Badge status={i.status} />
                  </td>
                  <td className="time">
                    <At iso={i.created_at} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div className="pager">
        <span className="muted">Page {offset / 25 + 1}</span>
        <div className="row">
          <button className="btn" disabled={!offset || list.loading} onClick={() => setOffset(offset - 25)}>
            Previous incidents
          </button>
          <button
            className="btn"
            disabled={list.data?.length !== 25 || list.loading}
            onClick={() => setOffset(offset + 25)}
          >
            Next incidents
          </button>
        </div>
      </div>
      {selected && (
        <Drawer title="Incident" onClose={() => setSelected(null)}>
          <IncidentDetail key={selected} id={selected} writable={writable} changed={list.reload} />
        </Drawer>
      )}
      {dialog && (
        <ReasonDialog
          title={dialog.title}
          onCancel={() => setDialog(null)}
          onConfirm={async (reason) => {
            await dialog.run(reason);
            setDialog(null);
          }}
        />
      )}
    </Section>
  );
}

function IncidentDetail({ id, writable, changed }: { id: string; writable: boolean; changed: () => void }) {
  const detail = useLoad<Incident>(`/admin/incidents/${id}`);
  const [offset, setOffset] = useState(0);
  const activity = useLoad<Activity[]>(`/admin/incidents/${id}/activity?limit=25&offset=${offset}`);
  const [dialog, setDialog] = useState<Action | null>(null);
  const [note, setNote] = useState("");
  const item = detail.data;
  const mutate = (title: string, fields: Record<string, unknown>) =>
    setDialog({
      title,
      run: async (reason) => {
        await api(`/admin/incidents/${id}`, { method: "PATCH", json: { ...fields, version: item!.version, reason } });
        detail.reload();
        activity.reload();
        changed();
      },
    });
  return (
    <div className="incident-panel">
      <State loading={detail.loading && !detail.data} error={detail.error} retry={detail.reload} />
      {item && (
        <>
          <DetailHeader
            title={item.title}
            subtitle={`${item.service} · version ${item.version}`}
            status={<Badge status={item.status} />}
            actions={
              <>
                {transitions[item.status]?.map((status) => (
                  <button
                    className="btn primary"
                    key={status}
                    disabled={!writable || detail.loading}
                    onClick={() => mutate(`Set status to ${human(status)}`, { status })}
                  >
                    {status === "OPEN" ? "Reopen" : human(status)}
                  </button>
                ))}
                <button
                  className="btn"
                  onClick={() => {
                    detail.reload();
                    activity.reload();
                  }}
                >
                  Refresh detail
                </button>
              </>
            }
          />
          <p>{item.description}</p>
          <Facts
            items={[
              ["Severity", item.severity],
              ["Assignee", item.assignee_id ?? "Unassigned"],
              ["Resolved", when(item.resolved_at)],
            ]}
          />
          <form
            className="panel-form"
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              mutate("Update incident assignment and severity", {
                severity: f.get("severity"),
                assignee_id: f.get("assignee_id") || null,
              });
            }}
            key={item.version}
          >
            <label>
              Incident severity{" "}
              <select className="input" name="severity" defaultValue={item.severity}>
                {severities.map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            </label>
            <label>
              Assignee staff ID
              <input
                className="input"
                name="assignee_id"
                defaultValue={item.assignee_id ?? ""}
                placeholder="Active staff UUID; blank to unassign"
                pattern="[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}"
              />
            </label>
            <button className="btn" disabled={!writable || detail.loading}>
              Save assignment and severity
            </button>
          </form>
          <label>
            Incident note
            <textarea className="input" maxLength={4000} value={note} onChange={(e) => setNote(e.target.value)} />
          </label>
          <button
            className="btn"
            disabled={!writable || !note.trim()}
            onClick={() =>
              setDialog({
                title: "Add incident note",
                run: async (reason) => {
                  await api(`/admin/incidents/${id}/notes`, { method: "POST", json: { body: note, reason } });
                  setNote("");
                  activity.reload();
                },
              })
            }
          >
            Add note
          </button>
        </>
      )}
      <h3>Activity</h3>
      <State
        loading={activity.loading && !activity.data}
        error={activity.error}
        empty={activity.data?.length === 0}
        emptyTitle="No activity yet"
        emptyHint="Updates, status changes and notes on this incident appear here."
        retry={activity.reload}
      />
      {activity.data?.map((a) => (
        <article className="card timeline-card" key={a.id}>
          <strong>{human(a.action.replace(/^admin\./, ""))}</strong>
          <div className="muted">
            {when(a.created_at)} · {a.actor_id ?? "Deleted staff"}
          </div>
          <p>{a.payload.reason}</p>
          {a.payload.body && <p>{a.payload.body}</p>}
          {a.payload.after !== undefined && (
            <pre>{JSON.stringify({ before: a.payload.before, after: a.payload.after }, null, 2)}</pre>
          )}
        </article>
      ))}
      <div className="row">
        <button className="btn" disabled={!offset || activity.loading} onClick={() => setOffset(offset - 25)}>
          Previous activity
        </button>
        <button
          className="btn"
          disabled={activity.data?.length !== 25 || activity.loading}
          onClick={() => setOffset(offset + 25)}
        >
          Next activity
        </button>
      </div>
      {dialog && (
        <ReasonDialog
          title={dialog.title}
          onCancel={() => setDialog(null)}
          onConfirm={async (reason) => {
            await dialog.run(reason);
            setDialog(null);
          }}
        />
      )}
    </div>
  );
}
