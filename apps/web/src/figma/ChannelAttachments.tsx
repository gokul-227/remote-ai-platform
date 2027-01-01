import { useRef, useState } from "react";
import api, { extractErrorMessage } from "@/lib/api";
import { safeHref, useApi } from "./live";
import { Ic } from "./icons";

export type Attachment = { id: string; name: string; size: number; mime: string | null };
type FileRow = Attachment & { kind: string; current_version: number };

const kb = (size: number) => (size >= 1024 * 1024 ? `${(size / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.ceil(size / 1024))} KB`);

/**
 * Attach files to a message: upload from this device (saved to Files) or pick from Files.
 * Chosen files show as chips; sending shares them view-only with the people in the chat.
 */
export function AttachmentPicker({
  selected,
  onChange,
  disabled,
}: {
  selected: string[];
  onChange: (ids: string[]) => void;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState<null | "menu" | "files">(null);
  const [folder, setFolder] = useState<string | null>(null);
  const [parents, setParents] = useState<(string | null)[]>([]);
  const [names, setNames] = useState<Record<string, Attachment>>({});
  const [uploading, setUploading] = useState(0);
  const [problem, setProblem] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const files = useApi<FileRow[]>(open === "files" ? "/files" : null, { parent_id: folder || undefined, limit: 200 });
  const full = selected.length >= 10;
  const remember = (f: Attachment) => setNames((old) => ({ ...old, [f.id]: f }));
  const upload = async (list: FileList | null) => {
    setOpen(null);
    setProblem("");
    const picked = Array.from(list ?? []).slice(0, 10 - selected.length);
    let ids = selected;
    for (const file of picked) {
      setUploading((n) => n + 1);
      try {
        const form = new FormData();
        form.append("file", file);
        const r = await api.post<FileRow>("/files/upload", form);
        remember(r.data);
        ids = [...ids, r.data.id];
        onChange(ids);
      } catch (e) {
        setProblem(extractErrorMessage(e, `${file.name} could not be uploaded.`));
      } finally {
        setUploading((n) => n - 1);
      }
    }
    if (input.current) input.current.value = "";
  };
  return (
    <div className="rap-attach" data-open={open || undefined}>
      <button
        type="button"
        className="rap-attach-btn"
        disabled={disabled || full}
        aria-expanded={!!open}
        aria-label={full ? "Attach files (10 is the most)" : "Attach files"}
        title="Attach files"
        onClick={() => setOpen(open ? null : "menu")}
      >
        <Ic n="paperclip" s={18} />
      </button>
      <input
        ref={input}
        type="file"
        multiple
        hidden
        aria-label="Upload files from this device"
        onChange={(e) => upload(e.target.files)}
      />
      {(selected.length > 0 || uploading > 0) && (
        <ul className="rap-attach-chips" aria-label="Attached files">
          {selected.map((id) => (
            <li key={id}>
              <Ic n="file" s={15} />
              <span>{names[id]?.name ?? "File"}</span>
              <button
                type="button"
                aria-label={`Remove ${names[id]?.name ?? "file"}`}
                disabled={disabled}
                onClick={() => onChange(selected.filter((x) => x !== id))}
              >
                <Ic n="x" s={14} />
              </button>
            </li>
          ))}
          {uploading > 0 && <li aria-live="polite">Uploading…</li>}
        </ul>
      )}
      {problem && (
        <p role="alert" className="rap-attach-problem">
          {problem}
        </p>
      )}
      {open === "menu" && (
        <div className="rap-attach-menu" role="group" aria-label="Attach">
          <button type="button" onClick={() => input.current?.click()}>
            <Ic n="upload" s={18} /> Upload from this device
          </button>
          <button type="button" onClick={() => setOpen("files")}>
            <Ic n="folder" s={18} /> Choose from Files
          </button>
        </div>
      )}
      {open === "files" && (
        <div className="rap-attach-menu rap-attach-files" role="group" aria-label="Choose from Files">
          <header>
            {parents.length > 0 ? (
              <button
                type="button"
                onClick={() => {
                  setFolder(parents[parents.length - 1]);
                  setParents(parents.slice(0, -1));
                }}
              >
                <Ic n="back" s={16} /> Back
              </button>
            ) : (
              <b>Your files</b>
            )}
            <button type="button" aria-label="Close" onClick={() => setOpen(null)}>
              <Ic n="x" s={16} />
            </button>
          </header>
          {files.loading && <p>Loading files…</p>}
          {!!files.error && (
            <p role="alert">
              Files could not be loaded.{" "}
              <button type="button" onClick={files.reload}>
                Retry
              </button>
            </p>
          )}
          {!files.error &&
            files.data?.map((f) =>
              f.kind === "folder" ? (
                <button
                  type="button"
                  key={f.id}
                  onClick={() => {
                    setParents([...parents, folder]);
                    setFolder(f.id);
                  }}
                >
                  <Ic n="folder" s={18} /> {f.name}
                </button>
              ) : (
                <label key={f.id}>
                  <input
                    type="checkbox"
                    checked={selected.includes(f.id)}
                    disabled={disabled || !f.current_version || (!selected.includes(f.id) && full)}
                    onChange={(e) => {
                      remember(f);
                      onChange(e.target.checked ? [...selected, f.id] : selected.filter((id) => id !== f.id));
                    }}
                  />
                  <Ic n="file" s={16} /> <span>{f.name}</span>
                  <small>{kb(f.size)}</small>
                </label>
              ),
            )}
          {!files.loading && !files.error && !files.data?.length && (
            <p>
              No files here yet.{" "}
              <button type="button" onClick={() => input.current?.click()}>
                Upload one
              </button>
            </p>
          )}
        </div>
      )}
    </div>
  );
}

export function MessageAttachments({
  channelId,
  conversationId,
  messageId,
  attachments,
}: {
  channelId?: string;
  conversationId?: string;
  messageId: string;
  attachments?: Attachment[];
}) {
  const [error, setError] = useState("");
  const [link, setLink] = useState<{ id: string; url: string } | null>(null);
  async function prepare(id: string) {
    setLink(null);
    try {
      const r = await api.get<{ url: string }>(
        `${conversationId ? `/conversations/${conversationId}` : `/channels/${channelId}`}/messages/${messageId}/attachments/${id}/download`,
      );
      const url = safeHref(r.data.url);
      if (!url) throw new Error("Download unavailable");
      setLink({ id, url });
      setError("");
    } catch (e) {
      setError(extractErrorMessage(e, "File is no longer available to you."));
    }
  }
  return (
    <div className="rap-att-list">
      {attachments?.map((f) => (
        <div key={f.id} className="rap-att">
          <button type="button" onClick={() => prepare(f.id)} aria-label={`Get ${f.name}, ${kb(f.size)}`}>
            <span className="rap-att-icon" aria-hidden="true">
              <Ic n="file" s={18} />
            </span>
            <span className="rap-att-name">
              <b>{f.name}</b>
              <small>{kb(f.size)}</small>
            </span>
          </button>
          {link?.id === f.id && (
            <a href={link.url} target="_blank" rel="noopener noreferrer">
              <Ic n="download" s={15} /> Open
            </a>
          )}
        </div>
      ))}
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
