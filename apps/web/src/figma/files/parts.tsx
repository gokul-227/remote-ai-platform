import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { timeAgo, useApi } from "../live";
import { Btn, Ic, Modal, cx, inputCls } from "../rap_kit";
import { Art, FolderArt, Glyph, TagDots } from "./art";
import { type Crumb, type Entry, type Sort, fmtSize, useEntries } from "./model";

export type Action = {
  label: string;
  icon?: string;
  run: () => void;
  danger?: boolean;
  off?: boolean;
  line?: boolean;
  key?: string;
};

/** A menu opened at a point: right click, the "More" buttons and "New". */
export function Menu({
  at,
  items,
  label,
  onClose,
}: {
  at: { x: number; y: number };
  items: Action[];
  label: string;
  onClose: () => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState(at);
  useLayoutEffect(() => {
    const r = box.current!.getBoundingClientRect();
    queueMicrotask(() =>
      setPos({
        x: Math.max(8, Math.min(at.x, window.innerWidth - r.width - 8)),
        y: Math.max(8, Math.min(at.y, window.innerHeight - r.height - 8)),
      }),
    );
  }, [at]);
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    const away = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as globalThis.Node)) onClose();
    };
    box.current?.querySelector<HTMLElement>("button:not(:disabled)")?.focus();
    document.addEventListener("pointerdown", away);
    return () => {
      document.removeEventListener("pointerdown", away);
      opener?.focus?.();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const step = (by: number) => {
    const all = [...(box.current?.querySelectorAll<HTMLElement>("button:not(:disabled)") ?? [])];
    const i = all.indexOf(document.activeElement as HTMLElement);
    all[(i + by + all.length) % all.length]?.focus();
  };
  return (
    <div
      ref={box}
      role="menu"
      aria-label={label}
      className="rap-fl-menu"
      style={{ left: pos.x, top: pos.y }}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === "Escape" || e.key === "Tab") onClose();
        else if (e.key === "ArrowDown") step(1);
        else if (e.key === "ArrowUp") step(-1);
        else return;
        e.preventDefault();
      }}
    >
      {items.map((a) => (
        <button
          key={a.label}
          type="button"
          role="menuitem"
          disabled={a.off}
          className={cx(a.danger && "is-danger", a.line && "has-line")}
          onClick={() => {
            onClose();
            a.run();
          }}
        >
          {a.icon && <Ic n={a.icon} s={18} />}
          {a.label}
          {a.key && <kbd>{a.key}</kbd>}
        </button>
      ))}
    </div>
  );
}

export function NameDialog({
  title,
  label,
  value,
  action,
  onSave,
  onClose,
}: {
  title: string;
  label: string;
  value: string;
  action: string;
  onSave: (name: string) => void;
  onClose: () => void;
}) {
  const [name, setName] = useState(value);
  return (
    <Modal open title={title} onClose={onClose}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!name.trim()) return;
          onClose();
          if (name.trim() !== value) onSave(name.trim());
        }}
      >
        <label className="block text-sm font-semibold">
          {label}
          <input
            autoFocus
            maxLength={255}
            className={cx(inputCls, "mt-1")}
            value={name}
            onChange={(e) => setName(e.target.value)}
            onFocus={(e) => {
              const dot = e.target.value.lastIndexOf(".");
              e.target.setSelectionRange(0, dot > 0 ? dot : e.target.value.length);
            }}
          />
        </label>
        <div className="mt-4 flex justify-end gap-2">
          <button type="button" className="rap-fl-new" onClick={onClose}>
            Cancel
          </button>
          <Btn disabled={!name.trim()}>{action}</Btn>
        </div>
      </form>
    </Modal>
  );
}

/** Choose a folder of My files, walking down one level at a time. */
export function MoveDialog({
  user,
  moving,
  onMove,
  onClose,
}: {
  user: { id: string };
  moving: Entry[];
  onMove: (folder: string | null, name: string) => void;
  onClose: () => void;
}) {
  const [path, setPath] = useState<Crumb[]>([]);
  const here = path[path.length - 1] ?? null;
  const list = useEntries(user, { view: "mine", folder: here?.id ?? null, sort: "name", tag: "" });
  const ids = moving.map((m) => m.id);
  const folders = list.rows.filter((r) => r.kind === "folder" && !ids.includes(r.id));
  return (
    <Modal
      open
      title={moving.length === 1 ? `Move “${moving[0].name}”` : `Move ${moving.length} items`}
      onClose={onClose}
    >
      <nav aria-label="Destination" className="rap-fl-crumbs">
        <button type="button" onClick={() => setPath([])}>
          My files
        </button>
        {path.map((c, i) => (
          <span key={c.id}>
            <Ic n="right" s={12} />
            <button type="button" onClick={() => setPath(path.slice(0, i + 1))}>
              {c.name}
            </button>
          </span>
        ))}
      </nav>
      <ul className="rap-fl-pick">
        {folders.map((f) => (
          <li key={f.id}>
            <button type="button" onClick={() => setPath([...path, { id: f.id, name: f.name }])}>
              <Glyph e={f} />
              {f.name}
              <Ic n="right" s={16} c="ml-auto" />
            </button>
          </li>
        ))}
        {!folders.length && (
          <li className="rap-fl-quiet">
            {list.loading ? "Loading…" : list.error ? "Couldn’t load folders." : "No folders inside."}
          </li>
        )}
      </ul>
      <div className="mt-4 flex justify-end gap-2">
        <Btn v="gray" onClick={onClose}>
          Cancel
        </Btn>
        <Btn onClick={() => onMove(here?.id ?? null, here?.name ?? "My files")}>Move here</Btn>
      </div>
    </Modal>
  );
}

