import { useMemo, useRef, useState } from "react";
import api, { extractErrorMessage } from "@/lib/api";
import { Btn, Field, Ic, Modal, cx, inputCls } from "./rap_kit";
import { goRoute, safeHref, timeAgo, useApi } from "./live";

/* The in-app browser's library (Brave-style): bookmarks bar and manager,
   private history with search and clear, and downloads saved into Files.
   Everything is the member's own; links pass through safeHref. */

export type Bookmark = { id: string; title: string; url: string; folder: string | null; created_at: string };
export type Visit = { id: string; url: string; title: string | null; visited_at: string };
export type Download = {
  id: string;
  file_id: string;
  name: string;
  size: number;
  mime: string | null;
  source_url: string | null;
  created_at: string;
};

export const hostOf = (u: string) => {
  try {
    return new URL(u).hostname.replace(/^www\./, "");
  } catch {
    return u;
  }
};

const size = (n: number) =>
  n < 1024 ? `${n} B` : n < 1024 * 1024 ? `${(n / 1024).toFixed(0)} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`;

function Favicon({ url }: { url: string }) {
  return (
    <span aria-hidden className="rap-browser-fav">
      {hostOf(url).slice(0, 1).toUpperCase()}
    </span>
  );
}

/** Bookmarks for the bar, the star and the manager. */
export function useBookmarks(enabled: boolean) {
  const q = useApi<Bookmark[]>(enabled ? "/browser/bookmarks" : null);
  const list = q.data ?? [];
  const find = (url: string) => list.find((b) => b.url === url);
  const toggle = async (url: string, title: string) => {
    const hit = find(url);
    if (hit) await api.delete(`/browser/bookmarks/${hit.id}`);
    else await api.post("/browser/bookmarks", { url, title });
    q.reload();
  };
  return { list, find, toggle, reload: q.reload, loading: q.loading, error: q.error };
}

/** Bookmarks bar: loose bookmarks as chips, folders as menus. */
export function BookmarksBar({
  bookmarks,
  open,
  manage,
}: {
  bookmarks: Bookmark[];
  open: (url: string) => void;
  manage: () => void;
}) {
  const folders = useMemo(() => {
    const m = new Map<string, Bookmark[]>();
    bookmarks.forEach((b) => b.folder && m.set(b.folder, [...(m.get(b.folder) ?? []), b]));
    return [...m.entries()];
  }, [bookmarks]);
  const [folder, setFolder] = useState<string | null>(null);
  const loose = bookmarks.filter((b) => !b.folder);
  return (
    <nav aria-label="Bookmarks bar" className="rap-browser-bookmarks">
      {!bookmarks.length && <span className="text-xs text-slate-500">Star a page to add it to your bookmarks.</span>}
      {folders.map(([name, items]) => (
        <div key={name} className="rap-browser-folder">
          <button className="rap-browser-chip" onClick={() => setFolder(name)}>
            <Ic n="folder" s={16} />
            <span className="truncate">{name}</span>
          </button>
          {folder === name && (
            <Modal open onClose={() => setFolder(null)} title={name}>
              {items.map((b) => (
                <button
                  key={b.id}
                  className="rap-browser-menu-item"
                  onClick={() => {
                    setFolder(null);
                    open(b.url);
                  }}
                >
                  <Favicon url={b.url} />
                  <span className="truncate">{b.title}</span>
                </button>
              ))}
            </Modal>
          )}
        </div>
      ))}
      {loose.map((b) => (
        <button key={b.id} className="rap-browser-chip" title={b.url} onClick={() => open(b.url)}>
          <Favicon url={b.url} />
          <span className="truncate">{b.title}</span>
        </button>
      ))}
      <button className="rap-browser-chip ml-auto" onClick={manage}>
        <Ic n="list" s={14} />
        All bookmarks
      </button>
    </nav>
  );
}

