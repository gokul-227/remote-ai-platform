import Link from "@/components/QuietLink";
import { useState } from "react";
import api, { extractErrorMessage } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { statusOf, timeAgo, useApi } from "../live";
import { Av, Btn, Card, Ic, Modal, cx, inputCls } from "../rap_kit";
import { PeoplePicker } from "../inbox/PeoplePicker";
import { TAG_COLORS, type FileTag, type Node, canEdit, fmtSize } from "./model";

export function previewSandbox(mime: string, url: string, storageOrigin?: string | null) {
  try {
    const target = new URL(url);
    if (
      mime === "application/pdf" &&
      /^https?:$/.test(target.protocol) &&
      !target.username &&
      !target.password &&
      storageOrigin &&
      target.origin === new URL(storageOrigin).origin &&
      target.origin !== window.location.origin
    )
      return undefined;
  } catch {
    /* Keep malformed URLs sandboxed. */
  }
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
      <div className="rap-fd">
        {q.error ? (
          <p role="alert" className="text-sm text-red-600">
            Couldn’t load the preview.
          </p>
        ) : !d ? (
          <p className="text-sm text-slate-500">Loading preview…</p>
        ) : d.kind === "text" ? (
          <>
            <pre className="rap-fd-text" tabIndex={0}>
              {d.text}
            </pre>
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
            <iframe
              title={`Preview of ${node.name}`}
              src={d.url}
              sandbox={previewSandbox(d.mime, d.url, d.storage_origin)}
              className="h-[65vh] w-full rounded border"
            />
          )
        ) : (
          <p className="text-sm text-slate-600">{d.reason ?? "Preview is not available for this file type."}</p>
        )}
        <div className="rap-fd-acts">
          <Btn icon="download" onClick={onDownload}>
            Download
          </Btn>
        </div>
        <FileComments node={node} />
        <FileReviews node={node} />
      </div>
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
            <h1 className="text-lg font-semibold">This link is invalid or has expired.</h1>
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
  const q = useApi<{ id: string; body: string; version: number; author_name?: string | null; created_at?: string }[]>(
    `/files/${node.id}/comments`,
  );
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
    <section aria-label="Comments" className="rap-fd-talk">
      <h3>Comments</h3>
      {!!q.error && (
        <p role="alert">
          Couldn’t load comments. <button onClick={q.reload}>Try again</button>
        </p>
      )}
      <ul>
        {(q.data ?? []).map((c) => (
          <li key={c.id}>
            <Av name={c.author_name || "Member"} s={38} />
            <div>
              <b>{c.author_name || "Member"}</b>
              <small>
                {c.created_at && timeAgo(c.created_at)}
                {c.version && c.version !== node.current_version ? ` · version ${c.version}` : ""}
              </small>
              <p>{c.body}</p>
            </div>
          </li>
        ))}
      </ul>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <textarea
          aria-label="File comment"
          placeholder="Write a comment…"
          rows={1}
          value={body}
          maxLength={4000}
          onChange={(e) => setBody(e.target.value)}
        />
        <button type="submit" aria-label="Add comment" disabled={busy || !body.trim()}>
          <Ic n="send" s={20} />
        </button>
      </form>
      {error && <p role="alert">{error}</p>}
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
  const [picking, setPicking] = useState(false);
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
  /** The reviewer needs to open and comment on the file, so asking gives that access when it is missing. */
  const ask = async (id: string) => {
    const send = () => api.post(`/files/${node.id}/reviews`, { reviewer_id: id, version: node.current_version });
    setBusy(true);
    setError("");
    try {
      try {
        await send();
      } catch (e) {
        if (statusOf(e) !== 422) throw e;
        await api.post(`/files/${node.id}/shares`, { principal_type: "user", principal_id: id, role: "commenter" });
        await send();
      }
      q.reload();
    } catch (e) {
      setError(extractErrorMessage(e, "Couldn’t ask for approval."));
    } finally {
      setBusy(false);
    }
  };
  return (
    <section aria-label="Approval" className="rap-fd-ok">
      <h3>Approval</h3>
      {!!q.error && <p role="alert">Couldn’t load reviews.</p>}
      {(q.data ?? [])
        .filter((r) => r.action === "review.requested")
        .map((r) => {
          const decision = q.data?.find((d) => d.review_id === r.id);
          return (
            <div key={r.id} data-state={decision?.decision ?? "waiting"}>
              <b>
                {!decision
                  ? r.reviewer_id === user?.id
                    ? "You were asked to approve this"
                    : "Waiting for an answer"
                  : decision.decision === "approved"
                    ? "Approved"
                    : "Changes wanted"}
                {r.version !== node.current_version && ` (version ${r.version})`}
              </b>
              {decision?.comment && <p className="whitespace-pre-wrap break-words">{decision.comment}</p>}
              {!decision && r.reviewer_id === user?.id && (
                <>
                  <textarea
                    aria-label="Review comment"
                    placeholder="Say why"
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
      {canEdit(node.role ?? "owner") && (
        <Btn v="gray" icon="check" disabled={busy} onClick={() => setPicking(true)}>
          Ask for approval
        </Btn>
      )}
      {picking && (
        <PeoplePicker
          title="Who should open and approve it?"
          action="Ask"
          onClose={() => setPicking(false)}
          onPick={async (p) => {
            setPicking(false);
            await ask(p.id);
          }}
        />
      )}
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
  const [tags, setTags] = useState<FileTag[]>(
    // The first tag can be typed at once.
    node.tags?.length ? node.tags.map((t) => ({ ...t })) : [{ name: "", color: "blue" }],
  );
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const save = async () => {
    const typed = tags.map((t) => ({ ...t, name: t.name.trim() }));
    // An untouched empty row is not a mistake.
    const cleaned = typed.length === 1 && !typed[0].name ? [] : typed;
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
      <fieldset disabled={busy} className="rap-fd rap-fd-tags">
        <p>Only you see your tags.</p>
        {tags.map((tag, i) => (
          <div key={i}>
            <input
              aria-label={`Tag ${i + 1} name`}
              placeholder="Tag name"
              autoFocus={!tag.name}
              maxLength={40}
              value={tag.name}
              onChange={(e) => setTags(tags.map((t, j) => (j === i ? { ...t, name: e.target.value } : t)))}
            />
            <span role="radiogroup" aria-label={`Tag ${i + 1} colour`}>
              {(Object.keys(TAG_COLORS) as FileTag["color"][]).map((c) => (
                <button
                  key={c}
                  type="button"
                  role="radio"
                  aria-checked={tag.color === c}
                  aria-label={c}
                  onClick={() => setTags(tags.map((t, j) => (j === i ? { ...t, color: c } : t)))}
                >
                  <i className="rap-fl-tagdot" data-tag={c} />
                </button>
              ))}
            </span>
            <button
              type="button"
              aria-label={`Remove tag ${i + 1}`}
              onClick={() => setTags(tags.filter((_, j) => j !== i))}
            >
              <Ic n="x" s={18} />
            </button>
          </div>
        ))}
        <Btn v="line" disabled={tags.length >= 20} onClick={() => setTags([...tags, { name: "", color: "blue" }])}>
          Another tag
        </Btn>
        <Btn onClick={save} disabled={busy}>
          {busy ? "Saving…" : "Save tags"}
        </Btn>
      </fieldset>
      {error && <p role="alert">{error}</p>}
    </Modal>
  );
}