/** One column of the Columns view. */
export function Column({
  user,
  view,
  folder,
  name,
  sort,
  tag,
  reversed,
  inline,
  active,
  match,
  onPick,
  onOpen,
  onMenu,
}: {
  user: { id: string };
  view: string;
  folder: string | null;
  name: string;
  sort: Sort;
  tag: string;
  reversed: boolean;
  inline: (e: Entry) => React.ReactNode;
  active: string[];
  match: (e: Entry) => boolean;
  onPick: (e: Entry) => void;
  onOpen: (e: Entry) => void;
  onMenu: (ev: React.MouseEvent, e: Entry) => void;
}) {
  const list = useEntries(user, { view, folder, sort, tag, reversed });
  const rows = list.rows.filter(match);
  return (
    <ul aria-label={name} className="rap-fl-column">
      {rows.map((e) => (
        <li key={e.id}>
          {inline(e) ?? (
            <button
              type="button"
              aria-label={e.name}
              className={cx(active.includes(e.id) && "is-on")}
              onClick={() => onPick(e)}
              onDoubleClick={() => onOpen(e)}
              onContextMenu={(ev) => onMenu(ev, e)}
            >
              <Glyph e={e} />
              <span className="truncate">{e.name}</span>
              <TagDots tags={e.tags} />
              {e.kind === "folder" && <Ic n="right" s={14} c="ml-auto" />}
            </button>
          )}
        </li>
      ))}
      {!rows.length && (
        <li className="rap-fl-quiet">{list.loading ? "Loading…" : list.error ? "Couldn’t load." : "Empty folder"}</li>
      )}
    </ul>
  );
}

const when = (v?: string) =>
  v ? new Date(v).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }) : "Not recorded";

/** "Get info": everything known about the selection. */
export function Info({
  e,
  where,
  actions,
  count,
}: {
  e: Entry | null;
  where: string;
  actions: Action[];
  /** Items in the open location, shown when nothing is selected. */
  count?: number;
}) {
  const folder = useApi<unknown[]>(e?.kind === "folder" ? "/files" : null, { parent_id: e?.id, sort: "name" });
  if (!e)
    return (
      <aside aria-label="Info" className="rap-fl-info is-place">
        <span className="rap-fl-art is-big">
          <FolderArt />
        </span>
        <h3>{where}</h3>
        {count !== undefined && <p className="rap-fl-quiet">{count === 1 ? "1 item" : `${count} items`}</p>}
        <p className="rap-fl-quiet">Select an item to see its details.</p>
      </aside>
    );
  const facts: [string, string][] = [
    ["Kind", e.type],
    ...(e.kind === "folder" && folder.data
      ? ([["Contains", `${folder.data.length} items`]] as [string, string][])
      : []),
    ...(e.size !== null ? ([["Size", fmtSize(e.size)]] as [string, string][]) : []),
    ["Where", where],
    ...(e.node?.created_at ? ([["Created", when(e.node.created_at)]] as [string, string][]) : []),
    ["Modified", when(e.updated)],
    ...(e.node?.kind === "file" ? ([["Version", String(e.node.current_version)]] as [string, string][]) : []),
    ["Your access", e.mine ? "Owner" : e.role === "editor" ? "Can edit" : "Can view"],
  ];
  return (
    <aside aria-label="Info" className="rap-fl-info">
      <Art e={e} big />
      <h3>{e.name}</h3>
      <p className="rap-fl-quiet">Modified {timeAgo(e.updated)}</p>
      <div className="rap-fl-info-actions">
        {actions.map((a) => (
          <button key={a.label} type="button" onClick={a.run} disabled={a.off}>
            <Ic n={a.icon ?? "more"} s={18} />
            {a.label}
          </button>
        ))}
      </div>
      <dl>
        {facts.map(([k, v]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
        <div>
          <dt>Tags</dt>
          <dd>
            {e.tags.length
              ? e.tags.map((t) => (
                  <span key={t.name} className="rap-fl-tag">
                    <i data-tag={t.color} />
                    {t.name}
                  </span>
                ))
              : "None"}
          </dd>
        </div>
      </dl>
    </aside>
  );
}

export function RenameInput({ entry, finish }: { entry: Entry; finish: (name?: string) => void }) {
  const done = useRef(false);
  const field = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const input = field.current;
    if (!input) return;
    input.focus();
    const dot = entry.name.lastIndexOf(".");
    input.setSelectionRange(0, entry.kind === "file" && dot > 0 ? dot : entry.name.length);
  }, [entry.name, entry.kind]);
  function submit(value?: string) {
    if (done.current) return;
    done.current = true;
    finish(value?.trim());
  }
  return (
    <input
      className="rap-fl-rename"
      aria-label="Name"
      defaultValue={entry.name}
      maxLength={255}
      ref={field}
      onBlur={(ev) => submit(ev.target.value)}
      onKeyDown={(ev) => {
        if (ev.nativeEvent.isComposing) return;
        if (ev.key === "Escape" || ev.key === "Enter") {
          ev.preventDefault();
          submit(ev.key === "Enter" ? ev.currentTarget.value : undefined);
        }
      }}
    />
  );
}
