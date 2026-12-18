import { useState, type ReactNode } from "react";
import api, { extractErrorMessage } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { displayName, timeAgo, useApi } from "../live";
import { shareUrl } from "../office_collab";
import { Btn, Field, Notice, cx, inputCls } from "../rap_kit";
import type { DocFile } from "./model";

function Side({ children }: { children: ReactNode }) {
  return <div className="rap-of-side-body">{children}</div>;
}

export function VersionsPanel({
  id,
  canRestore,
  version,
  onRestored,
}: {
  id: string;
  canRestore: boolean;
  version: number;
  onRestored: (d: DocFile) => void;
}) {
  const [error, setError] = useState("");
  const q = useApi<{ version: number; author: string | null; created_at: string }[]>(`/documents/${id}/versions`);
  return (
    <Side>
      {error && <Notice text={error} onDismiss={() => setError("")} />}
      <ul className="grid max-h-[60vh] gap-1 overflow-y-auto text-sm">
        {(q.data ?? []).map((v, i) => (
          <li key={v.version} className="flex items-center justify-between rounded p-1 hover:bg-slate-50">
            <span>
              v{v.version} · {v.author || "Someone"}
              <span className="block text-xs text-slate-500">{timeAgo(v.created_at)}</span>
            </span>
            {canRestore && i > 0 && (
              <button
                className="text-xs text-link underline"
                onClick={async () => {
                  try {
                    const r = await api.post<DocFile>(`/documents/${id}/versions/${v.version}/restore`, null, {
                      params: { expected_version: version },
                    });
                    onRestored(r.data);
                    q.reload();
                  } catch (e) {
                    setError(extractErrorMessage(e, "Could not restore. Reopen to get the latest version."));
                  }
                }}
              >
                Restore
              </button>
            )}
          </li>
        ))}
      </ul>
    </Side>
  );
}

