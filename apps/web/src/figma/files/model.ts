import { useApi } from "../live";

export type FileTag = { name: string; color: "neutral" | "blue" | "green" | "amber" | "red" };
export const TAG_COLORS = {
  neutral: "bg-surface-2 text-muted",
  blue: "bg-brand-soft text-link",
  green: "bg-success-soft text-success",
  amber: "bg-warning-soft text-amber-700",
  red: "bg-danger-soft text-danger",
};
export type Node = {
  id: string;
  parent_id: string | null;
  owner_id: string;
  project_id: string | null;
  company_id: string | null;
  kind: "folder" | "file";
  name: string;
  mime: string | null;
  size: number;
  current_version: number;
  trashed_at: string | null;
  created_at?: string;
  updated_at: string;
  tags?: FileTag[];
  starred: boolean;
  role: string | null;
};
export type DocKind = "DOC" | "SHEET" | "SLIDES";
export type DocPreview = {
  lines?: { text: string; heading: boolean }[];
  rows?: string[][];
  title?: string;
  body?: string;
  body2?: string;
  layout?: string;
  theme?: string;
  bg?: string | null;
  count?: number;
};
export type DocSummary = {
  id: string;
  kind: DocKind;
  title: string;
  owner_id: string;
  updated_at: string;
  version: number;
  my_role: "OWNER" | "EDIT" | "COMMENT" | "VIEW";
  preview?: DocPreview | null;
};
/** One row in Files: an uploaded file or folder, or a Docs, Sheets or Slides file. */
export type Entry = {
  id: string;
  kind: "folder" | "file" | "doc";
  name: string;
  type: string;
  size: number | null;
  updated: string;
  role: string | null;
  mine: boolean;
  starred: boolean;
  tags: FileTag[];
  node?: Node;
  doc?: DocSummary;
};
export type Crumb = { id: string; name: string };
export type Sort = "name" | "updated" | "size" | "kind";

export const DOC_ROUTE: Record<DocKind, string> = { DOC: "docs", SHEET: "sheets", SLIDES: "slides" };
export const DOC_NAME: Record<DocKind, string> = { DOC: "Document", SHEET: "Spreadsheet", SLIDES: "Presentation" };
const DOC_OF_VIEW: Record<string, DocKind> = {
  "type:documents": "DOC",
  "type:spreadsheets": "SHEET",
  "type:presentations": "SLIDES",
};

export const VIEWS: { key: string; label: string; icon: string }[] = [
  { key: "recent", label: "Recents", icon: "clock" },
  { key: "shared", label: "Shared", icon: "users" },
  { key: "starred", label: "Starred", icon: "star" },
];
export const TYPE_VIEWS: { key: string; label: string; icon: string }[] = [
  { key: "type:documents", label: "Documents", icon: "file" },
  { key: "type:spreadsheets", label: "Spreadsheets", icon: "grid" },
  { key: "type:presentations", label: "Presentations", icon: "play" },
  { key: "type:images", label: "Images", icon: "image" },
  { key: "type:videos", label: "Videos", icon: "video" },
];
// Old ?view=office:DOC links open the merged type view.
export const LEGACY_VIEW: Record<string, string> = {
  "office:DOC": "type:documents",
  "office:SHEET": "type:spreadsheets",
  "office:SLIDES": "type:presentations",
};

export const fmtSize = (n: number) =>
  n < 1024
    ? `${n} B`
    : n < 1024 ** 2
      ? `${(n / 1024).toFixed(1)} KB`
      : n < 1024 ** 3
        ? `${(n / 1024 ** 2).toFixed(1)} MB`
        : `${(n / 1024 ** 3).toFixed(1)} GB`;
export const canEdit = (role: string | null) => role === "owner" || role === "editor";

function typeName(n: Node) {
  if (n.kind === "folder") return "Folder";
  const m = n.mime ?? "";
  if (m.startsWith("image/")) return "Image";
  if (m.startsWith("video/")) return "Video";
  if (m.startsWith("audio/")) return "Audio";
  if (m === "application/pdf") return "PDF";
  if (m.includes("sheet") || m === "text/csv") return "Spreadsheet";
  if (m.includes("presentation")) return "Presentation";
  if (m.includes("word")) return "Document";
  if (m.includes("zip")) return "Archive";
  return m.startsWith("text/") ? "Text" : "File";
}

