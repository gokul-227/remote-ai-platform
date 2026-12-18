import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ErrorState, LoadingState } from "./rap_workkit";
import { EditorContent, useEditor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { Av, Btn, Card, Field, Ic, Notice, Tag, cx, inputCls, useDialogFocus } from "./rap_kit";
import api, { extractErrorMessage } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { timeAgo, useApi, displayName, rememberReturnTo, goRoute } from "./live";
import { colName, colIndex, parseRef, quoteSheet, type Cells } from "./sheet_formula";
import { useDocumentDraft } from "./useDocumentDraft";
import { TEMPLATES } from "./workspace_templates";
import { readRange, sourceHeaders, type ChartSpec, type PivotSpec } from "./sheet_objects";
import {
  addSheet,
  bookValues,
  deleteSheet,
  moveSheet,
  nextSheetName,
  readBook,
  refreshPivots,
  renameSheet,
  resolveRange,
  writeBook,
  type Book,
  type SheetRule,
  type SheetTab,
} from "./sheet_book";
import { exportWorkbook, importWorkbook } from "./sheet_xlsx";
import { ChartForm, PivotForm, SheetChart } from "./sheet_objects_view";
import {
  CollabContext,
  RemoteCursors,
  collabColor,
  cursorsKey,
  installLinkHeader,
  linkFromHash,
  rememberDocLink,
  rememberPendingDocLink,
  takePendingDocLink,
  shareUrl,
  useCollab,
  useCollabPresence,
} from "./office_collab";

installLinkHeader();

/* Built-in Docs, Sheets and Slides. Content is saved to the API with the
   version it was edited from (a 409 means someone else saved first), every
   save is a restorable version, and files import/export as .docx/.xlsx/.pptx
   in the browser — nothing is converted on a server. */

type Kind = "DOC" | "SHEET" | "SLIDES";
interface DocSummary {
  id: string;
  kind: Kind;
  title: string;
  owner_id: string;
  version: number;
  updated_at: string;
  my_role: "OWNER" | "EDIT" | "COMMENT" | "VIEW";
}
interface DocFull extends DocSummary {
  content: any;
}

const KIND_LABEL: Record<Kind, string> = { DOC: "Document", SHEET: "Spreadsheet", SLIDES: "Presentation" };
const KIND_ICON: Record<Kind, string> = { DOC: "file", SHEET: "grid", SLIDES: "layers" };
const KIND_TONE: Record<Kind, string> = { DOC: "blue", SHEET: "green", SLIDES: "amber" };

function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/* ---------------- Library ---------------- */

export function Office({ initial }: { initial?: Kind }) {
  const { user } = useAuth();
  const [tab, setTab] = useState<Kind | "ALL">(initial ?? "ALL");
  const [q, setQ] = useState("");
  const list = useApi<DocSummary[]>(user ? "/documents" : null, {
    ...(tab !== "ALL" ? { kind: tab } : {}),
    ...(q ? { q } : {}),
  });
  const [open, setOpen] = useState<string | null>(() => {
    const resource = window.location.hash.split("?")[0].split("/")[1];
    if (resource && /^[A-Za-z0-9_-]{1,128}$/.test(resource)) return resource;
    if (initial) return null;
    try {
      return sessionStorage.getItem("rap-doc-id");
    } catch {
      return null;
    }
  });
  const [msg, setMsg] = useState("");
  const openDoc = (id: string | null, kind: Kind = initial ?? "DOC") => {
    setOpen(id);
    const route = kind === "SHEET" ? "sheets" : kind === "SLIDES" ? "slides" : "docs";
    goRoute(id ? `${route}/${encodeURIComponent(id)}` : route);
  };
  // "#docs?link=TOKEN": resolve the share link, remember it for this document, open it.
  useEffect(() => {
    const hashToken = linkFromHash(window.location.hash);
    if (!user) {
      if (hashToken && rememberPendingDocLink(hashToken)) rememberReturnTo("docs");
      return;
    }
    const pendingToken = takePendingDocLink();
    const token = hashToken || pendingToken;
    if (!token) return;
    window.history.replaceState(null, "", `${window.location.pathname}${window.location.search}#docs`);
    api
      .post<{ document_id: string; kind: Kind }>("/documents/links/resolve", { token })
      .then((r) => {
        rememberDocLink(r.data.document_id, token);
        openDoc(r.data.document_id, r.data.kind);
      })
      .catch((e) => setMsg(extractErrorMessage(e, "This link isn’t valid or has expired.")));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user]);
  const create = async (kind: Kind, title?: string, content?: Record<string, unknown>) => {
    try {
      const r = await api.post<DocFull>("/documents", {
        kind,
        title: title ?? `Untitled ${KIND_LABEL[kind].toLowerCase()}`,
        ...(content ? { content } : {}),
      });
      openDoc(r.data.id, kind);
    } catch (e) {
      setMsg(extractErrorMessage(e, "Couldn’t create the file."));
    }
  };
  if (!user)
    return (
      <div className="v2-page">
        <Card c="text-center">
          <h1>Open your shared document</h1>
          <p className="mt-2">Sign in to use Docs, Sheets and Slides.</p>
          <div className="mt-4 flex flex-wrap justify-center gap-2">
            <Btn
              onClick={() => {
                rememberReturnTo("docs");
                goRoute("login");
              }}
            >
              Sign in
            </Btn>
            <Btn
              v="outline"
              onClick={() => {
                rememberReturnTo("docs");
                goRoute("register");
              }}
            >
              Create an account
            </Btn>
          </div>
        </Card>
      </div>
    );
  if (open)
    return (
      <EditorShell
        id={open}
        onClose={() => {
          openDoc(null);
          list.reload();
        }}
      />
    );
  const rows = list.data ?? [];
  return (
    <div className="v2-page rap-office-home">
      <header className="v2-page-head">
        <div>
          <h1>{initial ? `${KIND_LABEL[initial]}s` : "Documents, spreadsheets & presentations"}</h1>
          <p>
            {initial === "DOC"
              ? "Write and edit documents with your team."
              : initial === "SHEET"
                ? "Build and share spreadsheets with formulas and charts."
                : initial === "SLIDES"
                  ? "Create and present slide decks."
                  : "Write, calculate and present with your team."}
          </p>
        </div>
      </header>
      {/* Office-style start page: "Create new" tiles above the recent files. */}
      <h2 className="mb-2 text-base">Create new</h2>
      <section aria-label="Create new" className="rap-start-tiles rap-start-tiles-row mb-5">
        {(initial ? [initial] : (["DOC", "SHEET", "SLIDES"] as Kind[])).map((k) => (
          <button
            key={k}
            aria-label={`New ${KIND_LABEL[k].toLowerCase()}`}
            className={cx("rap-start-tile", `rap-start-${k.toLowerCase()}`)}
            onClick={() => create(k)}
          >
            <span className="rap-start-page" aria-hidden>
              <Ic n="plus" s={28} />
            </span>
            <b>Blank {KIND_LABEL[k].toLowerCase()}</b>
          </button>
        ))}
        {TEMPLATES.filter((t) => !initial || t.kind === initial).map((t) => (
          <button
            key={t.id}
            aria-label={`New ${t.title.toLowerCase()} from template`}
            className={cx("rap-start-tile rap-start-template", `rap-start-${t.kind.toLowerCase()}`)}
            onClick={() => create(t.kind, t.title, t.content)}
          >
            <span className="rap-start-page" aria-hidden>
              <span className="rap-start-template-title">{t.title}</span>
              <span className="rap-start-template-lines" />
            </span>
            <b>{t.title}</b>
            <span className="rap-start-template-blurb">{t.blurb}</span>
          </button>
        ))}
      </section>
      {msg && <Notice text={msg} onDismiss={() => setMsg("")} />}
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <h2 className="mr-2 text-base">Recent files</h2>
        {(!initial ? (["ALL", "DOC", "SHEET", "SLIDES"] as const) : []).map((k) => (
          <button
            key={k}
            onClick={() => setTab(k)}
            aria-pressed={tab === k}
            className={cx(
              "rounded-full px-3 py-1 text-sm font-semibold",
              tab === k ? "bg-brand-soft text-link" : "text-slate-600 hover:bg-slate-100",
            )}
          >
            {k === "ALL" ? "All files" : `${KIND_LABEL[k]}s`}
          </button>
        ))}
        <label className="sr-only" htmlFor="doc-search">
          Search files
        </label>
        <input
          id="doc-search"
          className={cx(inputCls, "ml-auto max-w-xs")}
          placeholder="Search by title"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
      </div>
      <Card p={false} c="overflow-x-auto">
        {!!list.error && !list.data ? (
          <ErrorState title="Couldn’t load your files." onRetry={list.reload} />
        ) : list.loading && !list.data ? (
          <LoadingState label="Loading your files…" />
        ) : rows.length === 0 ? (
          <div className="v2-empty">
            <Ic n={KIND_ICON[initial ?? "DOC"]} s={28} c="mx-auto" />
            <h3>{q ? "No matching files" : "No files yet"}</h3>
            <p>{q ? "Try a different title or file type." : "Files you create or open appear here."}</p>
            <Btn c="mt-4" onClick={() => (q ? setQ("") : create(initial ?? "DOC"))}>
              {q ? "Clear search" : `New ${KIND_LABEL[initial ?? "DOC"].toLowerCase()}`}
            </Btn>
          </div>
        ) : (
          <table className="rap-office-table w-full text-sm">
            <thead className="border-b border-slate-200 text-left text-xs uppercase text-slate-500">
              <tr>
                <th scope="col" className="p-3">
                  Name
                </th>
                <th scope="col" className="p-3">
                  Type
                </th>
                <th scope="col" className="p-3">
                  Access
                </th>
                <th scope="col" className="p-3">
                  Updated
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((d) => (
                <tr
                  key={d.id}
                  className="cursor-pointer border-b border-slate-100 hover:bg-slate-50"
                  onClick={() => openDoc(d.id, d.kind)}
                >
                  <td className="p-3 font-semibold">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        openDoc(d.id, d.kind);
                      }}
                      aria-label={`Open ${d.title}`}
                    >
                      <span className="inline-flex items-center gap-2">
                        <Ic n={KIND_ICON[d.kind]} s={16} /> {d.title}
                      </span>
                    </button>
                  </td>
                  <td className="p-3">
                    <Tag t={KIND_TONE[d.kind]}>{KIND_LABEL[d.kind]}</Tag>
                  </td>
                  <td className="p-3 text-slate-600">{d.my_role === "OWNER" ? "Owner" : d.my_role.toLowerCase()}</td>
                  <td className="p-3 text-slate-500">{timeAgo(d.updated_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
    </div>
  );
}

/* ---------------- Shared editor shell: title, save, versions, sharing, comments ---------------- */

function EditorShell({ id, onClose }: { id: string; onClose: () => void }) {
  const q = useApi<DocFull>(`/documents/${id}`);
  if (!!q.error && !q.data)
    return (
      <div className="v2-page">
        <Card>
          <p className="text-sm text-red-600">This file isn’t available.</p>
          <Btn c="mt-3" v="line" onClick={onClose}>
            Back to files
          </Btn>
        </Card>
      </div>
    );
  if (!q.data) return <p className="p-8 text-slate-500">Opening…</p>;
  return <LoadedEditor key={q.data.id} initial={q.data} onClose={onClose} />;
}

function LoadedEditor({ initial, onClose }: { initial: DocFull; onClose: () => void }) {
  const canEdit = ["OWNER", "EDIT"].includes(initial.my_role);
  const { doc, dirty, status, saving, conflict, change, save, replace, draft } = useDocumentDraft(initial, canEdit);
  const [panel, setPanel] = useState<"" | "versions" | "share" | "comments">("");
  const panelBox = useRef<HTMLElement>(null);
  const panelTrigger = useRef<HTMLElement | null>(null);
  useEffect(() => {
    if (panel) panelBox.current?.focus();
  }, [panel]);
  const togglePanel = (next: typeof panel) => {
    if (next && panel !== next) {
      panelTrigger.current = document.activeElement as HTMLElement;
      setPanel(next);
    } else {
      setPanel("");
      panelTrigger.current?.focus();
    }
  };
  const [editorGeneration, setEditorGeneration] = useState(0);
  const [proposalDirty, setProposalDirty] = useState(false);
  const recoverDraft = () =>
    download(
      new Blob([JSON.stringify({ kind: doc.kind, ...draft() }, null, 2)], { type: "application/json" }),
      `${doc.title}-draft.json`,
    );
  const collab = useCollabPresence(doc.id);
  const remoteVersion = collab.version ?? doc.version;
  const present = collab.members.map((m) => m.name || "Member");
  return (
    <div className="v2-page rap-office-editor">
      <div className="mb-2 flex flex-wrap items-center gap-2 text-xs text-slate-500" role="status">
        {collab.available === null && "Connecting presence…"}
        {collab.available === false && "Presence unavailable"}
        {collab.available && (
          <>
            <span>Here now:</span>
            {collab.members.map((m) => (
              <span key={m.user_id} className="inline-flex items-center gap-1">
                <span
                  aria-hidden
                  className="inline-block h-2.5 w-2.5 rounded-full"
                  style={{ background: collabColor(m.user_id) }}
                />
                {m.is_me ? "You" : m.name || "Member"}
                {!m.is_me && m.cursor?.cell && <span className="font-mono">({m.cursor.cell})</span>}
              </span>
            ))}
          </>
        )}
      </div>
      {remoteVersion > doc.version && (
        <p className="mb-2 text-sm text-link">
          A newer revision is available. Download any pending draft, then reopen this file.
        </p>
      )}
      <div className="rap-editor-bar rap-office-head mb-3 flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-surface p-2">
        <Btn
          sm
          v="ghost"
          onClick={() => {
            if (
              !(dirty || proposalDirty) ||
              window.confirm(
                "Leave with unsaved changes? Download your document or proposal draft first to keep a copy.",
              )
            )
              onClose();
          }}
        >
          Files
        </Btn>
        <span className={cx("rap-office-kind", `rap-start-${doc.kind.toLowerCase()}`)} aria-hidden>
          <Ic n={KIND_ICON[doc.kind]} s={18} />
        </span>
        <label className="sr-only" htmlFor="doc-title">
          Title
        </label>
        <input
          id="doc-title"
          key={editorGeneration}
          className="rap-office-title min-w-0 flex-1 rounded px-2 py-1 text-lg font-bold hover:bg-slate-50 focus:bg-surface"
          title={canEdit ? "Rename" : undefined}
          defaultValue={doc.title}
          readOnly={!canEdit || proposalDirty}
          maxLength={255}
          onChange={(e) => change({ title: e.target.value || "Untitled" })}
        />
        <span className="text-xs text-slate-500" aria-live="polite">
          {status || `Version ${doc.version}`}
        </span>
        {present.length > 0 && (
          <span className="rap-presence" aria-label={`${present.length} active now`}>
            {present.slice(0, 4).map((n, i) => (
              <span key={n + i} title={n}>
                <Av name={n} s={28} />
              </span>
            ))}
            {present.length > 4 && <span className="rap-presence-more">+{present.length - 4}</span>}
          </span>
        )}
        {canEdit && (
          <Btn sm v="ghost" disabled={saving || conflict || proposalDirty} onClick={save}>
            Save
          </Btn>
        )}
        <Btn sm v={panel === "comments" ? "outline" : "ghost"} onClick={() => togglePanel("comments")}>
          Comments
        </Btn>
        <Btn sm v={panel === "versions" ? "outline" : "ghost"} onClick={() => togglePanel("versions")}>
          History
        </Btn>
        {doc.my_role === "OWNER" && (
          <Btn sm icon="share" v={panel === "share" ? "outline" : "primary"} onClick={() => togglePanel("share")}>
            Share
          </Btn>
        )}
      </div>
      {(dirty || conflict) && (
        <div
          className="mb-3 flex flex-wrap items-center gap-2 rounded-lg bg-amber-50 p-3 text-sm text-amber-900"
          role="status"
        >
          <span>
            {conflict
              ? "Someone saved a newer version. Your draft is preserved here; download it before reopening the file."
              : "Changes are pending. Keep this file open until saved, or download your draft."}
          </span>
          <Btn sm v="line" onClick={recoverDraft}>
            Download draft
          </Btn>
        </div>
      )}
      {!canEdit && (
        <p className="mb-2 rounded-lg bg-amber-50 p-2 text-sm text-amber-800">
          You have {doc.my_role.toLowerCase()} access. Changes can’t be saved.
        </p>
      )}
      <CollabContext.Provider value={{ others: collab.others, setCursor: collab.setCursor }}>
        <div className={cx("rap-office-content grid gap-3", panel && "xl:grid-cols-[minmax(0,1fr)_320px]")}>
          <div className="min-w-0" key={editorGeneration}>
            {doc.kind === "DOC" && (
              <DocEditor
                doc={doc}
                editable={canEdit}
                onChange={(content) => change({ content })}
                dirty={dirty || saving || conflict}
                onProposalChange={setProposalDirty}
                onReviewed={(d) => {
                  replace(d);
                  setEditorGeneration((n) => n + 1);
                }}
              />
            )}
            {doc.kind === "SHEET" && (
              <SheetEditor doc={doc} editable={canEdit} onChange={(content) => change({ content })} />
            )}
            {doc.kind === "SLIDES" && (
              <SlidesEditor doc={doc} editable={canEdit} onChange={(content) => change({ content })} />
            )}
          </div>
          {panel && (
            <aside
              ref={panelBox}
              tabIndex={-1}
              className="rap-office-panel min-w-0 scroll-mt-24"
              aria-label={panel === "share" ? "Sharing options" : panel === "versions" ? "Version history" : "Comments"}
              onKeyDown={(e) => {
                if (e.key === "Escape" && !e.defaultPrevented) togglePanel("");
              }}
            >
              <button
                type="button"
                className="mb-1 min-h-10 px-2 text-sm font-semibold text-link"
                onClick={() => togglePanel("")}
              >
                Close panel
              </button>
              {panel === "versions" && (
                <VersionsPanel
                  id={doc.id}
                  version={doc.version}
                  canRestore={canEdit && !dirty && !saving && !proposalDirty}
                  onRestored={(d) => {
                    replace(d);
                    setEditorGeneration((n) => n + 1);
                  }}
                />
              )}
              {panel === "share" && <SharePanel id={doc.id} />}
              {panel === "comments" && <CommentsPanel id={doc.id} canComment={doc.my_role !== "VIEW"} />}
            </aside>
          )}
        </div>
      </CollabContext.Provider>
    </div>
  );
}

function Side({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Card c="h-fit min-w-0">
      <h3 className="mb-2 font-bold">{title}</h3>
      {children}
    </Card>
  );
}

function VersionsPanel({
  id,
  canRestore,
  version,
  onRestored,
}: {
  id: string;
  canRestore: boolean;
  version: number;
  onRestored: (d: DocFull) => void;
}) {
  const [error, setError] = useState("");
  const q = useApi<{ version: number; author: string | null; created_at: string }[]>(`/documents/${id}/versions`);
  return (
    <Side title="Version history">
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
                    const r = await api.post<DocFull>(`/documents/${id}/versions/${v.version}/restore`, null, {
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

function SharePanel({ id }: { id: string }) {
  const { user } = useAuth();
  const shares = useApi<{ user_id: string; full_name: string | null; role: string }[]>(`/documents/${id}/shares`);
  const conns = useApi<any[]>("/connections", { status: "ACCEPTED", limit: 200 });
  const [who, setWho] = useState("");
  const [role, setRole] = useState("EDIT");
  const [err, setErr] = useState("");
  const people = (conns.data ?? []).map((c) => (c.sender_id === user?.id ? c.receiver : c.sender)).filter(Boolean);
  return (
    <Side title="Share">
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

function CommentsPanel({ id, canComment }: { id: string; canComment: boolean }) {
  const q = useApi<
    { id: string; author: string | null; anchor: string | null; body: string; resolved: boolean; created_at: string }[]
  >(`/documents/${id}/comments`);
  const [body, setBody] = useState("");
  const [anchor, setAnchor] = useState("");
  return (
    <Side title="Comments">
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

export function reviewText(node: any): string {
  if (node.text) return node.text;
  return (node.content ?? [])
    .map(reviewText)
    .join(["doc", "bulletList", "orderedList", "listItem"].includes(node.type) ? "\n" : "");
}

/* ---------------- Docs ---------------- */

function ToolButton({
  label,
  icon,
  on,
  active,
  editable,
}: {
  label: string;
  icon?: string;
  on: () => void;
  active?: boolean;
  editable: boolean;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={!!active}
      disabled={!editable}
      onClick={on}
      className={cx(
        "rounded px-2 py-1 text-sm font-semibold hover:bg-slate-100 disabled:opacity-40",
        active && "bg-brand-soft text-link",
      )}
    >
      {icon ? <Ic n={icon} s={14} /> : label}
    </button>
  );
}

function DocEditor({
  doc,
  editable,
  onChange,
  dirty,
  onReviewed,
  onProposalChange,
}: {
  doc: DocFull;
  editable: boolean;
  onChange: (c: any) => void;
  dirty: boolean;
  onReviewed: (d: DocFull) => void;
  onProposalChange: (dirty: boolean) => void;
}) {
  const [tracking, setTracking] = useState(false);
  const [proposal, setProposal] = useState<any>(null);
  const [note, setNote] = useState("");
  useEffect(() => {
    onProposalChange(!!proposal);
    return () => onProposalChange(false);
  }, [proposal, onProposalChange]);
  const [reviewError, setReviewError] = useState("");
  const [reviewBusy, setReviewBusy] = useState(false);
  const reviewAction = async (path: string, body: any) => {
    setReviewBusy(true);
    try {
      const r = await api.post<DocFull>(path, body);
      onReviewed(r.data);
    } catch (e) {
      setReviewError(extractErrorMessage(e, "Review could not be saved. Your proposal remains here."));
    } finally {
      setReviewBusy(false);
    }
  };
  const { others, setCursor } = useCollab();
  const editor = useEditor({
    extensions: [StarterKit, RemoteCursors],
    onSelectionUpdate: ({ editor }) =>
      setCursor({ anchor: editor.state.selection.anchor, head: editor.state.selection.head }),
    content: Object.fromEntries(Object.entries(doc.content).filter(([k]) => k !== "_office_review")),
    editable: editable && !reviewBusy,
    immediatelyRender: false,
    onUpdate: ({ editor }) => (tracking ? setProposal(editor.getJSON()) : onChange(editor.getJSON())),
    editorProps: { attributes: { class: "rap-doc min-h-[60vh] p-8 outline-none", "aria-label": "Document body" } },
  });
  useEffect(() => {
    if (!editor || editor.isDestroyed) return;
    editor.view.dispatch(editor.state.tr.setMeta(cursorsKey, others).setMeta("addToHistory", false));
  }, [editor, others]);
  useEffect(() => {
    if (!proposal) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [proposal]);
  const fileRef = useRef<HTMLInputElement>(null);
  const importDocx = async (file: File) => {
    if (!editable) return;
    const mammoth = await import("mammoth");
    const { value } = await mammoth.convertToHtml({ arrayBuffer: await file.arrayBuffer() });
    editor?.commands.setContent(value);
    onChange(editor?.getJSON());
  };
  const exportDocx = async () => {
    if (!editor) return;
    const d = await import("docx");
    const paras: InstanceType<typeof d.Paragraph>[] = [];
    const runs = (node: any) =>
      (node.content ?? []).map(
        (t: any) =>
          new d.TextRun({
            text: t.text ?? "",
            bold: t.marks?.some((m: any) => m.type === "bold"),
            italics: t.marks?.some((m: any) => m.type === "italic"),
            strike: t.marks?.some((m: any) => m.type === "strike"),
          }),
      );
    const walk = (node: any, bullet?: "bullet" | "number") => {
      if (node.type === "heading")
        paras.push(
          new d.Paragraph({
            children: runs(node),
            heading: [d.HeadingLevel.HEADING_1, d.HeadingLevel.HEADING_2, d.HeadingLevel.HEADING_3][
              Math.min((node.attrs?.level ?? 1) - 1, 2)
            ],
          }),
        );
      else if (node.type === "paragraph")
        paras.push(new d.Paragraph({ children: runs(node), ...(bullet === "bullet" ? { bullet: { level: 0 } } : {}) }));
      else if (node.type === "bulletList" || node.type === "orderedList")
        node.content?.forEach((li: any) =>
          li.content?.forEach((c: any) => walk(c, node.type === "bulletList" ? "bullet" : "number")),
        );
      else if (node.type === "codeBlock" || node.type === "blockquote")
        node.content?.forEach((c: any) => (c.type ? walk(c) : null)) ?? null;
      else node.content?.forEach((c: any) => walk(c, bullet));
      if (node.type === "codeBlock")
        paras.push(
          new d.Paragraph({
            children: [
              new d.TextRun({ text: (node.content ?? []).map((t: any) => t.text).join(""), font: "Courier New" }),
            ],
          }),
        );
    };
    walk(editor.getJSON());
    download(await d.Packer.toBlob(new d.Document({ sections: [{ children: paras }] })), `${doc.title}.docx`);
  };
  if (!editor) return <p className="p-4 text-slate-500">Loading editor…</p>;
  return (
    <Card p={false}>
      <div
        className="rap-ribbon sticky top-0 z-10 flex flex-wrap items-center gap-1 border-b border-slate-200 p-2"
        role="toolbar"
        aria-label="Formatting"
      >
        <ToolButton editable={editable} label="Undo" on={() => editor.chain().focus().undo().run()} />
        <ToolButton editable={editable} label="Redo" on={() => editor.chain().focus().redo().run()} />
        <span className="mx-1 h-5 w-px bg-slate-200" />
        <ToolButton
          editable={editable}
          label="H1"
          on={() => editor.chain().focus().toggleHeading({ level: 1 }).run()}
          active={editor.isActive("heading", { level: 1 })}
        />
        <ToolButton
          editable={editable}
          label="H2"
          on={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}
          active={editor.isActive("heading", { level: 2 })}
        />
        <ToolButton
          editable={editable}
          label="H3"
          on={() => editor.chain().focus().toggleHeading({ level: 3 }).run()}
          active={editor.isActive("heading", { level: 3 })}
        />
        <span className="mx-1 h-5 w-px bg-slate-200" />
        <ToolButton
          editable={editable}
          label="B"
          on={() => editor.chain().focus().toggleBold().run()}
          active={editor.isActive("bold")}
        />
        <ToolButton
          editable={editable}
          label="I"
          on={() => editor.chain().focus().toggleItalic().run()}
          active={editor.isActive("italic")}
        />
        <ToolButton
          editable={editable}
          label="S"
          on={() => editor.chain().focus().toggleStrike().run()}
          active={editor.isActive("strike")}
        />
        <ToolButton
          editable={editable}
          label="Code"
          on={() => editor.chain().focus().toggleCode().run()}
          active={editor.isActive("code")}
        />
        <span className="mx-1 h-5 w-px bg-slate-200" />
        <ToolButton
          editable={editable}
          label="• List"
          on={() => editor.chain().focus().toggleBulletList().run()}
          active={editor.isActive("bulletList")}
        />
        <ToolButton
          editable={editable}
          label="1. List"
          on={() => editor.chain().focus().toggleOrderedList().run()}
          active={editor.isActive("orderedList")}
        />
        <ToolButton
          editable={editable}
          label="Quote"
          on={() => editor.chain().focus().toggleBlockquote().run()}
          active={editor.isActive("blockquote")}
        />
        <ToolButton
          editable={editable}
          label="Code block"
          on={() => editor.chain().focus().toggleCodeBlock().run()}
          active={editor.isActive("codeBlock")}
        />
        <ToolButton editable={editable} label="Divider" on={() => editor.chain().focus().setHorizontalRule().run()} />
        <span className="ml-auto flex gap-1">
          <Btn sm v="ghost" disabled={!editable} onClick={() => fileRef.current?.click()}>
            Import .docx
          </Btn>
          <Btn sm v="ghost" onClick={exportDocx}>
            Export .docx
          </Btn>
        </span>
        <input
          ref={fileRef}
          type="file"
          accept=".docx"
          className="hidden"
          aria-label="Import a Word document"
          onChange={(e) => e.target.files?.[0] && importDocx(e.target.files[0])}
        />
      </div>
      <section className="grid gap-2 border-b border-slate-200 p-3" aria-label="Track changes and review">
        <div className="flex flex-wrap items-center gap-2">
          <Btn
            sm
            v="line"
            disabled={!editable || dirty || reviewBusy || !!proposal}
            onClick={() => setTracking(!tracking)}
          >
            {tracking ? "Stop tracking" : "Track changes"}
          </Btn>
          <span className="text-xs text-slate-500">
            {tracking
              ? "Edits form a document proposal; submit for review to persist them."
              : "Track changes proposes a complete document revision for review."}
          </span>
        </div>
        {tracking && (
          <>
            <input
              className={inputCls}
              aria-label="Review note"
              maxLength={2000}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Describe your proposed changes"
            />
            <Btn
              sm
              disabled={!proposal || reviewBusy}
              onClick={() =>
                reviewAction(`/documents/${doc.id}/review`, { expected_version: doc.version, content: proposal, note })
              }
            >
              Submit for review
            </Btn>
            <Btn
              sm
              v="ghost"
              disabled={reviewBusy}
              onClick={() => {
                editor.commands.setContent(doc.content, { emitUpdate: false });
                setProposal(null);
                setTracking(false);
              }}
            >
              Discard proposal draft
            </Btn>
            {!!proposal && (
              <Btn
                sm
                v="ghost"
                onClick={() =>
                  download(
                    new Blob([JSON.stringify(proposal)], { type: "application/json" }),
                    `${doc.title}-proposal.json`,
                  )
                }
              >
                Download proposal draft
              </Btn>
            )}
          </>
        )}
        {reviewError && <Notice text={reviewError} onDismiss={() => setReviewError("")} />}
        {(doc.content._office_review ?? []).map((r: any) => (
          <details key={r.id} className="rounded border border-slate-200 p-2 text-sm">
            <summary>
              {r.author || "Member"}: {r.note || "Document revision"} · {r.status}
            </summary>
            <div className="grid gap-2 md:grid-cols-2">
              <div>
                <b>Before</b>
                <pre className="whitespace-pre-wrap">{reviewText(r.before)}</pre>
              </div>
              <div>
                <b>Proposed</b>
                <pre className="whitespace-pre-wrap">{reviewText(r.after)}</pre>
              </div>
            </div>
            {r.status === "pending" && editable && (
              <div className="mt-2 flex gap-2">
                {(["accept", "reject"] as const).map((decision) => (
                  <Btn
                    sm
                    key={decision}
                    disabled={dirty || tracking || reviewBusy}
                    onClick={() =>
                      reviewAction(`/documents/${doc.id}/review/${r.id}`, { expected_version: doc.version, decision })
                    }
                  >
                    {decision === "accept" ? "Accept" : "Reject"}
                  </Btn>
                ))}
              </div>
            )}
          </details>
        ))}
      </section>
      <div className="mx-auto max-w-4xl bg-surface">
        <EditorContent editor={editor} />
      </div>
    </Card>
  );
}

/* ---------------- Sheets ---------------- */

export function officeRange(raw: string, cols = 52, rows = 5000) {
  const parts = raw.toUpperCase().split(":");
  const a = parseRef(parts[0]),
    b = parseRef(parts[1] ?? parts[0]);
  if (
    parts.length > 2 ||
    !a ||
    !b ||
    a.r < 0 ||
    a.c < 0 ||
    a.c > b.c ||
    a.r > b.r ||
    b.c >= cols ||
    b.r >= rows ||
    (b.c - a.c + 1) * (b.r - a.r + 1) > 10000
  )
    throw new Error("Use an ordered range within this sheet, up to 10,000 cells (e.g. A1:B10).");
  return { a, b };
}

export function sheetOperation(
  cells: Cells,
  rawRange: string,
  operation: "duplicates" | "split",
  delimiter = ",",
  cols = 52,
  rows = 5000,
): Cells {
  const { a, b } = officeRange(rawRange, cols, rows);
  const next = { ...cells };
  if (operation === "duplicates") {
    const seen = new Set<string>();
    let target = a.r;
    const kept: string[][] = [];
    for (let r = a.r; r <= b.r; r++) {
      const row = Array.from({ length: b.c - a.c + 1 }, (_, n) => cells[`${colName(a.c + n)}${r + 1}`] ?? "");
      if (row.some((v) => v.startsWith("=")))
        throw new Error("Duplicate removal requires values; formulas are not moved or rewritten.");
      const key = JSON.stringify(row);
      if (!seen.has(key)) {
        seen.add(key);
        kept.push(row);
      }
    }
    for (let r = a.r; r <= b.r; r++) for (let c = a.c; c <= b.c; c++) delete next[`${colName(c)}${r + 1}`];
    for (const row of kept) {
      row.forEach((v, n) => {
        if (v) next[`${colName(a.c + n)}${target + 1}`] = v;
      });
      target++;
    }
  } else {
    if (a.c !== b.c || !delimiter) throw new Error("Select one column and a nonempty literal delimiter.");
    for (let r = a.r; r <= b.r; r++) {
      const ref = `${colName(a.c)}${r + 1}`,
        raw = cells[ref] ?? "";
      if (raw.startsWith("=")) throw new Error("Split requires text values, not formulas.");
      const values = raw.split(delimiter);
      if (a.c + values.length > cols) throw new Error("Split would exceed the sheet width.");
      values.forEach((value, n) => {
        const dest = `${colName(a.c + n)}${r + 1}`;
        if (n && cells[dest]) throw new Error(`Split would overwrite ${dest}; clear destination cells first.`);
        if (value) next[dest] = value;
        else delete next[dest];
      });
    }
  }
  return next;
}

export function validateSheet(cells: Cells, rules: SheetRule[]) {
  for (const rule of rules) {
    const { a, b } = officeRange(rule.range);
    for (let r = a.r; r <= b.r; r++)
      for (let c = a.c; c <= b.c; c++) {
        const ref = `${colName(c)}${r + 1}`,
          value = cells[ref] ?? "";
        if (!value) continue;
        if (
          rule.kind === "number"
            ? !Number.isFinite(Number(value))
            : !rule.options
                .split(",")
                .map((v) => v.trim())
                .includes(value)
        )
          throw new Error(`${ref}: ${rule.kind === "number" ? "enter a number" : `choose ${rule.options}`}.`);
      }
  }
}

const ROWS_SHOWN = 60;

function SheetEditor({ doc, editable, onChange }: { doc: DocFull; editable: boolean; onChange: (c: any) => void }) {
  const [book, setBook] = useState<Book>(() => {
    const b = readBook(doc.content);
    return { ...b, sheets: b.sheets.map((s) => ({ ...s, rows: Math.max(ROWS_SHOWN, s.rows) })) };
  });
  const [activeId, setActiveId] = useState(() => book.sheets[0].id);
  const tab = book.sheets.find((s) => s.id === activeId) ?? book.sheets[0];
  const cells = tab.cells;
  const rows = tab.rows;
  const cols = book.cols;
  const [sel, setSel] = useState("A1");
  const { others, setCursor } = useCollab();
  useEffect(() => setCursor({ cell: sel, sheet: tab.name }), [sel, tab.name, setCursor]);
  const remoteCells = useMemo(() => {
    const m = new Map<string, { color: string; name: string }>();
    for (const o of others)
      if (o.cursor?.cell && (!o.cursor.sheet || o.cursor.sheet === tab.name))
        m.set(o.cursor.cell, { color: collabColor(o.user_id), name: o.name || "Member" });
    return m;
  }, [others, tab.name]);
  const [range, setRange] = useState("A1:B10");
  // Open on desktop; on phones the grid comes first and the tools open on tap.
  const [toolsOpen, setToolsOpen] = useState(() => window.innerWidth >= 640);
  const [delimiter, setDelimiter] = useState(",");
  const [ruleKind, setRuleKind] = useState<"number" | "list">("number");
  const [options, setOptions] = useState("");
  const [error, setError] = useState("");
  const [inserting, setInserting] = useState<"" | "chart" | "pivot">("");
  const [renaming, setRenaming] = useState<string | null>(null);
  const fail = (e: unknown) => setError((e as Error).message);
  /** Refresh pivots, validate, then keep and report the new workbook. Returns false on error. */
  const commit = (input: Book, active = tab.id) => {
    if (!editable) return false;
    try {
      const next = refreshPivots(input);
      const all = bookValues(next);
      for (const s of next.sheets) validateSheet(all[s.name] ?? {}, s.validation ?? []);
      setBook(next);
      setActiveId(active);
      onChange(writeBook(next));
      setError("");
      return true;
    } catch (e) {
      fail(e);
      return false;
    }
  };
  /** Update the active tab. */
  const persist = (nextCells: Cells, patch: Partial<SheetTab> = {}) =>
    commit({
      ...book,
      sheets: book.sheets.map((s) => (s.id === tab.id ? { ...s, ...patch, cells: nextCells } : s)),
    });
  const operate = (operation: "duplicates" | "split") => {
    try {
      persist(sheetOperation(cells, range, operation, delimiter, cols, rows));
    } catch (e) {
      fail(e);
    }
  };
  const allValues = useMemo(() => bookValues(book), [book]);
  const values = allValues[tab.name] ?? {};
  const fileRef = useRef<HTMLInputElement>(null);
  const set = (ref: string, raw: string) => {
    if (!editable) return;
    const next = { ...cells };
    if (raw === "") delete next[ref];
    else next[ref] = raw;
    persist(next);
  };
  const grid = useRef<HTMLDivElement>(null);
  const focusCell = (address: string) => {
    const cell = grid.current?.querySelector<HTMLElement>(`[data-cell="${address}"]`);
    if (!cell) return;
    setSel(address);
    cell.focus({ preventScroll: true });
    cell.scrollIntoView?.({ block: "nearest", inline: "nearest" });
  };
  const move = (dc: number, dr: number) => {
    const m = /^([A-Z]+)(\d+)$/.exec(sel)!;
    const c = Math.max(0, Math.min(cols - 1, colIndex(m[1]) + dc));
    const r = Math.max(1, Math.min(rows, Number(m[2]) + dr));
    focusCell(`${colName(c)}${r}`);
  };
  const exportXlsx = async () => {
    try {
      const bytes = await exportWorkbook(book, allValues);
      download(new Blob([bytes as BlobPart]), `${doc.title}.xlsx`);
    } catch (e) {
      fail(e);
    }
  };
  const importXlsx = async (file: File) => {
    if (!editable) return;
    try {
      const sheets = await importWorkbook(await file.arrayBuffer(), cols);
      if (!sheets.length) throw new Error("The workbook has no worksheets.");
      commit({ ...book, sheets }, sheets[0].id);
    } catch (e) {
      fail(e);
    }
  };
  const tabAction = (fn: () => { book: Book; active?: string }) => {
    try {
      const r = fn();
      return commit(r.book, r.active ?? tab.id);
    } catch (e) {
      fail(e);
      return false;
    }
  };
  const headersFor = (source: string) => {
    try {
      const src = resolveRange(book, allValues, tab, source);
      return sourceHeaders(src.values, src.range);
    } catch {
      return [];
    }
  };
  return (
    <Card p={false}>
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 p-2">
        <span className="w-14 rounded border border-slate-300 px-2 py-1 text-center font-mono text-sm">{sel}</span>
        <label className="sr-only" htmlFor="formula-bar">
          Cell contents
        </label>
        <input
          id="formula-bar"
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === "Escape") {
              e.preventDefault();
              focusCell(sel);
            }
          }}
          className={cx(inputCls, "flex-1 font-mono")}
          placeholder="Value, =SUM(A1:A5) or =Sheet2!A1"
          value={cells[sel] ?? ""}
          readOnly={!editable}
          onChange={(e) => set(sel, e.target.value)}
        />
        <Btn sm v="ghost" disabled={!editable} onClick={() => fileRef.current?.click()}>
          Import .xlsx
        </Btn>
        <Btn sm v="ghost" onClick={exportXlsx}>
          Export .xlsx
        </Btn>
        <input
          ref={fileRef}
          type="file"
          accept=".xlsx"
          className="hidden"
          aria-label="Import an Excel workbook"
          onChange={(e) => e.target.files?.[0] && importXlsx(e.target.files[0])}
        />
      </div>
      <div
        className="rap-ribbon flex flex-wrap items-center gap-1 border-b border-slate-200 p-2"
        role="toolbar"
        aria-label="Insert"
      >
        <span className="px-1 text-xs font-semibold text-slate-500">Insert</span>
        <ToolButton
          editable={editable}
          label="Chart"
          active={inserting === "chart"}
          on={() => setInserting(inserting === "chart" ? "" : "chart")}
        />
        <ToolButton
          editable={editable}
          label="PivotTable"
          active={inserting === "pivot"}
          on={() => setInserting(inserting === "pivot" ? "" : "pivot")}
        />
      </div>
      {inserting === "chart" && (
        <ChartForm
          range={range}
          onCancel={() => setInserting("")}
          onInsert={(chart: ChartSpec) => {
            try {
              const src = resolveRange(book, allValues, tab, chart.range);
              readRange(src.range, cols, src.sheet.rows);
              if (persist(cells, { charts: [...(tab.charts ?? []), chart] })) setInserting("");
            } catch (e) {
              fail(e);
            }
          }}
        />
      )}
      {inserting === "pivot" && (
        <PivotForm
          range={range}
          newSheetName={nextSheetName(book.sheets, "Pivot")}
          headersFor={headersFor}
          onCancel={() => setInserting("")}
          onInsert={(pivot: PivotSpec, placement: "new" | "range") => {
            try {
              const src = resolveRange(book, allValues, tab, pivot.source);
              readRange(src.range, cols, src.sheet.rows);
              if (!pivot.rows.trim() || !pivot.values.trim())
                throw new Error("Choose a rows field and a values field.");
              // Qualify the source so the pivot keeps reading this tab wherever it is placed.
              const spec = { ...pivot, source: `${quoteSheet(src.sheet.name)}!${src.range.toUpperCase()}` };
              const ok =
                placement === "new"
                  ? tabAction(() => {
                      const added = addSheet(book, nextSheetName(book.sheets, "Pivot"));
                      return {
                        book: {
                          ...added.book,
                          sheets: added.book.sheets.map((s) =>
                            s.id === added.id ? { ...s, rows: ROWS_SHOWN, pivots: [{ ...spec, target: "A1" }] } : s,
                          ),
                        },
                        active: added.id,
                      };
                    })
                  : persist(cells, { pivots: [...(tab.pivots ?? []), spec] });
              if (ok) setInserting("");
            } catch (e) {
              fail(e);
            }
          }}
        />
      )}
      <details
        className="rap-sheet-tools border-b border-slate-200"
        open={toolsOpen}
        onToggle={(e) => setToolsOpen(e.currentTarget.open)}
      >
        <summary>Range tools</summary>
        <section className="flex flex-wrap items-end gap-2 p-2 pt-0" aria-label="Sheet tools">
          <Field label="Range">
            <input className={inputCls} value={range} onChange={(e) => setRange(e.target.value)} />
          </Field>
          <Btn v="gray" sm disabled={!editable} onClick={() => persist(cells, { freezeRow: !tab.freezeRow })}>
            {tab.freezeRow ? "Unfreeze first row" : "Freeze first row"}
          </Btn>
          <Btn v="gray" sm disabled={!editable} onClick={() => persist(cells, { freezeColumn: !tab.freezeColumn })}>
            {tab.freezeColumn ? "Unfreeze first column" : "Freeze first column"}
          </Btn>
          <Btn v="gray" sm disabled={!editable} onClick={() => operate("duplicates")}>
            Remove duplicate rows in range
          </Btn>
          <Field label="Literal delimiter">
            <input className={inputCls} value={delimiter} onChange={(e) => setDelimiter(e.target.value)} />
          </Field>
          <Btn v="gray" sm disabled={!editable} onClick={() => operate("split")}>
            Text to columns
          </Btn>
          <Field label="Validation">
            <select
              className={inputCls}
              value={ruleKind}
              onChange={(e) => setRuleKind(e.target.value as "number" | "list")}
            >
              <option value="number">Number</option>
              <option value="list">List</option>
            </select>
          </Field>
          <Field label="Allowed values, comma separated">
            <input className={inputCls} value={options} onChange={(e) => setOptions(e.target.value)} />
          </Field>
          <Btn
            v="gray"
            sm
            disabled={!editable}
            onClick={() => {
              try {
                officeRange(range, cols, rows);
                if (ruleKind === "list" && !options.trim()) throw new Error("Enter allowed values.");
                persist(cells, { validation: [...(tab.validation ?? []), { range, kind: ruleKind, options }] });
              } catch (e) {
                fail(e);
              }
            }}
          >
            Apply validation
          </Btn>
          <p className="w-full text-xs text-slate-500">
            Duplicate removal compacts only the selected range; other cells stay in place. Splitting uses a literal
            delimiter, without CSV quoting.
          </p>
          {(tab.validation ?? []).map((rule: SheetRule, n: number) => (
            <span key={n} className="text-xs">
              {rule.range}: {rule.kind} {rule.options}
              <button
                disabled={!editable}
                className="ml-2 text-link underline"
                onClick={() => persist(cells, { validation: (tab.validation ?? []).filter((_, k) => k !== n) })}
              >
                Remove rule
              </button>
            </span>
          ))}
        </section>
      </details>
      {error && <Notice text={error} onDismiss={() => setError("")} />}
      {(tab.charts ?? []).map((chart) => {
        let chartValues: Cells = {},
          chartRange = chart.range;
        try {
          const src = resolveRange(book, allValues, tab, chart.range);
          chartValues = src.values;
          chartRange = src.range;
        } catch {
          // SheetChart reports the empty range.
        }
        return (
          <SheetChart
            key={chart.id}
            spec={{ ...chart, range: chartRange }}
            label={chart.range}
            values={chartValues}
            editable={editable}
            onRemove={() => persist(cells, { charts: (tab.charts ?? []).filter((c) => c.id !== chart.id) })}
          />
        );
      })}
      {(tab.pivots ?? []).map((p) => (
        <p key={p.id} className="border-b border-slate-200 px-3 py-1 text-xs">
          PivotTable at {p.target.toUpperCase()} from {p.source}: {p.agg} of {p.values} by {p.rows}
          {p.columns && ` and ${p.columns}`}
          {editable && (
            <button
              className="ml-2 text-link underline"
              onClick={() => {
                const next = { ...cells };
                for (const ref of p.area ?? []) delete next[ref];
                persist(next, { pivots: (tab.pivots ?? []).filter((x) => x.id !== p.id) });
              }}
            >
              Remove PivotTable
            </button>
          )}
        </p>
      ))}
      <div
        ref={grid}
        className="max-h-[65vh] overflow-auto"
        style={{ scrollPaddingTop: tab.freezeRow ? 60 : 32, scrollPaddingLeft: tab.freezeColumn ? 140 : 44 }}
        role="grid"
        aria-label={`Spreadsheet ${tab.name}`}
      >
        <table className="border-collapse text-sm">
          <thead className="sticky top-0 z-10 bg-slate-50">
            <tr>
              <th className="h-7 w-10 min-w-10 border border-slate-200" />
              {Array.from({ length: cols }, (_, c) => (
                <th
                  key={c}
                  className="h-7 min-w-[90px] border border-slate-200 px-1 text-xs font-semibold text-slate-500"
                >
                  {colName(c)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {Array.from({ length: rows }, (_, r) => (
              <tr key={r}>
                <th className="sticky left-0 border border-slate-200 bg-slate-50 px-1 text-xs font-semibold text-slate-500">
                  {r + 1}
                </th>
                {Array.from({ length: cols }, (_, c) => {
                  const ref = `${colName(c)}${r + 1}`;
                  const v = values[ref] ?? "";
                  const isErr = v.startsWith("#");
                  const remote = sel === ref ? undefined : remoteCells.get(ref);
                  return (
                    <td
                      key={ref}
                      style={{
                        ...(tab.freezeRow && r === 0 ? { position: "sticky", top: 28, zIndex: 2 } : {}),
                        ...(tab.freezeColumn && c === 0 ? { position: "sticky", left: 40, zIndex: 3 } : {}),
                        ...(remote ? { outline: `2px solid ${remote.color}`, outlineOffset: -2 } : {}),
                      }}
                      title={remote ? `${remote.name} is here` : undefined}
                      role="gridcell"
                      data-cell={ref}
                      aria-label={v ? `${ref} ${v}` : ref}
                      aria-selected={sel === ref}
                      tabIndex={sel === ref ? 0 : -1}
                      onClick={() => setSel(ref)}
                      onKeyDown={(e) => {
                        if (e.key === "F2" && editable) {
                          e.preventDefault();
                          document.getElementById("formula-bar")?.focus();
                        } else if (e.key === "Home" || e.key === "End") {
                          e.preventDefault();
                          const end = e.key === "End";
                          const row = e.ctrlKey || e.metaKey ? (end ? rows : 1) : r + 1;
                          focusCell(`${end ? colName(cols - 1) : "A"}${row}`);
                        } else if (e.key === "ArrowRight") (e.preventDefault(), move(1, 0));
                        else if (e.key === "ArrowLeft") (e.preventDefault(), move(-1, 0));
                        else if (e.key === "ArrowDown" || e.key === "Enter") (e.preventDefault(), move(0, 1));
                        else if (e.key === "ArrowUp") (e.preventDefault(), move(0, -1));
                        else if (e.key === "Delete" || e.key === "Backspace") editable && set(ref, "");
                      }}
                      className={cx(
                        "h-7 max-w-[220px] truncate border border-slate-200 bg-surface px-1",
                        sel === ref && "outline outline-2 outline-brand",
                        !Number.isNaN(Number(v)) && v !== "" ? "text-right" : "",
                        isErr && "text-red-600",
                      )}
                    >
                      {v}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <SheetTabs
        book={book}
        activeId={tab.id}
        editable={editable}
        renaming={renaming}
        setRenaming={setRenaming}
        onSelect={(id) => {
          setActiveId(id);
          setSel("A1");
        }}
        onAdd={() =>
          tabAction(() => {
            const added = addSheet(book);
            return {
              book: {
                ...added.book,
                sheets: added.book.sheets.map((s) => (s.id === added.id ? { ...s, rows: ROWS_SHOWN } : s)),
              },
              active: added.id,
            };
          })
        }
        onRename={(id, name) => tabAction(() => ({ book: renameSheet(book, id, name) }))}
        onDelete={(id) => {
          const i = book.sheets.findIndex((s) => s.id === id);
          tabAction(() => {
            const next = deleteSheet(book, id);
            return { book: next, active: id === tab.id ? next.sheets[Math.max(0, i - 1)].id : tab.id };
          });
        }}
        onMove={(id, delta) => tabAction(() => ({ book: moveSheet(book, id, delta) }))}
      />
      <div className="flex items-center justify-between border-t border-slate-200 p-2 text-xs text-slate-500">
        <span>
          Functions: SUM, AVERAGE, MIN, MAX, COUNT, COUNTA, ROUND, ABS, IF, AND, OR, NOT, CONCAT, LEN, UPPER, LOWER.
          Refer to another sheet with Sheet2!A1.
        </span>
        {editable && (
          <button className="text-link underline" onClick={() => persist(cells, { rows: Math.min(rows + 50, 5000) })}>
            Add 50 rows
          </button>
        )}
      </div>
    </Card>
  );
}

/** Excel-style sheet tabs: select, add, rename (double-click or button), delete and reorder. */
function SheetTabs({
  book,
  activeId,
  editable,
  renaming,
  setRenaming,
  onSelect,
  onAdd,
  onRename,
  onDelete,
  onMove,
}: {
  book: Book;
  activeId: string;
  editable: boolean;
  renaming: string | null;
  setRenaming: (v: string | null) => void;
  onSelect: (id: string) => void;
  onAdd: () => void;
  onRename: (id: string, name: string) => boolean;
  onDelete: (id: string) => void;
  onMove: (id: string, delta: number) => void;
}) {
  const [draft, setDraft] = useState("");
  const active = book.sheets.find((s) => s.id === activeId)!;
  const index = book.sheets.indexOf(active);
  const startRename = () => {
    if (!editable) return;
    setDraft(active.name);
    setRenaming(active.id);
  };
  const finish = () => {
    if (renaming && (draft.trim() === active.name || onRename(renaming, draft))) setRenaming(null);
  };
  return (
    <div className="flex flex-wrap items-center gap-1 border-t border-slate-200 bg-slate-50 px-2 py-1">
      <div role="tablist" aria-label="Sheets" className="flex flex-wrap items-center gap-1">
        {book.sheets.map((s) =>
          renaming === s.id ? (
            <input
              key={s.id}
              autoFocus
              aria-label="Sheet name"
              className={cx(inputCls, "w-32 py-0.5 text-xs")}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onBlur={finish}
              onKeyDown={(e) => {
                if (e.key === "Enter") finish();
                else if (e.key === "Escape") setRenaming(null);
              }}
            />
          ) : (
            <button
              key={s.id}
              role="tab"
              aria-selected={s.id === activeId}
              className={cx(
                "rounded-b border border-t-0 border-slate-200 px-3 py-0.5 text-xs",
                s.id === activeId ? "bg-surface font-semibold text-brand" : "text-slate-600",
              )}
              onClick={() => onSelect(s.id)}
              onDoubleClick={() => s.id === activeId && startRename()}
            >
              {s.name}
            </button>
          ),
        )}
      </div>
      {editable && (
        <>
          <button className="px-2 text-sm text-link" aria-label="Add sheet" title="Add sheet" onClick={onAdd}>
            +
          </button>
          <span className="ml-auto flex items-center gap-2 text-xs">
            <button className="text-link underline" onClick={startRename}>
              Rename sheet
            </button>
            <button
              className="text-link underline disabled:opacity-40"
              disabled={index === 0}
              onClick={() => onMove(activeId, -1)}
            >
              Move sheet left
            </button>
            <button
              className="text-link underline disabled:opacity-40"
              disabled={index === book.sheets.length - 1}
              onClick={() => onMove(activeId, 1)}
            >
              Move sheet right
            </button>
            <button
              className="text-link underline disabled:opacity-40"
              disabled={book.sheets.length <= 1}
              onClick={() => onDelete(activeId)}
            >
              Delete sheet
            </button>
          </span>
        </>
      )}
    </div>
  );
}

/* ---------------- Slides ---------------- */

interface Slide {
  title: string;
  body: string;
  layout?: "title" | "bullets";
  transition?: "none" | "fade" | "slide";
  duration?: number;
  animation?: "all" | "by-point";
  notes?: string;
}

function SlidesEditor({ doc, editable, onChange }: { doc: DocFull; editable: boolean; onChange: (c: any) => void }) {
  const [slides, setSlides] = useState<Slide[]>(() =>
    doc.content?.slides?.length ? doc.content.slides : [{ title: "Title", body: "" }],
  );
  const [i, setI] = useState(0);
  const [presenting, setPresenting] = useState(false);
  const selectedSlide = useRef<HTMLButtonElement>(null);
  const presentButton = useRef<HTMLDivElement>(null);
  const returning = useRef(false);
  useEffect(() => {
    if (presenting) return;
    selectedSlide.current?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
    if (returning.current) {
      returning.current = false;
      presentButton.current?.querySelector("button")?.focus();
    }
  }, [i, presenting]);
  const update = (next: Slide[]) => {
    setSlides(next);
    if (editable) onChange({ ...doc.content, slides: next });
  };
  const s = slides[Math.min(i, slides.length - 1)];
  const patchSlide = (patch: Partial<Slide>) => update(slides.map((x, k) => (k === i ? { ...x, ...patch } : x)));
  const exportPptx = async () => {
    const PptxGen = (await import("pptxgenjs")).default;
    const pptx = new PptxGen();
    pptx.layout = "LAYOUT_WIDE";
    for (const sl of slides) {
      const page = pptx.addSlide();
      page.background = { color: "FFFFFF" };
      page.addShape("rect", { x: 0, y: 0, w: 13.33, h: 0.18, fill: { color: "0552CC" } });
      page.addText(sl.title || " ", { x: 0.6, y: 0.5, w: 12, h: 1, fontSize: 32, bold: true, color: "0B1220" });
      const lines = sl.body.split("\n").filter(Boolean);
      if (lines.length)
        page.addText(
          lines.map((t) => ({ text: t, options: { bullet: sl.layout !== "title" } })),
          { x: 0.8, y: 1.7, w: 11.6, h: 5, fontSize: 20, color: "334155", valign: "top" },
        );
    }
    await pptx.writeFile({ fileName: `${doc.title}.pptx` });
  };
  if (presenting)
    return (
      <Presenter
        slides={slides}
        start={i}
        onExit={() => {
          returning.current = true;
          setPresenting(false);
        }}
      />
    );
  return (
    <div className="rap-deck grid min-w-0 gap-3 md:grid-cols-[200px_minmax(0,1fr)]">
      <Card p="p-2" c="h-fit">
        <ol aria-label="Slides" className="rap-slide-list">
          {slides.map((sl, k) => (
            <li key={k}>
              <button
                ref={k === i ? selectedSlide : undefined}
                aria-current={k === i ? "step" : undefined}
                onClick={() => setI(k)}
                className={cx(
                  "w-full rounded-lg border p-2 text-left text-xs",
                  k === i ? "border-brand bg-brand-soft" : "border-slate-200",
                )}
              >
                <span className="text-slate-400">{k + 1}</span>{" "}
                <b className="block truncate">{sl.title || "Untitled"}</b>
              </button>
            </li>
          ))}
        </ol>
        {editable && (
          <div className="mt-2 grid gap-1">
            <Btn
              sm
              v="line"
              icon="plus"
              onClick={() => (
                update([...slides, { title: "New slide", body: "", layout: "bullets" }]),
                setI(slides.length)
              )}
            >
              Add slide
            </Btn>
            <Btn
              sm
              v="ghost"
              onClick={() =>
                i > 0 &&
                (update(slides.map((x, k) => (k === i - 1 ? slides[i] : k === i ? slides[i - 1] : x))), setI(i - 1))
              }
            >
              Move up
            </Btn>
            <Btn
              sm
              v="ghost"
              onClick={() => slides.length > 1 && (update(slides.filter((_, k) => k !== i)), setI(Math.max(0, i - 1)))}
            >
              Delete slide
            </Btn>
          </div>
        )}
      </Card>
      <div className="grid min-w-0 gap-2">
        <div ref={presentButton} className="flex flex-wrap gap-2">
          <Btn sm icon="play" onClick={() => setPresenting(true)}>
            Present
          </Btn>
          <Btn sm v="ghost" onClick={exportPptx}>
            Export .pptx
          </Btn>
          {editable && (
            <select
              aria-label="Slide layout"
              className="rounded border border-slate-300 px-2 text-sm"
              value={s.layout ?? "bullets"}
              onChange={(e) =>
                update(slides.map((x, k) => (k === i ? { ...x, layout: e.target.value as Slide["layout"] } : x)))
              }
            >
              <option value="bullets">Title and bullets</option>
              <option value="title">Title and text</option>
            </select>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          <Field label="Transition">
            <select
              className={inputCls}
              disabled={!editable}
              value={s.transition ?? "none"}
              onChange={(e) => patchSlide({ transition: e.target.value as Slide["transition"] })}
            >
              <option value="none">None</option>
              <option value="fade">Fade</option>
              <option value="slide">Slide in</option>
            </select>
          </Field>
          <Field label="Transition duration">
            <select
              className={inputCls}
              disabled={!editable}
              value={s.duration ?? 300}
              onChange={(e) => patchSlide({ duration: Number(e.target.value) })}
            >
              <option value={150}>Fast (150ms)</option>
              <option value={300}>Normal (300ms)</option>
              <option value={600}>Slow (600ms)</option>
            </select>
          </Field>
          <Field label="Text animation">
            <select
              className={inputCls}
              disabled={!editable}
              value={s.animation ?? "all"}
              onChange={(e) => patchSlide({ animation: e.target.value as Slide["animation"] })}
            >
              <option value="all">Show all</option>
              <option value="by-point">Reveal one line per advance</option>
            </select>
          </Field>
          <p className="w-full text-xs text-slate-500">
            Transitions and line reveals play in the built-in presentation viewer. PowerPoint export contains slide text
            only.
          </p>
        </div>
        <Field label="Speaker notes">
          <textarea
            className={inputCls}
            readOnly={!editable}
            value={s.notes ?? ""}
            onChange={(e) => patchSlide({ notes: e.target.value })}
          />
        </Field>
        <Card c="aspect-video overflow-hidden" p={false}>
          <div className="h-2 bg-brand" />
          <div className="p-8">
            <label className="sr-only" htmlFor="slide-title">
              Slide title
            </label>
            <input
              id="slide-title"
              className="w-full text-3xl font-bold outline-none"
              value={s.title}
              readOnly={!editable}
              onChange={(e) => update(slides.map((x, k) => (k === i ? { ...x, title: e.target.value } : x)))}
            />
            <label className="sr-only" htmlFor="slide-body">
              Slide text, one point per line
            </label>
            <textarea
              id="slide-body"
              className="mt-4 h-64 w-full resize-none text-lg text-slate-700 outline-none"
              placeholder="One point per line"
              value={s.body}
              readOnly={!editable}
              onChange={(e) => update(slides.map((x, k) => (k === i ? { ...x, body: e.target.value } : x)))}
            />
          </div>
        </Card>
      </div>
    </div>
  );
}

function Presenter({ slides, start, onExit }: { slides: Slide[]; start: number; onExit: () => void }) {
  const [i, setI] = useState(start);
  const box = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  useDialogFocus(box, true, onExit);
  const [presenterView, setPresenterView] = useState(false);
  const [revealed, setRevealed] = useState(0);
  const [seconds, setSeconds] = useState(0);
  const advance = () => {
    const slide = slides[i];
    const lines = slide.body.split("\n").filter(Boolean).length;
    if (slide.animation === "by-point" && revealed < lines) setRevealed((n) => n + 1);
    else if (i < slides.length - 1) {
      setI((k) => k + 1);
      setRevealed(0);
    }
  };
  const previous = () => {
    setI((k) => Math.max(k - 1, 0));
    setRevealed(0);
  };
  useEffect(() => {
    const timer = window.setInterval(() => setSeconds((n) => n + 1), 1000);
    return () => window.clearInterval(timer);
  }, []);
  useEffect(() => {
    const slide = slides[i];
    if (stage.current) stage.current.scrollTop = 0;
    if (
      slide.transition === "none" ||
      !slide.transition ||
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
    )
      return;
    const animation = stage.current?.animate?.(
      slide.transition === "fade"
        ? [{ opacity: 0 }, { opacity: 1 }]
        : [
            { transform: "translateX(12%)", opacity: 0 },
            { transform: "translateX(0)", opacity: 1 },
          ],
      { duration: Math.min(2000, Math.max(100, slide.duration ?? 300)), easing: "ease-out" },
    );
    return () => animation?.cancel();
  }, [i, slides]);
  useEffect(() => {
    box.current?.focus();
    const element = box.current;
    element?.requestFullscreen?.().catch(() => undefined);
    return () => {
      if (element && document.fullscreenElement === element) document.exitFullscreen().catch(() => undefined);
    };
  }, []);
  // Some engines consume Escape themselves when leaving native fullscreen.
  useEffect(() => {
    const onChange = () => {
      if (!document.fullscreenElement) onExit();
    };
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, [onExit]);
  const s = slides[i];
  return (
    <div
      ref={box}
      tabIndex={-1}
      role="dialog"
      aria-label="Presentation"
      aria-modal="true"
      className="rap-presenter fixed inset-0 z-[200] flex flex-col bg-surface outline-none"
      onKeyDown={(e) => {
        if (e.key === " " && e.target !== e.currentTarget) return;
        if (["ArrowRight", " ", "PageDown"].includes(e.key)) {
          e.preventDefault();
          advance();
        }
        if (["ArrowLeft", "PageUp"].includes(e.key)) {
          e.preventDefault();
          previous();
        }
      }}
      onClick={advance}
    >
      <div className="h-3 bg-brand" />
      <div ref={stage} className="min-h-0 flex-1 overflow-auto p-4 md:p-16">
        <h1 className="text-2xl md:text-5xl font-bold">{s.title}</h1>
        {s.layout === "title" ? (
          <p className="mt-8 whitespace-pre-line text-2xl text-slate-700">
            {s.animation === "by-point" ? s.body.split("\n").filter(Boolean).slice(0, revealed).join("\n") : s.body}
          </p>
        ) : (
          <ul className="mt-8 list-disc space-y-3 pl-8 text-2xl text-slate-700">
            {s.body
              .split("\n")
              .filter(Boolean)
              .slice(0, s.animation === "by-point" ? revealed : undefined)
              .map((l, k) => (
                <li key={k}>{l}</li>
              ))}
          </ul>
        )}
      </div>
      {presenterView && (
        <aside
          className="grid max-h-[34dvh] overflow-auto gap-3 border-t border-slate-200 p-4 md:grid-cols-2"
          onClick={(e) => e.stopPropagation()}
          aria-label="Presenter view"
        >
          <div>
            <b>Speaker notes</b>
            <p className="whitespace-pre-wrap">{s.notes || "No notes for this slide."}</p>
          </div>
          <div>
            <b>Next slide</b>
            <p>{slides[i + 1]?.title || "End of presentation"}</p>
            <p className="whitespace-pre-wrap text-sm">{slides[i + 1]?.body}</p>
          </div>
          <p className="text-xs text-slate-500">
            Presenter view is visible on this display. Elapsed {Math.floor(seconds / 60)}:
            {String(seconds % 60).padStart(2, "0")}
          </p>
        </aside>
      )}
      <div className="rap-present-controls flex items-center justify-between p-4 text-sm text-slate-500">
        <span>
          {i + 1} / {slides.length}
        </span>
        <div className="flex gap-3" onClick={(e) => e.stopPropagation()}>
          <button className="underline" onClick={previous}>
            Previous
          </button>
          <button className="underline" onClick={advance}>
            Next
          </button>
          <button className="underline" onClick={() => setPresenterView(!presenterView)}>
            {presenterView ? "Hide presenter view" : "Presenter view"}
          </button>
        </div>
        <button
          onClick={(e) => {
            e.stopPropagation();
            onExit();
          }}
          className="underline"
        >
          Exit (Esc)
        </button>
      </div>
    </div>
  );
}
