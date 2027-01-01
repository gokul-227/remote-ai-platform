import { useEffect, useRef, useState } from "react";
import { useApi } from "../live";
import { CollabContext, collabColor, useCollabPresence } from "../office_collab";
import { Av, Btn, Ic, cx } from "../rap_kit";
import { ErrorState, LoadingState } from "../States";
import { useDocumentDraft } from "../useDocumentDraft";
import { DocEditor } from "./Docs";
import { Gi } from "./icons";
import { APP_NAME, KIND_LABEL, download, type DocFile, type Kind } from "./model";
import { CommentsPanel, SharePanel, VersionsPanel } from "./panels";
import { SheetEditor } from "./Sheets";
import { SlidesEditor } from "./Slides";
import { sure } from "../sure";

const KIND_ICON: Record<Kind, string> = { DOC: "file", SHEET: "grid", SLIDES: "play" };
export function KindIcon({ kind, s = 18 }: { kind: Kind; s?: number }) {
  return (
    <span className="rap-app-icon rap-of-kind" data-app={APP_NAME[kind].toLowerCase()} aria-hidden>
      <Ic n={KIND_ICON[kind]} s={s} />
    </span>
  );
}

export function OpenFile({ id, onClose }: { id: string; onClose: () => void }) {
  const q = useApi<DocFile>(`/documents/${id}`);
  if (!!q.error && !q.data)
    return (
      <div className="rap-of-missing">
        <ErrorState
          title="This file isn’t available"
          help="It may have been deleted, or you no longer have access."
          onRetry={q.reload}
        />
        <Btn v="gray" onClick={onClose}>
          Back to files
        </Btn>
      </div>
    );
  if (!q.data)
    return (
      <div className="rap-of-missing">
        <LoadingState text="Opening…" />
      </div>
    );
  return <Loaded key={q.data.id} initial={q.data} onClose={onClose} />;
}

type Panel = "" | "versions" | "share" | "comments";
const PANEL_NAME: Record<Exclude<Panel, "">, string> = {
  versions: "Version history",
  share: "Sharing options",
  comments: "Comments",
};