function BookmarkRow({ b, onChange, open }: { b: Bookmark; onChange: () => void; open: (u: string) => void }) {
  const [edit, setEdit] = useState(false);
  const [draft, setDraft] = useState({ title: b.title, url: b.url, folder: b.folder ?? "" });
  const [err, setErr] = useState("");
  const save = async () => {
    setErr("");
    if (!safeHref(draft.url.includes("://") ? draft.url : `https://${draft.url}`)) {
      setErr("Enter an http:// or https:// address.");
      return;
    }
    try {
      await api.patch(`/browser/bookmarks/${b.id}`, draft);
      setEdit(false);
      onChange();
    } catch (e) {
      setErr(extractErrorMessage(e, "Couldn’t save the bookmark."));
    }
  };
  if (edit)
    return (
      <li className="rap-browser-row flex-wrap">
        <input
          aria-label="Bookmark name"
          className={inputCls}
          value={draft.title}
          onChange={(e) => setDraft({ ...draft, title: e.target.value })}
        />
        <input
          aria-label="Bookmark address"
          className={inputCls}
          value={draft.url}
          onChange={(e) => setDraft({ ...draft, url: e.target.value })}
        />
        <input
          aria-label="Bookmark folder"
          className={inputCls}
          placeholder="Folder (optional)"
          value={draft.folder}
          onChange={(e) => setDraft({ ...draft, folder: e.target.value })}
        />
        <Btn sm onClick={save} disabled={!draft.title.trim() || !draft.url.trim()}>
          Save
        </Btn>
        <Btn sm v="ghost" onClick={() => setEdit(false)}>
          Cancel
        </Btn>
        {err && (
          <p role="alert" className="w-full text-sm text-red-700">
            {err}
          </p>
        )}
      </li>
    );
  return (
    <li className="rap-browser-row flex-wrap">
      {err && (
        <p role="alert" className="w-full">
          {err}
        </p>
      )}
      <Favicon url={b.url} />
      <button className="min-w-0 flex-1 text-left" onClick={() => open(b.url)}>
        <b className="block truncate text-sm">{b.title}</b>
        <small className="block truncate text-slate-500">{b.url}</small>
      </button>
      <button aria-label={`Edit ${b.title}`} className="rap-browser-icon" onClick={() => setEdit(true)}>
        <Ic n="edit" s={16} />
      </button>
      <button
        aria-label={`Delete ${b.title}`}
        className="rap-browser-icon"
        onClick={async () => {
          setErr("");
          try {
            await api.delete(`/browser/bookmarks/${b.id}`);
            onChange();
          } catch (e) {
            setErr(extractErrorMessage(e, "Couldn’t remove the bookmark."));
          }
        }}
      >
        <Ic n="trash" s={16} />
      </button>
    </li>
  );
}

/** Bookmark manager: add, edit, move between folders and delete. */
export function BookmarkManager({
  bookmarks,
  loading,
  failed,
  onClose,
  onChange,
  open,
}: {
  bookmarks: Bookmark[];
  loading?: boolean;
  failed?: boolean;
  onClose: () => void;
  onChange: () => void;
  open: (url: string) => void;
}) {
  const [filter, setFilter] = useState("");
  const [draft, setDraft] = useState({ title: "", url: "", folder: "" });
  const [err, setErr] = useState("");
  const shown = bookmarks.filter((b) =>
    `${b.title} ${b.url} ${b.folder ?? ""}`.toLowerCase().includes(filter.trim().toLowerCase()),
  );
  const groups = new Map<string, Bookmark[]>();
  shown.forEach((b) => groups.set(b.folder ?? "", [...(groups.get(b.folder ?? "") ?? []), b]));
  const add = async () => {
    setErr("");
    try {
      await api.post("/browser/bookmarks", draft);
      setDraft({ title: "", url: "", folder: "" });
      onChange();
    } catch (e) {
      setErr(extractErrorMessage(e, "Enter a name and an http:// or https:// address."));
    }
  };
  return (
    <Modal open onClose={onClose} title="Bookmarks" w="max-w-2xl">
      <form
        className="grid gap-2 sm:grid-cols-[1fr_1fr_10rem_auto]"
        onSubmit={(e) => {
          e.preventDefault();
          add();
        }}
      >
        <Field label="Name">
          <input
            className={inputCls}
            value={draft.title}
            onChange={(e) => setDraft({ ...draft, title: e.target.value })}
          />
        </Field>
        <Field label="Address">
          <input className={inputCls} value={draft.url} onChange={(e) => setDraft({ ...draft, url: e.target.value })} />
        </Field>
        <Field label="Folder">
          <input
            className={inputCls}
            value={draft.folder}
            onChange={(e) => setDraft({ ...draft, folder: e.target.value })}
          />
        </Field>
        <div className="flex items-end">
          <Btn disabled={!draft.title.trim() || !draft.url.trim()}>Add</Btn>
        </div>
      </form>
      {err && (
        <p role="alert" className="mt-2 text-sm text-red-700">
          {err}
        </p>
      )}
      <input
        aria-label="Search bookmarks"
        className={cx(inputCls, "mt-4")}
        placeholder="Search bookmarks"
        value={filter}
        onChange={(e) => setFilter(e.target.value)}
      />
      {failed ? (
        <p role="alert">
          Couldn’t load bookmarks. <button onClick={onChange}>Retry</button>
        </p>
      ) : loading ? (
        <p role="status">Loading…</p>
      ) : (
        !shown.length && (
          <p className="mt-4 text-sm text-slate-500">{filter ? "No matching bookmarks." : "No bookmarks yet."}</p>
        )
      )}
      {[...groups.entries()].map(([folder, items]) => (
        <section key={folder || "-"} className="mt-4">
          <h3 className="mb-1 text-sm font-semibold">{folder || "Bookmarks bar"}</h3>
          <ul className="rap-browser-list">
            {items.map((b) => (
              <BookmarkRow
                key={b.id}
                b={b}
                onChange={onChange}
                open={(u) => {
                  onClose();
                  open(u);
                }}
              />
            ))}
          </ul>
        </section>
      ))}
    </Modal>
  );
}

