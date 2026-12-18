import { Extension, Node, mergeAttributes, type Editor } from "@tiptap/react";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { Decoration, DecorationSet, type EditorView } from "@tiptap/pm/view";

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    pageBreak: { setPageBreak: () => ReturnType };
    paraFormat: {
      setLineSpacing: (v: string | null) => ReturnType;
      changeIndent: (by: 1 | -1) => ReturnType;
    };
    findText: { setFind: (query: string, index?: number) => ReturnType };
  }
  interface Storage {
    pages: PagesStorage;
  }
}

/** "Start a new page here", like Ctrl+Enter in Word. */
export const PageBreak = Node.create({
  name: "pageBreak",
  group: "block",
  atom: true,
  selectable: true,
  parseHTML: () => [{ tag: "div[data-page-break]" }],
  renderHTML: ({ HTMLAttributes }) => ["div", mergeAttributes(HTMLAttributes, { "data-page-break": "" })],
  addCommands() {
    return {
      setPageBreak:
        () =>
        ({ chain }) =>
          chain()
            .insertContent([{ type: "pageBreak" }, { type: "paragraph" }])
            .run(),
    };
  },
  addKeyboardShortcuts() {
    return { "Mod-Enter": () => this.editor.commands.setPageBreak() };
  },
});

/** Line spacing and indentation of paragraphs and headings. */
export const ParaFormat = Extension.create({
  name: "paraFormat",
  addGlobalAttributes() {
    return [
      {
        types: ["paragraph", "heading"],
        attributes: {
          spacing: {
            default: null,
            parseHTML: (el) => (/^[\d.]+$/.test(el.style.lineHeight) ? el.style.lineHeight : null),
            renderHTML: (a) => (a.spacing ? { style: `line-height: ${a.spacing}` } : {}),
          },
          indent: {
            default: 0,
            parseHTML: (el) => Math.min(8, Number(el.getAttribute("data-indent")) || 0),
            renderHTML: (a) => (a.indent ? { "data-indent": a.indent, style: `margin-left: ${a.indent * 36}px` } : {}),
          },
        },
      },
    ];
  },
  addCommands() {
    return {
      setLineSpacing:
        (spacing) =>
        ({ commands }) =>
          ["paragraph", "heading"].map((t) => commands.updateAttributes(t, { spacing })).some(Boolean),
      changeIndent:
        (by) =>
        ({ editor, chain, tr, state, dispatch }) => {
          for (const item of ["listItem", "taskItem"])
            if (editor.isActive(item))
              return by > 0 ? chain().sinkListItem(item).run() : chain().liftListItem(item).run();
          let done = false;
          state.doc.nodesBetween(state.selection.from, state.selection.to, (node, pos) => {
            if (!["paragraph", "heading"].includes(node.type.name)) return;
            const indent = Math.max(0, Math.min(8, (node.attrs.indent ?? 0) + by));
            if (indent !== node.attrs.indent) (tr.setNodeAttribute(pos, "indent", indent), (done = true));
          });
          if (done) dispatch?.(tr);
          return done;
        },
    };
  },
});

/* ---------------- Find ---------------- */

const findKey = new PluginKey<{
  query: string;
  index: number;
  hits: { from: number; to: number }[];
  set: DecorationSet;
}>("rapFind");
export const findState = (editor: Editor) => findKey.getState(editor.state);
function search(doc: any, query: string) {
  const hits: { from: number; to: number }[] = [];
  const q = query.toLowerCase();
  if (!q) return hits;
  doc.descendants((node: any, pos: number) => {
    if (!node.isTextblock) return;
    // Anything that is not text counts as one character, so positions stay right.
    const text = node.textBetween(0, node.content.size, "\u0000", "\uFFFC").toLowerCase();
    for (let i = text.indexOf(q); i >= 0; i = text.indexOf(q, i + q.length))
      hits.push({ from: pos + 1 + i, to: pos + 1 + i + q.length });
    return false;
  });
  return hits;
}
export const FindText = Extension.create({
  name: "findText",
  addCommands() {
    return {
      setFind:
        (query, index = 0) =>
        ({ tr, dispatch }) => {
          dispatch?.(tr.setMeta(findKey, { query, index }).setMeta("addToHistory", false));
          return true;
        },
    };
  },
  addProseMirrorPlugins() {
    const build = (doc: any, query: string, index: number) => {
      const hits = search(doc, query);
      const i = hits.length ? ((index % hits.length) + hits.length) % hits.length : 0;
      return {
        query,
        index: i,
        hits,
        set: DecorationSet.create(
          doc,
          hits.map((h, k) => Decoration.inline(h.from, h.to, { class: k === i ? "rap-find is-now" : "rap-find" })),
        ),
      };
    };
    return [
      new Plugin({
        key: findKey,
        state: {
          init: (_, s) => build(s.doc, "", 0),
          apply(tr, old) {
            const m = tr.getMeta(findKey) as { query: string; index: number } | undefined;
            if (m) return build(tr.doc, m.query, m.index);
            return tr.docChanged ? build(tr.doc, old.query, old.index) : old;
          },
        },
        props: { decorations: (state) => findKey.getState(state)?.set },
      }),
    ];
  },
});

