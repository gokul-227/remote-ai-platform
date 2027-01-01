"use client";
// Who can open a file or folder: pick people, change what they can do, or share a view-only link.
import { useRef, useState } from "react";
import api, { extractErrorMessage } from "@/lib/api";
import { PeoplePicker } from "../inbox/PeoplePicker";
import { timeAgo, useApi } from "../live";
import { Av, Btn, Ic, Modal } from "../rap_kit";
import { canEdit, fmtSize, type Node } from "./model";

type Version = { version: number; size: number; mime: string; created_at: string };
type Share = {
  id: string;
  principal_type: string;
  principal_id: string | null;
  role: string;
  token: string | null;
  expires_at: string | null;
  name?: string | null;
};
const ROLES = [
  ["viewer", "Can view"],
  ["commenter", "Can comment"],
  ["editor", "Can edit"],
] as const;

export function Details({ node, onClose, onChanged }: { node: Node; onClose: () => void; onChanged: () => void }) {
  const editable = canEdit(node.role ?? "owner");
  const versions = useApi<Version[]>(node.kind === "file" ? `/files/${node.id}/versions` : null);
  const shares = useApi<Share[]>(editable ? `/files/${node.id}/shares` : null);
  const [picking, setPicking] = useState(false);
  const [email, setEmail] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const newVersion = useRef<HTMLInputElement>(null);
  const run = async (fn: () => Promise<unknown>, ok: string) => {
    setMsg("");
    setBusy(true);
    try {
      await fn();
      setMsg(ok);
      versions.reload();
      shares.reload();
      onChanged();
    } catch (e) {
      setMsg(extractErrorMessage(e, "That didn’t work. Please try again."));
    } finally {
      setBusy(false);
    }
  };
  const give = (who: Record<string, unknown>, role: string) => api.post(`/files/${node.id}/shares`, { ...who, role });
  const remove = (s: Share, ok: string) => run(() => api.delete(`/files/${node.id}/shares/${s.id}`), ok);
  const rows = shares.data ?? [];
  const people = rows.filter((s) => s.principal_type !== "link");
  const link = rows.find((s) => s.principal_type === "link");
  const copy = async (token: string) => {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/#sharedfile/${token}`);
      setMsg("Link copied.");
    } catch {
      setMsg("Your browser didn’t allow copying. Try again.");
    }
  };
  if (picking)
    return (
      <PeoplePicker
        title={`Share “${node.name}”`}
        action="Share"
        exclude={[node.owner_id, ...people.map((s) => s.principal_id ?? "")]}
        onClose={() => setPicking(false)}
        onPick={async (p) => {
          await run(
            () => give({ principal_type: "user", principal_id: p.id }, "viewer"),
            `${p.name} can open it now. We sent a notice.`,
          );
          setPicking(false);
        }}
      />
    );
  return (
    <Modal open onClose={onClose} title={`Share “${node.name}”`}>
      <div className="rap-fd">
        {editable && (
          <>
            <Btn icon="users" disabled={busy} onClick={() => setPicking(true)}>
              Choose a person
            </Btn>
            {!!shares.error && (
              <p role="alert">
                We couldn’t load who has access. <button onClick={shares.reload}>Try again</button>
              </p>
            )}
            {people.length > 0 && (
              <ul className="rap-fd-people" aria-label="People with access">
                {people.map((s) => {
                  const name = s.name || (s.principal_type === "user" ? "Member" : s.principal_type);
                  return (
                    <li key={s.id}>
                      <Av name={name} s={46} />
                      <b>{name}</b>
                      <select
                        aria-label={`What ${name} can do`}
                        value={s.role}
                        disabled={busy}
                        onChange={(e) =>
                          run(
                            () =>
                              give({ principal_type: s.principal_type, principal_id: s.principal_id }, e.target.value),
                            "Changed.",
                          )
                        }
                      >
                        {ROLES.map(([k, label]) => (
                          <option key={k} value={k}>
                            {label}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        aria-label={`Stop sharing with ${name}`}
                        disabled={busy}
                        onClick={() => remove(s, `${name} can’t open it any more.`)}
                      >
                        <Ic n="x" s={18} />
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
            {node.kind === "file" && (
              <section className="rap-fd-link" data-on={link ? "" : undefined}>
                <span aria-hidden="true">
                  <Ic n="link" s={24} />
                </span>
                <div>
                  <b>{link ? "Anyone with the link can view" : "Share with a link"}</b>
                  <p>
                    {link?.expires_at
                      ? `Until ${new Date(link.expires_at).toLocaleDateString()}`
                      : link
                        ? "View only"
                        : "View only, for 30 days. No account needed."}
                  </p>
                </div>
                {link ? (
                  <>
                    <Btn onClick={() => void copy(link.token!)}>Copy link</Btn>
                    <Btn v="gray" disabled={busy} onClick={() => remove(link, "The link no longer works.")}>
                      Stop
                    </Btn>
                  </>
                ) : (
                  <Btn
                    disabled={busy}
                    onClick={() =>
                      run(async () => {
                        const r = await give({ principal_type: "link", expires_in_days: 30 }, "viewer");
                        await navigator.clipboard
                          ?.writeText(`${window.location.origin}/#sharedfile/${r.data.token}`)
                          .catch(() => {});
                      }, "Link ready. Press Copy link to share it.")
                    }
                  >
                    Create link
                  </Btn>
                )}
              </section>
            )}
            {msg && (
              <p role="status" className="rap-fd-msg">
                {msg}
              </p>
            )}
            <details>
              <summary>Share by email address</summary>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void run(async () => {
                    await give({ principal_type: "user", email: email.trim() }, "viewer");
                    setEmail("");
                  }, "Shared. We sent a notice.");
                }}
              >
                <input
                  type="email"
                  required
                  placeholder="Email of a member"
                  aria-label="Share with email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
                <Btn disabled={busy || !email.trim()}>Share</Btn>
              </form>
            </details>
          </>
        )}
        {node.kind === "folder" && <p>People you choose can open everything in this folder.</p>}
        {node.kind === "file" && (
          <details>
            <summary>Versions ({node.current_version})</summary>
            <ul className="rap-fd-versions">
              {(versions.data ?? []).map((v) => (
                <li key={v.version}>
                  <span>
                    <b>Version {v.version}</b> {fmtSize(v.size)} · {timeAgo(v.created_at)}
                  </span>
                  {v.version === node.current_version ? (
                    <em>Now</em>
                  ) : (
                    editable && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          run(
                            () => api.post(`/files/${node.id}/versions/${v.version}/restore`),
                            `Version ${v.version} is back.`,
                          )
                        }
                      >
                        Bring back
                      </button>
                    )
                  )}
                </li>
              ))}
            </ul>
            {editable && (
              <>
                <Btn v="gray" icon="upload" disabled={busy} onClick={() => newVersion.current?.click()}>
                  Upload new version
                </Btn>
                <input
                  ref={newVersion}
                  type="file"
                  className="hidden"
                  aria-label="Upload a new version"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    e.target.value = "";
                    if (!f) return;
                    const form = new FormData();
                    form.append("file", f);
                    void run(
                      () =>
                        api.post(`/files/${node.id}/content`, form, {
                          headers: { "Content-Type": "multipart/form-data" },
                          timeout: 120_000,
                        }),
                      "New version uploaded.",
                    );
                  }}
                />
              </>
            )}
          </details>
        )}
      </div>
    </Modal>
  );
}
