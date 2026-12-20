// @vitest-environment node
import { expect, it, vi } from "vitest";
import { Document, Packer, Paragraph } from "docx";
// Node defaults to filesystem input. Exercise the same browser build as Next.
vi.mock("mammoth", async () => {
  const name = "mammoth/mammoth.browser.js";
  return (await import(name)).default;
});
import { resumeText } from "./resume";
it("reads a local DOCX and rejects other formats", async () => {
  const doc = new Document({ sections: [{ children: [new Paragraph("Experience")] }] });
  const blob = await Packer.toBlob(doc);
  expect(await resumeText(new File([blob], "cv.docx"))).toContain("Experience");
  await expect(resumeText(new File([blob], "cv.exe"))).rejects.toThrow();
});
it("extracts a PDF text layer", async () => {
  const content = "BT /F1 14 Tf 50 700 Td (Education) Tj ET";
  const pdf = [
    "%PDF-1.4",
    "1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj",
    "2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj",
    "3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >> endobj",
    "4 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj",
    "5 0 obj << /Length " + content.length + " >> stream",
    content,
    "endstream",
    "endobj",
    "trailer << /Root 1 0 R /Size 6 >>",
    "%%EOF",
  ].join("\n");
  expect(await resumeText(new File([pdf], "cv.pdf"))).toContain("Education");
});
