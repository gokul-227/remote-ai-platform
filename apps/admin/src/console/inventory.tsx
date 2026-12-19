"use client";

import { Ic } from "./icons";
import { Monogram } from "./illustrations";
import { Section, State, useLoad, when, useSort } from "./kit";

interface Inventory {
  measured_at: string;
  services: { id: string; route_count: number; status: string }[];
  read_views: { name: string; path: string; screen: string }[];
  backup: {
    status: string;
    last_backup_at: string | null;
    last_restore_verified_at: string | null;
    reason: string;
    runbook: string;
    includes: string[];
    excludes: string[];
    required_evidence: string[];
  };
}

export function OperationsInventory() {
  const q = useLoad<Inventory>("/admin/operations/inventory");
  const sort = useSort(q.data?.services, {
    id: (s) => s.id,
    routes: (s) => s.route_count,
    status: (s) => s.status,
  });
  return (
    <Section
      title="Operations inventory"
      action={
        <button className="btn" onClick={q.reload}>
          Refresh
        </button>
      }
    >
      <p className="muted">
        Read-only catalogue of routes mounted in this API process. Route availability does not establish provider health
        or deployment status.
      </p>
      <State loading={q.loading && !q.data} error={q.error} retry={q.reload} />
      {q.data && (
        <>
          <div className="card accent-amber card-accented">
            <div className="card-head">
              <div className="card-title-row">
                <span className="nav-icon small accent-amber" aria-hidden>
                  <Ic n="shield" s={15} />
                </span>
                <h3>Backup evidence unavailable</h3>
              </div>
            </div>
            <p>{q.data.backup.reason}</p>
            <p>
              Last evidenced backup: {when(q.data.backup.last_backup_at)}. Last verified restore:{" "}
              {when(q.data.backup.last_restore_verified_at)}.
            </p>
            <p>
              Runbook: <code>{q.data.backup.runbook}</code>
            </p>
            <p>Backup scope: {q.data.backup.includes.join("; ")}.</p>
            <p>Excluded: {q.data.backup.excludes.join("; ")}.</p>
            <ul>
              {q.data.backup.required_evidence.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </div>
          <div className="card accent-teal card-accented">
            <div className="card-head">
              <div className="card-title-row">
                <span className="nav-icon small accent-teal" aria-hidden>
                  <Ic n="layers" s={15} />
                </span>
                <h3>Operational views</h3>
              </div>
            </div>
            <div className="row">
              {q.data.read_views.map((view) => (
                <a className="btn" key={view.path} href={`#${view.screen}`}>
                  {view.name}
                </a>
              ))}
            </div>
          </div>
          <h3 className="section-label">Mounted API domains</h3>
          <div className="card">
            <table aria-label="Mounted API domains">
              <thead>
                <tr>
                  {sort.th("id", "Domain")}
                  {sort.th("routes", "Routes")}
                  {sort.th("status", "Evidence")}
                </tr>
              </thead>
              <tbody>
                {sort.sorted.map((service) => (
                  <tr key={service.id}>
                    <td>
                      <div className="person-cell">
                        <Monogram name={service.id} size={28} />
                        <strong>{service.id}</strong>
                      </div>
                    </td>
                    <td>{service.route_count}</td>
                    <td>
                      <span className="pill blue">{service.status}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="muted">Observed {when(q.data.measured_at)}</p>
        </>
      )}
    </Section>
  );
}
