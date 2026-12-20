export async function resumeText(file: File) {
  if (!/\.(pdf|docx)$/i.test(file.name) || file.size > 5 * 1024 * 1024) throw Error("Choose a PDF or DOCX up to 5 MB.");
  const data = await file.arrayBuffer();
  let text = "";
  if (/\.docx$/i.test(file.name)) {
    const { extractRawText } = await import("mammoth");
    text = (await extractRawText({ arrayBuffer: data })).value;
  } else {
    const { getDocument } = await import("unpdf/pdfjs");
    const task = getDocument({ data, disableFontFace: true, useWorkerFetch: false });
    try {
      const doc = await task.promise;
      if (doc.numPages > 30) throw Error("Too many pages");
      for (let i = 1; i <= doc.numPages; i++) {
        const page = await doc.getPage(i);
        const { items } = await page.getTextContent();
        for (const item of items) if ("str" in item) text += item.str + (item.hasEOL ? "\n" : " ");
        text += "\n";
      }
    } finally {
      await task.destroy();
    }
  }
  if (!text.trim() || text.length > 60000) throw Error("No usable text");
  return text.trim();
}
