import Link from "next/link";
import { useRef, useState } from "react";
import api, { extractErrorMessage } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { statusOf, timeAgo, useApi } from "../live";
import { Btn, Card, Modal, Tag, cx, inputCls } from "../rap_kit";
import { TAG_COLORS, type FileTag, type Node, canEdit, fmtSize } from "./model";

type Version = { version: number; size: number; mime: string; created_at: string };
type Share = {
  id: string;
  principal_type: string;
  principal_id: string | null;
  role: string;
  token: string | null;
  expires_at: string | null;
};

export function previewSandbox(mime: string, url: string, storageOrigin?: string | null) {
  try {
    const target = new URL(url);
    if (mime === "application/pdf" && /^https?:$/.test(target.protocol) && !target.username && !target.password &&
        storageOrigin && target.origin === new URL(storageOrigin).origin && target.origin !== window.location.origin)
      return undefined;
  } catch { /* Keep malformed URLs sandboxed. */ }
  return "";
}

export function Preview({ node, onClose, onDownload }: { node: Node; onClose: () => void; onDownload: () => void }) {
  const q = useApi<{
    kind: "url" | "text" | "none";
    mime: string;
    url?: string;
    storage_origin?: string | null;
    text?: string;
    truncated?: boolean;
    reason?: string;
  }>(`/files/${node.id}/preview`);
  const d = q.data;
  return (
    <Modal open onClose={onClose} title={node.name}>
      {q.error ? (
        <p role="alert" className="text-sm text-red-600">
          Couldn’t load the preview.
        </p>
      ) : !d ? (
        <p className="text-sm text-slate-500">Loading preview…</p>
      ) : d.kind === "text" ? (
        <>
          <pre className="max-h-[60vh] overflow-auto whitespace-pre-wrap rounded bg-slate-50 p-3 text-xs">{d.text}</pre>
          {d.truncated && (
            <p className="mt-1 text-xs text-slate-500">Showing the first 200 KB. Download for the full file.</p>
          )}
        </>
      ) : d.kind === "url" && d.url ? (
        d.mime.startsWith("image/") ? (
          <img src={d.url} alt={node.name} className="max-h-[65vh] w-full object-contain" />
        ) : d.mime.startsWith("video/") ? (
          <video src={d.url} controls className="max-h-[65vh] w-full" />
        ) : (
          <iframe title={`Preview of ${node.name}`} src={d.url} sandbox={previewSandbox(d.mime, d.url, d.storage_origin)} className="h-[65vh] w-full rounded border" />
        )
      ) : (
        <p className="text-sm text-slate-600">{d.reason ?? "Preview is not available for this file type."}</p>
      )}
      <FileComments node={node} />
      <FileReviews node={node} />
      <div className="mt-4 flex justify-end gap-2">
        <Btn v="line" onClick={onClose}>
          Close
        </Btn>
        <Btn v="primary" icon="download" onClick={onDownload}>
          Download
        </Btn>
      </div>
    </Modal>
  );
}

