import { useId, useState } from "react";
import { dateTime, useApi } from "./live";
import { Btn, TableScroll } from "./rap_kit";

type Entry = {
  id: string;
  action: string;
  actor_name: string;
  member_name: string;
  previous_role: string | null;
  role: string | null;
  /** Job or contract title for work done for the organisation. */
  subject?: string | null;
  created_at: string;
};
type AuditPage = { events: Entry[]; total: number; has_more: boolean };

const ACTIONS: Record<string, string> = {
  "team.invited": "Invited",
  "team.role_changed": "Changed role",
  "team.removed": "Removed",
  "team.left": "Left the team",
  "team.accepted": "Accepted invitation",
  "team.declined": "Declined invitation",
  "team.company_updated": "Edited the company page",
  "team.job_posted": "Posted a job",
  "team.job_closed": "Closed a job",
  "team.contract_offered": "Sent a contract offer",
  "team.hiring_benefit_used": "Used a Hire plan benefit",
};
const WORK = new Set([
  "team.company_updated",
  "team.job_posted",
  "team.job_closed",
  "team.contract_offered",
  "team.hiring_benefit_used",
]);
const PAGE_SIZE = 25;

/** Mounted only for company owners/admins; the endpoint also enforces that role. */
export function OrganisationAudit({ orgId }: { orgId: string }) {
  const [open, setOpen] = useState(false);
  const [offset, setOffset] = useState(0);
  const id = useId();
  const list = useApi<AuditPage>(open ? `/organisations/${orgId}/audit` : null, {
    skip: offset,
    limit: PAGE_SIZE,
  });
  return (
    <section className="mt-4 border-t border-slate-200 pt-4" aria-label="Team activity">
      <button
        type="button"
        className="text-link font-semibold"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen(!open)}
      >
        {open ? "Hide team activity" : "View team activity"}
      </button>
      <div id={id} hidden={!open}>
        <h4 className="mt-3 font-semibold">Team activity</h4>
        <p className="mb-3 text-sm text-slate-500">
          Invitations, role changes and removals, plus company page edits, jobs posted or closed and contract offers by
          your team. Only team owners and admins can see this history.
        </p>
        {list.error ? (
          <div role="alert" className="text-sm">
            Couldn’t load team activity.{" "}
            <Btn v="line" onClick={list.reload}>
              Retry
            </Btn>
          </div>
        ) : list.loading ? (
          <p role="status" className="text-sm text-slate-500">
            Loading team activity…
          </p>
        ) : list.data?.events.length ? (
          <>
            <TableScroll label="Team activity history">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr>
                    {["When", "By", "Action", "Member or item", "Role"].map((s) => (
                      <th key={s} scope="col" className="border-b border-slate-200 p-2 font-semibold">
                        {s}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {list.data.events.map((e) => (
                    <tr key={e.id}>
                      <td className="border-b border-slate-100 p-2 whitespace-nowrap">
                        <time dateTime={e.created_at}>{dateTime(e.created_at)}</time>
                      </td>
                      <td className="border-b border-slate-100 p-2">{e.actor_name}</td>
                      <td className="border-b border-slate-100 p-2">{ACTIONS[e.action] || "Updated team"}</td>
                      <td className="border-b border-slate-100 p-2">
                        {WORK.has(e.action) ? e.subject || "—" : e.member_name}
                      </td>
                      <td className="border-b border-slate-100 p-2">
                        {e.previous_role ? `${e.previous_role} → ${e.role}` : e.role || "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </TableScroll>
            <nav aria-label="Team activity pages" className="mt-3 flex flex-wrap items-center gap-3">
              <Btn v="line" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - PAGE_SIZE))}>
                Newer
              </Btn>
              <span className="text-xs text-slate-500">
                {offset + 1}–{offset + list.data.events.length} of {list.data.total}
              </span>
              <Btn
                v="line"
                disabled={!list.data.has_more || offset >= 10000}
                onClick={() => setOffset(offset + PAGE_SIZE)}
              >
                Older
              </Btn>
            </nav>
          </>
        ) : (
          <p className="text-sm text-slate-500">
            No team activity recorded yet. New invitations and changes will appear here.
          </p>
        )}
      </div>
    </section>
  );
}
