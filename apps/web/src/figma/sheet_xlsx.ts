import { colName, parseRef, quoteSheet, type Cells } from "./sheet_formula";
import { bookValues, resolveRange, type Book, type BookValues, type CellFormat, type SheetTab } from "./sheet_book";
import { excelFormat, fromExcelFormat, hiddenRows } from "./sheet_edit";
import { extractChartData, readRange, type ChartData, type ChartSpec } from "./sheet_objects";
import { readZip, writeZip } from "./sheet_zip";

/* .xlsx import/export for workbooks with several tabs. exceljs writes cells and formulas; it
 * cannot write charts, so native Excel charts (DrawingML chart parts) are added to the package
 * afterwards with the small ZIP helper in sheet_zip. */

const NS_C = "http://schemas.openxmlformats.org/drawingml/2006/chart";
const NS_A = "http://schemas.openxmlformats.org/drawingml/2006/main";
const NS_R = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const NS_XDR = "http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing";
const NS_PKG = "http://schemas.openxmlformats.org/package/2006/relationships";
const REL_CHART = `${NS_R}/chart`;
const REL_DRAWING = `${NS_R}/drawing`;
const CT_CHART = "application/vnd.openxmlformats-officedocument.drawingml.chart+xml";
const CT_DRAWING = "application/vnd.openxmlformats-officedocument.drawing+xml";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Excel sheet names: 31 chars, none of []:*?/\ ; unique case-insensitively. */
export function excelSheetName(name: string, used: Set<string>): string {
  const base =
    name
      .replace(/[[\]:*?/\\]/g, "_")
      .replace(/^'+|'+$/g, "")
      .slice(0, 31) || "Sheet";
  let n = 2;
  let out = base;
  while (used.has(out.toUpperCase())) {
    const suffix = ` (${n++})`;
    out = base.slice(0, 31 - suffix.length) + suffix;
  }
  used.add(out.toUpperCase());
  return out;
}

const abs = (c: number, r: number) => `$${colName(c)}$${r + 1}`;

function strCache(values: string[]) {
  return `<c:strCache><c:ptCount val="${values.length}"/>${values
    .map((v, i) => `<c:pt idx="${i}"><c:v>${esc(v)}</c:v></c:pt>`)
    .join("")}</c:strCache>`;
}
function numCache(values: number[]) {
  return `<c:numCache><c:formatCode>General</c:formatCode><c:ptCount val="${values.length}"/>${values
    .map((v, i) => `<c:pt idx="${i}"><c:v>${v}</c:v></c:pt>`)
    .join("")}</c:numCache>`;
}
function rich(text: string) {
  return `<c:tx><c:rich><a:bodyPr/><a:lstStyle/><a:p><a:r><a:t>${esc(text)}</a:t></a:r></a:p></c:rich></c:tx><c:overlay val="0"/>`;
}

