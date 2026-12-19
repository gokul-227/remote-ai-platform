import { useEffect, useRef, useState } from "react";
import api, { extractErrorMessage } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { PageInsights } from "../PageInsights";
import { DocArt } from "../files/art";
import type { DocSummary } from "../files/model";
import { Menu, NameDialog, type Action } from "../files/parts";
import { goRoute, rememberReturnTo, timeAgo, useApi } from "../live";
import { linkFromHash, rememberDocLink, rememberPendingDocLink, takePendingDocLink } from "../office_collab";
import { Btn, Ic, Notice, cx } from "../rap_kit";
import { EmptyState, ErrorState, LoadingState } from "../States";
import { TEMPLATES, previewOf } from "../workspace_templates";
export { previewOf };
import { Gi } from "./icons";
import { holdImport } from "./io";
import { APP_NAME, KIND_LABEL, KIND_ROUTE, type DocFile, type Kind } from "./model";
import { KindIcon, OpenFile } from "./Shell";
import { SlideView } from "./SlideView";

const ACCEPT: Record<Kind, string> = { DOC: ".docx", SHEET: ".xlsx,.csv", SLIDES: "" };
const BLURB: Record<Kind, string> = {
  DOC: "Write, format and review documents with your team.",
  SHEET: "Calculate, sort and chart your data.",
  SLIDES: "Design slides and present them full screen.",
};

export function Office({ initial }: { initial?: Kind }) {
  const { user } = useAuth();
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
    goRoute(id ? `${KIND_ROUTE[kind]}/${encodeURIComponent(id)}` : KIND_ROUTE[kind]);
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
    // Replace the address once, with its final value: Next.js keeps the last replaced URL and writes it back
    // later, so an early "#docs" here could overwrite the document's own address after it opens.
    const settle = (route: string) => {
      window.history.replaceState(null, "", `${window.location.pathname}${window.location.search}#${route}`);
      window.dispatchEvent(new HashChangeEvent("hashchange"));
    };
    api
      .post<{ document_id: string; kind: Kind }>("/documents/links/resolve", { token })
      .then((r) => {
        rememberDocLink(r.data.document_id, token);
        setOpen(r.data.document_id);
        settle(`${KIND_ROUTE[r.data.kind]}/${encodeURIComponent(r.data.document_id)}`);
      })
      .catch((e) => {
        settle(KIND_ROUTE[initial ?? "DOC"]);
        setMsg(extractErrorMessage(e, "This link isn’t valid or has expired."));
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user]);
  if (!user) return <SignIn />;
  if (open) return <OpenFile id={open} onClose={() => openDoc(null)} />;
  return <Start initial={initial} msg={msg} setMsg={setMsg} openDoc={openDoc} />;
}

function SignIn() {
  const to = (route: string) => () => {
    rememberReturnTo("docs");
    goRoute(route);
  };
  return (
    <div className="rap-of-missing">
      <KindIcon kind="DOC" s={30} />
      <h1>Open your shared document</h1>
      <p>Sign in to use Docs, Sheets and Slides.</p>
      <div className="rap-of-row">
        <Btn onClick={to("login")}>Sign in</Btn>
        <Btn v="gray" onClick={to("register")}>
          Create an account
        </Btn>
      </div>
    </div>
  );
}

