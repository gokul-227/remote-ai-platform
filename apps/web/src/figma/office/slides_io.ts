import { boxesOf, isCover, themeOf, type Item, type Slide } from "./SlideView";

/** The stage is 1280 × 720 and a wide PowerPoint slide is 13.33 × 7.5 inches: 96 units to the inch. */
const inch = (n: number) => Math.round((n / 96) * 1000) / 1000;
const hex = (c: string) => c.replace("#", "").toUpperCase();
const face = (css: string) => css.split(",")[0].replace(/['"]/g, "");
const SHAPE: Partial<Record<Item["type"], string>> = {
  rect: "rect",
  round: "roundRect",
  ellipse: "ellipse",
  triangle: "triangle",
};

/** Build the .pptx with the theme, layouts, objects and speaker notes. Transitions are not part of the file. */
export async function buildPptx(slides: Slide[], themeKey?: string) {
  const PptxGen = (await import("pptxgenjs")).default;
  const pptx = new PptxGen();
  pptx.layout = "LAYOUT_WIDE";
  const t = themeOf(themeKey);
  const fontFace = face(t.font);
  for (const s of slides) {
    const page = pptx.addSlide();
    const layout = s.layout ?? "bullets";
    const cover = isCover(s);
    const boxes = boxesOf(layout);
    page.background = { color: hex(s.bg ?? (cover ? t.cover : t.bg)) };
    if (!cover && t.look === "bar")
      page.addShape("rect", { x: 0, y: 0, w: 13.333, h: inch(14), fill: { color: hex(t.accent) } });
    if (!cover && t.look === "side")
      page.addShape("rect", { x: 0, y: 0, w: inch(18), h: 7.5, fill: { color: hex(t.accent) } });
    if (!cover && t.look === "rule")
      page.addShape("rect", { x: inch(80), y: inch(160), w: inch(120), h: inch(4), fill: { color: hex(t.accent) } });
    if (!cover && t.look === "corner")
      page.addShape("rtTriangle", {
        x: inch(1160),
        y: inch(600),
        w: inch(120),
        h: inch(120),
        flipH: true,
        fill: { color: hex(t.accent) },
      });
    const at = (b: { x: number; y: number; w: number; h: number }) => ({
      x: inch(b.x),
      y: inch(b.y),
      w: inch(b.w),
      h: inch(b.h),
    });
    if (boxes.title && s.title)
      page.addText(s.title, {
        ...at(boxes.title),
        fontFace,
        bold: true,
        margin: 0,
        valign: cover ? "bottom" : "top",
        fontSize: layout === "cover" ? 51 : layout === "section" ? 43 : 34,
        color: hex(cover ? t.coverText : t.title),
      });
    for (const key of ["body", "body2"] as const) {
      const box = boxes[key];
      const lines = (s[key] ?? "").split("\n").filter(Boolean);
      if (!box || !lines.length) continue;
      const bullet = layout === "bullets" || layout === "two";
      page.addText(
        lines.map((text) => ({ text, options: { bullet, breakLine: true } })),
        {
          ...at(box),
          fontFace,
          margin: 0,
          valign: "top",
          fontSize: layout === "cover" ? 24 : layout === "two" ? 19 : 22,
          color: hex(cover ? t.coverText : t.text),
        },
      );
    }
    for (const i of s.items ?? []) {
      const fill = i.fill ? { color: hex(i.fill) } : undefined;
      if (i.type === "image") {
        if (i.src) page.addImage({ ...at(i), data: i.src, altText: i.alt });
        continue;
      }
      if (i.type === "line" || i.type === "arrow") {
        const down = i.h > i.w;
        page.addShape("line", {
          ...at(down ? { x: i.x + i.w / 2, y: i.y, w: 0, h: i.h } : { x: i.x, y: i.y + i.h / 2, w: i.w, h: 0 }),
          line: { color: hex(i.fill ?? t.accent), width: 4, ...(i.type === "arrow" && { endArrowType: "triangle" }) },
        });
        continue;
      }
      const filled = i.type !== "text";
      const options = {
        ...at(i),
        fontFace,
        fontSize: Math.round((i.size ?? 26) * 0.75),
        bold: !!i.bold,
        align: i.align ?? (filled ? ("center" as const) : ("left" as const)),
        valign: filled ? ("middle" as const) : ("top" as const),
        color: hex(i.color ?? (filled ? "#ffffff" : t.text)),
        fill: filled ? (fill ?? { color: hex(t.accent) }) : fill,
        ...(filled && { shape: SHAPE[i.type] as any }),
      };
      page.addText(i.text || " ", options);
    }
    if (s.notes) page.addNotes(s.notes);
  }
  return pptx;
}
