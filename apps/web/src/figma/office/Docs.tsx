import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { EditorContent, useEditor, useEditorState, type Editor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { Highlight } from "@tiptap/extension-highlight";
import { Image as Picture } from "@tiptap/extension-image";
import { TaskItem, TaskList } from "@tiptap/extension-list";
import { Subscript } from "@tiptap/extension-subscript";
import { Superscript } from "@tiptap/extension-superscript";
import { TableKit } from "@tiptap/extension-table";
import { TextAlign } from "@tiptap/extension-text-align";
import { TextStyleKit } from "@tiptap/extension-text-style";
import { CharacterCount, Placeholder } from "@tiptap/extensions";
import api, { extractErrorMessage } from "@/lib/api";
import { safeHref } from "../live";
import { RemoteCursors, cursorsKey, useCollab } from "../office_collab";
import { Btn, Notice, inputCls } from "../rap_kit";
import { FindText, PageBreak, Pages, ParaFormat, findState, pageBox, readPage, type PageSetup } from "./docs_ext";
import { buildDocx, reviewText } from "./docs_io";
import { Gi } from "./icons";
import { takeImport } from "./io";
import { MAX_CONTENT, download, pictureData, printNode, type DocFile, type EditorProps } from "./model";
import {
  Choices,
  ColorPop,
  FONTS,
  Group,
  Pick,
  Pop,
  Ribbon,
  Rows,
  Tool,
  Zoom,
  fontName,
  type RibbonTab,
} from "./ribbon";
import { sure } from "../sure";

const SIZES = [8, 9, 10, 11, 12, 14, 16, 18, 20, 24, 28, 36, 48, 72];
/** Font sizes are shown in points, as in Word, and kept in pixels. */
const toPx = (pt: number) => `${Math.round((pt / 0.75) * 100) / 100}px`;
const STYLES: [string, string][] = [
  ["p", "Normal"],
  ["h1", "Heading 1"],
  ["h2", "Heading 2"],
  ["h3", "Heading 3"],
  ["h4", "Heading 4"],
  ["quote", "Quote"],
  ["code", "Code"],
];
const SYMBOLS = [..."—–…•·×÷±≈≠≤≥√∞°%‰€£¥₹$¢©®™§¶†←→↑↓↔✓✗★☆♥“”‘’«»¿¡½¼¾²³µΩπΣΔαβ"];

interface DocProps extends EditorProps {
  dirty: boolean;
  onReviewed: (d: DocFile) => void;
  onProposalChange: (dirty: boolean) => void;
}

const bodyOf = (content: any) =>
  Object.fromEntries(Object.entries(content ?? {}).filter(([k]) => k !== "_office_review" && k !== "_page"));

export function DocEditor({ doc, editable, onChange, dirty, onReviewed, onProposalChange, openPanel }: DocProps) {
  const [ribbon, setRibbon] = useState("home");
  const [page, setPage] = useState<PageSetup>(() => readPage(doc.content?._page));
  const [layoutChoice, setWeb] = useState<boolean | null>(null);
  // Phones show the text at screen width; pages come back on wider screens.
  const [narrow, setNarrow] = useState(() => window.matchMedia?.("(max-width: 900px)").matches ?? false);
  useEffect(() => {
    const mq = window.matchMedia?.("(max-width: 900px)");
    if (!mq) return;
    const on = () => setNarrow(mq.matches);
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  const [outline, setOutline] = useState(() => typeof window !== "undefined" && window.innerWidth >= 1400);
  const [ruler, setRuler] = useState(true);
  const [spell, setSpell] = useState(true);
  const [finding, setFinding] = useState(false);
  const [zoom, setZoom] = useState(100);
  const [error, setError] = useState("");
  const [pages, setPages] = useState({ n: 1, left: 0 });
  const [tracking, setTracking] = useState(false);
  const [proposal, setProposal] = useState<any>(null);
  const [note, setNote] = useState("");
  const [reviewBusy, setReviewBusy] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const picture = useRef<HTMLInputElement>(null);
  const desk = useRef<HTMLDivElement>(null);
  const sheet = useRef<HTMLDivElement>(null);
  const box = pageBox(page);
  const flow = layoutChoice ?? narrow;
  useEffect(() => {
    onProposalChange(!!proposal);
    return () => onProposalChange(false);
  }, [proposal, onProposalChange]);
  useEffect(() => {
    if (!proposal) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [proposal]);
  useEffect(() => {
    const el = desk.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => setNarrow(el.clientWidth > 0 && el.clientWidth < 700));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const touched = useRef(false);
  const { others, setCursor } = useCollab();
  const whole = (editor: Editor, now = page) => {
    const plain = now.size === "a4" && !now.landscape && now.margin === "normal";
    return { ...editor.getJSON(), ...(!plain && { _page: now }) };
  };
  const emit = (editor: Editor, now = page) =>
    tracking ? setProposal(whole(editor, now)) : onChange(whole(editor, now));
  const addPicture = async (editor: Editor, f: File) => {
    try {
      const p = await pictureData(f);
      if (JSON.stringify(editor.getJSON()).length + p.src.length > MAX_CONTENT * 0.95)
        throw new Error("This document is full. Remove a picture before you add another.");
      const k = Math.min(1, (box.w - box.m * 2) / p.width, 560 / p.width);
      editor
        .chain()
        .focus()
        .setImage({
          src: p.src,
          alt: f.name.replace(/\.[^.]+$/, ""),
          width: Math.round(p.width * k),
          height: Math.round(p.height * k),
        })
        .run();
    } catch (e) {
      setError((e as Error).message);
    }
  };
  const extensions = useMemo(
    () => [
      StarterKit.configure({ link: { openOnClick: false, protocols: ["mailto"] } }),
      TextStyleKit.configure({ lineHeight: false }),
      TextAlign.configure({ types: ["heading", "paragraph"] }),
      Highlight.configure({ multicolor: true }),
      Subscript,
      Superscript,
      TaskList,
      TaskItem.configure({ nested: true }),
      TableKit.configure({ table: { resizable: true } }),
      Picture.configure({
        allowBase64: true,
        resize: { enabled: true, minWidth: 40, minHeight: 40, alwaysPreserveAspectRatio: true },
      }),
      CharacterCount,
      Placeholder.configure({ placeholder: "Start writing…" }),
      PageBreak,
      ParaFormat,
      FindText,
      RemoteCursors,
      Pages,
    ],
    [],
  );
  const editor = useEditor({
    extensions,
    content: bodyOf(doc.content),
    editable: editable && !reviewBusy,
    immediatelyRender: false,
    onSelectionUpdate: ({ editor }) =>
      setCursor({ anchor: editor.state.selection.anchor, head: editor.state.selection.head }),
    // Opening a file can tidy its content; only what a person does counts as a change.
    onUpdate: ({ editor }) => touched.current && emit(editor),
    editorProps: {
      attributes: { class: "rap-doc", "aria-label": "Document body", role: "textbox", "aria-multiline": "true" },
    },
  });
  useEffect(() => {
    if (!editor || editor.isDestroyed) return;
    Object.assign(editor.storage.pages, {
      on: !flow,
      h: box.h,
      m: box.m,
      report: (n: number, left: number) => setPages((p) => (p.n === n && p.left === left ? p : { n, left })),
    });
    editor.storage.pages.nudge();
  }, [editor, flow, box.h, box.m, box.w]);
  useEffect(() => {
    if (!editor || editor.isDestroyed) return;
    editor.view.dispatch(editor.state.tr.setMeta(cursorsKey, others).setMeta("addToHistory", false));
  }, [editor, others]);
  useEffect(() => {
    editor?.view.dom.setAttribute("spellcheck", String(spell));
  }, [editor, spell]);
  const openWord = async (ed: Editor, f: File) => {
    if (!editable) return;
    try {
      const mammoth = await import("mammoth");
      const { value } = await mammoth.convertToHtml({ arrayBuffer: await f.arrayBuffer() });
      ed.commands.setContent(value, { emitUpdate: false });
      emit(ed);
      if (JSON.stringify(ed.getJSON()).length > MAX_CONTENT * 0.95)
        setError("This Word file has large pictures. Remove some of them, or it can’t be saved here.");
    } catch {
      setError("This Word file can’t be opened. Check that it is a .docx file.");
    }
  };
  useEffect(() => {
    if (!editor) return;
    const f = takeImport(doc.id);
    if (f) queueMicrotask(() => void openWord(editor, f));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editor]);
  const setup = (patch: Partial<PageSetup>) => {
    const next = { ...page, ...patch };
    setPage(next);
    if (editor) emit(editor, next);
  };
  const reviewAction = async (path: string, body: any) => {
    setReviewBusy(true);
    try {
      const r = await api.post<DocFile>(path, body);
      onReviewed(r.data);
    } catch (e) {
      setError(extractErrorMessage(e, "Review could not be saved. Your proposal remains here."));
    } finally {
      setReviewBusy(false);
    }
  };
  const reviews: any[] = doc.content?._office_review ?? [];
  const waiting = reviews.filter((r) => r.status === "pending").length;
  if (!editor) return <p className="rap-of-missing">Loading editor…</p>;
  const exportDocx = async () => {
    try {
      download(await buildDocx(editor.getJSON(), page, doc.title), `${doc.title}.docx`);
    } catch {
      setError("Couldn’t make the Word file. Try again.");
    }
  };
  return (
    <div
      className="rap-of-app"
      onPointerDownCapture={() => (touched.current = true)}
      onKeyDownCapture={() => (touched.current = true)}
      onKeyDown={(e) => {
        const mod = e.ctrlKey || e.metaKey;
        if (mod && e.key.toLowerCase() === "f") {
          e.preventDefault();
          setFinding(true);
        }
      }}
    >
      <DocRibbon
        editor={editor}
        editable={editable && !reviewBusy}
        tab={ribbon}
        onTab={setRibbon}
        page={page}
        setup={setup}
        view={{
          web: flow,
          setWeb,
          narrow,
          outline,
          setOutline,
          ruler,
          setRuler,
          spell,
          setSpell,
          setZoom,
          fit: () => fitWidth(),
        }}
        find={() => setFinding(!finding)}
        finding={finding}
        addPicture={() => picture.current?.click()}
        openPanel={openPanel}
        review={{
          tracking,
          disabled: !editable || dirty || reviewBusy || !!proposal,
          toggle: () => setTracking(!tracking),
          waiting,
        }}
        file={[
          { label: "Open .docx", icon: "upload", off: !editable, run: () => file.current?.click() },
          { label: "Export as Word (.docx)", icon: "download", run: () => void exportDocx() },
          {
            label: "Print or save as PDF",
            icon: "file",
            run: () => {
              const { w, h, m } = box;
              if (sheet.current) printNode(sheet.current, `size: ${w / 96}in ${h / 96}in; margin: ${m / 96}in`);
            },
          },
          { label: "Version history", icon: "history", line: true, run: () => openPanel("versions") },
          { label: "Share", icon: "users", off: doc.my_role !== "OWNER", run: () => openPanel("share") },
        ]}
      />
      <input
        ref={file}
        type="file"
        accept=".docx"
        hidden
        aria-label="Import a Word document"
        onChange={async (e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (
            f &&
            (editor.isEmpty ||
              (await sure("Replace this document with the file?", "Replace", "You can undo this.", true)))
          )
            void openWord(editor, f);
        }}
      />
      <input
        ref={picture}
        type="file"
        hidden
        accept="image/png,image/jpeg,image/webp,image/gif"
        aria-label="Choose a picture"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) void addPicture(editor, f);
        }}
      />
      {error && <Notice text={error} onDismiss={() => setError("")} />}
      {(tracking || reviews.length > 0) && (
        <section className="rap-of-review" aria-label="Track changes and review">
          {tracking && (
            <div className="rap-of-row">
              <b>Tracking changes</b>
              <input
                className={inputCls}
                aria-label="Review note"
                maxLength={2000}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Describe what you are changing"
              />
              <Btn
                sm
                disabled={!proposal || reviewBusy}
                onClick={() =>
                  reviewAction(`/documents/${doc.id}/review`, {
                    expected_version: doc.version,
                    content: proposal,
                    note,
                  })
                }
              >
                Submit for review
              </Btn>
              <Btn
                sm
                v="gray"
                disabled={reviewBusy}
                onClick={() => {
                  editor.commands.setContent(bodyOf(doc.content), { emitUpdate: false });
                  setPage(readPage(doc.content?._page));
                  setProposal(null);
                  setTracking(false);
                }}
              >
                Discard proposal draft
              </Btn>
              {!!proposal && (
                <Btn
                  sm
                  v="gray"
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
            </div>
          )}
          {reviews.map((r) => (
            <details key={r.id} open={r.status === "pending" && waiting === 1}>
              <summary>
                <span data-status={r.status}>{r.status}</span> <b>{r.author || "Member"}</b>{" "}
                {r.note || "proposed changes"}
              </summary>
              <div className="rap-of-compare">
                <div>
                  <b>Now</b>
                  <pre>{reviewText(r.before)}</pre>
                </div>
                <div>
                  <b>Proposed</b>
                  <pre>{reviewText(r.after)}</pre>
                </div>
              </div>
              {r.status === "pending" && editable && (
                <div className="rap-of-row">
                  {(["accept", "reject"] as const).map((decision) => (
                    <Btn
                      sm
                      key={decision}
                      v={decision === "accept" ? "primary" : "gray"}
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
      )}
      <div className="rap-of-writing">
        {outline && !narrow && <Outline editor={editor} onClose={() => setOutline(false)} />}
        <div className="rap-of-desk" ref={desk} data-flow={flow}>
          {finding && <FindBar editor={editor} editable={editable} onClose={() => setFinding(false)} />}
          {ruler && !flow && <Ruler w={box.w} m={box.m} zoom={zoom} />}
          <div
            ref={sheet}
            className="rap-of-sheet"
            onPasteCapture={(e) => {
              const f = [...e.clipboardData.files].find((x) => x.type.startsWith("image/"));
              if (!f || !editable || e.clipboardData.types.includes("text/html")) return;
              e.preventDefault();
              e.stopPropagation();
              void addPicture(editor, f);
            }}
            onDropCapture={(e) => {
              const f = [...e.dataTransfer.files].find((x) => x.type.startsWith("image/"));
              if (!f || !editable) return;
              e.preventDefault();
              e.stopPropagation();
              void addPicture(editor, f);
            }}
            style={
              flow
                ? { zoom: zoom / 100 }
                : ({
                    width: box.w,
                    minHeight: box.h,
                    zoom: zoom / 100,
                    "--rap-m": `${box.m}px`,
                    "--rap-left": `${pages.left}px`,
                  } as CSSProperties)
            }
            onClick={(e) => e.target === e.currentTarget && editor.commands.focus("end")}
          >
            <EditorContent editor={editor} />
          </div>
        </div>
      </div>
      <DocStatus
        editor={editor}
        toggleLayout={() => setWeb(!flow)}
        pages={flow ? 0 : pages.n}
        pageHeight={box.h * (zoom / 100)}
        desk={desk}
        zoom={zoom}
        setZoom={setZoom}
      />
    </div>
  );
  function fitWidth() {
    if (flow) return setZoom(100);
    const w = desk.current?.clientWidth;
    if (w) setZoom(Math.max(50, Math.min(200, Math.floor(((w - 48) / box.w) * 10) * 10)));
  }
}

function Ruler({ w, m, zoom }: { w: number; m: number; zoom: number }) {
  const cm = 96 / 2.54;
  return (
    <div className="rap-of-ruler" style={{ width: w, zoom: zoom / 100 }} aria-hidden>
      <span style={{ left: 0, width: m }} />
      <span style={{ right: 0, width: m }} />
      {Array.from({ length: Math.floor((w - m) / cm) }, (_, i) => (
        <i key={i} style={{ left: m + i * cm }}>
          {i || ""}
        </i>
      ))}
    </div>
  );
}

function DocStatus({
  editor,
  pages,
  toggleLayout,
  pageHeight,
  desk,
  zoom,
  setZoom,
}: {
  editor: Editor;
  pages: number;
  toggleLayout: () => void;
  pageHeight: number;
  desk: React.RefObject<HTMLDivElement | null>;
  zoom: number;
  setZoom: (z: number) => void;
}) {
  const counts = useEditorState({
    editor,
    selector: ({ editor }) => {
      const { from, to, empty } = editor.state.selection;
      const words = (t: string) => t.split(/\s+/).filter(Boolean).length;
      return {
        words: editor.storage.characterCount.words(),
        chars: editor.storage.characterCount.characters(),
        picked: empty ? 0 : words(editor.state.doc.textBetween(from, to, " ", " ")),
      };
    },
  });
  const [now, setNow] = useState(1);
  useEffect(() => {
    const el = desk.current;
    if (!el) return;
    const on = () => setNow(Math.floor((el.scrollTop + el.clientHeight / 3) / (pageHeight + 24)) + 1);
    on();
    el.addEventListener("scroll", on, { passive: true });
    return () => el.removeEventListener("scroll", on);
  }, [desk, pageHeight]);
  const n = (v: number, one: string) => `${v.toLocaleString("en-US")} ${one}${v === 1 ? "" : "s"}`;
  return (
    <footer className="rap-of-status">
      {pages > 0 && (
        <span>
          Page {Math.min(now, pages)} of {pages}
        </span>
      )}
      <span>
        {counts.picked ? `${counts.picked} of ` : ""}
        {n(counts.words, "word")}
      </span>
      <span className="is-wide">{n(counts.chars, "character")}</span>
      <i />
      <button
        type="button"
        onClick={toggleLayout}
        aria-label={pages ? "Switch to web layout" : "Switch to print layout"}
        title={pages ? "Switch to web layout" : "Switch to print layout"}
      >
        <Gi n={pages ? "weblayout" : "page"} s={16} />
      </button>
      <Zoom value={zoom} onChange={setZoom} />
    </footer>
  );
}

function Outline({ editor, onClose }: { editor: Editor; onClose: () => void }) {
  const heads = useEditorState({
    editor,
    selector: ({ editor }) => {
      const out: { pos: number; level: number; text: string; on: boolean }[] = [];
      const at = editor.state.selection.from;
      editor.state.doc.forEach((node, pos) => {
        if (node.type.name === "heading" && node.textContent.trim())
          out.push({ pos, level: node.attrs.level, text: node.textContent, on: false });
      });
      const now = out.filter((h) => h.pos < at).pop();
      if (now) now.on = true;
      return out;
    },
  });
  return (
    <nav className="rap-of-outline" aria-label="Headings">
      <header>
        <h2>Headings</h2>
        <button type="button" className="rap-of-act" aria-label="Close headings" onClick={onClose}>
          <Gi n="close" s={16} />
        </button>
      </header>
      {heads.length ? (
        <ul>
          {heads.map((h) => (
            <li key={h.pos}>
              <button
                type="button"
                aria-current={h.on ? "true" : undefined}
                style={{ paddingLeft: 10 + (h.level - 1) * 14 }}
                onClick={() => {
                  editor.commands.focus(h.pos + 1);
                  (editor.view.nodeDOM(h.pos) as HTMLElement | null)?.scrollIntoView({
                    block: "start",
                    behavior: "smooth",
                  });
                }}
              >
                {h.text}
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p>Headings in your document appear here. Choose a heading style on the Home tab.</p>
      )}
    </nav>
  );
}

function FindBar({ editor, editable, onClose }: { editor: Editor; editable: boolean; onClose: () => void }) {
  const [what, setWhat] = useState("");
  const [by, setBy] = useState("");
  const hits = useEditorState({
    editor,
    selector: ({ editor }) => {
      const s = findState(editor);
      return { n: s?.hits.length ?? 0, i: s?.index ?? 0 };
    },
  });
  useEffect(() => () => void (editor.isDestroyed || editor.commands.setFind("")), [editor]);
  const show = (index: number, query = what) => {
    editor.commands.setFind(query, index);
    requestAnimationFrame(() =>
      editor.view.dom.querySelector(".rap-find.is-now")?.scrollIntoView?.({ block: "center", behavior: "smooth" }),
    );
  };
  const replace = (every: boolean) => {
    const s = findState(editor);
    if (!s?.hits.length) return;
    const tr = editor.state.tr;
    for (const h of every ? [...s.hits].reverse() : [s.hits[s.index]]) {
      if (by) tr.insertText(by, h.from, h.to);
      else tr.delete(h.from, h.to);
    }
    editor.view.dispatch(tr);
  };
  return (
    <form
      className="rap-of-find"
      aria-label="Find and replace"
      onSubmit={(e) => {
        e.preventDefault();
        show(hits.i + 1);
      }}
      onKeyDown={(e) => {
        if (e.key !== "Escape") return;
        e.stopPropagation();
        onClose();
        editor.commands.focus();
      }}
    >
      <input
        autoFocus
        aria-label="Find"
        placeholder="Find"
        value={what}
        onChange={(e) => {
          setWhat(e.target.value);
          show(0, e.target.value);
        }}
      />
      <span aria-live="polite">{what ? (hits.n ? `${hits.i + 1} of ${hits.n}` : "No results") : ""}</span>
      <button type="button" aria-label="Previous result" disabled={!hits.n} onClick={() => show(hits.i - 1)}>
        <Gi n="up" s={16} />
      </button>
      <button type="submit" aria-label="Next result" disabled={!hits.n}>
        <Gi n="down" s={16} />
      </button>
      {editable && (
        <>
          <input
            aria-label="Replace with"
            placeholder="Replace with"
            value={by}
            onChange={(e) => setBy(e.target.value)}
          />
          <button type="button" className="is-word" disabled={!hits.n} onClick={() => replace(false)}>
            Replace
          </button>
          <button type="button" className="is-word" disabled={!hits.n} onClick={() => replace(true)}>
            All
          </button>
        </>
      )}
      <button type="button" aria-label="Close find" onClick={onClose}>
        <Gi n="close" s={16} />
      </button>
    </form>
  );
}

function DocRibbon({
  editor,
  editable,
  tab,
  onTab,
  page,
  setup,
  view,
  find,
  finding,
  addPicture,
  openPanel,
  review,
  file,
}: {
  editor: Editor;
  editable: boolean;
  tab: string;
  onTab: (t: string) => void;
  page: PageSetup;
  setup: (p: Partial<PageSetup>) => void;
  view: {
    web: boolean;
    narrow: boolean;
    setWeb: (v: boolean) => void;
    outline: boolean;
    setOutline: (v: boolean) => void;
    ruler: boolean;
    setRuler: (v: boolean) => void;
    spell: boolean;
    setSpell: (v: boolean) => void;
    setZoom: (v: number) => void;
    fit: () => void;
  };
  find: () => void;
  finding: boolean;
  addPicture: () => void;
  openPanel: EditorProps["openPanel"];
  review: { tracking: boolean; disabled: boolean; toggle: () => void; waiting: number };
  file: React.ComponentProps<typeof Ribbon>["file"];
}) {
  const s = useEditorState({
    editor,
    selector: ({ editor: e }) => {
      const style = e.getAttributes("textStyle");
      const block = e.isActive("heading") ? e.getAttributes("heading") : e.getAttributes("paragraph");
      const level = e.isActive("heading") ? Number(block.level) : 0;
      return {
        undo: e.can().undo(),
        redo: e.can().redo(),
        b: e.isActive("bold"),
        i: e.isActive("italic"),
        u: e.isActive("underline"),
        s: e.isActive("strike"),
        sub: e.isActive("subscript"),
        sup: e.isActive("superscript"),
        code: e.isActive("code"),
        link: (e.getAttributes("link").href as string | undefined) ?? "",
        font: fontName(style.fontFamily) ?? "",
        size: style.fontSize ? String(Math.round(parseFloat(style.fontSize) * 0.75 * 10) / 10) : "",
        color: (style.color as string | undefined) ?? null,
        mark: (e.getAttributes("highlight").color as string | undefined) ?? null,
        bullet: e.isActive("bulletList"),
        number: e.isActive("orderedList"),
        task: e.isActive("taskList"),
        align: (block.textAlign as string | undefined) ?? "left",
        spacing: (block.spacing as string | undefined) ?? "",
        table: e.isActive("table"),
        style: level
          ? `h${Math.min(4, level)}`
          : e.isActive("codeBlock")
            ? "code"
            : e.isActive("blockquote")
              ? "quote"
              : "p",
        default: level ? [30, 22.5, 18, 15, 15, 15][level - 1] * 0.75 : 11,
      };
    },
  });
  const off = !editable;
  const run = useCallback(
    (f: (c: ReturnType<Editor["chain"]>) => ReturnType<Editor["chain"]>) => () => void f(editor.chain().focus()).run(),
    [editor],
  );
  const setStyle = (v: string) => {
    const c = editor.chain().focus();
    if (v === "quote") (s.style === "quote" ? c : c.clearNodes()).toggleBlockquote().run();
    else if (v === "code") c.toggleCodeBlock().run();
    else if (v === "p") c.clearNodes().run();
    else
      (s.style === "quote" || s.style === "code" ? c.clearNodes() : c).setHeading({ level: Number(v[1]) as 1 }).run();
  };
  const size = (by: number) => {
    const now = Number(s.size) || Math.round(s.default);
    const next = by > 0 ? (SIZES.find((n) => n > now) ?? 72) : ([...SIZES].reverse().find((n) => n < now) ?? 8);
    editor.chain().focus().setFontSize(toPx(next)).run();
  };
  const tabs: RibbonTab[] = [
    {
      key: "home",
      label: "Home",
      body: (
        <>
          <Group label="Undo">
            <Rows
              a={<Tool label="Undo" icon="undo" keys="Ctrl+Z" disabled={off || !s.undo} on={run((c) => c.undo())} />}
              b={<Tool label="Redo" icon="redo" keys="Ctrl+Y" disabled={off || !s.redo} on={run((c) => c.redo())} />}
            />
          </Group>
          <Group label="Font">
            <Rows
              a={
                <>
                  <Pick
                    label="Font"
                    width={150}
                    disabled={off}
                    value={FONTS.find(([, n]) => n === s.font)?.[0] ?? (s.font || "")}
                    options={FONTS}
                    onPick={(v) => (v ? run((c) => c.setFontFamily(v)) : run((c) => c.unsetFontFamily()))()}
                  />
                  <Pick
                    label="Font size"
                    disabled={off}
                    value={s.size || String(Math.round(s.default))}
                    options={SIZES.map((n) => [String(n), String(n)])}
                    onPick={(v) => run((c) => c.setFontSize(toPx(Number(v))))()}
                  />
                  <Tool label="Larger text" disabled={off} on={() => size(1)}>
                    <b className="is-grow">A</b>
                  </Tool>
                  <Tool label="Smaller text" disabled={off} on={() => size(-1)}>
                    <b className="is-shrink">A</b>
                  </Tool>
                </>
              }
              b={
                <>
                  <Tool label="Bold" keys="Ctrl+B" active={s.b} disabled={off} on={run((c) => c.toggleBold())}>
                    <b>B</b>
                  </Tool>
                  <Tool label="Italic" keys="Ctrl+I" active={s.i} disabled={off} on={run((c) => c.toggleItalic())}>
                    <i>I</i>
                  </Tool>
                  <Tool
                    label="Underline"
                    keys="Ctrl+U"
                    active={s.u}
                    disabled={off}
                    on={run((c) => c.toggleUnderline())}
                  >
                    <u>U</u>
                  </Tool>
                  <Tool label="Strikethrough" active={s.s} disabled={off} on={run((c) => c.toggleStrike())}>
                    <s>S</s>
                  </Tool>
                  <Tool
                    label="Subscript"
                    active={s.sub}
                    disabled={off}
                    on={run((c) => c.unsetSuperscript().toggleSubscript())}
                  >
                    <span className="rap-of-script" data-script="sub" aria-hidden="true" />
                  </Tool>
                  <Tool
                    label="Superscript"
                    active={s.sup}
                    disabled={off}
                    on={run((c) => c.unsetSubscript().toggleSuperscript())}
                  >
                    <span className="rap-of-script" data-script="sup" aria-hidden="true" />
                  </Tool>
                  <ColorPop
                    label="Highlight colour"
                    none="No highlight"
                    value={s.mark}
                    face={<Gi n="highlight" s={16} />}
                    disabled={off}
                    onPick={(color) =>
                      (color ? run((c) => c.setHighlight({ color })) : run((c) => c.unsetHighlight()))()
                    }
                  />
                  <ColorPop
                    label="Text colour"
                    none="Automatic"
                    value={s.color}
                    face={<b>A</b>}
                    disabled={off}
                    onPick={(color) => (color ? run((c) => c.setColor(color)) : run((c) => c.unsetColor()))()}
                  />
                  <Tool label="Clear formatting" icon="clear" disabled={off} on={run((c) => c.unsetAllMarks())} />
                </>
              }
            />
          </Group>
          <Group label="Paragraph">
            <Rows
              a={
                <>
                  <Tool
                    label="Bulleted list"
                    icon="bullets"
                    active={s.bullet}
                    disabled={off}
                    on={run((c) => c.toggleBulletList())}
                  />
                  <Tool
                    label="Numbered list"
                    icon="numbers"
                    active={s.number}
                    disabled={off}
                    on={run((c) => c.toggleOrderedList())}
                  />
                  <Tool
                    label="Checklist"
                    icon="tasks"
                    active={s.task}
                    disabled={off}
                    on={run((c) => c.toggleTaskList())}
                  />
                  <Tool label="Decrease indent" icon="outdent" disabled={off} on={run((c) => c.changeIndent(-1))} />
                  <Tool label="Increase indent" icon="indent" disabled={off} on={run((c) => c.changeIndent(1))} />
                </>
              }
              b={
                <>
                  {(["left", "center", "right", "justify"] as const).map((a) => (
                    <Tool
                      key={a}
                      label={a === "justify" ? "Justify" : `Align ${a}`}
                      icon={a}
                      active={s.align === a}
                      disabled={off}
                      on={run((c) => c.setTextAlign(a))}
                    />
                  ))}
                  <Pop label="Line spacing" icon="spacing" disabled={off}>
                    {(close) => (
                      <Choices
                        value={s.spacing}
                        items={["", "1", "1.15", "1.5", "2", "2.5"].map((v) => ({ value: v, label: v || "Default" }))}
                        onPick={(v) => {
                          close();
                          run((c) => c.setLineSpacing(v || null))();
                        }}
                      />
                    )}
                  </Pop>
                </>
              }
            />
          </Group>
          <Group label="Styles">
            <div className="rap-of-styles">
              {STYLES.map(([key, name]) => (
                <button
                  key={key}
                  type="button"
                  data-style={key}
                  aria-label={name}
                  aria-pressed={s.style === key}
                  disabled={off}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => setStyle(key)}
                >
                  {name}
                </button>
              ))}
            </div>
          </Group>
          <Group label="Editing">
            <Tool label="Find and replace" text="Find" icon="find" keys="Ctrl+F" big active={finding} on={find} />
          </Group>
        </>
      ),
    },
    {
      key: "insert",
      label: "Insert",
      body: (
        <>
          <Group label="Pages">
            <Tool
              label="Page break"
              text="Page break"
              icon="pagebreak"
              keys="Ctrl+Enter"
              big
              disabled={off}
              on={run((c) => c.setPageBreak())}
            />
          </Group>
          <Group label="Tables">
            <TablePop
              disabled={off}
              onPick={(rows, cols) => run((c) => c.insertTable({ rows, cols, withHeaderRow: true }))()}
            />
          </Group>
          <Group label="Pictures">
            <Tool label="Insert picture" text="Picture" icon="picture" big disabled={off} on={addPicture} />
          </Group>
          <Group label="Links">
            <LinkPop
              href={s.link}
              disabled={off}
              onSet={(href) => {
                if (!href) return run((c) => c.extendMarkRange("link").unsetLink())();
                if (editor.state.selection.empty && !s.link)
                  return run((c) =>
                    c.insertContent({ type: "text", text: href, marks: [{ type: "link", attrs: { href } }] }),
                  )();
                run((c) => c.extendMarkRange("link").setLink({ href }))();
              }}
            />
            <Tool label="Comment" text="Comment" icon="comment" big on={() => openPanel("comments")} />
          </Group>
          <Group label="Text">
            <Rows
              a={
                <Tool
                  label="Insert today’s date"
                  text="Date"
                  icon="date"
                  disabled={off}
                  on={run((c) =>
                    c.insertContent(
                      new Date().toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" }),
                    ),
                  )}
                />
              }
              b={
                <Tool
                  label="Divider"
                  text="Divider"
                  icon="divider"
                  disabled={off}
                  on={run((c) => c.setHorizontalRule())}
                />
              }
            />
            <Rows
              a={
                <Tool
                  label="Code block"
                  text="Code block"
                  icon="code"
                  active={s.style === "code"}
                  disabled={off}
                  on={run((c) => c.toggleCodeBlock())}
                />
              }
              b={
                <Tool
                  label="Quote block"
                  text="Quote"
                  icon="quote"
                  active={s.style === "quote"}
                  disabled={off}
                  on={() => setStyle("quote")}
                />
              }
            />
            <Pop label="Symbol" text="Symbol" icon="symbol" big disabled={off} width={268}>
              {(close) => (
                <div className="rap-of-symbols">
                  {SYMBOLS.map((ch) => (
                    <button
                      key={ch}
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => {
                        close();
                        run((c) => c.insertContent(ch))();
                      }}
                    >
                      {ch}
                    </button>
                  ))}
                </div>
              )}
            </Pop>
          </Group>
        </>
      ),
    },
    {
      key: "layout",
      label: "Layout",
      body: (
        <>
          <Group label="Page setup">
            <Pop label="Margins" text="Margins" icon="margins" big disabled={off}>
              {(close) => (
                <Choices
                  value={page.margin}
                  items={[
                    { value: "normal", label: "Normal (2.5 cm)" },
                    { value: "narrow", label: "Narrow (1.3 cm)" },
                    { value: "wide", label: "Wide (3.8 cm)" },
                  ]}
                  onPick={(margin) => {
                    close();
                    setup({ margin: margin as PageSetup["margin"] });
                  }}
                />
              )}
            </Pop>
            <Pop label="Orientation" text="Orientation" icon="orientation" big disabled={off}>
              {(close) => (
                <Choices
                  value={page.landscape ? "landscape" : "portrait"}
                  items={[
                    { value: "portrait", label: "Portrait" },
                    { value: "landscape", label: "Landscape" },
                  ]}
                  onPick={(v) => {
                    close();
                    setup({ landscape: v === "landscape" });
                  }}
                />
              )}
            </Pop>
            <Pop label="Paper size" text="Size" icon="size" big disabled={off}>
              {(close) => (
                <Choices
                  value={page.size}
                  items={[
                    { value: "a4", label: "A4 (21 × 29.7 cm)" },
                    { value: "letter", label: "Letter (8.5 × 11 in)" },
                    { value: "legal", label: "Legal (8.5 × 14 in)" },
                  ]}
                  onPick={(v) => {
                    close();
                    setup({ size: v as PageSetup["size"] });
                  }}
                />
              )}
            </Pop>
            <Tool
              label="Break page here"
              text="Break"
              icon="pagebreak"
              big
              disabled={off}
              on={run((c) => c.setPageBreak())}
            />
          </Group>
          <Group label="Paragraph">
            <Rows
              a={
                <Tool
                  label="Indent more"
                  text="Indent more"
                  icon="indent"
                  disabled={off}
                  on={run((c) => c.changeIndent(1))}
                />
              }
              b={
                <Tool
                  label="Indent less"
                  text="Indent less"
                  icon="outdent"
                  disabled={off}
                  on={run((c) => c.changeIndent(-1))}
                />
              }
            />
          </Group>
        </>
      ),
    },
    {
      key: "review",
      label: review.waiting ? `Review (${review.waiting})` : "Review",
      body: (
        <>
          <Group label="Tracking">
            <Tool
              label={review.tracking ? "Stop tracking" : "Track changes"}
              text={review.tracking ? "Stop tracking" : "Track changes"}
              icon="track"
              big
              active={review.tracking}
              disabled={review.disabled}
              on={review.toggle}
            />
          </Group>
          <Group label="Comments">
            <Tool label="Show comments" text="Comments" icon="comment" big on={() => openPanel("comments")} />
          </Group>
          <Group label="Check">
            <Tool
              label="Check spelling while typing"
              text="Spelling"
              icon="spell"
              big
              active={view.spell}
              on={() => view.setSpell(!view.spell)}
            />
          </Group>
          <Group label="Versions">
            <Tool label="Show version history" text="History" icon="history" big on={() => openPanel("versions")} />
          </Group>
          <p className="rap-of-hint">
            With tracking on, your edits become a proposal. The owner or an editor accepts or rejects it.
          </p>
        </>
      ),
    },
    {
      key: "view",
      label: "View",
      body: (
        <>
          <Group label="Views">
            <Tool
              label="Print layout"
              text="Print layout"
              icon="page"
              big
              active={!view.web}
              on={() => view.setWeb(false)}
            />
            <Tool
              label="Web layout"
              text="Web layout"
              icon="weblayout"
              big
              active={view.web}
              on={() => view.setWeb(true)}
            />
          </Group>
          <Group label="Show">
            <Tool
              label="Headings pane"
              text="Headings"
              icon="outline"
              big
              active={!view.narrow && view.outline}
              disabled={view.narrow}
              on={() => view.setOutline(!view.outline)}
            />
            <Tool
              label="Ruler"
              text="Ruler"
              icon="ruler"
              big
              active={!view.web && view.ruler}
              disabled={view.web}
              on={() => view.setRuler(!view.ruler)}
            />
          </Group>
          <Group label="Zoom">
            <Tool label="Zoom to 100%" text="100%" icon="zoomin" big on={() => view.setZoom(100)} />
            <Tool label="Fit page width" text="Page width" icon="fit" big on={view.fit} />
          </Group>
        </>
      ),
    },
  ];
  if (s.table)
    tabs.push({
      key: "table",
      label: "Table",
      context: true,
      body: (
        <>
          <Group label="Rows">
            <Tool
              label="Add row above"
              text="Above"
              icon="rowabove"
              big
              disabled={off}
              on={run((c) => c.addRowBefore())}
            />
            <Tool
              label="Add row below"
              text="Below"
              icon="rowbelow"
              big
              disabled={off}
              on={run((c) => c.addRowAfter())}
            />
            <Tool label="Delete row" text="Delete" icon="rowdelete" big disabled={off} on={run((c) => c.deleteRow())} />
          </Group>
          <Group label="Columns">
            <Tool
              label="Add column left"
              text="Left"
              icon="colleft"
              big
              disabled={off}
              on={run((c) => c.addColumnBefore())}
            />
            <Tool
              label="Add column right"
              text="Right"
              icon="colright"
              big
              disabled={off}
              on={run((c) => c.addColumnAfter())}
            />
            <Tool
              label="Delete column"
              text="Delete"
              icon="coldelete"
              big
              disabled={off}
              on={run((c) => c.deleteColumn())}
            />
          </Group>
          <Group label="Cells">
            <Tool label="Merge cells" text="Merge" icon="merge" big disabled={off} on={run((c) => c.mergeCells())} />
            <Tool label="Split cell" text="Split" icon="split" big disabled={off} on={run((c) => c.splitCell())} />
            <Tool
              label="Heading row"
              text="Heading row"
              icon="header"
              big
              disabled={off}
              on={run((c) => c.toggleHeaderRow())}
            />
          </Group>
          <Group label="Table">
            <Tool
              label="Delete table"
              text="Delete table"
              icon="trash"
              big
              disabled={off}
              on={run((c) => c.deleteTable())}
            />
          </Group>
        </>
      ),
    });
  return <Ribbon tabs={tabs} active={tab} onTab={onTab} file={file} />;
}

function TablePop({ disabled, onPick }: { disabled: boolean; onPick: (rows: number, cols: number) => void }) {
  const [over, setOver] = useState<[number, number]>([0, 0]);
  return (
    <Pop label="Insert table" text="Table" icon="table" big disabled={disabled}>
      {(close) => (
        <div className="rap-of-tablepick">
          <p>{over[0] ? `${over[1]} × ${over[0]} table` : "Choose a size"}</p>
          <div>
            {Array.from({ length: 48 }, (_, i) => {
              const [r, c] = [Math.floor(i / 8) + 1, (i % 8) + 1];
              return (
                <button
                  key={i}
                  type="button"
                  aria-label={`${c} columns, ${r} rows`}
                  data-on={r <= over[0] && c <= over[1] ? "" : undefined}
                  onMouseEnter={() => setOver([r, c])}
                  onFocus={() => setOver([r, c])}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    close();
                    onPick(r, c);
                  }}
                />
              );
            })}
          </div>
        </div>
      )}
    </Pop>
  );
}

function LinkPop({ href, disabled, onSet }: { href: string; disabled: boolean; onSet: (href: string) => void }) {
  return (
    <Pop label="Link" text="Link" icon="link" big disabled={disabled} width={300}>
      {(close) => <LinkForm href={href} close={close} onSet={onSet} />}
    </Pop>
  );
}
function LinkForm({ href, close, onSet }: { href: string; close: () => void; onSet: (href: string) => void }) {
  const [url, setUrl] = useState(href);
  const [bad, setBad] = useState(false);
  return (
    <form
      className="grid gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        const raw = url.trim();
        const full = /^(https?:\/\/|mailto:)/i.test(raw)
          ? raw
          : /^[^\s@/]+@[^\s@/]+\.\w+$/.test(raw)
            ? `mailto:${raw}`
            : `https://${raw}`;
        const safe = full.startsWith("mailto:") ? full : safeHref(full);
        if (!raw || !safe) return setBad(true);
        close();
        onSet(safe);
      }}
    >
      <label className="rap-of-popfield">
        Web address or email
        <input
          autoFocus
          aria-invalid={bad}
          placeholder="https://"
          value={url}
          onChange={(e) => {
            setUrl(e.target.value);
            setBad(false);
          }}
        />
      </label>
      {bad && <p role="alert">Enter a web address such as https://example.com.</p>}
      <div className="rap-of-row">
        <Btn sm>{href ? "Change link" : "Add link"}</Btn>
        {href && (
          <button
            type="button"
            className="rap-fl-new"
            onClick={() => {
              close();
              onSet("");
            }}
          >
            Remove link
          </button>
        )}
      </div>
    </form>
  );
}