/** DrawingML chart part for one chart. `sheet` is the tab holding the data; `range` is local to it. */
export function chartXml(spec: ChartSpec, data: ChartData, sheet: string, range: string): string {
  const { a } = readRange(range);
  const q = quoteSheet(sheet);
  const n = data.categories.length;
  const first = a.r + 1,
    last = a.r + n;
  const catRef = `${q}!${abs(a.c, first)}:${abs(a.c, last)}`;
  const series = data.series.map((s, i) => {
    const col = a.c + 1 + i;
    const tx = `<c:tx><c:strRef><c:f>${q}!${abs(col, a.r)}</c:f>${strCache([s.name])}</c:strRef></c:tx>`;
    const val = `<c:numRef><c:f>${q}!${abs(col, first)}:${abs(col, last)}</c:f>${numCache(s.values)}</c:numRef>`;
    const head = `<c:idx val="${i}"/><c:order val="${i}"/>${tx}`;
    if (spec.type === "scatter")
      return `<c:ser>${head}<c:spPr><a:ln w="19050"><a:noFill/></a:ln></c:spPr><c:marker><c:symbol val="circle"/><c:size val="6"/></c:marker><c:xVal><c:numRef><c:f>${catRef}</c:f>${numCache(data.xs ?? [])}</c:numRef></c:xVal><c:yVal>${val}</c:yVal><c:smooth val="0"/></c:ser>`;
    const cat = `<c:cat><c:strRef><c:f>${catRef}</c:f>${strCache(data.categories)}</c:strRef></c:cat><c:val>${val}</c:val>`;
    if (spec.type === "column" || spec.type === "bar")
      return `<c:ser>${head}<c:invertIfNegative val="0"/>${cat}</c:ser>`;
    if (spec.type === "line")
      return `<c:ser>${head}<c:marker><c:symbol val="none"/></c:marker>${cat}<c:smooth val="0"/></c:ser>`;
    return `<c:ser>${head}${cat}</c:ser>`;
  });
  const axIds = `<c:axId val="500000001"/><c:axId val="500000002"/>`;
  const axis = (kind: "cat" | "val", id: number, cross: number, pos: string, title: string, gridlines: boolean) =>
    `<c:${kind}Ax><c:axId val="${id}"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:delete val="0"/><c:axPos val="${pos}"/>${
      gridlines ? "<c:majorGridlines/>" : ""
    }${title ? `<c:title>${rich(title)}</c:title>` : ""}<c:numFmt formatCode="General" sourceLinked="1"/><c:majorTickMark val="out"/><c:minorTickMark val="none"/><c:tickLblPos val="nextTo"/><c:crossAx val="${cross}"/><c:crosses val="autoZero"/>${
      kind === "cat"
        ? '<c:auto val="1"/><c:lblAlgn val="ctr"/><c:lblOffset val="100"/><c:noMultiLvlLbl val="0"/>'
        : '<c:crossBetween val="between"/>'
    }</c:${kind}Ax>`;
  const horizontal = spec.type === "bar";
  let plot: string;
  if (spec.type === "pie")
    plot = `<c:pieChart><c:varyColors val="1"/>${series.join("")}<c:firstSliceAng val="0"/></c:pieChart>`;
  else {
    const body =
      spec.type === "column" || spec.type === "bar"
        ? `<c:barChart><c:barDir val="${horizontal ? "bar" : "col"}"/><c:grouping val="clustered"/><c:varyColors val="0"/>${series.join("")}<c:gapWidth val="150"/>${axIds}</c:barChart>`
        : spec.type === "line"
          ? `<c:lineChart><c:grouping val="standard"/><c:varyColors val="0"/>${series.join("")}<c:marker val="1"/>${axIds}</c:lineChart>`
          : spec.type === "area"
            ? `<c:areaChart><c:grouping val="standard"/><c:varyColors val="0"/>${series.join("")}${axIds}</c:areaChart>`
            : `<c:scatterChart><c:scatterStyle val="lineMarker"/><c:varyColors val="0"/>${series.join("")}${axIds}</c:scatterChart>`;
    const xAxis =
      spec.type === "scatter"
        ? axis("val", 500000001, 500000002, "b", spec.xLabel, false)
        : axis("cat", 500000001, 500000002, horizontal ? "l" : "b", spec.xLabel, false);
    plot = body + xAxis + axis("val", 500000002, 500000001, horizontal ? "b" : "l", spec.yLabel, true);
  }
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<c:chartSpace xmlns:c="${NS_C}" xmlns:a="${NS_A}" xmlns:r="${NS_R}"><c:roundedCorners val="0"/><c:chart>${
    spec.title ? `<c:title>${rich(spec.title)}</c:title><c:autoTitleDeleted val="0"/>` : '<c:autoTitleDeleted val="1"/>'
  }<c:plotArea><c:layout/>${plot}</c:plotArea>${
    spec.legend ? '<c:legend><c:legendPos val="r"/><c:overlay val="0"/></c:legend>' : ""
  }<c:plotVisOnly val="1"/><c:dispBlanksAs val="gap"/></c:chart></c:chartSpace>`;
}

function drawingXml(anchors: { from: [number, number]; rid: string; id: number; name: string }[]) {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<xdr:wsDr xmlns:xdr="${NS_XDR}" xmlns:a="${NS_A}">${anchors
    .map(
      ({ from: [c, r], rid, id, name }) =>
        `<xdr:twoCellAnchor><xdr:from><xdr:col>${c}</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>${r}</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:from><xdr:to><xdr:col>${c + 8}</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>${r + 15}</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:to><xdr:graphicFrame macro=""><xdr:nvGraphicFramePr><xdr:cNvPr id="${id}" name="${esc(name)}"/><xdr:cNvGraphicFramePr/></xdr:nvGraphicFramePr><xdr:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/></xdr:xfrm><a:graphic><a:graphicData uri="${NS_C}"><c:chart xmlns:c="${NS_C}" xmlns:r="${NS_R}" r:id="${rid}"/></a:graphicData></a:graphic></xdr:graphicFrame><xdr:clientData/></xdr:twoCellAnchor>`,
    )
    .join("")}</xdr:wsDr>`;
}

