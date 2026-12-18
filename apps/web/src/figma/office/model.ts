/* Types and small helpers shared by Docs, Sheets and Slides. */
export type Kind = "DOC" | "SHEET" | "SLIDES";
export interface DocFile {
  id: string;
  kind: Kind;
  title: string;
  owner_id: string;
  version: number;
  updated_at: string;
  my_role: "OWNER" | "EDIT" | "COMMENT" | "VIEW";
  content: any;
}

export const APP_NAME: Record<Kind, string> = { DOC: "Docs", SHEET: "Sheets", SLIDES: "Slides" };
export const KIND_LABEL: Record<Kind, string> = { DOC: "Document", SHEET: "Spreadsheet", SLIDES: "Presentation" };
export const KIND_ROUTE: Record<Kind, string> = { DOC: "docs", SHEET: "sheets", SLIDES: "slides" };
/** The API refuses content above 1 MB; pictures are shrunk to fit well inside it. */
export const MAX_CONTENT = 1_000_000;

export interface EditorProps {
  doc: DocFile;
  editable: boolean;
  onChange: (content: any) => void;
  /** Open the comments, history or sharing panel of the shared title bar. */
  openPanel: (panel: "comments" | "versions" | "share") => void;
}

export const uid = () => Math.random().toString(36).slice(2, 10);

export function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name.replace(/[\\/:*?"<>|]+/g, "-");
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Print a copy of one element only. Save as PDF is offered by the browser's print window. */
export function printNode(node: HTMLElement, pageRule: string) {
  const copy = node.cloneNode(true) as HTMLElement;
  const box = document.createElement("div");
  box.className = "rap-of-print";
  box.appendChild(copy);
  const style = document.createElement("style");
  style.textContent = `@page { ${pageRule} }`;
  const done = () => {
    box.remove();
    style.remove();
    document.body.classList.remove("rap-of-printing");
    window.removeEventListener("afterprint", done);
  };
  document.head.appendChild(style);
  document.body.appendChild(box);
  document.body.classList.add("rap-of-printing");
  window.addEventListener("afterprint", done);
  window.print();
}

/** Read a picture, shrink it and return it as a data URL small enough to keep in the file. */
export async function pictureData(file: File, maxSide = 1280, maxChars = 260_000) {
  if (!/^image\/(png|jpe?g|webp|gif)$/.test(file.type)) throw new Error("Choose a PNG, JPEG, WebP or GIF picture.");
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    await new Promise((ok, no) => {
      img.onload = ok;
      img.onerror = () => no(new Error("This picture can’t be read."));
      img.src = url;
    });
    const keepAlpha = file.type !== "image/jpeg";
    let side = maxSide;
    for (let n = 0; n < 6; n++, side = Math.round(side * 0.7)) {
      const k = Math.min(1, side / Math.max(img.naturalWidth, img.naturalHeight));
      const c = document.createElement("canvas");
      c.width = Math.max(1, Math.round(img.naturalWidth * k));
      c.height = Math.max(1, Math.round(img.naturalHeight * k));
      const g = c.getContext("2d")!;
      g.drawImage(img, 0, 0, c.width, c.height);
      const tries = keepAlpha ? [c.toDataURL("image/png")] : [c.toDataURL("image/jpeg", 0.82)];
      if (keepAlpha && n >= 2) {
        // A photo saved as PNG: put it on white and use JPEG instead.
        g.globalCompositeOperation = "destination-over";
        g.fillStyle = "#fff";
        g.fillRect(0, 0, c.width, c.height);
        tries.push(c.toDataURL("image/jpeg", 0.8));
      }
      const src = tries.find((t) => t.length <= maxChars);
      if (src) return { src, width: c.width, height: c.height };
    }
    throw new Error("This picture is too large to keep in the file.");
  } finally {
    URL.revokeObjectURL(url);
  }
}
