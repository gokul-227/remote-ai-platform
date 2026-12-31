"use client";

// Organisation switcher for members who can hire for more than one organisation (RAP-F-021). The choice
// is kept in this browser and sent with every request (X-Organisation-Id); the API checks membership.
import { useEffect, useRef, useState } from "react";
import api, { ACTIVE_ORG_KEY } from "@/lib/api";

type Membership = {
  role: string;
  status: string;
  organisation: { id: string; name: string; is_personal?: boolean };
};
const HIRING = new Set(["owner", "admin", "recruiter"]);

// Blocked storage (private mode) only loses the choice; the default organisation applies.
function storage(op: "get" | "set" | "remove", value = ""): string | null {
  try {
    if (op === "get") return localStorage.getItem(ACTIVE_ORG_KEY);
    if (op === "set") localStorage.setItem(ACTIVE_ORG_KEY, value);
    else localStorage.removeItem(ACTIVE_ORG_KEY);
  } catch {
    /* ignore */
  }
  return null;
}

export function hiringOrganisations(rows: Membership[]): { id: string; name: string }[] {
  const seen = new Set<string>();
  return rows
    .filter((m) => m.status === "active" && HIRING.has(m.role) && !m.organisation.is_personal)
    .map((m) => m.organisation)
    .filter((o) => !seen.has(o.id) && !!seen.add(o.id));
}

const reloadPage = () => window.location.reload();

export function OrgSwitcher({ reload = reloadPage }: { reload?: () => void }) {
  const [orgs, setOrgs] = useState<{ id: string; name: string }[]>([]);
  const [active, setActive] = useState<string>("");
  // Read through a ref: an inline reload prop would otherwise re-run the effect after every render
  // and fetch memberships in a loop.
  const reloadRef = useRef(reload);
  useEffect(() => {
    reloadRef.current = reload;
  }, [reload]);

  useEffect(() => {
    let live = true;
    api
      .get<Membership[]>("/organisations/memberships/me")
      .then((res) => {
        if (!live) return;
        const list = hiringOrganisations(Array.isArray(res.data) ? res.data : []);
        const stored = storage("get");
        // A choice the member can no longer act for is forgotten, so the default applies again.
        if (stored && !list.some((o) => o.id === stored)) {
          storage("remove");
          if (list.length) reloadRef.current();
          return;
        }
        setOrgs(list);
        setActive(stored ?? list[0]?.id ?? "");
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, []);

  if (orgs.length < 2) return null;
  return (
    <label className="mb-3 flex items-center gap-2 text-sm">
      <span className="font-semibold">Acting for</span>
      <select
        className="rounded border border-slate-300 p-1"
        value={active}
        onChange={(e) => {
          storage("set", e.target.value);
          setActive(e.target.value);
          reload();
        }}
      >
        {orgs.map((o) => (
          <option key={o.id} value={o.id}>
            {o.name}
          </option>
        ))}
      </select>
    </label>
  );
}