/* ---------------- Pages ---------------- */

export interface PageSetup {
  size: "a4" | "letter" | "legal";
  landscape: boolean;
  margin: "normal" | "narrow" | "wide";
}
export const PAGE_SIZES = { a4: [794, 1123], letter: [816, 1056], legal: [816, 1344] } as const;
export const MARGINS = { normal: 96, narrow: 48, wide: 144 } as const;
export const DEFAULT_PAGE: PageSetup = { size: "a4", landscape: false, margin: "normal" };
export function readPage(raw: any): PageSetup {
  return {
    size: raw?.size in PAGE_SIZES ? raw.size : "a4",
    landscape: !!raw?.landscape,
    margin: raw?.margin in MARGINS ? raw.margin : "normal",
  };
}
export function pageBox(p: PageSetup) {
  const [a, b] = PAGE_SIZES[p.size];
  return { w: p.landscape ? b : a, h: p.landscape ? a : b, m: MARGINS[p.margin] };
}

const GAP = 24;
export interface Block {
  pos: number;
  height: number;
  above: number;
  below: number;
  /** How far the block's left edge is from the text area's, for items of a list. */
  inset: number;
  breaks?: boolean;
  /** Headings stay on the page of the text they introduce. */
  keep?: boolean;
}
export interface Gap {
  pos: number;
  /** White space that fills the page before the gap. */
  rest: number;
  inset: number;
  page: number;
}
/** Decide which blocks start a new page. A block taller than a page simply runs on. */
export function splitPages(blocks: Block[], room: number): { gaps: Gap[]; pages: number; left: number } {
  const gaps: Gap[] = [];
  let y = 0;
  let below = 0;
  let force = false;
  let pages = 1;
  /** Height used before each block, to start a page at an earlier heading. */
  const before: { y: number; below: number }[] = [];
  for (let i = 0; i < blocks.length; i++) {
    const b = blocks[i];
    before[i] = { y, below };
    const space = y === 0 ? b.above : Math.max(below, b.above);
    if (i > 0 && (force || (y > 0 && y + space + b.height > room + 0.5))) {
      // Take the headings just above along, unless they already start this page.
      let at = i;
      while (!force && at > 1 && blocks[at - 1].keep && before[at - 1].y > 0) at--;
      const from = before[at];
      pages++;
      gaps.push({
        pos: blocks[at].pos,
        rest: Math.max(0, Math.round(room - from.y - from.below)),
        inset: blocks[at].inset,
        page: pages,
      });
      y = 0;
      below = 0;
      force = false;
      before[at] = { y, below };
      if (at < i) {
        i = at - 1;
        continue;
      }
      y = b.above + b.height;
    } else y += space + b.height;
    // A block longer than a page leaves the rest of its last page.
    while (y > room + 0.5 && room > 0 && b.height > room) {
      y -= room;
      pages++;
    }
    below = b.below;
    force = !!b.breaks;
  }
  return { gaps, pages, left: Math.max(0, Math.round(room - y)) };
}

