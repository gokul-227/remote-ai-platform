"use client";

import { useMemo, useState } from "react";
import { api } from "@/lib/client";
import { Ic } from "./icons";
import { Monogram } from "./illustrations";
import {
  Drawer,
  ReasonDialog,
  RowMenu,
  Section,
  State,
  errText,
  human,
  useLoad,
  when,
  useFilter,
  FilterBar,
  useSort,
  Chips,
  NoMatches,
  MoreInfo,
} from "./kit";

/* Staff roles and feature flags. The API decides every permission; this page
   only shows what the caller may do and sends changes with a reason. */

const ROLE_INFO: Record<string, string> = {
  super_admin: "Everything, including staff roles",
  ops_admin: "Everything except staff roles",
  support: "Support desk; read users",
  moderator: "Moderation and verification",
  eng_operator: "Health, jobs, incidents, imports, usage",
  auditor: "Read-only everywhere",
};

type StaffRow = {
  user_id: string;
  email: string;
  full_name: string;
  is_active: boolean;
  roles: string[];
  implicit: boolean;
};
type Perms = { roles: string[]; implicit_super_admin: boolean };

export function StaffRoles({ writable, meId }: { writable: boolean; meId: string }) {
  const perms = useLoad<Perms>("/admin/me/permissions");
  const isSuper = !!perms.data?.roles.includes("super_admin");
  const list = useLoad<StaffRow[]>(isSuper ? "/admin/staff-roles" : null);
  const sort = useSort(list.data, {
    name: (s) => s.full_name || s.email,
    roles: (s) => s.roles.join(" "),
  });
  const [editing, setEditing] = useState<StaffRow | null>(null);
  const [draft, setDraft] = useState<string[]>([]);
  const [confirm, setConfirm] = useState(false);
  const [err, setErr] = useState("");

  return (
    <Section title="Staff & roles">
      <State loading={perms.loading && !perms.data} error={perms.error} retry={perms.reload} />
      {perms.data && (
        <p className="muted">
          Your roles: <b>{perms.data.roles.map(human).join(", ")}</b>
          {perms.data.implicit_super_admin && " (no roles assigned yet, so full access)"}.
        </p>
      )}
      {perms.data && !isSuper && <p className="card">Only a super administrator can view and change staff roles.</p>}
      {isSuper && (
        <>
          <State
            loading={list.loading && !list.data}
            error={list.error}
            empty={list.data?.length === 0}
            emptyTitle="No staff roles assigned"
            emptyHint="Give a staff account a role to list it here."
            retry={list.reload}
          />
          {!!list.data?.length && (
            <div className="card">
              <table>
                <thead>
                  <tr>
                    {sort.th("name", "Staff member")}
                    {sort.th("roles", "Roles")}
                    <th className="actions">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {sort.sorted.map((s) => (
                    <tr key={s.user_id}>
                      <td>
                        <div className="person-cell">
                          <Monogram name={s.full_name || s.email} size={34} />
                          <div>
                            <strong>{s.full_name}</strong>
                            <div className="muted">
                              {s.email}
                              {!s.is_active && " · suspended"}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td>
                        {s.roles.map((r) => (
                          <span key={r} className="pill blue role-pill" title={ROLE_INFO[r]}>
                            {human(r)}
                          </span>
                        ))}
                        {s.implicit && <div className="muted">default: full access</div>}
                      </td>
                      <td className="actions">
                        <RowMenu label={`Actions for ${s.email}`}>
                          <button
                            className="menu-item"
                            disabled={!writable}
                            onClick={() => {
                              setEditing(s);
                              setDraft(s.implicit ? [] : s.roles);
                              setErr("");
                            }}
                          >
                            Change roles
                          </button>
                        </RowMenu>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="muted">
                Staff roles can only be given to accounts that already have staff access. New staff are made staff by
                the owner, never by sign-up.
              </p>
            </div>
          )}
        </>
      )}
      {editing && !confirm && (
        <Drawer title={`Roles for ${editing.email}`} onClose={() => setEditing(null)}>
          <div className="role-list">
            <p className="muted">Choose what {editing.full_name || editing.email} can do in this console.</p>
            {Object.entries(ROLE_INFO).map(([role, info]) => (
              <label key={role} className="role-option">
                <input
                  type="checkbox"
                  checked={draft.includes(role)}
                  disabled={editing.user_id === meId && role === "super_admin"}
                  onChange={(e) => setDraft((d) => (e.target.checked ? [...d, role] : d.filter((x) => x !== role)))}
                />
                <span>
                  <b>{human(role)}</b>
                  <span className="muted">{info}</span>
                </span>
              </label>
            ))}
            {err && <p role="alert">{err}</p>}
            <div className="row dialog-actions">
              <button className="btn" onClick={() => setEditing(null)}>
                Cancel
              </button>
              <button className="btn primary" disabled={!draft.length} onClick={() => setConfirm(true)}>
                Continue
              </button>
            </div>
          </div>
        </Drawer>
      )}
      {editing && confirm && (
        <ReasonDialog
          title={`Set roles for ${editing.full_name || editing.email} (${editing.email}) to ${draft.map(human).join(", ")}`}
          onCancel={() => setConfirm(false)}
          onConfirm={async (reason) => {
            try {
              await api(`/admin/staff-roles/${editing.user_id}`, { method: "PUT", json: { roles: draft, reason } });
              setEditing(null);
              setConfirm(false);
              list.reload();
            } catch (e) {
              setErr(errText(e));
              setConfirm(false);
              throw e;
            }
          }}
        />
      )}
    </Section>
  );
}

type Flag = {
  name: string;
  env_default: boolean;
  override: boolean | null;
  effective: boolean;
  reason: string | null;
  updated_at: string | null;
};

export function FeatureFlags({ writable }: { writable: boolean }) {
  const q = useLoad<Flag[]>("/admin/feature-flags/state");
  const [show, setShow] = useState<"all" | "on" | "off" | "changed">("all");
  const inView = useMemo(
    () =>
      q.data?.filter((x) =>
        show === "all" ? true : show === "changed" ? x.override !== null : x.effective === (show === "on"),
      ),
    [q.data, show],
  );
  const f = useFilter(inView, (x) => `${x.name} ${x.reason ?? ""}`);
  const sort = useSort(f.shown, {
    name: (x) => x.name,
    effective: (x) => x.effective,
    default: (x) => x.env_default,
    override: (x) => x.override,
  });
  const perms = useLoad<Perms>("/admin/me/permissions");
  const canChange = writable && !!perms.data?.roles.some((r) => r === "super_admin" || r === "ops_admin");
  const [pending, setPending] = useState<{ flag: Flag; value: boolean | null } | null>(null);
  const [err, setErr] = useState("");
  return (
    <Section title="Feature flags">
      <p className="muted">An override applies within a minute and is logged with its reason.</p>
      <MoreInfo summary="Where defaults come from">
        The deployment&apos;s environment sets each default. An override here applies to every API instance within a
        minute and is recorded in the audit log with its reason.
      </MoreInfo>
      {err && <p role="alert">{err}</p>}
      <State
        loading={q.loading && !q.data}
        error={q.error}
        empty={q.data?.length === 0}
        retry={q.reload}
        emptyIcon="flag"
        emptyTitle="No feature flags defined"
        emptyHint="Flags declared by the API appear here with their default and any override."
      />
      {!!q.data?.length && (
        <>
          <div className="kpi-grid">
            <div className="card kpi accent-teal">
              <span className="kpi-label">
                <Ic n="flag" s={16} />
                Total flags
              </span>
              <strong>{q.data.length.toLocaleString()}</strong>
            </div>
            <div className="card kpi accent-green">
              <span className="kpi-label">
                <Ic n="check" s={16} />
                Enabled
              </span>
              <strong>{q.data.filter((x) => x.effective).length.toLocaleString()}</strong>
            </div>
            <div className="card kpi accent-slate">
              <span className="kpi-label">
                <Ic n="lock" s={16} />
                Disabled
              </span>
              <strong>{q.data.filter((x) => !x.effective).length.toLocaleString()}</strong>
            </div>
            <div className="card kpi accent-amber">
              <span className="kpi-label">
                <Ic n="zap" s={16} />
                Overridden
              </span>
              <strong>{q.data.filter((x) => x.override !== null).length.toLocaleString()}</strong>
            </div>
          </div>
          <FilterBar
          label="Filter flags"
          value={f.q}
          onChange={f.setQ}
          shown={f.shown.length}
          total={inView?.length ?? 0}
          lead={
            <Chips
              label="Show flags"
              value={show}
              onChange={setShow}
              options={[
                ["all", "All", q.data.length],
                ["on", "On", q.data.filter((x) => x.effective).length],
                ["off", "Off", q.data.filter((x) => !x.effective).length],
                ["changed", "Overridden", q.data.filter((x) => x.override !== null).length],
              ]}
            />
          }
        />
        </>
      )}
      {!f.filtering && !!q.data?.length && !f.shown.length && (
        <State empty emptyIcon="flag" emptyTitle="No flags in this view" emptyHint="Pick All to see every flag." />
      )}
      {f.filtering && !f.shown.length && <NoMatches onClear={() => f.setQ("")} />}
      {!!f.shown.length && (
        <div className="card">
          <table>
            <thead>
              <tr>
                {sort.th("name", "Flag")}
                {sort.th("effective", "Effective")}
                {sort.th("default", "Default")}
                {sort.th("override", "Override")}
                <th className="actions">Actions</th>
              </tr>
            </thead>
            <tbody>
              {sort.sorted.map((f) => (
                <tr key={f.name}>
                  <td>
                    <code>{f.name}</code>
                  </td>
                  <td>
                    <span className={`pill ${f.effective ? "green" : ""}`}>{f.effective ? "On" : "Off"}</span>
                  </td>
                  <td className="muted">{f.env_default ? "On" : "Off"}</td>
                  <td className="muted">
                    {f.override === null ? "—" : f.override ? "On" : "Off"}
                    {f.reason && (
                      <div>
                        “{f.reason}” · {when(f.updated_at)}
                      </div>
                    )}
                  </td>
                  <td className="actions">
                    <RowMenu label={`Actions for ${f.name}`}>
                      <button
                        className="menu-item"
                        disabled={!canChange}
                        onClick={() => setPending({ flag: f, value: !f.effective })}
                      >
                        Turn {f.effective ? "off" : "on"}
                      </button>
                      {f.override !== null && (
                        <button
                          className="menu-item"
                          disabled={!canChange}
                          onClick={() => setPending({ flag: f, value: null })}
                        >
                          Use default
                        </button>
                      )}
                    </RowMenu>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!canChange && <p className="muted">Only operations or super administrators can change flags.</p>}
        </div>
      )}
      {pending && (
        <ReasonDialog
          title={
            pending.value === null
              ? `Return ${pending.flag.name} to its default`
              : `Turn ${pending.flag.name} ${pending.value ? "on" : "off"}`
          }
          onCancel={() => setPending(null)}
          onConfirm={async (reason) => {
            setErr("");
            try {
              await api(`/admin/feature-flags/${pending.flag.name}`, {
                method: "PUT",
                json: { enabled: pending.value, reason },
              });
              setPending(null);
              q.reload();
            } catch (e) {
              setErr(errText(e));
              setPending(null);
              throw e;
            }
          }}
        />
      )}
    </Section>
  );
}
