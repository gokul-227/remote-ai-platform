import { useEffect, useRef, useState } from "react";
import api, { extractErrorMessage } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { goRoute, timeAgo, useApi } from "../live";
import { Btn, Card, Ic, Modal, cx, useDialogFocus } from "../rap_kit";
import { Art, DocArt, Glyph, TagDots } from "./art";
import { FileTagsEditor, Preview } from "./dialogs";
import { Details } from "./ShareDialog";
import {
  type Crumb,
  DOC_NAME,
  DOC_ROUTE,
  type DocKind,
  type Entry,
  type GroupBy,
  LEGACY_VIEW,
  type Node,
  type Sort,
  TYPE_VIEWS,
  VIEWS,
  canEdit,
  fmtSize,
  groupEntries,
  useEntries,
} from "./model";
import { type Action, Column, Info, Menu, MoveDialog, NameDialog, RenameInput } from "./parts";
import { sure } from "../sure";

type Mode = "grid" | "list" | "columns" | "gallery";
const MODES: [Mode, string, string][] = [
  ["grid", "Icons", "grid"],
  ["list", "List", "list"],
  ["columns", "Columns", "columns"],
  ["gallery", "Gallery", "image"],
];
type Place = { view: string; path: Crumb[] };

const isTouch = () => typeof window.matchMedia === "function" && window.matchMedia("(pointer: coarse)").matches;
const saved = (key: string, ok: string[], fallback: string) => {
  try {
    const v = localStorage.getItem(key);
    return v && ok.includes(v) ? v : fallback;
  } catch {
    return fallback;
  }
};

