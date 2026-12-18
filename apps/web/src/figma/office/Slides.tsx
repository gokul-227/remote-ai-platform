import { useEffect, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from "react";
import { Menu, type Action } from "../files/parts";
import { Notice } from "../rap_kit";
import { useHistory } from "./history";
import { reviewTab } from "./ReviewTab";
import { Gi } from "./icons";
import { download, pictureData, printNode, uid, MAX_CONTENT, type EditorProps } from "./model";
import { Presenter } from "./Presenter";
import { ColorPop, Group, Pick, Pop, Ribbon, Rows, Tool, Zoom, type RibbonTab } from "./ribbon";
import { buildPptx } from "./slides_io";
import {
  LAYOUTS,
  SlideView,
  THEMES,
  isCover,
  themeOf,
  type Field,
  type Item,
  type ItemKind,
  type Layout,
  type Slide,
} from "./SlideView";

type Deck = { slides: Slide[]; theme?: string };
const SHAPES: [ItemKind, string][] = [
  ["rect", "Rectangle"],
  ["round", "Rounded rectangle"],
  ["ellipse", "Oval"],
  ["triangle", "Triangle"],
  ["line", "Line"],
  ["arrow", "Arrow"],
];
const HINT: Record<Field, string> = {
  title: "Click to add a title",
  body: "Click to add text",
  body2: "Click to add text",
};
const FIELD_LABEL: Record<Field, string> = {
  title: "Slide title",
  body: "Slide text, one point per line",
  body2: "Second column, one point per line",
};

function ShapeGlyph({ type }: { type: ItemKind }) {
  return (
    <span className="rap-of-shape" data-type={type} aria-hidden>
      {(type === "line" || type === "arrow") && <Gi n={type === "line" ? "divider" : "redo"} s={18} />}
    </span>
  );
}

export function SlidesEditor({ doc, editable, onChange, openPanel }: EditorProps) {
  const deck = useHistory<Deck>(() => ({
    slides: doc.content?.slides?.length ? doc.content.slides : [{ title: "", body: "", layout: "cover" }],
    theme: doc.content?.theme,
  }));
  const { slides, theme } = deck.value;
  const [index, setI] = useState(0);
  const i = Math.min(index, slides.length - 1);
  const s = slides[i];
  const [tab, setTab] = useState("home");
  const [sel, setSel] = useState<string | null>(null);
  const [show, setShow] = useState<null | { from: number; notes: boolean }>(null);
  const [sorter, setSorter] = useState(false);
  const [notesOpen, setNotesOpen] = useState(true);
  function toggleNotes() {
    setNotesOpen(sorter || !notesOpen);
    setSorter(false);
  }
  const [zoom, setZoom] = useState(100);
  const [error, setError] = useState("");
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  const [dragging, setDragging] = useState<number | null>(null);
  const current = useRef<HTMLButtonElement>(null);
  const presentButton = useRef<HTMLButtonElement>(null);
  const picture = useRef<HTMLInputElement>(null);
  const printable = useRef<HTMLDivElement>(null);
  const [printing, setPrinting] = useState(false);
  useEffect(() => {
    if (!printing || !printable.current) return;
    printNode(printable.current, "size: 13.333in 7.5in; margin: 0");
    setPrinting(false);
  }, [printing]);
  const returning = useRef(false);
  const item = s.items?.find((x) => x.id === sel) ?? null;
  useEffect(() => {
    if (show) return;
    current.current?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
    if (returning.current) {
      returning.current = false;
      presentButton.current?.focus();
    }
  }, [i, show]);

  const save = (next: Deck) =>
    onChange({ ...doc.content, slides: next.slides, ...(next.theme && { theme: next.theme }) });
  const update = (next: Partial<Deck>, tag = "") => {
    if (!editable) return;
    save(deck.set({ ...deck.value, ...next }, tag));
  };
  const step = (v: Deck | null) => {
    if (!v) return;
    save(v);
    setSel(null);
  };
  const patch = (p: Partial<Slide>, tag = "") =>
    update({ slides: slides.map((x, k) => (k === i ? { ...x, ...p } : x)) }, tag && `${tag}:${i}`);
  const open = (k: number) => {
    setI(k);
    setSel(null);
  };
  const add = (layout: Layout = "bullets") => {
    update({ slides: [...slides.slice(0, i + 1), { title: "", body: "", layout }, ...slides.slice(i + 1)] });
    open(i + 1);
  };
  const copySlide = () => {
    const copy: Slide = { ...s, items: s.items?.map((x) => ({ ...x, id: uid() })) };
    update({ slides: [...slides.slice(0, i + 1), copy, ...slides.slice(i + 1)] });
    open(i + 1);
  };
  const removeSlide = () => {
    if (slides.length < 2) return;
    update({ slides: slides.filter((_, k) => k !== i) });
    open(Math.max(0, i - 1));
  };
  const moveSlide = (from: number, to: number) => {
    if (to < 0 || to >= slides.length || from === to) return;
    const next = [...slides];
    next.splice(to, 0, ...next.splice(from, 1));
    update({ slides: next });
    open(to);
  };

  /* Objects on the slide */
  const setItems = (items: Item[], tag = "") => patch({ items }, tag);
  const setItem = (p: Partial<Item>, tag = "") =>
    setItems(
      (s.items ?? []).map((x) => (x.id === sel ? { ...x, ...p } : x)),
      tag && `${tag}:${sel}`,
    );
  const insert = (x: Partial<Item> & { type: ItemKind }) => {
    const next: Item = { id: uid(), x: 440, y: 260, w: 400, h: 200, ...x };
    setItems([...(s.items ?? []), next]);
    setSel(next.id);
    setTab("object");
  };
  const removeItem = () => {
    setItems((s.items ?? []).filter((x) => x.id !== sel));
    setSel(null);
  };
  const copyItem = () => item && insert({ ...item, id: uid(), x: item.x + 24, y: item.y + 24 });
  const restack = (front: boolean) => {
    if (!item) return;
    const rest = (s.items ?? []).filter((x) => x.id !== sel);
    setItems(front ? [...rest, item] : [item, ...rest]);
  };
  const addPicture = async (file: File) => {
    try {
      const p = await pictureData(file);
      if (JSON.stringify(deck.value).length + p.src.length > MAX_CONTENT * 0.95)
        throw new Error("This presentation is full. Remove a picture before you add another.");
      const k = Math.min(1, 640 / p.width, 420 / p.height);
      const [w, h] = [Math.round(p.width * k), Math.round(p.height * k)];
      insert({
        type: "image",
        src: p.src,
        alt: file.name.replace(/\.[^.]+$/, ""),
        w,
        h,
        x: (1280 - w) / 2,
        y: (720 - h) / 2,
      });
    } catch (e) {
      setError((e as Error).message);
    }
  };
  const grab = (e: ReactPointerEvent, id: string, corner: string | null) => {
    if ((e.target as HTMLElement).tagName === "TEXTAREA") return;
    e.stopPropagation();
    if (!editable) return;
    setSel(id);
    if (tab !== "object") setTab("object");
    const start = s.items?.find((x) => x.id === id);
    const stage = (e.currentTarget as HTMLElement).closest(".rap-sl-stage");
    if (!start || !stage) return;
    e.preventDefault();
    const unit = 1280 / (stage.getBoundingClientRect().width || 1280);
    const tag = `drag:${uid()}`;
    const base = slides;
    const move = (m: PointerEvent) => {
      const dx = Math.round((m.clientX - e.clientX) * unit);
      const dy = Math.round((m.clientY - e.clientY) * unit);
      const n = { ...start };
      if (!corner) {
        n.x = Math.max(40 - n.w, Math.min(1240, start.x + dx));
        n.y = Math.max(40 - n.h, Math.min(680, start.y + dy));
      } else {
        if (corner.includes("e")) n.w = Math.max(24, start.w + dx);
        if (corner.includes("s")) n.h = Math.max(12, start.h + dy);
        if (corner.includes("w")) {
          n.w = Math.max(24, start.w - dx);
          n.x = start.x + start.w - n.w;
        }
        if (corner.includes("n")) {
          n.h = Math.max(12, start.h - dy);
          n.y = start.y + start.h - n.h;
        }
        // Pictures keep their shape.
        if (start.type === "image") {
          n.h = Math.round((n.w * start.h) / start.w);
          if (corner.includes("n")) n.y = start.y + start.h - n.h;
        }
      }
      update(
        {
          slides: base.map((x, k) => (k === i ? { ...x, items: x.items?.map((y) => (y.id === id ? n : y)) } : x)),
        },
        tag,
      );
    };
    const end = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", end);
      window.removeEventListener("pointercancel", end);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", end);
    window.addEventListener("pointercancel", end);
  };
  const field = (f: Field, style: CSSProperties, bullets: boolean) => {
    const value = s[f] ?? "";
    return (
      <div className="rap-sl-edit" style={style}>
        {value ? (
          bullets ? (
            <ul aria-hidden className="rap-sl-text">
              {value.split("\n").map((l, k) => (
                <li key={k}>{l}</li>
              ))}
            </ul>
          ) : (
            <span aria-hidden className="rap-sl-text">
              {value}
            </span>
          )
        ) : (
          <span aria-hidden className="rap-sl-hint">
            {editable ? HINT[f] : ""}
          </span>
        )}
        <textarea
          aria-label={FIELD_LABEL[f]}
          data-bullets={bullets}
          value={value}
          readOnly={!editable}
          onFocus={() => setSel(null)}
          onChange={(e) =>
            patch({ [f]: f === "title" ? e.target.value.replace(/\n/g, " ") : e.target.value }, `text-${f}`)
          }
          onKeyDown={(e) => {
            if (f === "title" && e.key === "Enter") e.currentTarget.blur();
          }}
          onBlur={deck.seal}
        />
      </div>
    );
  };

  const exportPptx = async () => {
    try {
      const pptx = await buildPptx(slides, theme);
      download((await pptx.write({ outputType: "blob" })) as Blob, `${doc.title}.pptx`);
    } catch {
      setError("Couldn’t make the PowerPoint file. Try again.");
    }
  };
  const present = (from: number, notes = false) => setShow({ from, notes });
  if (show)
    return (
      <Presenter
        slides={slides}
        theme={theme}
        start={show.from}
        withNotes={show.notes}
        onExit={() => {
          returning.current = true;
          setShow(null);
        }}
      />
    );

  const off = !editable;
  const t = themeOf(theme);
  const layoutPop = (label: string, icon: string, on: (l: Layout) => void, big = true) => (
    <Pop label={label} icon={icon} text={label} big={big} disabled={off} width={420}>
      {(close) => (
        <div className="rap-of-layouts">
          {LAYOUTS.map(([key, name]) => (
            <button
              key={key}
              type="button"
              aria-pressed={label === "Layout" && (s.layout ?? "bullets") === key}
              onClick={() => {
                on(key);
                close();
              }}
            >
              <SlideView
                theme={theme}
                slide={{
                  layout: key,
                  title: key === "section" ? "Section" : "Title",
                  body: key === "cover" || key === "section" ? "Subtitle" : "First point\nSecond point",
                  body2: "Third point\nFourth point",
                }}
              />
              {name}
            </button>
          ))}
        </div>
      )}
    </Pop>
  );
  const tabs: RibbonTab[] = [
    {
      key: "home",
      label: "Home",
      body: (
        <>
          <Group label="Undo">
            <Rows
              a={
                <Tool
                  label="Undo"
                  icon="undo"
                  keys="Ctrl+Z"
                  disabled={off || !deck.canUndo}
                  on={() => step(deck.undo())}
                />
              }
              b={
                <Tool
                  label="Redo"
                  icon="redo"
                  keys="Ctrl+Y"
                  disabled={off || !deck.canRedo}
                  on={() => step(deck.redo())}
                />
              }
            />
          </Group>
          <Group label="Slides">
            <Tool label="Add slide" text="Add slide" icon="newslide" big disabled={off} on={() => add()} />
            {layoutPop("Layout", "layout", (layout) => patch({ layout }))}
            <Rows
              a={<Tool label="Duplicate slide" text="Duplicate" icon="duplicate" disabled={off} on={copySlide} />}
              b={
                <Tool
                  label="Delete slide"
                  text="Delete"
                  icon="trash"
                  disabled={off || slides.length < 2}
                  on={removeSlide}
                />
              }
            />
            <Rows
              a={
                <Tool
                  label="Move up"
                  text="Move up"
                  icon="up"
                  disabled={off || i === 0}
                  on={() => moveSlide(i, i - 1)}
                />
              }
              b={
                <Tool
                  label="Move down"
                  text="Move down"
                  icon="down"
                  disabled={off || i === slides.length - 1}
                  on={() => moveSlide(i, i + 1)}
                />
              }
            />
          </Group>
          <Group label="Add">
            <Tool
              label="Text box"
              text="Text box"
              icon="textbox"
              big
              disabled={off}
              on={() => insert({ type: "text", text: "Text", h: 80 })}
            />
            <Tool
              label="Picture"
              text="Picture"
              icon="picture"
              big
              disabled={off}
              on={() => picture.current?.click()}
            />
          </Group>
          <Group label="Show">
            <Tool label="Start slide show" text="Start show" icon="play" big on={() => present(i)} />
          </Group>
        </>
      ),
    },
    {
      key: "insert",
      label: "Insert",
      body: (
        <>
          <Group label="Slides">{layoutPop("New slide", "newslide", add)}</Group>
          <Group label="Pictures">
            <Tool
              label="Insert picture"
              text="Picture"
              icon="picture"
              big
              disabled={off}
              on={() => picture.current?.click()}
            />
          </Group>
          <Group label="Text">
            <Tool
              label="Insert text box"
              text="Text box"
              icon="textbox"
              big
              disabled={off}
              on={() => insert({ type: "text", text: "Text", h: 80 })}
            />
          </Group>
          <Group label="Shapes">
            {SHAPES.map(([type, name]) => (
              <Tool
                key={type}
                label={name}
                text={name.replace(" rectangle", "")}
                big
                disabled={off}
                on={() =>
                  insert({
                    type,
                    ...(type === "line" || type === "arrow" ? { h: 30 } : type === "ellipse" ? { w: 260, h: 260 } : {}),
                  })
                }
              >
                <ShapeGlyph type={type} />
              </Tool>
            ))}
          </Group>
        </>
      ),
    },
    {
      key: "design",
      label: "Design",
      body: (
        <>
          <Group label="Themes">
            <div className="rap-of-themes">
              {Object.entries(THEMES).map(([key, th]) => (
                <button
                  key={key}
                  type="button"
                  aria-label={`${th.name} theme`}
                  title={th.name}
                  aria-pressed={(theme ?? "classic") === key}
                  disabled={off}
                  onClick={() => update({ theme: key })}
                >
                  <SlideView theme={key} slide={{ title: th.name, body: "Text", layout: "bullets" }} />
                </button>
              ))}
            </div>
          </Group>
          <Group label="Background">
            <Rows
              a={
                <ColorPop
                  label="Background colour"
                  none="Use the theme"
                  value={s.bg ?? (isCover(s) ? t.cover : t.bg)}
                  face={<Gi n="theme" />}
                  disabled={off}
                  onPick={(bg) => patch({ bg })}
                />
              }
              b={
                <Tool
                  label="Use this background on all slides"
                  text="Apply to all"
                  disabled={off}
                  on={() => update({ slides: slides.map((x) => ({ ...x, bg: s.bg })) })}
                />
              }
            />
          </Group>
        </>
      ),
    },
    {
      key: "transitions",
      label: "Transitions",
      body: (
        <>
          <Group label="Move to this slide">
            <div className="rap-of-fields">
              <label>
                Transition
                <Pick
                  label="Transition"
                  disabled={off}
                  value={s.transition ?? "none"}
                  options={[
                    ["none", "None"],
                    ["fade", "Fade"],
                    ["slide", "Slide in"],
                    ["zoom", "Zoom"],
                  ]}
                  onPick={(v) => patch({ transition: v as Slide["transition"] })}
                />
              </label>
              <label>
                Speed
                <Pick
                  label="Transition duration"
                  disabled={off}
                  value={String(s.duration ?? 300)}
                  options={[
                    ["150", "Fast"],
                    ["300", "Normal"],
                    ["600", "Slow"],
                  ]}
                  onPick={(v) => patch({ duration: Number(v) })}
                />
              </label>
            </div>
            <Tool
              label="Use this transition on all slides"
              text="Apply to all"
              icon="copy"
              big
              disabled={off}
              on={() =>
                update({ slides: slides.map((x) => ({ ...x, transition: s.transition, duration: s.duration })) })
              }
            />
          </Group>
          <Group label="Text">
            <div className="rap-of-fields">
              <label>
                Show the text
                <Pick
                  label="Text animation"
                  disabled={off}
                  value={s.animation ?? "all"}
                  options={[
                    ["all", "All at once"],
                    ["by-point", "One line at a time"],
                  ]}
                  onPick={(v) => patch({ animation: v as Slide["animation"] })}
                />
              </label>
            </div>
            <Tool label="Preview" text="Preview" icon="play" big on={() => present(i)} />
          </Group>
          <p className="rap-of-hint">Transitions play in the slide show here. They are not part of an exported file.</p>
        </>
      ),
    },
    {
      key: "show",
      label: "Slide show",
      body: (
        <>
          <Group label="Start">
            <Tool label="From the beginning" text="From beginning" icon="play" big on={() => present(0)} />
            <Tool label="From this slide" text="From this slide" icon="slide" big on={() => present(i)} />
            <Tool label="With notes" text="With notes" icon="notes" big on={() => present(i, true)} />
          </Group>
          <p className="rap-of-hint">Use the arrow keys or click to move on. Press Esc to leave.</p>
        </>
      ),
    },
    reviewTab(openPanel),
    {
      key: "view",
      label: "View",
      body: (
        <>
          <Group label="Views">
            <Tool label="Normal view" text="Normal" icon="layout" big active={!sorter} on={() => setSorter(false)} />
            <Tool
              label="Slide sorter"
              text="Slide sorter"
              icon="sorter"
              big
              active={sorter}
              on={() => setSorter(true)}
            />
          </Group>
          <Group label="Show">
            <Tool label="Notes" text="Notes" icon="notes" big active={notesOpen && !sorter} on={toggleNotes} />
            <Tool label="Comments panel" text="Comments" icon="comment" big on={() => openPanel("comments")} />
          </Group>
          <Group label="Zoom">
            <Tool
              label={sorter ? "Reset thumbnail size" : "Fit slide"}
              text={sorter ? "100%" : "Fit"}
              icon="fit"
              big
              on={() => setZoom(100)}
            />
          </Group>
        </>
      ),
    },
  ];
  if (item) {
    const words = ["text", "rect", "round", "ellipse"].includes(item.type);
    tabs.push({
      key: "object",
      label: "Object",
      context: true,
      body: (
        <>
          {item.type !== "image" && (
            <Group label="Colour">
              <ColorPop
                label={item.type === "line" || item.type === "arrow" ? "Line colour" : "Fill colour"}
                none={item.type === "text" ? "No fill" : "Use the theme"}
                value={item.fill ?? (item.type === "text" ? null : t.accent)}
                face={<Gi n="theme" />}
                disabled={off}
                onPick={(fill) => setItem({ fill })}
              />
              {words && (
                <ColorPop
                  label="Text colour"
                  none="Automatic"
                  value={item.color ?? (item.type === "text" ? t.text : "#ffffff")}
                  face={<b>A</b>}
                  disabled={off}
                  onPick={(color) => setItem({ color })}
                />
              )}
            </Group>
          )}
          {words && (
            <Group label="Text">
              <Rows
                a={
                  <>
                    <Pick
                      label="Text size"
                      disabled={off}
                      value={String(item.size ?? 26)}
                      options={[16, 20, 26, 32, 40, 54, 72, 96].map((n) => [String(n), String(Math.round(n * 0.75))])}
                      onPick={(v) => setItem({ size: Number(v) })}
                    />
                    <Tool label="Bold" disabled={off} active={!!item.bold} on={() => setItem({ bold: !item.bold })}>
                      <b>B</b>
                    </Tool>
                  </>
                }
                b={(["left", "center", "right"] as const).map((a) => (
                  <Tool
                    key={a}
                    label={`Align ${a}`}
                    icon={a}
                    disabled={off}
                    active={(item.align ?? (item.type === "text" ? "left" : "center")) === a}
                    on={() => setItem({ align: a })}
                  />
                ))}
              />
            </Group>
          )}
          {item.type === "image" && (
            <Group label="Description">
              <div className="rap-of-fields">
                <label>
                  Describe the picture
                  <input
                    aria-label="Picture description"
                    maxLength={200}
                    value={item.alt ?? ""}
                    onChange={(e) => setItem({ alt: e.target.value }, "alt")}
                  />
                </label>
              </div>
            </Group>
          )}
          <Group label="Arrange">
            <Rows
              a={<Tool label="Bring to front" text="To front" icon="front" disabled={off} on={() => restack(true)} />}
              b={<Tool label="Send to back" text="To back" icon="back" disabled={off} on={() => restack(false)} />}
            />
            <Rows
              a={<Tool label="Duplicate object" text="Duplicate" icon="duplicate" disabled={off} on={copyItem} />}
              b={<Tool label="Delete object" text="Delete" icon="trash" disabled={off} on={removeItem} />}
            />
          </Group>
        </>
      ),
    });
  }
  const slideMenu: Action[] = [
    { label: "Add slide", icon: "plus", off, run: () => add() },
    { label: "Duplicate slide", icon: "layers", off, run: copySlide },
    { label: "Move up", off: off || i === 0, run: () => moveSlide(i, i - 1), line: true },
    { label: "Move down", off: off || i === slides.length - 1, run: () => moveSlide(i, i + 1) },
    { label: "Delete slide", icon: "trash", danger: true, line: true, off: off || slides.length < 2, run: removeSlide },
  ];
  const strip = (
    <ol aria-label="Slides" className="rap-of-slides" data-sorter={sorter}>
      {slides.map((x, k) => (
        <li
          key={k}
          draggable={editable}
          data-over={dragging !== null && dragging !== k ? "" : undefined}
          onDragStart={(e) => {
            e.dataTransfer.effectAllowed = "move";
            e.dataTransfer.setData("text/plain", String(k));
            setDragging(k);
          }}
          onDragOver={(e) => dragging !== null && e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            if (dragging !== null) moveSlide(dragging, k);
            setDragging(null);
          }}
          onDragEnd={() => setDragging(null)}
          onContextMenu={(e) => {
            e.preventDefault();
            open(k);
            setMenu({ x: e.clientX, y: e.clientY });
          }}
        >
          <span>{k + 1}</span>
          <button
            ref={k === i ? current : undefined}
            aria-label={`Slide ${k + 1}: ${x.title || "Untitled"}`}
            aria-current={k === i ? "step" : undefined}
            onClick={() => open(k)}
            onDoubleClick={() => setSorter(false)}
            onKeyDown={(e) => {
              if (e.key === "Delete" || e.key === "Backspace") removeSlide();
              if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                e.preventDefault();
                open(Math.max(0, Math.min(slides.length - 1, i + (e.key === "ArrowDown" ? 1 : -1))));
              }
            }}
          >
            <SlideView slide={x} theme={theme} />
          </button>
        </li>
      ))}
    </ol>
  );
  return (
    <div
      className="rap-of-app"
      onKeyDown={(e) => {
        const typing = /^(INPUT|TEXTAREA|SELECT)$/.test((e.target as HTMLElement).tagName);
        const mod = e.ctrlKey || e.metaKey;
        if (mod && e.key.toLowerCase() === "z") {
          e.preventDefault();
          step(e.shiftKey ? deck.redo() : deck.undo());
        } else if (mod && e.key.toLowerCase() === "y") {
          e.preventDefault();
          step(deck.redo());
        } else if (e.key === "F5") {
          e.preventDefault();
          present(e.shiftKey ? i : 0);
        } else if (item && !typing && editable) {
          const d = ({ ArrowLeft: [-8, 0], ArrowRight: [8, 0], ArrowUp: [0, -8], ArrowDown: [0, 8] } as any)[e.key];
          if (d) {
            e.preventDefault();
            setItem({ x: item.x + d[0], y: item.y + d[1] }, "nudge");
          } else if (e.key === "Delete" || e.key === "Backspace") removeItem();
          else if (mod && e.key.toLowerCase() === "d") {
            e.preventDefault();
            copyItem();
          }
        }
        if (e.key === "Escape" && item) setSel(null);
      }}
    >
      <Ribbon
        tabs={tabs}
        active={tab}
        onTab={setTab}
        file={[
          { label: "Export as PowerPoint (.pptx)", icon: "download", run: () => void exportPptx() },
          {
            label: "Print or save as PDF",
            icon: "file",
            run: () => setPrinting(true),
          },
          { label: "Version history", icon: "history", line: true, run: () => openPanel("versions") },
          { label: "Share", icon: "users", off: doc.my_role !== "OWNER", run: () => openPanel("share") },
        ]}
      >
        <button ref={presentButton} type="button" className="rap-of-present" onClick={() => present(i)}>
          <Gi n="play" s={16} />
          Present
        </button>
      </Ribbon>
      <input
        ref={picture}
        type="file"
        hidden
        accept="image/png,image/jpeg,image/webp,image/gif"
        aria-label="Choose a picture"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) void addPicture(f);
        }}
      />
      {error && <Notice text={error} onDismiss={() => setError("")} />}
      {sorter ? (
        <div className="rap-of-sorter" style={{ "--thumb": `${zoom * 2.4}px` } as CSSProperties}>
          {strip}
        </div>
      ) : (
        <div className="rap-of-deck">
          {strip}
          <div className="rap-of-canvas" onPointerDown={(e) => e.target === e.currentTarget && setSel(null)}>
            <div className="rap-of-fit" onPointerDown={(e) => e.target === e.currentTarget && setSel(null)}>
              <div
                tabIndex={-1}
                style={{ "--z": zoom / 100 } as CSSProperties}
                onPointerDown={(e) => {
                  if ((e.target as HTMLElement).classList.contains("rap-sl-stage")) setSel(null);
                }}
              >
                <SlideView
                  slide={s}
                  theme={theme}
                  edit={{
                    field,
                    selected: editable ? sel : null,
                    onGrab: grab,
                    onText: (_id, text) => setItem({ text }, "words"),
                  }}
                />
              </div>
            </div>
          </div>
          {notesOpen && (
            <label className="rap-of-notes">
              <span>Speaker notes</span>
              <textarea
                aria-label="Speaker notes"
                placeholder={editable ? "Add a note for the presenter" : "No speaker notes"}
                readOnly={!editable}
                value={s.notes ?? ""}
                onChange={(e) => patch({ notes: e.target.value }, "notes")}
              />
            </label>
          )}
        </div>
      )}
      <footer className="rap-of-status">
        <span>
          Slide {i + 1} of {slides.length}
        </span>
        <span className="is-wide">{t.name} theme</span>
        <i />
        <button type="button" aria-pressed={notesOpen && !sorter} onClick={toggleNotes}>
          <Gi n="notes" s={16} /> Notes
        </button>
        <Zoom value={zoom} onChange={setZoom} />
      </footer>
      {printing && (
        <div hidden>
          <div ref={printable} className="rap-of-print-slides">
            {slides.map((x, k) => (
              <section key={k}>
                <SlideView slide={x} theme={theme} />
              </section>
            ))}
          </div>
        </div>
      )}
      {menu && <Menu at={menu} label="Slide" items={slideMenu} onClose={() => setMenu(null)} />}
    </div>
  );
}