function Start({
  initial,
  msg,
  setMsg,
  openDoc,
}: {
  initial?: Kind;
  msg: string;
  setMsg: (m: string) => void;
  openDoc: (id: string | null, kind?: Kind) => void;
}) {
  const { user } = useAuth();
  const [q, setQ] = useState("");
  const [expanded, setExpanded] = useState(false);
  const [sort, setSort] = useState("recent");
  const [who, setWho] = useState<"all" | "mine" | "shared">("all");
  const [view, setView] = useState<"grid" | "list">("grid");
  const [busy, setBusy] = useState(false);
  const [menu, setMenu] = useState<{ d: DocSummary; x: number; y: number } | null>(null);
  const [renaming, setRenaming] = useState<DocSummary | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const list = useApi<DocSummary[]>("/documents", {
    preview: true,
    ...(initial ? { kind: initial } : {}),
    ...(q ? { q } : {}),
  });
  const kinds: Kind[] = initial ? [initial] : ["DOC", "SHEET", "SLIDES"];
  const create = async (kind: Kind, title?: string, content?: Record<string, unknown>, from?: File) => {
    if (busy) return;
    setBusy(true);
    try {
      const r = await api.post<DocFile>("/documents", {
        kind,
        title: title ?? `Untitled ${KIND_LABEL[kind].toLowerCase()}`,
        ...(content ? { content } : {}),
      });
      if (from) holdImport(r.data.id, from);
      openDoc(r.data.id, kind);
    } catch (e) {
      setMsg(extractErrorMessage(e, "Couldn’t create the file."));
      setBusy(false);
    }
  };
  const act = async (run: () => Promise<unknown>, failed: string) => {
    try {
      await run();
      list.reload();
    } catch (e) {
      setMsg(extractErrorMessage(e, failed));
    }
  };
  const rows = (list.data ?? [])
    .filter((d) => who === "all" || (d.owner_id === user?.id) === (who === "mine"))
    .sort((a, b) =>
      sort === "name"
        ? a.title.localeCompare(b.title, undefined, { numeric: true, sensitivity: "base" })
        : Date.parse(b.updated_at) - Date.parse(a.updated_at),
    );
  const actions = (d: DocSummary): Action[] => [
    { label: "Open", icon: "external", run: () => openDoc(d.id, d.kind) },
    {
      label: "Make a copy",
      icon: "layers",
      run: () =>
        void act(async () => {
          const full = await api.get<DocFile>(`/documents/${d.id}`);
          await api.post("/documents", {
            kind: d.kind,
            title: `Copy of ${d.title}`.slice(0, 255),
            content: full.data.content,
          });
        }, "Couldn’t copy this file."),
    },
    { label: "Rename", icon: "edit", off: !["OWNER", "EDIT"].includes(d.my_role), run: () => setRenaming(d) },
    {
      label: "Delete",
      icon: "trash",
      danger: true,
      line: true,
      off: d.my_role !== "OWNER",
      run: () => {
        if (window.confirm(`Delete “${d.title}”? This can’t be undone.`))
          void act(() => api.delete(`/documents/${d.id}`), "Couldn’t delete this file.");
      },
    },
  ];
  const kind1 = kinds[0];
  return (
    <div className="rap-of-start">
      <PageInsights title={initial ? `${APP_NAME[initial]} workspace` : "Your office workspace"} note="Find recent documents and create the right file for your work." stats={[
        { label: "Documents", value: rows.length, icon: "file", tone: "blue" },
        { label: "Mine", value: rows.filter((d) => d.owner_id === user?.id).length, icon: "user", tone: "green" },
        { label: "Shared", value: rows.filter((d) => d.owner_id !== user?.id).length, icon: "users", tone: "purple" },
      ]} links={[
        { label: "Open shared files", detail: "Browse project resources", icon: "folder", route: "files", tone: "blue" },
        { label: "Work together", detail: "Open team channels", icon: "message", route: "channels", tone: "green" },
      ]} />
      <header>
        {initial && <KindIcon kind={initial} s={24} />}
        <div>
          <h1>{initial ? APP_NAME[initial] : "Docs, Sheets and Slides"}</h1>
          <p>{initial ? BLURB[initial] : "Write, calculate and present with your team."}</p>
        </div>
        <label>
          <Ic n="search" s={16} />
          <span className="sr-only">Search files</span>
          <input placeholder="Search by title" value={q} onChange={(e) => setQ(e.target.value)} />
        </label>
        {initial && ACCEPT[initial] && (
          <>
            <Btn v="gray" icon="upload" disabled={busy} onClick={() => file.current?.click()}>
              Open from computer
            </Btn>
            <input
              ref={file}
              type="file"
              hidden
              accept={ACCEPT[initial]}
              aria-label={`Open a ${ACCEPT[initial]} file`}
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = "";
                if (f) void create(initial, f.name.replace(/\.[^.]+$/, "").slice(0, 255) || undefined, undefined, f);
              }}
            />
          </>
        )}
      </header>
      {msg && <Notice text={msg} onDismiss={() => setMsg("")} />}
      <section className="rap-of-new" aria-label="Create new">
        <div className="rap-of-gallery">
          <h2>Start a new {initial ? KIND_LABEL[initial].toLowerCase() : "file"}</h2>
          <button
            type="button"
            aria-expanded={expanded}
            aria-controls="office-templates"
            onClick={() => setExpanded(!expanded)}
          >
            {expanded ? "Show fewer" : "All templates"} <Gi n="caret" s={16} />
          </button>
        </div>
        <ul id="office-templates" data-expanded={expanded}>
          {kinds.map((k) => (
            <li key={k}>
              <button
                type="button"
                data-kind={k}
                disabled={busy}
                aria-label={`New ${KIND_LABEL[k].toLowerCase()}`}
                onClick={() => create(k)}
              >
                <span className="rap-of-thumb is-blank">
                  <Gi n="plus" s={40} />
                </span>
                <b>Blank {KIND_LABEL[k].toLowerCase()}</b>
              </button>
            </li>
          ))}
          {TEMPLATES.filter((t) => !initial || t.kind === initial).map((t) => (
            <li key={t.id}>
              <button
                type="button"
                data-kind={t.kind}
                disabled={busy}
                aria-label={`New ${t.title.toLowerCase()} from template`}
                title={t.blurb}
                onClick={() => create(t.kind, t.title, t.content)}
              >
                <span className="rap-of-thumb">
                  {t.kind === "SLIDES" ? (
                    <SlideView slide={(t.content as any).slides[0]} theme={(t.content as any).theme} />
                  ) : (
                    <DocArt kind={t.kind} preview={previewOf(t)} name={t.title} />
                  )}
                </span>
                <b>{t.title}</b>
                <small>{t.blurb}</small>
              </button>
            </li>
          ))}
        </ul>
      </section>
      <section className="rap-of-recent" aria-label="Recent files">
        <div className="rap-of-recent-bar">
          <h2>Recent</h2>
          <div role="group" aria-label="Show">
            {(
              [
                ["all", "All"],
                ["mine", "Owned by me"],
                ["shared", "Shared with me"],
              ] as const
            ).map(([k, l]) => (
              <button key={k} type="button" aria-pressed={who === k} onClick={() => setWho(k)}>
                {l}
              </button>
            ))}
          </div>
          <span className="rap-of-sort">
            <select aria-label="Sort recent files" value={sort} onChange={(e) => setSort(e.target.value)}>
              <option value="recent">Last modified</option>
              <option value="name">Name</option>
            </select>
            <Gi n="caret" s={14} />
          </span>
          <div role="group" aria-label="Layout" className="is-view">
            {(["grid", "list"] as const).map((v) => (
              <button
                key={v}
                type="button"
                aria-label={v === "grid" ? "Thumbnails" : "List"}
                aria-pressed={view === v}
                onClick={() => setView(v)}
              >
                <Ic n={v === "grid" ? "waffle" : "list"} s={18} />
              </button>
            ))}
          </div>
        </div>
        {!!list.error && !list.data ? (
          <ErrorState title="Couldn’t load your files" onRetry={list.reload} />
        ) : !list.data ? (
          <LoadingState text="Loading your files…" />
        ) : rows.length === 0 ? (
          <EmptyState
            icon={initial === "SHEET" ? "grid" : initial === "SLIDES" ? "play" : "file"}
            title={q ? "No matching files" : who === "shared" ? "Nothing shared with you yet" : "No files yet"}
            text={
              q
                ? "Try a different title."
                : who === "shared"
                  ? "Files other members share with you appear here."
                  : "Files you create or open appear here."
            }
            action={
              q ? (
                <Btn onClick={() => setQ("")}>Clear search</Btn>
              ) : who === "shared" ? undefined : (
                <Btn onClick={() => void create(kind1)}>New {KIND_LABEL[kind1].toLowerCase()}</Btn>
              )
            }
          />
        ) : (
          <ul className={cx("rap-of-files", view === "list" && "is-list")}>
            {rows.map((d) => (
              <li
                key={d.id}
                data-kind={d.kind}
                onContextMenu={(e) => {
                  e.preventDefault();
                  setMenu({ d, x: e.clientX, y: e.clientY });
                }}
              >
                <button type="button" aria-label={`Open ${d.title}`} onClick={() => openDoc(d.id, d.kind)}>
                  <span className="rap-of-thumb">
                    <DocArt kind={d.kind} preview={d.preview} name={d.title} />
                  </span>
                  <span className="rap-of-file-name">
                    <KindIcon kind={d.kind} s={13} />
                    <b>{d.title}</b>
                  </span>
                  <small>
                    {d.my_role === "OWNER"
                      ? "Owner"
                      : `Shared with you · ${d.my_role === "EDIT" ? "can edit" : d.my_role === "COMMENT" ? "can comment" : "can view"}`}
                    {" · "}
                    {timeAgo(d.updated_at)}
                  </small>
                </button>
                <button
                  type="button"
                  className="rap-of-act"
                  aria-label={`More for ${d.title}`}
                  aria-haspopup="menu"
                  onClick={(e) => {
                    const r = e.currentTarget.getBoundingClientRect();
                    setMenu({ d, x: r.right - 180, y: r.bottom + 4 });
                  }}
                >
                  <Ic n="more" s={18} />
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
      {menu && <Menu at={menu} label={menu.d.title} items={actions(menu.d)} onClose={() => setMenu(null)} />}
      {renaming && (
        <NameDialog
          title="Rename file"
          label="Name"
          value={renaming.title}
          action="Rename"
          onClose={() => setRenaming(null)}
          onSave={(title) =>
            void act(
              () => api.put(`/documents/${renaming.id}`, { expected_version: renaming.version, title }),
              "Couldn’t rename this file.",
            )
          }
        />
      )}
    </div>
  );
}