export const fromNode = (n: Node, me: string): Entry => ({
  id: n.id,
  kind: n.kind,
  name: n.name,
  type: typeName(n),
  size: n.kind === "file" ? n.size : null,
  updated: n.updated_at,
  role: n.role ?? (n.owner_id === me ? "owner" : null),
  mine: n.owner_id === me,
  starred: n.starred,
  tags: n.tags ?? [],
  node: n,
});
const fromDoc = (d: DocSummary): Entry => ({
  id: d.id,
  kind: "doc",
  name: d.title,
  type: DOC_NAME[d.kind],
  size: null,
  updated: d.updated_at,
  role: d.my_role === "OWNER" ? "owner" : d.my_role === "EDIT" ? "editor" : "viewer",
  mine: d.my_role === "OWNER",
  starred: false,
  tags: [],
  doc: d,
});

export function sortEntries(rows: Entry[], sort: Sort, reversed = false) {
  const folderFirst = (a: Entry, b: Entry) => Number(b.kind === "folder") - Number(a.kind === "folder");
  const direction = reversed ? -1 : 1;
  return [...rows].sort(
    (a, b) =>
      direction *
      (sort === "updated"
        ? Date.parse(b.node?.trashed_at ?? b.updated) - Date.parse(a.node?.trashed_at ?? a.updated)
        : sort === "size"
          ? (b.size ?? -1) - (a.size ?? -1)
          : (sort === "kind" ? a.type.localeCompare(b.type) : direction * folderFirst(a, b)) ||
            a.name.localeCompare(b.name, undefined, { numeric: true })),
  );
}

export type GroupBy = "none" | "kind" | "date";
export function groupEntries(rows: Entry[], by: GroupBy, now: number): { name: string; rows: Entry[] }[] {
  if (by === "none") return [{ name: "", rows }];
  const day = 86_400_000;
  const name = (e: Entry) => {
    if (by === "kind") return e.type;
    const age = now - Date.parse(e.updated);
    return age < day ? "Today" : age < 7 * day ? "Last 7 days" : age < 30 * day ? "Last 30 days" : "Earlier";
  };
  const order = ["Today", "Last 7 days", "Last 30 days", "Earlier"];
  return [...new Set(rows.map(name))]
    .sort((a, b) => order.indexOf(a) - order.indexOf(b) || a.localeCompare(b))
    .map((n) => ({ name: n, rows: rows.filter((e) => name(e) === n) }));
}

/** The contents of a view or an open folder, uploads and native documents together. */
export function useEntries(
  user: { id: string } | null,
  {
    view,
    folder,
    sort,
    tag,
    reversed,
  }: { reversed?: boolean; view: string; folder: string | null; sort: Sort; tag: string },
) {
  const apiSort = sort === "kind" ? "name" : sort;
  const files = useApi<Node[]>(
    user ? "/files" : null,
    folder
      ? { parent_id: folder, sort: apiSort, ...(tag ? { tag } : {}) }
      : { view, sort: apiSort, ...(tag ? { tag } : {}) },
  );
  const kind = DOC_OF_VIEW[view];
  const withDocs = !!user && !folder && !tag && (!!kind || ["mine", "recent", "shared", "trash"].includes(view));
  const docs = useApi<DocSummary[]>(withDocs ? "/documents" : null, { ...(view === "trash" ? { trash: true } : { preview: true }), ...(kind ? { kind } : {}) });
  const mine = (docs.data ?? []).filter((d) =>
    view === "mine" ? d.my_role === "OWNER" : view === "shared" ? d.my_role !== "OWNER" : true,
  );
  const rows = [...(files.data ?? []).map((n) => fromNode(n, user?.id ?? "")), ...mine.map(fromDoc)];

  return {
    rows: sortEntries(rows, sort, reversed),
    loading: (files.loading && !files.data) || (withDocs && docs.loading && !docs.data),
    error: !!files.error && !files.data,
    docsError: withDocs && !!docs.error && !docs.data,
    reload: () => {
      files.reload();
      if (withDocs) docs.reload();
    },
  };
}
