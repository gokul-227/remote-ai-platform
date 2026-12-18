import type { CSSProperties, PointerEvent as ReactPointerEvent, ReactNode } from "react";
import { cx } from "../rap_kit";

/* A slide is drawn on a 1280 × 720 stage. One unit is 1/1280 of the stage width, so the same drawing
 * works as a thumbnail, on the editing canvas and full screen. */

export type ItemKind = "text" | "rect" | "round" | "ellipse" | "triangle" | "line" | "arrow" | "image";
export interface Item {
  id: string;
  type: ItemKind;
  x: number;
  y: number;
  w: number;
  h: number;
  text?: string;
  src?: string;
  alt?: string;
  fill?: string | null;
  color?: string | null;
  size?: number;
  bold?: boolean;
  align?: "left" | "center" | "right";
}
/** "title" is the older name for title and plain text; "bullets" puts a bullet before each line. */
export type Layout = "cover" | "bullets" | "title" | "two" | "section" | "heading" | "blank";
export interface Slide {
  title: string;
  body: string;
  body2?: string;
  layout?: Layout;
  transition?: "none" | "fade" | "slide" | "zoom";
  duration?: number;
  animation?: "all" | "by-point";
  notes?: string;
  bg?: string | null;
  items?: Item[];
}
export const LAYOUTS: [Layout, string][] = [
  ["cover", "Title slide"],
  ["bullets", "Title and bullets"],
  ["title", "Title and text"],
  ["two", "Two columns"],
  ["section", "Section header"],
  ["heading", "Title only"],
  ["blank", "Blank"],
];

export interface Theme {
  name: string;
  bg: string;
  title: string;
  text: string;
  accent: string;
  /** Colour behind title and section slides. */
  cover: string;
  coverText: string;
  font: string;
  look: "bar" | "side" | "corner" | "rule" | "none";
}
const SANS = "Arial, Helvetica, sans-serif";
export const THEMES: Record<string, Theme> = {
  classic: {
    name: "Classic",
    bg: "#ffffff",
    title: "#0b1220",
    text: "#334155",
    accent: "#0866ff",
    cover: "#0866ff",
    coverText: "#ffffff",
    font: SANS,
    look: "bar",
  },
  paper: {
    name: "Paper",
    bg: "#fbf7ef",
    title: "#3b2f23",
    text: "#5a4a3a",
    accent: "#c2703d",
    cover: "#f0e4d0",
    coverText: "#3b2f23",
    font: "Georgia, serif",
    look: "rule",
  },
  night: {
    name: "Night",
    bg: "#141a2a",
    title: "#ffffff",
    text: "#c8d2e6",
    accent: "#4da3ff",
    cover: "#0c111d",
    coverText: "#ffffff",
    font: SANS,
    look: "side",
  },
  forest: {
    name: "Forest",
    bg: "#ffffff",
    title: "#17402b",
    text: "#33513f",
    accent: "#2e9e47",
    cover: "#17402b",
    coverText: "#ffffff",
    font: "'Trebuchet MS', sans-serif",
    look: "side",
  },
  sunset: {
    name: "Sunset",
    bg: "#fffaf6",
    title: "#7a2412",
    text: "#5c3b33",
    accent: "#f0592a",
    cover: "#d9401f",
    coverText: "#ffffff",
    font: "Verdana, Geneva, sans-serif",
    look: "corner",
  },
  violet: {
    name: "Violet",
    bg: "#ffffff",
    title: "#34206b",
    text: "#4b4363",
    accent: "#7448d8",
    cover: "#4b2ba3",
    coverText: "#ffffff",
    font: SANS,
    look: "corner",
  },
  mono: {
    name: "Mono",
    bg: "#ffffff",
    title: "#000000",
    text: "#374151",
    accent: "#000000",
    cover: "#ffffff",
    coverText: "#000000",
    font: "'Times New Roman', Times, serif",
    look: "none",
  },
};
export const themeOf = (key?: string): Theme => THEMES[key ?? ""] ?? THEMES.classic;
export const isCover = (s: Slide) => s.layout === "cover" || s.layout === "section";