const rels = (items: { id: string; type: string; target: string }[]) =>
  `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="${NS_PKG}">${items
    .map((r) => `<Relationship Id="${r.id}" Type="${r.type}" Target="${r.target}"/>`)
    .join("")}</Relationships>`;

/** Map each worksheet name to its part path through workbook.xml and its relationships. */
function sheetParts(files: Map<string, Uint8Array>): Map<string, string> {
  const dec = new TextDecoder();
  const wb = dec.decode(files.get("xl/workbook.xml"));
  const wbRels = dec.decode(files.get("xl/_rels/workbook.xml.rels"));
  const targets = new Map<string, string>();
  for (const m of wbRels.matchAll(/<Relationship\b[^>]*>/g)) {
    const id = /\bId="([^"]+)"/.exec(m[0])?.[1];
    const target = /\bTarget="([^"]+)"/.exec(m[0])?.[1];
    if (id && target) targets.set(id, target.replace(/^\/?xl\//, "").replace(/^\//, ""));
  }
  const out = new Map<string, string>();
  for (const m of wb.matchAll(/<sheet\b[^>]*>/g)) {
    const name = /\bname="([^"]*)"/.exec(m[0])?.[1];
    const rid = /\br:id="([^"]+)"/.exec(m[0])?.[1];
    const target = rid && targets.get(rid);
    if (name !== undefined && target)
      out.set(
        name
          .replace(/&quot;/g, '"')
          .replace(/&apos;/g, "'")
          .replace(/&lt;/g, "<")
          .replace(/&gt;/g, ">")
          .replace(/&amp;/g, "&"),
        `xl/${target}`,
      );
  }
  return out;
}

type PlacedChart = { sheet: string; xml: string; anchor: [number, number]; title: string };

/** Add native chart parts to an exceljs-written package. */
export async function addCharts(xlsx: Uint8Array, charts: PlacedChart[]): Promise<Uint8Array> {
  if (!charts.length) return xlsx;
  const files = await readZip(xlsx);
  const enc = new TextEncoder(),
    dec = new TextDecoder();
  const parts = sheetParts(files);
  let types = dec.decode(files.get("[Content_Types].xml"));
  const bySheet = new Map<string, PlacedChart[]>();
  for (const c of charts) bySheet.set(c.sheet, [...(bySheet.get(c.sheet) ?? []), c]);
  let chartNo = 0,
    drawingNo = 0;
  const overrides: string[] = [];
  for (const [sheet, list] of bySheet) {
    const part = parts.get(sheet);
    if (!part || !files.has(part)) throw new Error(`Worksheet ${sheet} is missing from the export.`);
    while (files.has(`xl/drawings/drawing${drawingNo + 1}.xml`)) drawingNo++;
    const drawing = `drawing${++drawingNo}.xml`;
    const anchors = list.map((c, i) => {
      while (files.has(`xl/charts/chart${chartNo + 1}.xml`)) chartNo++;
      const name = `chart${++chartNo}.xml`;
      files.set(`xl/charts/${name}`, enc.encode(c.xml));
      overrides.push(`<Override PartName="/xl/charts/${name}" ContentType="${CT_CHART}"/>`);
      return { from: c.anchor, rid: `rId${i + 1}`, id: i + 2, name: c.title || `Chart ${i + 1}`, target: name };
    });
    files.set(`xl/drawings/${drawing}`, enc.encode(drawingXml(anchors)));
    files.set(
      `xl/drawings/_rels/${drawing}.rels`,
      enc.encode(rels(anchors.map((a) => ({ id: a.rid, type: REL_CHART, target: `../charts/${a.target}` })))),
    );
    overrides.push(`<Override PartName="/xl/drawings/${drawing}" ContentType="${CT_DRAWING}"/>`);
    // Sheet relationship to the drawing.
    const file = part.split("/").pop()!;
    const relPath = part.replace(file, `_rels/${file}.rels`);
    let relXml = files.has(relPath) ? dec.decode(files.get(relPath)) : rels([]);
    let rid = 1;
    while (relXml.includes(`Id="rIdChart${rid}"`)) rid++;
    const drawingRid = `rIdChart${rid}`;
    relXml = relXml.replace(
      "</Relationships>",
      `<Relationship Id="${drawingRid}" Type="${REL_DRAWING}" Target="../drawings/${drawing}"/></Relationships>`,
    );
    files.set(relPath, enc.encode(relXml));
    // <drawing> must precede legacyDrawing/picture/oleObjects/controls/tableParts/extLst.
    let sheetXml = dec.decode(files.get(part));
    if (!/<worksheet\b[^>]*xmlns:r=/.test(sheetXml))
      sheetXml = sheetXml.replace("<worksheet", `<worksheet xmlns:r="${NS_R}"`);
    const tag = `<drawing r:id="${drawingRid}"/>`;
    const before =
      /<(legacyDrawing|legacyDrawingHF|picture|oleObjects|controls|webPublishItems|tableParts|extLst)\b/.exec(sheetXml);
    sheetXml = before
      ? sheetXml.slice(0, before.index) + tag + sheetXml.slice(before.index)
      : sheetXml.replace("</worksheet>", `${tag}</worksheet>`);
    files.set(part, enc.encode(sheetXml));
  }
  types = types.replace("</Types>", `${overrides.join("")}</Types>`);
  files.set("[Content_Types].xml", enc.encode(types));
  return writeZip(files);
}