/** The title bar, saving, panels and presence around whichever editor the file needs. */
function Loaded({ initial, onClose }: { initial: DocFile; onClose: () => void }) {
  const canEdit = ["OWNER", "EDIT"].includes(initial.my_role);
  const { doc, dirty, status, saving, conflict, change, save, replace, draft } = useDocumentDraft(initial, canEdit);
  const [apps, setApps] = useState(false);
  const [panel, setPanel] = useState<Panel>("");
  const [proposalDirty, setProposalDirty] = useState(false);
  const [generation, setGeneration] = useState(0);
  const panelBox = useRef<HTMLElement>(null);
  const panelTrigger = useRef<HTMLElement | null>(null);
  useEffect(() => {
    if (panel) panelBox.current?.focus();
  }, [panel]);
  // Leave the full area below the top bar available for editing.
  useEffect(() => {
    document.documentElement.classList.add("rap-of-open");
    return () => document.documentElement.classList.remove("rap-of-open");
  }, []);
  const togglePanel = (next: Panel) => {
    if (next && panel !== next) {
      panelTrigger.current = document.activeElement as HTMLElement;
      setPanel(next);
    } else {
      setPanel("");
      panelTrigger.current?.focus();
    }
  };
  const recoverDraft = () =>
    download(
      new Blob([JSON.stringify({ kind: doc.kind, ...draft() }, null, 2)], { type: "application/json" }),
      `${doc.title}-draft.json`,
    );
  const collab = useCollabPresence(doc.id);
  const failed = dirty && !saving && !conflict && status !== "Unsaved changes";
  const newer = (collab.version ?? doc.version) > doc.version;
  const restored = (d: DocFile) => {
    replace(d);
    setGeneration((n) => n + 1);
  };
  const editor = {
    doc,
    editable: canEdit,
    onChange: (content: any) => change({ content }),
    openPanel: (p: Exclude<Panel, "">) => {
      if (panel !== p) togglePanel(p);
    },
  };
  const leave = async () => {
    if (
      !(dirty || proposalDirty) ||
      (await sure("Leave with unsaved changes?", "Leave", "Download your document or proposal draft first to keep a copy."))
    )
      onClose();
  };
  return (
    <div
      className="rap-of"
      data-kind={doc.kind}
      data-apps={apps}
      onKeyDown={(e) => {
        if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") {
          e.preventDefault();
          if (canEdit && !proposalDirty) void save();
        }
      }}
    >
      <header className="rap-of-head">
        <button
          type="button"
          className="rap-of-act"
          title="Workplace apps"
          aria-label="Workplace apps"
          aria-expanded={apps}
          onClick={() => setApps(!apps)}
        >
          <Ic n="waffle" s={20} />
        </button>
        <button
          type="button"
          className="rap-of-back"
          title={`Back to ${APP_NAME[doc.kind]}`}
          aria-label={`Back to ${APP_NAME[doc.kind]}`}
          onClick={leave}
        >
          <KindIcon kind={doc.kind} s={20} />
        </button>
        <div className="rap-of-name">
          <label className="sr-only" htmlFor="doc-title">
            Title
          </label>
          <input
            id="doc-title"
            key={generation}
            title={canEdit ? "Rename" : undefined}
            defaultValue={doc.title}
            readOnly={!canEdit || proposalDirty}
            maxLength={255}
            onChange={(e) => change({ title: e.target.value || "Untitled" })}
            onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
          />
          <span aria-live="polite">{status || (canEdit ? `Version ${doc.version}` : "View only")}</span>
        </div>
        {collab.members.length > 0 && (
          <span className="rap-of-people" role="group" aria-label={`Here now: ${collab.members.length}`}>
            {collab.members.slice(0, 4).map((m) => (
              <span
                key={m.user_id}
                title={`${m.is_me ? "You" : m.name || "Member"}${!m.is_me && m.cursor?.cell ? `, at ${m.cursor.cell}` : ""}`}
                style={{ borderColor: collabColor(m.user_id) }}
              >
                <Av name={m.name || "Member"} s={28} />
              </span>
            ))}
            {collab.members.length > 4 && <b>+{collab.members.length - 4}</b>}
          </span>
        )}
        <span className="rap-of-acts">
          {(
            [
              ["comments", "Comments", "comment"],
              ["versions", "History", "history"],
            ] as const
          ).map(([key, label, icon]) => (
            <button
              key={key}
              type="button"
              className="rap-of-act"
              aria-label={label}
              title={label}
              aria-pressed={panel === key}
              onClick={() => togglePanel(key)}
            >
              <Gi n={icon} s={20} />
            </button>
          ))}
          {canEdit && (
            <Btn v="gray" disabled={saving || conflict || proposalDirty} onClick={save}>
              Save
            </Btn>
          )}
          {doc.my_role === "OWNER" && (
            <Btn icon="users" onClick={() => togglePanel("share")}>
              Share
            </Btn>
          )}
        </span>
      </header>
      {(conflict || newer || failed || !canEdit) && (
        <div className="rap-of-banner" role="status" data-tone={conflict || failed ? "warn" : "info"}>
          <span>
            {conflict
              ? "Someone saved a newer version. Your draft is preserved here; download it before reopening the file."
              : newer
                ? "A newer version is available. Download any pending draft, then reopen this file."
                : !canEdit
                  ? `You have ${doc.my_role.toLowerCase()} access. Changes can’t be saved.`
                  : "Changes are pending. Keep this file open until saved, or download your draft."}
          </span>
          {(dirty || conflict) && (
            <Btn sm v="gray" onClick={recoverDraft}>
              Download draft
            </Btn>
          )}
        </div>
      )}
      <CollabContext.Provider value={{ others: collab.others, setCursor: collab.setCursor }}>
        <div className={cx("rap-of-body", panel && "has-panel")}>
          <div className="rap-of-editor" key={generation}>
            {doc.kind === "DOC" && (
              <DocEditor
                {...editor}
                dirty={dirty || saving || conflict}
                onProposalChange={setProposalDirty}
                onReviewed={restored}
              />
            )}
            {doc.kind === "SHEET" && <SheetEditor {...editor} />}
            {doc.kind === "SLIDES" && <SlidesEditor {...editor} />}
          </div>
          {panel && (
            <aside
              ref={panelBox}
              tabIndex={-1}
              className="rap-of-side"
              aria-label={PANEL_NAME[panel]}
              onKeyDown={(e) => {
                if (e.key === "Escape" && !e.defaultPrevented) togglePanel("");
              }}
            >
              <header>
                <h2>{panel === "share" ? `Share this ${KIND_LABEL[doc.kind].toLowerCase()}` : PANEL_NAME[panel]}</h2>
                <button type="button" className="rap-of-act" aria-label="Close panel" onClick={() => togglePanel("")}>
                  <Gi n="close" s={20} />
                </button>
              </header>
              {panel === "versions" && (
                <VersionsPanel
                  id={doc.id}
                  version={doc.version}
                  canRestore={canEdit && !dirty && !saving && !proposalDirty}
                  onRestored={restored}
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
