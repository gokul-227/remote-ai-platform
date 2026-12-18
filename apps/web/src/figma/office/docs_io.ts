import { MARGINS, PAGE_SIZES, type PageSetup } from "./docs_ext";

type Json = any;
const px = (v: unknown) => parseFloat(String(v ?? "")) || 0;
/** Word measures: twips are 1/20 of a point, and font sizes are half points. */
const twips = (n: number) => Math.round(n * 15);
const hex6 = (c: unknown) => {
  const s = String(c ?? "").trim();
  if (/^#[0-9a-f]{6}$/i.test(s)) return s.slice(1).toUpperCase();
  const m = /^rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(s);
  return m
    ? [1, 2, 3]
        .map((i) => Number(m[i]).toString(16).padStart(2, "0"))
        .join("")
        .toUpperCase()
    : undefined;
};
const bytes = (dataUrl: string) => Uint8Array.from(atob(dataUrl.split(",")[1]), (c) => c.charCodeAt(0));

/** Build a Word file from the editor's content: text formats, lists, tables, pictures, page breaks and page setup. */
export async function buildDocx(content: Json, page: PageSetup, title: string): Promise<Blob> {
  const d = await import("docx");
  const ALIGN: Record<string, (typeof d.AlignmentType)[keyof typeof d.AlignmentType]> = {
    left: d.AlignmentType.LEFT,
    center: d.AlignmentType.CENTER,
    right: d.AlignmentType.RIGHT,
    justify: d.AlignmentType.JUSTIFIED,
  };
  const HEADS = [
    d.HeadingLevel.HEADING_1,
    d.HeadingLevel.HEADING_2,
    d.HeadingLevel.HEADING_3,
    d.HeadingLevel.HEADING_4,
    d.HeadingLevel.HEADING_5,
    d.HeadingLevel.HEADING_6,
  ];
  const picture = (n: Json) => {
    const m = /^data:image\/(png|jpeg|gif);base64,/.exec(n.attrs?.src ?? "");
    if (!m) return null;
    const width = Math.min(620, px(n.attrs.width) || 480);
    const height =
      px(n.attrs.height) && px(n.attrs.width) ? (width * px(n.attrs.height)) / px(n.attrs.width) : width * 0.66;
    return new d.ImageRun({
      type: m[1] === "jpeg" ? "jpg" : (m[1] as "png" | "gif"),
      data: bytes(n.attrs.src),
      transformation: { width: Math.round(width), height: Math.round(height) },
      altText: { name: n.attrs.alt || "Picture", description: n.attrs.alt || "", title: n.attrs.alt || "" },
    });
  };
  const runs = (node: Json, base: Record<string, unknown> = {}): Json[] =>
    (node.content ?? []).flatMap((t: Json) => {
      if (t.type === "hardBreak") return [new d.TextRun({ break: 1, text: "" })];
      if (t.type === "image") return picture(t) ?? [];
      if (t.type !== "text") return [];
      const mark = (name: string) => t.marks?.find((m: Json) => m.type === name);
      const style = mark("textStyle")?.attrs ?? {};
      const link = mark("link")?.attrs?.href;
      const back =
        hex6(mark("highlight")?.attrs?.color) ??
        hex6(style.backgroundColor) ??
        (mark("highlight") ? "FFF59D" : undefined);
      const color = hex6(style.color) ?? (link ? "0563C1" : undefined);
      const run = new d.TextRun({
        ...base,
        text: t.text ?? "",
        bold: !!mark("bold") || undefined,
        italics: !!mark("italic") || undefined,
        strike: !!mark("strike") || undefined,
        ...((mark("underline") || link) && { underline: {} }),
        subScript: !!mark("subscript") || undefined,
        superScript: !!mark("superscript") || undefined,
        ...(color && { color }),
        ...(back && { shading: { type: d.ShadingType.CLEAR, fill: back, color: "auto" } }),
        ...(style.fontFamily && { font: String(style.fontFamily).split(",")[0].replace(/['"]/g, "") }),
        ...(px(style.fontSize) && { size: Math.round(px(style.fontSize) * 1.5) }),
        ...(mark("code") && { font: "Courier New" }),
      });
      return link ? new d.ExternalHyperlink({ link, children: [run] }) : run;
    });
  let lists = 0;
  const para = (n: Json, more: Record<string, unknown> = {}, lead: Json[] = []) =>
    new d.Paragraph({
      children: [...lead, ...runs(n)],
      alignment: ALIGN[n.attrs?.textAlign],
      spacing: {
        after: 120,
        ...(Number(n.attrs?.spacing) && {
          line: Math.round(Number(n.attrs.spacing) * 240),
          lineRule: d.LineRuleType.AUTO,
        }),
      },
      ...(n.attrs?.indent && { indent: { left: twips(n.attrs.indent * 36) } }),
      ...more,
    });
  const walk = (n: Json, list?: { kind: "bullet" | "number" | "task"; level: number; id: number }): Json[] => {
    switch (n.type) {
      case "heading":
        return [para(n, { heading: HEADS[Math.min(5, (n.attrs?.level ?? 1) - 1)] })];
      case "paragraph":
        return [para(n)];
      case "bulletList":
      case "orderedList":
      case "taskList": {
        const kind = n.type === "bulletList" ? "bullet" : n.type === "orderedList" ? "number" : "task";
        const level = list ? Math.min(8, list.level + 1) : 0;
        const id = kind === "number" ? ++lists : 0;
        return (n.content ?? []).flatMap((li: Json) =>
          (li.content ?? []).flatMap((c: Json, i: number) => {
            if (c.type !== "paragraph" || i > 0) return walk(c, { kind, level, id });
            if (kind === "bullet") return [para(c, { bullet: { level } })];
            if (kind === "number") return [para(c, { numbering: { reference: "numbers", level, instance: id } })];
            return [
              para(c, { indent: { left: twips(24 * (level + 1)) } }, [
                new d.TextRun({ text: li.attrs?.checked ? "☑ " : "☐ " }),
              ]),
            ];
          }),
        );
      }
      case "blockquote":
        return (n.content ?? []).flatMap((c: Json) =>
          c.type === "paragraph"
            ? [
                para(c, {
                  indent: { left: twips(24) },
                  border: { left: { style: d.BorderStyle.SINGLE, size: 18, space: 12, color: "1B74E4" } },
                }),
              ]
            : walk(c),
        );
      case "codeBlock":
        return (n.content ?? [])
          .map((t: Json) => t.text ?? "")
          .join("")
          .split("\n")
          .map(
            (text: string) =>
              new d.Paragraph({
                shading: { type: d.ShadingType.CLEAR, fill: "F2F3F5", color: "auto" },
                children: [new d.TextRun({ text, font: "Courier New", size: 19 })],
              }),
          );
      case "horizontalRule":
        return [
          new d.Paragraph({
            children: [],
            border: { bottom: { style: d.BorderStyle.SINGLE, size: 6, space: 1, color: "A8ADB5" } },
          }),
        ];
      case "pageBreak":
        return [new d.Paragraph({ children: [new d.PageBreak()] })];
      case "image": {
        const run = picture(n);
        return run ? [new d.Paragraph({ children: [run] })] : [];
      }
      case "table":
        return [
          new d.Table({
            width: { size: 100, type: d.WidthType.PERCENTAGE },
            rows: (n.content ?? []).map(
              (row: Json) =>
                new d.TableRow({
                  children: (row.content ?? []).map(
                    (cell: Json) =>
                      new d.TableCell({
                        columnSpan: cell.attrs?.colspan ?? 1,
                        rowSpan: cell.attrs?.rowspan ?? 1,
                        margins: { top: 60, bottom: 60, left: 100, right: 100 },
                        ...(cell.type === "tableHeader" && {
                          shading: { type: d.ShadingType.CLEAR, fill: "F2F3F5", color: "auto" },
                        }),
                        children: (cell.content ?? []).flatMap((c: Json) => walk(c)),
                      }),
                  ),
                }),
            ),
          }),
          new d.Paragraph({ children: [] }),
        ];
      default:
        return (n.content ?? []).flatMap((c: Json) => walk(c, list));
    }
  };
  const [w, h] = PAGE_SIZES[page.size];
  const m = twips(MARGINS[page.margin]);
  const FORMATS = [d.LevelFormat.DECIMAL, d.LevelFormat.LOWER_LETTER, d.LevelFormat.LOWER_ROMAN];
  const file = new d.Document({
    title,
    styles: { default: { document: { run: { font: "Arial", size: 22 } } } },
    numbering: {
      config: [
        {
          reference: "numbers",
          levels: Array.from({ length: 9 }, (_, level) => ({
            level,
            format: FORMATS[level % 3],
            text: `%${level + 1}.`,
            alignment: d.AlignmentType.START,
            style: { paragraph: { indent: { left: 720 * (level + 1), hanging: 360 } } },
          })),
        },
      ],
    },
    sections: [
      {
        properties: {
          page: {
            size: {
              width: twips(w),
              height: twips(h),
              orientation: page.landscape ? d.PageOrientation.LANDSCAPE : d.PageOrientation.PORTRAIT,
            },
            margin: { top: m, bottom: m, left: m, right: m },
          },
        },
        children: walk(content),
      },
    ],
  });
  return d.Packer.toBlob(file);
}

/** The text of a document, for comparing a proposal with the current version. */
export function reviewText(node: Json): string {
  if (node.text) return node.text;
  const rows = ["doc", "bulletList", "orderedList", "taskList", "listItem", "taskItem", "blockquote", "table"];
  return (node.content ?? [])
    .map(reviewText)
    .join(rows.includes(node.type) ? "\n" : node.type === "tableRow" ? " | " : "");
}