const pagesKey = new PluginKey<{ set: DecorationSet; sign: string }>("rapPages");
/** Set by the editor screen; `nudge` draws the pages again after a change. */
export interface PagesStorage {
  on: boolean;
  h: number;
  m: number;
  report: (pages: number, left: number) => void;
  nudge: () => void;
}
function readBlocks(view: EditorView): Block[] {
  const out: Block[] = [];
  const base = view.dom.getBoundingClientRect();
  const scale = view.dom.offsetWidth ? base.width / view.dom.offsetWidth : 1;
  const textLeft = base.left + (parseFloat(getComputedStyle(view.dom).paddingLeft) || 0) * scale;
  const add = (pos: number, type: string, list?: { first: boolean; last: boolean; above: number; below: number }) => {
    const el = view.nodeDOM(pos) as HTMLElement | null;
    if (!el?.getBoundingClientRect) return;
    const r = el.getBoundingClientRect();
    const css = getComputedStyle(el);
    const [above, below] = [parseFloat(css.marginTop) || 0, parseFloat(css.marginBottom) || 0];
    out.push({
      pos,
      height: r.height / scale,
      above: Math.max(above, list?.first ? list.above : 0),
      below: Math.max(below, list?.last ? list.below : 0),
      inset: list ? (r.left - textLeft) / scale : 0,
      breaks: type === "pageBreak",
      keep: type === "heading",
    });
  };
  view.state.doc.forEach((node, pos) => {
    if (!/List$/.test(node.type.name)) return add(pos, node.type.name);
    const el = view.nodeDOM(pos) as HTMLElement | null;
    const css = el ? getComputedStyle(el) : null;
    node.forEach((_li, off, i) =>
      add(pos + 1 + off, "item", {
        first: i === 0,
        last: i === node.childCount - 1,
        above: parseFloat(css?.marginTop ?? "") || 0,
        below: parseFloat(css?.marginBottom ?? "") || 0,
      }),
    );
  });
  return out;
}
export const Pages = Extension.create<object, PagesStorage>({
  name: "pages",
  addStorage: () => ({ on: false, h: 0, m: 0, report: () => undefined, nudge: () => undefined }),
  addProseMirrorPlugins() {
    const storage = this.storage;
    return [
      new Plugin({
        key: pagesKey,
        state: {
          init: () => ({ set: DecorationSet.empty, sign: "" }),
          apply: (tr, old) =>
            (tr.getMeta(pagesKey) as { set: DecorationSet; sign: string } | undefined) ??
            (tr.docChanged ? { set: old.set.map(tr.mapping, tr.doc), sign: "" } : old),
        },
        props: { decorations: (state) => pagesKey.getState(state)?.set },
        view(view) {
          let frame = 0;
          const run = () => {
            frame = 0;
            if (view.isDestroyed) return;
            const { on, h, m, report } = storage;
            const measured = on && view.dom.offsetHeight > 0;
            const { gaps, pages, left } = measured
              ? splitPages(readBlocks(view), h - m * 2)
              : { gaps: [] as Gap[], pages: 1, left: 0 };
            const sign = gaps.map((g) => `${g.pos}:${g.rest}:${Math.round(g.inset)}:${g.page}`).join("|") + `/${m}`;
            if (sign !== pagesKey.getState(view.state)?.sign) {
              const set = DecorationSet.create(
                view.state.doc,
                gaps.map((g) =>
                  Decoration.widget(
                    g.pos,
                    () => {
                      const el = document.createElement("div");
                      el.className = "rap-doc-gap";
                      el.contentEditable = "false";
                      el.setAttribute("aria-hidden", "true");
                      el.style.height = `${g.rest + m + GAP + m}px`;
                      el.style.marginLeft = `${-m - g.inset}px`;
                      el.style.marginRight = `${-m}px`;
                      const band = document.createElement("span");
                      band.style.top = `${g.rest + m}px`;
                      band.style.height = `${GAP}px`;
                      el.appendChild(band);
                      return el;
                    },
                    { side: -1, key: `${g.pos}:${g.rest}:${g.inset}:${m}` },
                  ),
                ),
              );
              view.dispatch(view.state.tr.setMeta(pagesKey, { set, sign }).setMeta("addToHistory", false));
            }
            report(pages, left);
          };
          const soon = () => {
            if (!frame) frame = requestAnimationFrame(run);
          };
          storage.nudge = soon;
          const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(soon);
          ro?.observe(view.dom);
          view.dom.addEventListener("load", soon, true);
          soon();
          return {
            update: (_v, before) => {
              if (before.doc !== view.state.doc) soon();
            },
            destroy: () => {
              cancelAnimationFrame(frame);
              ro?.disconnect();
              view.dom.removeEventListener("load", soon, true);
            },
          };
        },
      }),
    ];
  },
});