export type Box = { x: number; y: number; w: number; h: number };
/** Where each layout puts its text, shared with the PowerPoint export. */
export function boxesOf(layout: Layout): { title?: Box; body?: Box; body2?: Box } {
  switch (layout) {
    case "cover":
      return { title: { x: 120, y: 200, w: 1040, h: 180 }, body: { x: 120, y: 400, w: 1040, h: 140 } };
    case "section":
      return { title: { x: 120, y: 270, w: 1040, h: 130 }, body: { x: 120, y: 410, w: 1040, h: 100 } };
    case "two":
      return {
        title: { x: 80, y: 56, w: 1120, h: 100 },
        body: { x: 80, y: 180, w: 540, h: 470 },
        body2: { x: 660, y: 180, w: 540, h: 470 },
      };
    case "heading":
      return { title: { x: 80, y: 56, w: 1120, h: 100 } };
    case "blank":
      return {};
    default:
      return { title: { x: 80, y: 56, w: 1120, h: 100 }, body: { x: 80, y: 180, w: 1120, h: 470 } };
  }
}

const place = (b: Box): CSSProperties => ({
  left: `${(b.x / 1280) * 100}%`,
  top: `${(b.y / 720) * 100}%`,
  width: `${(b.w / 1280) * 100}%`,
  height: `${(b.h / 720) * 100}%`,
});
const units = (n: number) => `calc(var(--rap-u) * ${n})`;

export type Field = "title" | "body" | "body2";
export interface Editing {
  /** Draws the input for a text box of the layout. */
  field: (f: Field, style: CSSProperties, bullets: boolean) => ReactNode;
  selected: string | null;
  onGrab: (e: ReactPointerEvent, id: string, corner: string | null) => void;
  onText: (id: string, text: string) => void;
}

function Shape({ i, t }: { i: Item; t: Theme }) {
  if (i.type === "image")
    // eslint-disable-next-line @next/next/no-img-element
    return i.src?.startsWith("data:image/") ? <img src={i.src} alt={i.alt ?? ""} draggable={false} /> : null;
  const stroke = i.fill ?? t.accent;
  if (i.type === "line" || i.type === "arrow") {
    // Lines run along the longer side of their box.
    const down = i.h > i.w;
    const [w, h] = [Math.max(1, i.w), Math.max(1, i.h)];
    const head = down
      ? `${w / 2},${h} ${w / 2 - 13},${h - 24} ${w / 2 + 13},${h - 24}`
      : `${w},${h / 2} ${w - 24},${h / 2 - 13} ${w - 24},${h / 2 + 13}`;
    const cut = i.type === "arrow" ? 14 : 0;
    return (
      <svg viewBox={`0 0 ${w} ${h}`} aria-hidden>
        <line
          x1={down ? w / 2 : 0}
          y1={down ? 0 : h / 2}
          x2={down ? w / 2 : w - cut}
          y2={down ? h - cut : h / 2}
          stroke={stroke}
          strokeWidth={5}
        />
        {i.type === "arrow" && <polygon points={head} fill={stroke} />}
      </svg>
    );
  }
  if (i.type === "triangle")
    return (
      <svg viewBox={`0 0 ${Math.max(1, i.w)} ${Math.max(1, i.h)}`} aria-hidden>
        <polygon points={`${i.w / 2},0 ${i.w},${i.h} 0,${i.h}`} fill={stroke} />
      </svg>
    );
  return null;
}