function PanelHead({ title, onClose, children }: { title: string; onClose: () => void; children?: React.ReactNode }) {
  return (
    <header className="rap-browser-panel-head">
      <h3>{title}</h3>
      <div className="flex items-center gap-1">
        {children}
        <button aria-label={`Close ${title.toLowerCase()}`} className="rap-browser-icon" onClick={onClose}>
          <Ic n="x" s={16} />
        </button>
      </div>
    </header>
  );
}

/** History: private to the member; search, remove one entry or clear all. */
export function HistoryPanel({
  onClose,
  open,
  tick,
  onChange,
}: {
  onClose: () => void;
  open: (u: string) => void;
  tick: number;
  onChange?: () => void;
}) {
  const [q, setQ] = useState("");
  const params = useMemo(() => ({ q: q.trim() || undefined, limit: 200, tick }), [q, tick]);
  const h = useApi<Visit[]>("/browser/history", params);
  const [confirm, setConfirm] = useState(false);
  const [err, setErr] = useState("");
  const clear = async () => {
    setErr("");
    try {
      await api.delete("/browser/history");
      setConfirm(false);
      if (onChange) onChange();
      else h.reload();
    } catch (e) {
      setErr(extractErrorMessage(e, "Couldn’t clear your history."));
    }
  };
  return (
    <aside aria-label="History" className="rap-browser-panel">
      <PanelHead title="History" onClose={onClose}>
        <Btn sm v="line" onClick={() => setConfirm(true)} disabled={!h.data?.length}>
          Clear history
        </Btn>
      </PanelHead>
      <p className="px-3 text-xs text-slate-500">Only you can see your history.</p>
      {confirm && (
        <Modal open onClose={() => setConfirm(false)} title="Clear history">
          {err && <p role="alert">{err}</p>}
          <p className="text-sm">Delete every page in your browsing history? This can’t be undone.</p>
          <div className="mt-2 flex gap-2">
            <Btn sm v="danger" onClick={clear}>
              Clear all
            </Btn>
            <Btn sm v="ghost" onClick={() => setConfirm(false)}>
              Cancel
            </Btn>
          </div>
        </Modal>
      )}
      <div className="p-3">
        <input
          aria-label="Search history"
          className={inputCls}
          placeholder="Search history"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
      </div>
      {err && !confirm && (
        <p role="alert" className="px-3 text-sm text-red-700">
          {err}
        </p>
      )}
      {h.error ? (
        <p className="px-3 text-sm text-slate-500">We couldn’t load your history.</p>
      ) : h.loading && !h.data ? (
        <p className="px-3 text-sm text-slate-500">Loading…</p>
      ) : !h.data?.length ? (
        <p className="px-3 text-sm text-slate-500">{q.trim() ? "No pages match." : "Pages you visit appear here."}</p>
      ) : (
        <ul className="rap-browser-list px-1">
          {h.data.map((v) => (
            <li key={v.id} className="rap-browser-row">
              <Favicon url={v.url} />
              <button className="min-w-0 flex-1 text-left" onClick={() => open(v.url)}>
                <b className="block truncate text-sm">{v.title || hostOf(v.url)}</b>
                <small className="block truncate text-slate-500">
                  {hostOf(v.url)} · {timeAgo(v.visited_at)}
                </small>
              </button>
              <button
                aria-label={`Remove ${v.title || hostOf(v.url)} from history`}
                className="rap-browser-icon"
                onClick={async () => {
                  setErr("");
                  try {
                    await api.delete(`/browser/history/${v.id}`);
                    if (onChange) onChange();
                    else h.reload();
                  } catch (e) {
                    setErr(extractErrorMessage(e, "Couldn’t remove the history entry."));
                  }
                }}
              >
                <Ic n="x" s={14} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </aside>
  );
}

/** Downloads: files the member saved into Files from the browser. The API
 * never fetches remote pages, so the member picks the file they downloaded. */
export function DownloadsPanel({ onClose, source }: { onClose: () => void; source: string }) {
  const d = useApi<Download[]>("/browser/downloads");
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const save = async (f: File) => {
    setBusy(true);
    setErr("");
    try {
      const form = new FormData();
      form.append("file", f);
      const up = await api.post<{ id: string }>("/files/upload", form, {
        headers: { "Content-Type": "multipart/form-data" },
        timeout: 120_000,
      });
      await api.post("/browser/downloads", { file_id: up.data.id, source_url: safeHref(source) ?? null });
      d.reload();
    } catch (e) {
      setErr(extractErrorMessage(e, "Couldn’t save the file to Files."));
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  };
  return (
    <aside aria-label="Downloads" className="rap-browser-panel">
      <PanelHead title="Downloads" onClose={onClose} />
      <div className="p-3">
        <input
          ref={input}
          type="file"
          className="sr-only"
          aria-label="File to save"
          onChange={(e) => e.target.files?.[0] && save(e.target.files[0])}
        />
        <Btn sm icon="upload" disabled={busy} onClick={() => input.current?.click()}>
          {busy ? "Saving…" : "Save a file to Files"}
        </Btn>
        <p className="mt-2 text-xs text-slate-500">
          Download from the page, then save the file here. It goes to your Files and is listed below
          {source ? ` with ${hostOf(source)} as its source` : ""}.
        </p>
      </div>
      {err && (
        <p role="alert" className="px-3 text-sm text-red-700">
          {err}
        </p>
      )}
      {d.error ? (
        <p className="px-3 text-sm text-slate-500">We couldn’t load your downloads.</p>
      ) : !d.data?.length ? (
        <p className="px-3 text-sm text-slate-500">{d.loading ? "Loading…" : "No downloads yet."}</p>
      ) : (
        <ul className="rap-browser-list px-1">
          {d.data.map((x) => (
            <li key={x.id} className="rap-browser-row">
              <span aria-hidden className="rap-browser-fav">
                <Ic n="file" s={14} />
              </span>
              <button className="min-w-0 flex-1 text-left" onClick={() => goRoute("files")}>
                <b className="block truncate text-sm">{x.name}</b>
                <small className="block truncate text-slate-500">
                  {size(x.size)}
                  {x.source_url ? ` · ${hostOf(x.source_url)}` : ""} · {timeAgo(x.created_at)}
                </small>
              </button>
              <button
                aria-label={`Remove ${x.name} from downloads`}
                className="rap-browser-icon"
                onClick={async () => {
                  setErr("");
                  try {
                    await api.delete(`/browser/downloads/${x.id}`);
                    d.reload();
                  } catch (e) {
                    setErr(extractErrorMessage(e, "Couldn’t remove the download."));
                  }
                }}
              >
                <Ic n="x" s={14} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </aside>
  );
}