export function SharePanel({ id }: { id: string }) {
  const { user } = useAuth();
  const shares = useApi<{ user_id: string; full_name: string | null; role: string }[]>(`/documents/${id}/shares`);
  const conns = useApi<any[]>("/connections", { status: "ACCEPTED", limit: 200 });
  const [who, setWho] = useState("");
  const [role, setRole] = useState("EDIT");
  const [err, setErr] = useState("");
  const people = (conns.data ?? []).map((c) => (c.sender_id === user?.id ? c.receiver : c.sender)).filter(Boolean);
  return (
    <Side>
      <div className="grid gap-2">
        <Field label="Person">
          <select className={inputCls} value={who} onChange={(e) => setWho(e.target.value)}>
            <option value="">Choose a connection…</option>
            {people.map((p: any) => (
              <option key={p.id} value={p.id}>
                {displayName(p)}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Access">
          <select className={inputCls} value={role} onChange={(e) => setRole(e.target.value)}>
            <option value="EDIT">Can edit</option>
            <option value="COMMENT">Can comment</option>
            <option value="VIEW">Can view</option>
          </select>
        </Field>
        <Btn
          sm
          onClick={async () => {
            if (!who) return;
            try {
              await api.post(`/documents/${id}/shares`, { user_id: who, role });
              setErr("");
              shares.reload();
            } catch (e) {
              setErr(extractErrorMessage(e, "Couldn’t share."));
            }
          }}
        >
          Share
        </Btn>
        {err && <p className="text-xs text-red-600">{err}</p>}
        <ul className="mt-2 grid gap-1 text-sm">
          {(shares.data ?? []).map((s) => (
            <li key={s.user_id} className="flex items-center justify-between">
              <span>
                {displayName(s)} <span className="text-xs text-slate-500">({s.role.toLowerCase()})</span>
              </span>
              <button
                className="text-xs text-red-600 underline"
                onClick={async () => {
                  await api.delete(`/documents/${id}/shares/${s.user_id}`);
                  shares.reload();
                }}
              >
                Remove
              </button>
            </li>
          ))}
        </ul>
        <LinksSection id={id} />
      </div>
    </Side>
  );
}

interface ShareLink {
  id: string;
  role: string;
  audience: "ANYONE" | "ORG";
  company_id: string | null;
  expires_at: string | null;
  revoked_at: string | null;
  active: boolean;
}

const LINK_SCOPE: Record<string, string> = { VIEW: "can view", COMMENT: "can comment", EDIT: "can edit" };

function LinksSection({ id }: { id: string }) {
  const links = useApi<ShareLink[]>(`/documents/${id}/links`);
  const orgs = useApi<{ status: string; organisation: { id: string; name: string } }[]>(
    "/organisations/memberships/me",
  );
  const myOrgs = (orgs.data ?? []).filter((m) => m.status === "active").map((m) => m.organisation);
  const [role, setRole] = useState("VIEW");
  const [audience, setAudience] = useState("ANYONE");
  const [days, setDays] = useState("7");
  const [created, setCreated] = useState<{ id: string; url: string } | null>(null);
  const [err, setErr] = useState("");
  const orgName = (cid: string | null) => myOrgs.find((o) => o.id === cid)?.name ?? "organisation";
  return (
    <div className="mt-4 grid gap-2 border-t border-slate-200 pt-3">
      <h4 className="text-sm font-semibold">Links</h4>
      <Field label="Who">
        <select className={inputCls} value={audience} onChange={(e) => setAudience(e.target.value)}>
          <option value="ANYONE">Anyone with the link (signed in)</option>
          {myOrgs.map((o) => (
            <option key={o.id} value={o.id}>
              Members of {o.name} only
            </option>
          ))}
        </select>
      </Field>
      <Field label="Access">
        <select className={inputCls} value={role} onChange={(e) => setRole(e.target.value)}>
          <option value="VIEW">Can view</option>
          <option value="COMMENT">Can comment</option>
          <option value="EDIT">Can edit</option>
        </select>
      </Field>
      <Field label="Expires">
        <select className={inputCls} value={days} onChange={(e) => setDays(e.target.value)}>
          <option value="1">In 1 day</option>
          <option value="7">In 7 days</option>
          <option value="30">In 30 days</option>
          <option value="">Never</option>
        </select>
      </Field>
      <Btn
        sm
        onClick={async () => {
          try {
            const r = await api.post<{ id: string; token: string }>(`/documents/${id}/links`, {
              role,
              ...(audience === "ANYONE" ? { audience } : { audience: "ORG", company_id: audience }),
              expires_at: days ? new Date(Date.now() + Number(days) * 86_400_000).toISOString() : null,
            });
            const url = shareUrl(r.data.token);
            setCreated({ id: r.data.id, url });
            setErr("");
            void navigator.clipboard?.writeText(url).catch(() => {});
            links.reload();
          } catch (e) {
            setErr(extractErrorMessage(e, "Couldn’t create the link."));
          }
        }}
      >
        Create link
      </Btn>
      {created && (
        <div className="grid gap-1">
          <p className="text-xs text-slate-500">Copy this link now. It is shown only once:</p>
          <input
            className={inputCls}
            readOnly
            value={created.url}
            aria-label="New share link"
            onFocus={(e) => e.target.select()}
          />
        </div>
      )}
      {err && (
        <p role="alert" className="text-xs text-red-600">
          {err}
        </p>
      )}
      <ul className="grid gap-1 text-sm">
        {(links.data ?? []).map((l) => (
          <li key={l.id} className="flex items-center justify-between gap-2">
            <span className={cx(!l.active && "text-slate-400 line-through")}>
              {l.audience === "ORG" ? `${orgName(l.company_id)} members` : "Anyone with the link"} {LINK_SCOPE[l.role]}
              <span className="block text-xs text-slate-500">
                {l.revoked_at
                  ? "Revoked"
                  : l.expires_at
                    ? `${l.active ? "Expires" : "Expired"} ${new Date(l.expires_at).toLocaleDateString()}`
                    : "No expiry"}
              </span>
            </span>
            {!l.revoked_at && (
              <button
                className="text-xs text-red-600 underline"
                onClick={async (event) => {
                  const trigger = event.currentTarget;
                  const panel = trigger.closest("aside");
                  try {
                    await api.delete(`/documents/${id}/links/${l.id}`);
                    if (document.activeElement === trigger || document.activeElement === document.body) panel?.focus();
                    setCreated((current) => (current?.id === l.id ? null : current));
                    setErr("");
                    links.reload();
                  } catch (e) {
                    setErr(extractErrorMessage(e, "Couldn’t revoke the link. Try again."));
                  }
                }}
              >
                Revoke
              </button>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

export function CommentsPanel({ id, canComment }: { id: string; canComment: boolean }) {
  const q = useApi<
    { id: string; author: string | null; anchor: string | null; body: string; resolved: boolean; created_at: string }[]
  >(`/documents/${id}/comments`);
  const [body, setBody] = useState("");
  const [anchor, setAnchor] = useState("");
  return (
    <Side>
      <ul className="grid max-h-[45vh] gap-2 overflow-y-auto text-sm">
        {(q.data ?? []).map((c) => (
          <li key={c.id} className={cx("rounded-lg p-2", c.resolved ? "bg-slate-50 text-slate-400" : "bg-brand-soft")}>
            <p className="text-xs text-slate-500">
              {c.author || "Someone"} · {timeAgo(c.created_at)} {c.anchor && <>· on “{c.anchor}”</>}
            </p>
            <p className="whitespace-pre-line">{c.body}</p>
            {!c.resolved && canComment && (
              <button
                className="text-xs text-link underline"
                onClick={async () => {
                  await api.post(`/documents/${id}/comments/${c.id}/resolve`);
                  q.reload();
                }}
              >
                Resolve
              </button>
            )}
          </li>
        ))}
        {q.data?.length === 0 && <li className="text-slate-500">No comments yet.</li>}
      </ul>
      {canComment && (
        <form
          className="mt-2 grid gap-2"
          onSubmit={async (e) => {
            e.preventDefault();
            if (!body.trim()) return;
            await api.post(`/documents/${id}/comments`, { body, anchor: anchor || null });
            setBody("");
            setAnchor("");
            q.reload();
          }}
        >
          <label className="sr-only" htmlFor="c-anchor">
            About (optional)
          </label>
          <input
            id="c-anchor"
            className={inputCls}
            placeholder="About: e.g. B4, slide 2, a phrase"
            value={anchor}
            onChange={(e) => setAnchor(e.target.value)}
          />
          <label className="sr-only" htmlFor="c-body">
            Comment
          </label>
          <textarea
            id="c-body"
            className={cx(inputCls, "h-20 py-2")}
            value={body}
            onChange={(e) => setBody(e.target.value)}
          />
          <Btn sm>Comment</Btn>
        </form>
      )}
    </Side>
  );
}