function usedColumns(cells: Cells) {
  let max = -1;
  for (const ref of Object.keys(cells)) max = Math.max(max, parseRef(ref)?.c ?? -1);
  return max + 1;
}

const argb = (hex: string) => `FF${hex.replace("#", "").toUpperCase()}`;
const isHex = (c: unknown): c is string => typeof c === "string" && /^#[0-9a-f]{6}$/i.test(c);
function styleCell(cell: any, f: CellFormat) {
  if (f.b || f.i || f.u || f.s || f.color || f.font || f.size)
    cell.font = {
      ...(f.b && { bold: true }),
      ...(f.i && { italic: true }),
      ...(f.u && { underline: true }),
      ...(f.s && { strike: true }),
      ...(isHex(f.color) && { color: { argb: argb(f.color) } }),
      ...(f.font && { name: f.font.split(",")[0].replace(/['"]/g, "") }),
      ...(f.size && { size: Math.round(f.size * 0.75) }),
    };
  if (isHex(f.fill)) cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: argb(f.fill) } };
  if (f.align || f.wrap) cell.alignment = { horizontal: f.align, wrapText: !!f.wrap };
  if (f.border) {
    const line = { style: "thin" as const };
    cell.border = { top: line, left: line, bottom: line, right: line };
  }
  const code = excelFormat(f);
  if (code) cell.numFmt = code;
}
function readStyle(cell: any): CellFormat | null {
  const { font, fill, alignment, border, numFmt } = cell;
  const rgb = (c: any) =>
    typeof c?.argb === "string" && c.argb.length === 8 ? `#${c.argb.slice(2).toLowerCase()}` : undefined;
  const color = rgb(font?.color);
  const paint = fill?.type === "pattern" && fill.pattern === "solid" ? rgb(fill.fgColor) : undefined;
  const f: CellFormat = {
    ...(font?.bold && { b: true }),
    ...(font?.italic && { i: true }),
    ...(font?.underline && { u: true }),
    ...(font?.strike && { s: true }),
    ...(color && color !== "#000000" && { color }),
    ...(paint && { fill: paint }),
    ...(["left", "center", "right"].includes(alignment?.horizontal) && { align: alignment.horizontal }),
    ...(alignment?.wrapText && { wrap: true }),
    ...(border?.top && border?.bottom && { border: true }),
    ...fromExcelFormat(numFmt),
  };
  return Object.keys(f).length ? f : null;
}

/** Write every tab as a worksheet, with formulas, cached results and native charts. */
export async function exportWorkbook(book: Book, values: BookValues = bookValues(book)): Promise<Uint8Array> {
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  const used = new Set<string>();
  const names = new Map<string, string>();
  for (const tab of book.sheets) {
    const name = excelSheetName(tab.name, used);
    names.set(tab.id, name);
    const ws = wb.addWorksheet(name);
    const vals = values[tab.name] ?? {};
    for (const [ref, raw] of Object.entries(tab.cells)) {
      const cell = ws.getCell(ref);
      if (raw.startsWith("=")) {
        const result = vals[ref] ?? "";
        cell.value = {
          formula: raw.slice(1),
          result: result !== "" && !Number.isNaN(Number(result)) ? Number(result) : result,
        } as never;
      } else cell.value = raw !== "" && !Number.isNaN(Number(raw)) ? Number(raw) : raw;
    }
    for (const [ref, f] of Object.entries(tab.formats ?? {})) styleCell(ws.getCell(ref), f);
    for (const [c, w] of Object.entries(tab.widths ?? {})) ws.getColumn(Number(c) + 1).width = Math.round(w / 7);
    if (tab.filter) ws.autoFilter = tab.filter.range;
    for (const r of hiddenRows(tab.filter, vals, book.cols, tab.rows)) ws.getRow(r + 1).hidden = true;
    const showGridLines = !tab.noGrid;
    ws.views =
      tab.freezeRow || tab.freezeColumn
        ? [{ state: "frozen", xSplit: tab.freezeColumn ? 1 : 0, ySplit: tab.freezeRow ? 1 : 0, showGridLines }]
        : [{ state: "normal", showGridLines }];
  }
  const charts: PlacedChart[] = [];
  for (const tab of book.sheets) {
    const left = usedColumns(tab.cells) + 1;
    (tab.charts ?? []).forEach((spec) => {
      try {
        const src = resolveRange(book, values, tab, spec.range);
        const data = extractChartData(src.values, src.range, spec.type);
        charts.push({
          sheet: names.get(tab.id)!,
          xml: chartXml(spec, data, names.get(src.sheet.id)!, src.range),
          anchor: [left, 1 + charts.filter((c) => c.sheet === names.get(tab.id)).length * 17],
          title: spec.title,
        });
      } catch {
        // A chart whose range no longer holds chartable data is left out of the file.
      }
    });
  }
  const buf = new Uint8Array((await wb.xlsx.writeBuffer()) as ArrayBuffer);
  return addCharts(buf, charts);
}

/** Read every worksheet of an .xlsx into tabs (cells and formulas; charts are not imported). */
export async function importWorkbook(data: ArrayBuffer, cols: number): Promise<SheetTab[]> {
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(data);
  const used = new Set<string>();
  return wb.worksheets.slice(0, 50).map((ws, i) => {
    const cells: Cells = {};
    const formats: Record<string, CellFormat> = {};
    const widths: Record<string, number> = {};
    ws.eachRow((row, r) =>
      row.eachCell((cell, c) => {
        if (c > cols || r > 5000) return;
        const v: any = cell.value;
        const text =
          v && typeof v === "object" && "formula" in v
            ? `=${v.formula}`
            : v instanceof Date
              ? v.toISOString().slice(0, 10)
              : Array.isArray(v?.richText)
                ? v.richText.map((t: any) => t.text).join("")
                : String(v?.text ?? v?.result ?? v ?? "");
        const ref = `${colName(c - 1)}${r}`;
        if (text !== "") cells[ref] = text;
        const f = readStyle(cell);
        if (f) formats[ref] = f;
      }),
    );
    for (let c = 1; c <= Math.min(cols, ws.columnCount); c++) {
      const w = ws.getColumn(c).width;
      if (w && Math.abs(w - 9) > 0.5) widths[c - 1] = Math.round(Math.max(30, Math.min(600, w * 7)));
    }
    const view = ws.views?.[0];
    return {
      id: `x${i}${Math.random().toString(36).slice(2, 8)}`,
      name: excelSheetName(ws.name || `Sheet${i + 1}`, used),
      cells,
      rows: Math.min(5000, Math.max(100, ws.rowCount)),
      ...(Object.keys(formats).length && { formats }),
      ...(Object.keys(widths).length && { widths }),
      ...(view?.state === "frozen" && view.ySplit === 1 && { freezeRow: true }),
      ...(view?.state === "frozen" && view.xSplit === 1 && { freezeColumn: true }),
    };
  });
}