/** One slide. With `edit` it becomes the canvas: text can be typed and objects moved. */
export function SlideView({
  slide,
  theme,
  revealed,
  edit,
  heading = "b",
}: {
  slide: Slide;
  theme?: string;
  /** How many lines of text to show; all of them when left out. */
  revealed?: number;
  edit?: Editing;
  heading?: "h1" | "b";
}) {
  const t = themeOf(theme);
  const layout = slide.layout ?? "bullets";
  const cover = isCover(slide);
  const boxes = boxesOf(layout);
  const H = heading;
  const lines = slide.body.split("\n").filter(Boolean);
  const lines2 = (slide.body2 ?? "").split("\n").filter(Boolean);
  const ink = cover ? t.coverText : t.text;
  const titleStyle: CSSProperties = {
    ...(boxes.title && place(boxes.title)),
    color: cover ? t.coverText : t.title,
    fontSize: units(layout === "cover" ? 68 : layout === "section" ? 58 : 46),
    fontWeight: 700,
    lineHeight: 1.12,
    ...(cover && { display: "flex", alignItems: "flex-end" }),
  };
  const bodyStyle = (b: Box): CSSProperties => ({
    ...place(b),
    color: ink,
    fontSize: units(layout === "cover" ? 32 : layout === "two" ? 26 : 30),
    lineHeight: 1.45,
    opacity: cover ? 0.9 : 1,
  });
  const bullets = layout === "bullets" || layout === "two";
  const text = (f: "body" | "body2", all: string[], shown: number | undefined) => {
    const b = boxes[f];
    if (!b) return null;
    if (edit) return edit.field(f, bodyStyle(b), bullets);
    const now = shown === undefined ? all : all.slice(0, Math.max(0, shown));
    if (!now.length) return null;
    return bullets ? (
      <ul className="rap-sl-text" style={bodyStyle(b)}>
        {now.map((l, k) => (
          <li key={k}>{l}</li>
        ))}
      </ul>
    ) : (
      <div className="rap-sl-text" style={bodyStyle(b)}>
        {now.map((l, k) => (
          <p key={k}>{l}</p>
        ))}
      </div>
    );
  };
  return (
    <div className="rap-sl">
      <div
        className="rap-sl-stage"
        data-look={cover ? "none" : t.look}
        style={
          {
            background: slide.bg ?? (cover ? t.cover : t.bg),
            fontFamily: t.font,
            "--rap-sl-accent": t.accent,
          } as CSSProperties
        }
      >
        {boxes.title &&
          (edit
            ? edit.field("title", titleStyle, false)
            : slide.title && (
                <H className="rap-sl-text" style={titleStyle}>
                  {slide.title}
                </H>
              ))}
        {text("body", lines, revealed)}
        {text("body2", lines2, revealed === undefined ? undefined : revealed - lines.length)}
        {(slide.items ?? []).map((i) => {
          const on = edit?.selected === i.id;
          const filled = i.type === "rect" || i.type === "round" || i.type === "ellipse";
          const words = i.type === "text" || filled;
          const textStyle: CSSProperties = {
            color: i.color ?? (filled ? "#ffffff" : t.text),
            fontSize: units(i.size ?? 26),
            fontWeight: i.bold ? 700 : 400,
            textAlign: i.align ?? (filled ? "center" : "left"),
          };
          return (
            <div
              key={i.id}
              className={cx("rap-sl-item", on && "is-on")}
              data-type={i.type}
              data-item={i.id}
              style={{
                ...place(i),
                background: filled ? (i.fill ?? t.accent) : i.type === "text" ? (i.fill ?? undefined) : undefined,
              }}
              onPointerDown={edit ? (e) => edit.onGrab(e, i.id, null) : undefined}
            >
              <Shape i={i} t={t} />
              {words &&
                (edit && on ? (
                  <textarea
                    aria-label="Text of the selected object"
                    style={textStyle}
                    value={i.text ?? ""}
                    onChange={(e) => edit.onText(i.id, e.target.value)}
                  />
                ) : (
                  i.text && (
                    <span className="rap-sl-words" style={textStyle}>
                      {i.text}
                    </span>
                  )
                ))}
              {edit && on && (
                <>
                  <span className="rap-sl-move" onPointerDown={(e) => edit.onGrab(e, i.id, null)} aria-hidden />
                  {["nw", "ne", "sw", "se"].map((c) => (
                    <span
                      key={c}
                      className="rap-sl-grip"
                      data-corner={c}
                      onPointerDown={(e) => edit.onGrab(e, i.id, c)}
                    />
                  ))}
                </>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