export function Details({ node, onClose, onChanged }: { node: Node; onClose: () => void; onChanged: () => void }) {
  const versions = useApi<Version[]>(node.kind === "file" ? `/files/${node.id}/versions` : null);
  const editable = canEdit(node.role ?? "owner");
  const shares = useApi<Share[]>(editable ? `/files/${node.id}/shares` : null);
  const [email, setEmail] = useState("");
  const [role, setRole] = useState("viewer");
  const [msg, setMsg] = useState("");
  const newVersion = useRef<HTMLInputElement>(null);
  const run = async (fn: () => Promise<unknown>, ok: string) => {
    setMsg("");
    try {
      await fn();
      setMsg(ok);
      versions.reload();
      shares.reload();
      onChanged();
    } catch (e) {
      setMsg(extractErrorMessage(e, "That didn’t work."));
    }
  };
  const linkUrl = (token: string) => `${window.location.origin}/#sharedfile/${token}`;
  return (
    <Modal open onClose={onClose} title={node.name}>
      <p className="text-sm text-slate-600">
        {node.kind === "file" ? `${fmtSize(node.size)} · version ${node.current_version}` : "Folder"} · your access:{" "}
        <Tag>{node.role ?? "owner"}</Tag>
      </p>
      {node.kind === "file" && (
        <section className="mt-4">
          <h3 className="font-semibold">Version history</h3>
          <ul className="mt-1 max-h-40 divide-y divide-slate-100 overflow-auto text-sm">
            {(versions.data ?? []).map((v) => (
              <li key={v.version} className="flex items-center justify-between py-1.5">
                <span>
                  v{v.version} · {fmtSize(v.size)} · {timeAgo(v.created_at)}
                </span>
                {editable && v.version !== node.current_version && (
                  <button
                    type="button"
                    className="text-link"
                    onClick={() =>
                      run(
                        () => api.post(`/files/${node.id}/versions/${v.version}/restore`),
                        `Restored version ${v.version} as a new version.`,
                      )
                    }
                  >
                    Restore
                  </button>
                )}
              </li>
            ))}
          </ul>
          {editable && (
            <>
              <Btn v="line" icon="upload" c="mt-2" onClick={() => newVersion.current?.click()}>
                Upload new version
              </Btn>
              <input
                ref={newVersion}
                type="file"
                className="hidden"
                aria-label="Upload a new version"
                onChange={(e) => {
                  const f = e.target.files?.[0];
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
        </section>
      )}
      {editable && (
        <section className="mt-5">
          <h3 className="font-semibold">Sharing</h3>
          <p className="text-xs text-slate-500">Access given to a folder applies to everything inside it.</p>
          <ul className="mt-2 divide-y divide-slate-100 text-sm">
            {(shares.data ?? []).map((s) => (
              <li key={s.id} className="flex flex-wrap items-center justify-between gap-2 py-1.5">
                <span>
                  {s.principal_type === "link" ? (
                    <>
                      Anyone with the link · <Tag>viewer</Tag>{" "}
                      <button
                        type="button"
                        className="text-link"
                        onClick={() => void navigator.clipboard?.writeText(linkUrl(s.token!))}
                      >
                        Copy link
                      </button>
                    </>
                  ) : (
                    <>
                      {s.principal_type} · <Tag>{s.role}</Tag>
                    </>
                  )}
                  {s.expires_at && (
                    <span className="ml-2 text-xs text-slate-500">
                      expires {new Date(s.expires_at).toLocaleDateString()}
                    </span>
                  )}
                </span>
                <button
                  type="button"
                  className="text-red-600"
                  onClick={() => run(() => api.delete(`/files/${node.id}/shares/${s.id}`), "Access removed.")}
                >
                  Remove
                </button>
              </li>
            ))}
          </ul>
          <div className="mt-2 flex flex-wrap gap-2">
            <input
              className={cx(inputCls, "min-w-0 flex-1")}
              placeholder="Email of an existing member"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              aria-label="Share with email"
            />
            <select
              className="rounded border border-slate-300 px-2"
              value={role}
              onChange={(e) => setRole(e.target.value)}
              aria-label="Access level"
            >
              <option value="viewer">Viewer</option>
              <option value="commenter">Commenter</option>
              <option value="editor">Editor</option>
            </select>
            <Btn
              v="primary"
              disabled={!email.trim()}
              onClick={() =>
                run(async () => {
                  await api.post(`/files/${node.id}/shares`, { principal_type: "user", email: email.trim(), role });
                  setEmail("");
                }, "Shared.")
              }
            >
              Share
            </Btn>
          </div>
          {node.kind === "file" && (
            <Btn
              v="line"
              c="mt-2"
              onClick={() =>
                run(
                  () =>
                    api.post(`/files/${node.id}/shares`, {
                      principal_type: "link",
                      role: "viewer",
                      expires_in_days: 30,
                    }),
                  "View-only link created (expires in 30 days).",
                )
              }
            >
              Create view-only link
            </Btn>
          )}
        </section>
      )}
      {msg && (
        <p role="status" className="mt-3 text-sm">
          {msg}
        </p>
      )}
    </Modal>
  );
}

/** Opened from a share link: shows the file and a download button without signing in. */
export function SharedFile({ token }: { token: string | null }) {
  const q = useApi<{ name: string; kind: string; mime: string | null; size: number; download_url: string | null }>(
    token ? `/files/shared/${encodeURIComponent(token)}` : null,
  );
  return (
    <div className="v2-page">
      <Card c="mx-auto max-w-lg text-center">
        {!token || [403, 404, 410].includes(statusOf(q.error) ?? 0) ? (
          <div className="grid justify-items-center gap-2 py-6" role="alert">
            <h1 className="text-lg font-semibold">
              This link is invalid or has expired.
            </h1>
            <p className="text-sm text-slate-500">
              The owner may have stopped sharing the file. Ask them for a new link.
            </p>
            <div className="mt-2 flex flex-wrap justify-center gap-2">
              <Link className="rounded-md bg-brand px-4 py-2 font-semibold text-white" href="/">
                Go to Remote AI Platform
              </Link>
              <a className="rounded-md bg-slate-200 px-4 py-2 font-semibold text-slate-900" href="#help">
                Help center
              </a>
            </div>
          </div>
        ) : q.error ? (
          <div role="alert">
            <p>We couldn’t open this shared file.</p>
            <button className="mt-2 text-sm font-semibold text-link" onClick={q.reload}>
              Try again
            </button>
          </div>
        ) : !q.data ? (
          <p role="status" className="text-slate-500">
            Loading…
          </p>
        ) : (
          <>
            <h1 className="text-lg font-semibold">{q.data.name}</h1>
            <p className="text-sm text-slate-500">{fmtSize(q.data.size)}</p>
            {q.data.download_url && (
              <a
                className="mt-4 inline-block rounded-lg bg-brand px-4 py-2 font-semibold text-white"
                href={q.data.download_url}
                rel="noopener noreferrer"
              >
                Download
              </a>
            )}
            <p className="mt-3 text-xs text-slate-500">
              The download link expires in a few minutes; reopen this page for a fresh one.
            </p>
          </>
        )}
      </Card>
    </div>
  );
}

function FileComments({ node }: { node: Node }) {
  const q = useApi<{ id: string; body: string; version: number }[]>(`/files/${node.id}/comments`);
  const [body, setBody] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    setBusy(true);
    setError("");
    try {
      await api.post(`/files/${node.id}/comments`, { body });
      setBody("");
      q.reload();
    } catch (e) {
      setError(extractErrorMessage(e, "Couldn’t add your comment."));
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="mt-4 border-t border-slate-200 pt-3">
      <h3>Comments</h3>
      {!!q.error && <p role="alert">Couldn’t load comments.</p>}
      {(q.data ?? []).map((c) => (
        <p key={c.id} className="mt-2 whitespace-pre-wrap break-words text-sm">
          <span className="text-xs text-slate-500">Version {c.version}: </span>
          {c.body}
        </p>
      ))}
      <textarea
        aria-label="File comment"
        value={body}
        maxLength={4000}
        onChange={(e) => setBody(e.target.value)}
        className={cx(inputCls, "mt-3")}
      />
      {error && <p role="alert">{error}</p>}
      <Btn onClick={submit} disabled={busy || !body.trim()}>
        {busy ? "Adding…" : "Add comment"}
      </Btn>
    </section>
  );
}

function FileReviews({ node }: { node: Node }) {
  const { user } = useAuth();
  const q = useApi<
    {
      id: string;
      action: string;
      reviewer_id?: string;
      review_id?: string;
      version: number;
      decision?: string;
      comment?: string;
    }[]
  >(`/files/${node.id}/reviews`);
  const [reviewer, setReviewer] = useState("");
  const [comment, setComment] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const run = async (path: string, data: unknown) => {
    setBusy(true);
    setError("");
    try {
      await api.post(path, data);
      q.reload();
    } catch (e) {
      setError(extractErrorMessage(e, "Couldn’t save the review."));
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="mt-4 border-t border-slate-200 pt-3">
      <h3>Review and approval</h3>
      {!!q.error && <p role="alert">Couldn’t load reviews.</p>}
      {(q.data ?? [])
        .filter((r) => r.action === "review.requested")
        .map((r) => {
          const decision = q.data?.find((d) => d.review_id === r.id);
          return (
            <div key={r.id} className="mt-2 text-sm">
              <p>
                Version {r.version}: {decision?.decision ?? "Awaiting review"}
              </p>
              {decision?.comment && <p className="whitespace-pre-wrap break-words">{decision.comment}</p>}
              {!decision && r.reviewer_id === user?.id && (
                <>
                  <textarea
                    aria-label="Review comment"
                    className={inputCls}
                    value={comment}
                    onChange={(e) => setComment(e.target.value)}
                    maxLength={4000}
                  />
                  <div className="flex flex-wrap gap-2">
                    {["approved", "changes_requested"].map((d) => (
                      <Btn
                        key={d}
                        disabled={busy || !comment.trim()}
                        onClick={() => run(`/files/${node.id}/reviews/${r.id}/decision`, { decision: d, comment })}
                      >
                        {d === "approved" ? "Approve" : "Request changes"}
                      </Btn>
                    ))}
                  </div>
                </>
              )}
            </div>
          );
        })}
      <label className="mt-3 block text-sm">
        Reviewer email
        <input className={inputCls} value={reviewer} onChange={(e) => setReviewer(e.target.value)} />
      </label>
      <p className="text-xs text-slate-500">
        Choose a person with comment access. Approval applies only to this version.
      </p>
      <Btn
        disabled={busy || !reviewer.trim()}
        onClick={() =>
          run(`/files/${node.id}/reviews`, { reviewer_email: reviewer.trim(), version: node.current_version })
        }
      >
        Request review
      </Btn>
      {error && <p role="alert">{error}</p>}
    </section>
  );
}

export function FileTagsEditor({
  node,
  onClose,
  onChanged,
}: {
  node: Node;
  onClose: () => void;
  onChanged: () => void;
}) {
  const [tags, setTags] = useState<FileTag[]>((node.tags ?? []).map((t) => ({ ...t })));
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const save = async () => {
    const cleaned = tags.map((t) => ({ ...t, name: t.name.trim() }));
    if (
      cleaned.some((t) => !t.name) ||
      new Set(cleaned.map((t) => t.name.toLocaleLowerCase())).size !== cleaned.length
    ) {
      setError("Enter a unique name for every tag.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await api.put(`/files/${node.id}/tags`, { tags: cleaned });
      onChanged();
      onClose();
    } catch (e) {
      setError(extractErrorMessage(e, "Couldn’t save tags."));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal open title={`Tags for ${node.name}`} onClose={onClose}>
      <p className="mb-3 text-sm text-muted">Tags are private to you. People you share with cannot see or edit them.</p>
      <fieldset disabled={busy} className="space-y-3">
        {tags.map((tag, i) => (
          <div key={i} className="flex flex-wrap items-center gap-2">
            <label>
              Tag {i + 1} name
              <input
                maxLength={40}
                className={inputCls}
                value={tag.name}
                onChange={(e) => setTags(tags.map((t, j) => (j === i ? { ...t, name: e.target.value } : t)))}
              />
            </label>
            <label>
              Tag {i + 1} colour
              <select
                className={cx(inputCls, TAG_COLORS[tag.color])}
                value={tag.color}
                onChange={(e) =>
                  setTags(tags.map((t, j) => (j === i ? { ...t, color: e.target.value as FileTag["color"] } : t)))
                }
              >
                {Object.keys(TAG_COLORS).map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </label>
            <Btn v="line" onClick={() => setTags(tags.filter((_, j) => j !== i))}>
              Remove tag {i + 1}
            </Btn>
          </div>
        ))}
        <Btn v="line" disabled={tags.length >= 20} onClick={() => setTags([...tags, { name: "", color: "blue" }])}>
          Add tag
        </Btn>
        <Btn onClick={save} disabled={busy}>
          {busy ? "Saving…" : "Save tags"}
        </Btn>
      </fieldset>
      {error && <p role="alert">{error}</p>}
    </Modal>
  );
}