export function Files() {
  const { user } = useAuth();
  const [trail, setTrail] = useState<{ all: Place[]; at: number }>(() => {
    const v = new URLSearchParams(window.location.hash.split("?")[1] || "").get("view");
    return { all: [{ view: (v && LEGACY_VIEW[v]) || v || "mine", path: [] }], at: 0 };
  });
  const { view, path } = trail.all[trail.at];
  const [order, setOrder] = useState<{ sort: Sort; reversed: boolean } | null>(null);
  const sort = order?.sort ?? (view === "trash" || (view === "recent" && !path.length) ? "updated" : "name");
  const reversed = order?.reversed ?? false;
  const ascending = (sort === "name" || sort === "kind") !== reversed;
  const [selecting, setSelecting] = useState(false);
  const [docLook, setDocLook] = useState<Entry | null>(null);
  const [group, setGroup] = useState<GroupBy>("none");
  const [q, setQ] = useState("");
  const [tag, setTag] = useState("");
  const [mode, setMode] = useState(
    () => saved("rap-files-view", ["grid", "list", "columns", "gallery"], "grid") as Mode,
  );
  const [picked, setPicked] = useState<string[]>([]);
  const [info, setInfo] = useState(false);
  const [side, setSide] = useState(false);
  const [msg, setMsg] = useState<{ text: string; undo?: () => void } | null>(null);
  const [busy, setBusy] = useState("");
  const [stamp, setStamp] = useState(0);
  const [menu, setMenu] = useState<{ x: number; y: number; items: Action[]; label: string } | null>(null);
  const [dialog, setDialog] = useState<{ kind: "folder" | "rename" | "move"; rows: Entry[] } | null>(null);
  const [look, setLook] = useState<Node | null>(null);
  const [share, setShare] = useState<Node | null>(null);
  const [tagging, setTagging] = useState<Node | null>(null);
  const [drag, setDrag] = useState<Entry[]>([]);
  const [over, setOver] = useState("");
  const [now] = useState(() => Date.now());
  const navigation = useRef<HTMLElement>(null);
  useDialogFocus(navigation, side, () => setSide(false));
  const picker = useRef<HTMLInputElement>(null);
  // "#files?file=<id>" (from a notification) opens the file's folder with the file chosen and its details shown.
  useEffect(() => {
    const id = new URLSearchParams(window.location.hash.split("?")[1] || "").get("file");
    if (!user || !id) return;
    let live = true;
    api
      .get<Node & { breadcrumb?: Crumb[] }>(`/files/${id}`)
      .then(({ data }) => {
        if (!live) return;
        const mine = data.role === "owner" || data.owner_id === user.id;
        setTrail({ all: [{ view: mine ? "mine" : "shared", path: mine ? (data.breadcrumb ?? []) : [] }], at: 0 });
        setPicked([data.id]);
        setInfo(true);
      })
      .catch(() => live && setMsg({ text: "That file is no longer available to you." }));
    return () => {
      live = false;
    };
  }, [user?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const current = path[path.length - 1] ?? null;
  const list = useEntries(user, { view, folder: current?.id ?? null, sort, tag, reversed });
  const tagNames = useApi<string[]>(user ? "/files/tags" : null);
  const tagColours = useApi<Record<string, string>>(user ? "/files/tags/colors" : null);
  const quota = useApi<{ used_bytes: number; limit_bytes: number; max_upload_bytes: number }>(
    user ? "/files/quota" : null,
  );
  const projects = useApi<{ id: string; title: string }[]>(user ? "/projects" : null);
  const orgs = useApi<{ status: string; organisation: { id: string; name: string } }[]>(
    user ? "/organisations/memberships/me" : null,
  );

  if (!user)
    return (
      <div className="v2-page">
        <Card c="text-center">Sign in to use Files.</Card>
      </div>
    );

  const visit = (place: Place) => {
    setTrail((t) => ({ all: [...t.all.slice(0, t.at + 1), place], at: t.at + 1 }));
    setPicked([]);
    setMsg(null);
    setSide(false);
  };
  const jump = (by: number) => {
    setTrail((t) => ({ ...t, at: Math.min(t.all.length - 1, Math.max(0, t.at + by)) }));
    setPicked([]);
  };
  const go = (v: string) => {
    setQ("");
    setTag("");
    visit({ view: v, path: [] });
  };
  const reload = () => {
    list.reload();
    quota.reload();
    tagNames.reload();
    tagColours.reload();
    setStamp((s) => s + 1);
  };
  const run = async (fn: () => Promise<unknown>, ok?: string, undo?: () => void, working = "Working…") => {
    setBusy(working);
    setMsg(null);
    try {
      await fn();
      if (ok) setMsg({ text: ok, undo });
    } catch (e) {
      setMsg({ text: extractErrorMessage(e, "That didn’t work. Please try again.") });
    } finally {
      setBusy("");
      reload();
    }
  };

  const match = (e: Entry) => !q.trim() || e.name.toLowerCase().includes(q.trim().toLowerCase());
  const rows = list.rows.filter(match);
  const displayed = mode === "list" || mode === "grid" ? groupEntries(rows, group, now).flatMap((g) => g.rows) : rows;
  const chosen = rows.filter((e) => picked.includes(e.id));
  const one = chosen.length === 1 ? chosen[0] : null;
  const trash = view === "trash";
  const space = view.startsWith("project:") || view.startsWith("organisation:");
  const canAdd = view === "mine" || space || !!current;
  const rootName =
    [...VIEWS, ...TYPE_VIEWS, { key: "mine", label: "My files" }, { key: "trash", label: "Trash" }].find(
      (v) => v.key === view,
    )?.label ??
    (view.startsWith("project:")
      ? projects.data?.find((p) => `project:${p.id}` === view)?.title || "Project files"
      : orgs.data?.find((o) => `organisation:${o.organisation.id}` === view)?.organisation.name ||
        "Organisation files");
  const title = current?.name ?? rootName;

  // New items go into the open folder, else into the project or organization being viewed.
  const destination = (): Record<string, string> =>
    current
      ? { parent_id: current.id }
      : view.startsWith("project:")
        ? { project_id: view.split(":")[1] }
        : view.startsWith("organisation:")
          ? { company_id: view.split(":")[1] }
          : {};
  const upload = (files: FileList | null) => {
    const all = Array.from(files ?? []);
    if (!all.length) return;
    void run(
      async () => {
        for (const [i, f] of all.entries()) {
          setBusy(all.length > 1 ? `Uploading ${i + 1} of ${all.length}…` : `Uploading ${f.name}…`);
          const form = new FormData();
          form.append("file", f);
          Object.entries(destination()).forEach(([k, v]) => form.append(k, v));
          await api.post("/files/upload", form, {
            headers: { "Content-Type": "multipart/form-data" },
            timeout: 120_000,
          });
        }
      },
      `${all.length} file${all.length === 1 ? "" : "s"} uploaded.`,
    );
    if (picker.current) picker.current.value = "";
  };
  const newDoc = (kind: DocKind) =>
    run(async () => {
      const r = await api.post<{ id: string }>("/documents", {
        kind,
        title: `Untitled ${DOC_NAME[kind].toLowerCase()}`,
        ...(view.startsWith("project:") ? { project_id: view.split(":")[1] } : {}),
      });
      goRoute(`${DOC_ROUTE[kind]}/${r.data.id}`);
    });
  const open = (e: Entry) => {
    if (trash) return;
    if (e.doc) goRoute(`${DOC_ROUTE[e.doc.kind]}/${e.id}`);
    else if (e.kind === "folder") visit({ view, path: [...path, { id: e.id, name: e.name }] });
    else setLook(e.node!);
  };
  const download = (e: Pick<Entry, "id">) =>
    run(async () => {
      const r = await api.get<{ url: string }>(`/files/${e.id}/download`);
      window.open(r.data.url, "_blank", "noopener,noreferrer");
    });
  const rename = (e: Entry, name: string) =>
    run(
      () =>
        e.doc
          ? api.put(`/documents/${e.id}`, { expected_version: e.doc.version, title: name })
          : api.patch(`/files/${e.id}`, { name }),
      "Renamed.",
    );
  const duplicate = (e: Entry) =>
    run(async () => {
      if (!e.doc) return api.post(`/files/${e.id}/copy`, e.node?.parent_id ? { parent_id: e.node.parent_id } : {});
      const full = await api.get<{ content: unknown }>(`/documents/${e.id}`);
      return api.post("/documents", { kind: e.doc.kind, title: `Copy of ${e.name}`, content: full.data.content });
    }, "Copy made.");
  const move = (items: Entry[], to: string | null, name: string) => {
    const back = items.map((e) => [e.id, e.node?.parent_id ?? null] as const);
    const put = (id: string, parent: string | null) =>
      api.patch(`/files/${id}`, parent ? { parent_id: parent } : { move_to_root: true });
    void run(
      () => Promise.all(items.map((e) => put(e.id, to))),
      `Moved to ${name}.`,
      // Project and organization roots have no folder to go back to.
      items.every((e) => e.node?.parent_id || (!e.node?.project_id && !e.node?.company_id))
        ? () => void run(() => Promise.all(back.map(([id, p]) => put(id, p))), "Move undone.")
        : undefined,
    );
    setPicked([]);
  };
  const restore = (items: Entry[]) =>
    run(() => Promise.all(items.map((e) => api.post(`/${e.doc ? "documents" : "files"}/${e.id}/restore`))), "Restored.");
  const toTrash = (items: Entry[]) => {
    void run(
      () => Promise.all(items.map((e) => api.delete(e.doc ? `/documents/${e.id}` : `/files/${e.id}`))),
      "Moved to Trash. Items stay there for 30 days.",
      () => void restore(items),
    );
    setPicked([]);
  };
  const star = (items: Entry[], on: boolean) =>
    run(() => Promise.all(items.map((e) => (on ? api.put(`/files/${e.id}/star`) : api.delete(`/files/${e.id}/star`)))));

  const movable = (e: Entry) => !e.doc && canEdit(e.role);
  const removable = (e: Entry) => (e.doc ? e.mine : canEdit(e.role));
  /** What can be done with these rows, in menu order. The menus and the info panel share it. */
  const actionsFor = (items: Entry[]): Action[] => {
    const e = items.length === 1 ? items[0] : null;
    if (trash)
      return [
        {
          label: "Restore",
          icon: "history",
          run: () => void restore(items),
        },
        ...items.some((item) => item.doc) ? [] : [{
          label: "Delete forever",
          icon: "trash",
          danger: true,
          run: async () => {
            if (
              await sure(
                `Delete ${e ? `“${e.name}”` : `${items.length} items`} for good?`,
                "Delete forever",
                "This cannot be undone.",
              )
            )
              void run(
                () => Promise.all(items.map((x) => api.delete(`/files/${x.id}/permanent`))),
                "Deleted permanently.",
              );
          },
        }],
      ];
    const stars = items.filter((x) => !x.doc);
    const out: (Action | false | null | undefined)[] = [
      e && { label: "Open", icon: "external", run: () => open(e), key: "Enter" },
      e &&
        e.kind !== "folder" && {
          label: "Quick Look",
          icon: "eye",
          run: () => (e.doc ? setDocLook(e) : setLook(e.node!)),
          key: "Space",
        },
      e && { label: "Get info", icon: "question", run: () => (setPicked([e.id]), setInfo(true)) },
      e && {
        label: "Share",
        icon: "share",
        line: true,
        off: !canEdit(e.role),
        run: () => (e.doc ? open(e) : setShare(e.node!)),
      },
      e?.kind === "file" && { label: "Download", icon: "download", run: () => void download(e) },
      e &&
        removable(e) && {
          label: "Rename",
          key: "F2",
          icon: "edit",
          run: () => setDialog({ kind: "rename", rows: [e] }),
        },
      e && e.kind !== "folder" && { label: "Duplicate", icon: "file", run: () => void duplicate(e) },
      items.every(movable) && {
        label: "Move to…",
        icon: "folder",
        run: () => setDialog({ kind: "move", rows: items }),
      },
      e?.node && e.mine && { label: "Tags…", icon: "tag", line: true, run: () => setTagging(e.node!) },
      stars.length > 0 && {
        label: stars.every((x) => x.starred) ? "Remove star" : "Add star",
        icon: "star",
        run: () => void star(stars, !stars.every((x) => x.starred)),
      },
      items.every(removable) && {
        label: "Move to Trash",
        icon: "trash",
        danger: true,
        line: true,
        run: () => toTrash(items),
      },
    ];
    return out.filter((a): a is Action => !!a);
  };
  const infoActions = (e: Entry) =>
    actionsFor([e])
      .filter((a) => a.label !== "Get info")
      .slice(0, 4);
  const addActions: Action[] = [
    ...(canAdd ? [{ label: "Folder", icon: "folder", run: () => setDialog({ kind: "folder", rows: [] }) }] : []),
    { label: "Document", icon: "file", line: canAdd, run: () => void newDoc("DOC") },
    { label: "Spreadsheet", icon: "grid", run: () => void newDoc("SHEET") },
    { label: "Presentation", icon: "play", run: () => void newDoc("SLIDES") },
  ];
  const popAt = (ev: React.MouseEvent, items: Action[], label: string) => {
    ev.preventDefault();
    ev.stopPropagation();
    const r = ev.currentTarget.getBoundingClientRect();
    const point = ev.type === "contextmenu" ? { x: ev.clientX, y: ev.clientY } : { x: r.left, y: r.bottom + 4 };
    setMenu({ ...point, items, label });
  };
  const rowMenu = (ev: React.MouseEvent, e: Entry) => {
    const items = picked.includes(e.id) ? chosen : [e];
    if (!picked.includes(e.id)) setPicked([e.id]);
    popAt(ev, actionsFor(items), items.length > 1 ? `${items.length} items` : e.name);
  };
  const pick = (ev: React.MouseEvent, e: Entry) => {
    // The keyboard (detail 0) and a finger open straight away; a mouse selects first.
    if (!selecting && !ev.metaKey && !ev.ctrlKey && !ev.shiftKey && (ev.detail === 0 || isTouch()) && !trash)
      return open(e);
    if (ev.shiftKey && picked.length) {
      const a = displayed.findIndex((r) => r.id === picked[0]);
      const b = displayed.findIndex((r) => r.id === e.id);
      setPicked([
        picked[0],
        ...displayed
          .slice(Math.min(a, b), Math.max(a, b) + 1)
          .map((r) => r.id)
          .filter((i) => i !== picked[0]),
      ]);
    } else if (selecting || ev.metaKey || ev.ctrlKey)
      setPicked(picked.includes(e.id) ? picked.filter((i) => i !== e.id) : [...picked, e.id]);
    else setPicked([e.id]);
  };
  const keys = (ev: React.KeyboardEvent) => {
    if ((ev.target as HTMLElement).closest("input, select, textarea")) return;
    const focusIn = (ev.target as HTMLElement).closest<HTMLElement>("[data-entry]")?.dataset.entry;
    const e = rows.find((r) => r.id === focusIn) ?? one;
    if ((ev.metaKey || ev.ctrlKey) && ev.key.toLowerCase() === "a") setPicked(rows.map((r) => r.id));
    else if (ev.key === "F2" && e && !trash && removable(e)) setDialog({ kind: "rename", rows: [e] });
    else if (ev.key === " " && e?.doc && !trash) setDocLook(e);
    else if (ev.key === " " && e?.kind === "file" && !trash) setLook(e.node!);
    else if (ev.key === " " && e) setPicked([e.id]);
    else if ((ev.key === "Delete" || (ev.key === "Backspace" && ev.metaKey)) && chosen.length && !trash) {
      if (chosen.every(removable)) toTrash(chosen);
    } else if (ev.key === "Escape") setPicked([]);
    else if (ev.key.startsWith("Arrow")) {
      const all = [...ev.currentTarget.querySelectorAll<HTMLElement>("[data-entry]")];
      const i = all.findIndex((x) => x.dataset.entry === focusIn);
      const top = all[i]?.offsetTop;
      const across = mode === "grid" ? Math.max(1, all.filter((x) => x.offsetTop === top).length) : 1;
      const by = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: across, ArrowUp: -across }[ev.key] ?? 0;
      const next = all[Math.min(all.length - 1, Math.max(0, i + by))];
      next?.focus();
      if (next?.dataset.entry) setPicked([next.dataset.entry]);
    } else return;
    ev.preventDefault();
  };

  const dropOn = (key: string, fn: (items: Entry[]) => void) => ({
    onDragOver: (ev: React.DragEvent) => {
      if (!drag.length) return;
      ev.preventDefault();
      ev.stopPropagation();
      setOver(key);
    },
    onDragLeave: () => setOver(""),
    onDrop: (ev: React.DragEvent) => {
      if (!drag.length) return;
      ev.preventDefault();
      ev.stopPropagation();
      setOver("");
      setDrag([]);
      fn(drag);
    },
  });
  const rowProps = (e: Entry) => ({
    "data-entry": e.id,
    "aria-label": e.name,
    title: e.name,
    draggable: !trash && movable(e),
    onClick: (ev: React.MouseEvent) => pick(ev, e),
    onDoubleClick: () => open(e),
    onContextMenu: (ev: React.MouseEvent) => rowMenu(ev, e),
    onDragStart: (ev: React.DragEvent) => {
      ev.dataTransfer.effectAllowed = "move";
      setDrag(picked.includes(e.id) ? chosen.filter(movable) : [e]);
    },
    onDragEnd: () => setDrag([]),
    ...(e.kind === "folder" && !drag.some((d) => d.id === e.id)
      ? dropOn(e.id, (items) => move(items, e.id, e.name))
      : {}),
  });
  const more = (e: Entry) => (
    <button type="button" className="rap-fl-more" aria-label={`Actions for ${e.name}`} onClick={(ev) => rowMenu(ev, e)}>
      <Ic n="more" s={18} />
    </button>
  );

  const navButton = (key: string, label: string, icon: string, drop?: (items: Entry[]) => void) => (
    <button
      key={key}
      type="button"
      className={cx(over === key && "is-over")}
      aria-current={view === key ? "page" : undefined}
      onClick={() => go(key)}
      {...(drop ? dropOn(key, drop) : {})}
    >
      <Ic n={icon} s={18} />
      <span className="truncate">{label}</span>
    </button>
  );
  const sorter = (k: Sort, label: string) => (
    <th scope="col" aria-sort={sort === k ? (ascending ? "ascending" : "descending") : "none"}>
      <button type="button" onClick={() => setOrder({ sort: k, reversed: sort === k && !reversed })}>
        {label}
        {sort === k && <Ic n="down" s={12} />}
      </button>
    </th>
  );
  const activeOrgs = (orgs.data ?? []).filter((o) => o.status === "active");
  const shown = one ?? rows[0] ?? null;
  const docKind = ({ "type:documents": "DOC", "type:spreadsheets": "SHEET", "type:presentations": "SLIDES" } as const)[
    view as "type:documents"
  ];

  const empty = (
    <div className="rap-fl-empty">
      <span className="rap-fl-ghost" aria-hidden>
        <Ic n={trash ? "trash" : docKind ? { DOC: "file", SHEET: "grid", SLIDES: "play" }[docKind] : "folder"} s={44} />
      </span>
      <h3>{q || tag ? "No matching files" : trash ? "Trash is empty" : "No files yet"}</h3>
      <p>
        {trash
          ? "Deleted items stay here for 30 days."
          : q || tag
            ? "Nothing here matches what you typed or the tag you chose."
            : canAdd
              ? "Drop files here, or start something new."
              : view === "shared"
                ? "Files other people share with you appear here."
                : view === "starred"
                  ? "Star a file to keep it within reach."
                  : "Nothing here yet."}
      </p>
      <div>
        {q || tag ? (
          <Btn
            onClick={() => {
              setQ("");
              setTag("");
            }}
          >
            Clear filters
          </Btn>
        ) : docKind ? (
          <Btn onClick={() => void newDoc(docKind)}>New {DOC_NAME[docKind].toLowerCase()}</Btn>
        ) : canAdd && !trash ? (
          <>
            <Btn icon="upload" disabled={!!busy} onClick={() => picker.current?.click()}>
              Upload files
            </Btn>
            <Btn v="gray" onClick={() => setDialog({ kind: "folder", rows: [] })}>
              Create a folder
            </Btn>
          </>
        ) : (
          <Btn onClick={() => go("mine")}>Go to My files</Btn>
        )}
      </div>
    </div>
  );

  const inline = (e: Entry) =>
    dialog?.kind === "rename" && dialog.rows[0].id === e.id ? (
      <RenameInput
        key={e.id}
        entry={e}
        finish={(name) => {
          setDialog(null);
          if (name && name !== e.name) void rename(e, name);
        }}
      />
    ) : null;
  const tile = (e: Entry) => (
    <li key={e.id} className={cx(picked.includes(e.id) && "is-on", over === e.id && "is-over")}>
      {inline(e) ? (
        <>
          <Art e={e} />
          {inline(e)}
        </>
      ) : (
        <button
          type="button"
          {...rowProps(e)}
          // Named by its visible name (the picture and the size are hidden), so what is seen is what is said.
          aria-label={undefined}
          aria-description={[
            e.size !== null ? fmtSize(e.size) : timeAgo(e.updated),
            e.tags.length ? `Tags: ${e.tags.map((t) => t.name).join(", ")}` : "",
          ]
            .filter(Boolean)
            .join(". ")}
        >
          <Art e={e} />
          <span className="rap-fl-name">
            <span aria-hidden>
              <TagDots tags={e.tags} />
            </span>
            {e.name}
            {e.starred && <Ic n="star" s={13} c="rap-fl-star" />}
          </span>
          {/* The size is also in Info; the tile's name stays the file name. */}
          <small className="rap-fl-meta" data-t={e.size !== null ? fmtSize(e.size) : timeAgo(e.updated)} />
        </button>
      )}
      {more(e)}
    </li>
  );

  return (
    <>
    <div className={cx("rap-fl", side && "is-browsing")}>
      <h1 className="sr-only">Files</h1>
      {side && <div className="rap-fl-scrim" onClick={() => setSide(false)} />}
      <nav ref={navigation} aria-label="Files navigation" className="rap-fl-side">
        <p>Locations</p>
        {VIEWS.filter((v) => v.key !== "starred").map((v) => navButton(v.key, v.label, v.icon))}
        {navButton("mine", "My files", "folder", (items) => move(items, null, "My files"))}
        {(projects.data ?? []).slice(0, 12).map((p) => navButton(`project:${p.id}`, p.title, "columns"))}
        {activeOrgs.map((o) => navButton(`organisation:${o.organisation.id}`, o.organisation.name, "building"))}
        {navButton("trash", "Trash", "trash", (items) => toTrash(items))}
        {(projects.loading || orgs.loading) && <p role="status">Loading locations…</p>}
        {(!!projects.error || !!orgs.error) && (
          <p role="alert">
            Some locations couldn’t load.{" "}
            <button
              onClick={() => {
                projects.reload();
                orgs.reload();
              }}
            >
              Try again
            </button>
          </p>
        )}
        <p>Favourites</p>
        {VIEWS.filter((v) => v.key === "starred").map((v) => navButton(v.key, v.label, v.icon))}
        <p>Kind</p>
        {TYPE_VIEWS.map((v) => navButton(v.key, v.label, v.icon))}
        <p>Tags</p>
        {tagNames.loading ? (
          <p role="status">Loading tags…</p>
        ) : (
          !tagNames.error && !tagNames.data?.length && <p>No tags yet</p>
        )}
        {(tagNames.data ?? []).map((t) => (
          <button
            key={`tag-${t}`}
            type="button"
            aria-pressed={tag === t}
            aria-label={`Tag ${t}`}
            onClick={() => {
              setSide(false);
              setTag(tag === t ? "" : t);
              setPicked([]);
            }}
          >
            <i className="rap-fl-tagdot" data-tag={tagColours.data?.[t] ?? "neutral"} />
            <span className="truncate">{t}</span>
          </button>
        ))}
        {!!tagNames.error && <p role="alert">Couldn’t load tags.</p>}
        {quota.data && (
          <div className="rap-fl-quota">
            <span>
              <i style={{ width: `${Math.min(100, (quota.data.used_bytes / quota.data.limit_bytes) * 100)}%` }} />
            </span>
            {fmtSize(quota.data.used_bytes)} of {fmtSize(quota.data.limit_bytes)} used
          </div>
        )}
      </nav>

      <section
        aria-label={title}
        className={cx("rap-fl-main", over === "drop" && "is-over")}
        onDragOver={(ev) => {
          if (!canAdd || trash || !ev.dataTransfer.types.includes("Files")) return;
          ev.preventDefault();
          setOver("drop");
        }}
        onDragLeave={(ev) => {
          if (!ev.currentTarget.contains(ev.relatedTarget as globalThis.Node | null)) setOver("");
        }}
        onDrop={(ev) => {
          if (!ev.dataTransfer.files.length || !canAdd || trash) return;
          ev.preventDefault();
          setOver("");
          upload(ev.dataTransfer.files);
        }}
      >
        <header className="rap-fl-bar">
          <button type="button" className="rap-fl-browse" aria-label="Browse locations" onClick={() => setSide(true)}>
            <Ic n="menu" s={20} />
          </button>
          <span className="rap-fl-steps">
            <button type="button" aria-label="Back" disabled={!trail.at} onClick={() => jump(-1)}>
              <Ic n="right" s={18} c="rotate-180" />
            </button>
            <button
              type="button"
              aria-label="Forward"
              disabled={trail.at === trail.all.length - 1}
              onClick={() => jump(1)}
            >
              <Ic n="right" s={18} />
            </button>
          </span>
          <h2>{title}</h2>
          <div className="rap-fl-options">
            <div role="radiogroup" aria-label="View" className="rap-fl-modes">
              {MODES.map(([k, label, icon]) => (
                <button
                  key={k}
                  type="button"
                  role="radio"
                  aria-checked={mode === k}
                  aria-label={label}
                  title={label}
                  onClick={() => {
                    setMode(k);
                    try {
                      localStorage.setItem("rap-files-view", k);
                    } catch {}
                  }}
                >
                  <Ic n={icon} s={18} />
                </button>
              ))}
            </div>
            <select
              aria-label="Sort by"
              value={sort}
              onChange={(e) => setOrder({ sort: e.target.value as Sort, reversed: false })}
            >
              <option value="name">Sort: Name</option>
              <option value="updated">Sort: Date modified</option>
              <option value="kind">Sort: Kind</option>
              <option value="size">Sort: Size</option>
            </select>
            <select aria-label="Group by" value={group} onChange={(e) => setGroup(e.target.value as GroupBy)}>
              <option value="none">No groups</option>
              <option value="kind">Group: Kind</option>
              <option value="date">Group: Date</option>
            </select>
            <span className="rap-fl-tools">
              <button
                type="button"
                aria-pressed={selecting}
                title="Select multiple items"
                aria-label="Select multiple items"
                onClick={() => {
                  setSelecting(!selecting);
                  if (selecting) setPicked([]);
                }}
              >
                <Ic n="check" s={18} />
              </button>
              <button
                type="button"
                aria-label="Share"
                title="Share"
                disabled={!one || trash || !canEdit(one.role)}
                onClick={() => one && (one.doc ? open(one) : setShare(one.node!))}
              >
                <Ic n="share" s={18} />
              </button>
              <button
                type="button"
                aria-label="Edit tags"
                title="Tags"
                disabled={!one?.node || !one.mine || trash}
                onClick={() => setTagging(one!.node!)}
              >
                <Ic n="tag" s={18} />
              </button>
              <button
                type="button"
                aria-label="Actions"
                title="Actions"
                disabled={!chosen.length}
                onClick={(ev) => popAt(ev, actionsFor(chosen), "Actions")}
              >
                <Ic n="more" s={18} />
              </button>
              <button type="button" aria-label="Info" title="Info" aria-pressed={info} onClick={() => setInfo(!info)}>
                <Ic n="question" s={18} />
              </button>
            </span>
          </div>
          <label className="rap-fl-search">
            <Ic n="search" s={16} />
            <input
              aria-label="Search this folder"
              placeholder="Search"
              value={q}
              onChange={(e) => {
                setPicked([]);
                setQ(e.target.value);
              }}
            />
          </label>
          {!trash && (
            <span className="rap-fl-add">
              <button
                type="button"
                className="rap-fl-new"
                disabled={!!busy}
                onClick={(ev) => popAt(ev, addActions, "New")}
              >
                <Ic n="plus" s={18} />
                New
              </button>
              {canAdd && (
                <Btn icon="upload" disabled={!!busy} onClick={() => picker.current?.click()}>
                  Upload
                </Btn>
              )}
            </span>
          )}
          <input
            ref={picker}
            type="file"
            multiple
            className="hidden"
            aria-label="Upload files"
            onChange={(e) => upload(e.target.files)}
          />
        </header>

        <div className="rap-fl-body">
          <div
            className="rap-fl-view"
            data-mode={mode}
            onKeyDown={keys}
            onClick={(e) => {
              if (e.target === e.currentTarget) setPicked([]);
            }}
            onContextMenu={(ev) => !trash && ev.target === ev.currentTarget && popAt(ev, addActions, "New")}
          >
            {list.error ? (
              <p role="alert" className="rap-fl-quiet">
                Couldn’t load these files.{" "}
                <button type="button" className="text-link" onClick={list.reload}>
                  Try again
                </button>
              </p>
            ) : list.loading ? (
              <p role="status" className="rap-fl-quiet">
                Loading…
              </p>
            ) : (
              <>
                {list.docsError && (
                  <p role="alert" className="rap-fl-quiet">
                    Couldn’t load your Docs, Sheets and Slides.{" "}
                    <button type="button" className="text-link" onClick={list.reload}>
                      Try again
                    </button>
                  </p>
                )}
                {mode === "columns" && !trash && (path.length || rows.length) ? (
                  <div className="rap-fl-columns">
                    {[null, ...path].map((c, i) => (
                      <Column
                        key={`${c?.id ?? view}-${stamp}`}
                        user={user}
                        view={view}
                        folder={c?.id ?? null}
                        name={c?.name ?? rootName}
                        sort={sort}
                        reversed={reversed}
                        inline={inline}
                        tag={tag}
                        active={[path[i]?.id ?? "", ...(i === path.length ? picked : [])]}
                        match={match}
                        onOpen={open}
                        onMenu={rowMenu}
                        onPick={(e) => {
                          if (selecting && i === path.length)
                            setPicked(picked.includes(e.id) ? picked.filter((id) => id !== e.id) : [...picked, e.id]);
                          else if (e.kind === "folder")
                            visit({ view, path: [...path.slice(0, i), { id: e.id, name: e.name }] });
                          else {
                            if (i < path.length) visit({ view, path: path.slice(0, i) });
                            setPicked([e.id]);
                          }
                        }}
                      />
                    ))}
                    <Info e={one} where={title} count={rows.length} actions={one ? infoActions(one) : []} />
                  </div>
                ) : !rows.length ? (
                  empty
                ) : mode === "gallery" && shown ? (
                  <div className="rap-fl-gallery">
                    <button
                      type="button"
                      className="rap-fl-stage"
                      aria-label={`Open ${shown.name}`}
                      onClick={() => open(shown)}
                    >
                      <Art e={shown} big />
                    </button>
                    <p>
                      {inline(shown) ?? <b>{shown.name}</b>}
                      {shown.type}
                      {shown.size !== null && ` · ${fmtSize(shown.size)}`} · {timeAgo(shown.updated)}
                    </p>
                    <ul aria-label={title} className="rap-fl-film">
                      {rows.map((e) => (
                        <li key={e.id} className={cx(shown.id === e.id && "is-on")}>
                          <button
                            type="button"
                            {...rowProps(e)}
                            onClick={(ev) =>
                              selecting || ev.ctrlKey || ev.metaKey || ev.shiftKey ? pick(ev, e) : setPicked([e.id])
                            }
                          >
                            <Art e={e} />
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : mode === "list" || mode === "columns" ? (
                  <table className="rap-fl-table">
                    <thead>
                      <tr>
                        {sorter("name", "Name")}
                        {sorter("updated", trash ? "Deleted" : "Date modified")}
                        {sorter("size", "Size")}
                        {sorter("kind", "Kind")}
                        <th scope="col">
                          <span className="sr-only">Actions</span>
                        </th>
                      </tr>
                    </thead>
                    {groupEntries(rows, group, now).map((g) => (
                      <tbody key={g.name}>
                        {g.name && (
                          <tr className="rap-fl-group">
                            <th scope="rowgroup" colSpan={5}>
                              {g.name}
                            </th>
                          </tr>
                        )}
                        {g.rows.map((e) => (
                          <tr key={e.id} className={cx(picked.includes(e.id) && "is-on", over === e.id && "is-over")}>
                            <td>
                              {inline(e) ?? (
                                <button type="button" {...rowProps(e)}>
                                  <Glyph e={e} />
                                  <span className="truncate">{e.name}</span>
                                  <TagDots tags={e.tags} />
                                  {e.starred && <Ic n="star" s={13} c="rap-fl-star" />}
                                </button>
                              )}
                            </td>
                            <td>{timeAgo(e.node?.trashed_at ?? e.updated)}</td>
                            <td>{e.size !== null ? fmtSize(e.size) : "—"}</td>
                            <td>{e.type}</td>
                            <td>{more(e)}</td>
                          </tr>
                        ))}
                      </tbody>
                    ))}
                  </table>
                ) : (
                  groupEntries(rows, group, now).map((g) => (
                    <section key={g.name}>
                      {g.name && <h3 className="rap-fl-grouphead">{g.name}</h3>}
                      <ul aria-label={g.name || title} className="rap-fl-grid">
                        {g.rows.map(tile)}
                      </ul>
                    </section>
                  ))
                )}
              </>
            )}
          </div>
          {info && (mode !== "columns" || trash) && (
            <Info e={one} where={title} count={rows.length} actions={one ? infoActions(one) : []} />
          )}
        </div>

        <footer className="rap-fl-path">
          <nav aria-label="Folder path" className="rap-fl-crumbs">
            <button type="button" onClick={() => path.length && visit({ view, path: [] })}>
              {rootName}
            </button>
            {path.map((c, i) => (
              <span key={c.id}>
                <Ic n="right" s={12} />
                <button
                  type="button"
                  onClick={() => i < path.length - 1 && visit({ view, path: path.slice(0, i + 1) })}
                >
                  {c.name}
                </button>
              </span>
            ))}
          </nav>
          <span role="status">
            {busy ||
              (msg ? (
                <>
                  {msg.text}{" "}
                  {msg.undo && (
                    <button type="button" className="text-link" onClick={msg.undo}>
                      Undo
                    </button>
                  )}
                </>
              ) : (
                <>
                  {chosen.length ? `${chosen.length} of ${rows.length} selected` : `${rows.length} item${rows.length === 1 ? "" : "s"}`}
                  {quota.data &&
                    ` · ${fmtSize(Math.max(0, quota.data.limit_bytes - quota.data.used_bytes))} free · up to ${fmtSize(quota.data.max_upload_bytes)} a file`}
                </>
              ))}
          </span>
        </footer>
      </section>

      {menu && (
        <Menu
          key={`${menu.x}-${menu.y}`}
          at={menu}
          items={menu.items}
          label={menu.label}
          onClose={() => setMenu(null)}
        />
      )}
      {dialog?.kind === "folder" && (
        <NameDialog
          title="New folder"
          label="Folder name"
          value=""
          action="Create"
          onClose={() => setDialog(null)}
          onSave={(name) => void run(() => api.post("/files/folders", { name, ...destination() }), "Folder created.")}
        />
      )}
      {docLook && (
        <Modal open title={docLook.name} onClose={() => setDocLook(null)}>
          <div className="rap-fl-look">
            {docLook.doc?.preview ? (
              <span className="rap-fl-art">
                <DocArt kind={docLook.doc.kind} preview={docLook.doc.preview} name={docLook.name} readable />
              </span>
            ) : (
              <p>No preview available.</p>
            )}
            <Btn onClick={() => open(docLook)}>Open {docLook.type.toLowerCase()}</Btn>
          </div>
        </Modal>
      )}
      {dialog?.kind === "move" && (
        <MoveDialog
          user={user}
          moving={dialog.rows}
          onClose={() => setDialog(null)}
          onMove={(to, name) => {
            setDialog(null);
            move(dialog.rows, to, name);
          }}
        />
      )}
      {look && <Preview node={look} onClose={() => setLook(null)} onDownload={() => void download(look)} />}
      {tagging && (
        <FileTagsEditor key={tagging.id} node={tagging} onClose={() => setTagging(null)} onChanged={reload} />
      )}
      {share && <Details node={share} onClose={() => setShare(null)} onChanged={reload} />}
    </div>
    </>
  );
}
