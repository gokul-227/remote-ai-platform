import JSZip from "jszip";
import { expect, it } from "vitest";
import { DEFAULT_PAGE, splitPages, type Block } from "./office/docs_ext";
import { buildDocx } from "./office/docs_io";
import { buildPptx } from "./office/slides_io";

const block = (pos: number, height: number, more: Partial<Block> = {}): Block => ({
  pos,
  height,
  above: 0,
  below: 0,
  inset: 0,
  ...more,
});

it("splits blocks into pages and leaves the rest of a page free", () => {
  expect(splitPages([block(0, 60), block(5, 30), block(9, 50)], 100)).toEqual({
    gaps: [{ pos: 9, rest: 10, inset: 0, page: 2 }],
    pages: 2,
    left: 50,
  });
  expect(splitPages([], 100)).toMatchObject({ gaps: [], pages: 1 });
});

it("moves a heading to the next page with the text it introduces", () => {
  const r = splitPages([block(0, 70), block(5, 20, { keep: true }), block(9, 40)], 100);
  expect(r.gaps).toEqual([{ pos: 5, rest: 30, inset: 0, page: 2 }]);
  expect(r.left).toBe(40);
});

it("finishes when headings alone fill a page, and follows page breaks", () => {
  const heads = Array.from({ length: 6 }, (_, i) => block(i, 60, { keep: true }));
  expect(splitPages(heads, 100).pages).toBe(6);
  expect(splitPages([block(0, 10, { breaks: true }), block(2, 10)], 100).gaps).toEqual([
    { pos: 2, rest: 90, inset: 0, page: 2 },
  ]);
});

const bytesOf = (b: Blob) =>
  new Promise<ArrayBuffer>((done, fail) => {
    const r = new FileReader();
    r.onload = () => done(r.result as ArrayBuffer);
    r.onerror = () => fail(r.error);
    r.readAsArrayBuffer(b);
  });

it("exports a Word file with its headings, formats, lists and tables", async () => {
  const text = (t: string, ...marks: string[]) => ({ type: "text", text: t, marks: marks.map((type) => ({ type })) });
  const para = (...content: unknown[]) => ({ type: "paragraph", content });
  const content = {
    type: "doc",
    content: [
      { type: "heading", attrs: { level: 1 }, content: [text("Plan & price")] },
      para(text("Very "), text("important", "bold")),
      { type: "bulletList", content: [{ type: "listItem", content: [para(text("First point"))] }] },
      {
        type: "table",
        content: [{ type: "tableRow", content: [{ type: "tableCell", content: [para(text("In a cell"))] }] }],
      },
    ],
  };
  const zip = await JSZip.loadAsync(await bytesOf(await buildDocx(content, DEFAULT_PAGE, "Plan")));
  const xml = await zip.file("word/document.xml")!.async("string");
  expect(xml).toContain("Plan &amp; price");
  expect(xml).toContain("Heading1");
  expect(xml).toMatch(/<w:b\/>[\s\S]*important/);
  expect(xml).toContain("<w:numPr>");
  expect(xml).toMatch(/<w:tbl>[\s\S]*In a cell/);
});

it("exports a PowerPoint file with one slide each and the speaker notes", async () => {
  const out = await buildPptx(
    [
      { title: "Welcome", body: "Team day", layout: "cover", notes: "Smile" },
      { title: "Two sides", body: "Left", body2: "Right", layout: "two" },
    ],
    "forest",
  );
  const zip = await JSZip.loadAsync((await out.write({ outputType: "arraybuffer" })) as ArrayBuffer);
  expect(Object.keys(zip.files).filter((f) => /^ppt\/slides\/slide\d+\.xml$/.test(f))).toHaveLength(2);
  expect(await zip.file("ppt/slides/slide1.xml")!.async("string")).toContain("Welcome");
  expect(await zip.file("ppt/slides/slide2.xml")!.async("string")).toContain("Right");
  expect(await zip.file("ppt/notesSlides/notesSlide1.xml")!.async("string")).toContain("Smile");
});
