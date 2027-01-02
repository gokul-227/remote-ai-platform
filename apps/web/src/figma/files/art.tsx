import { useState } from "react";
import { safeHref, useApi } from "../live";
import { Ic, cx } from "../rap_kit";
import { LAYOUTS, SlideView } from "../office/SlideView";
import type { DocPreview, Entry } from "./model";

/** A folder, drawn in the product blue. */
export function FolderArt({ shared }: { shared?: boolean }) {
  return (
    <span className="rap-fl-folder">
      <svg viewBox="0 0 96 76" aria-hidden>
        <path d="M6 14a6 6 0 0 1 6-6h22a6 6 0 0 1 4.6 2.2L43 16h41a6 6 0 0 1 6 6v44a6 6 0 0 1-6 6H12a6 6 0 0 1-6-6z" />
        <path className="front" d="M6 28h84v38a6 6 0 0 1-6 6H12a6 6 0 0 1-6-6z" />
      </svg>
      {shared && <Ic n="users" s={18} />}
    </span>
  );
}

/** A small drawing of the start of a Docs, Sheets or Slides file. */
export function DocArt({
  kind,
  preview,
  name,
  readable,
}: {
  kind: string;
  preview?: DocPreview | null;
  name: string;
  /** In a preview dialog the page is the content itself: real text, read aloud. */
  readable?: boolean;
}) {
  // In a tile the text is drawn from data-t (see below); in a preview it is real text.
  const t = (text: string) => (readable ? { children: text } : { "data-t": text });
  if (kind === "SHEET")
    return (
      <span className="rap-fl-page" data-kind="SHEET" aria-hidden={!readable}>
        <span className="grid">
          {(preview?.rows ?? Array.from({ length: 9 }, () => ["", "", "", "", ""])).flatMap((r, y) =>
            r.map((v, x) => <i key={`${x}-${y}`} {...t(v)} />),
          )}
        </span>
      </span>
    );
  if (kind === "SLIDES")
    return (
      <span className="rap-fl-page" data-kind="SLIDES" aria-hidden={!readable}>
        <SlideView
          theme={preview?.theme}
          slide={{
            title: preview ? (preview.title ?? "") : name,
            body: preview?.body ?? "",
            body2: preview?.body2,
            layout: LAYOUTS.find(([k]) => k === preview?.layout)?.[0],
            bg: preview?.bg,
          }}
        />
      </span>
    );
  return (
    <span className="rap-fl-page" data-kind="DOC" aria-hidden={!readable}>
      {!preview?.lines?.length && <b {...t(name)} />}
      {(preview?.lines ?? []).map((l, i) => (l.heading ? <b key={i} {...t(l.text)} /> : <i key={i} {...t(l.text)} />))}
    </span>
  );
}

const EXT_TONE: Record<string, string> = {
  PDF: "red",
  Spreadsheet: "green",
  Presentation: "amber",
  Document: "blue",
  Image: "violet",
  Video: "violet",
};
function FileArt({ e }: { e: Entry }) {
  const dot = e.name.lastIndexOf(".");
  const ext = dot > 0 && e.name.length - dot <= 6 ? e.name.slice(dot + 1) : e.type;
  return (
    <span className="rap-fl-file" data-tone={EXT_TONE[e.type] ?? "grey"} aria-hidden>
      <b data-t={ext} />
    </span>
  );
}
function ImageArt({ e }: { e: Entry }) {
  const q = useApi<{ kind: string; url?: string }>(`/files/${e.id}/preview`);
  const [broken, setBroken] = useState(false);
  const src = q.data?.kind === "url" ? safeHref(q.data.url) : null;
  if (!src || broken) return <FileArt e={e} />;
  // eslint-disable-next-line @next/next/no-img-element
  return <img className="rap-fl-photo" src={src} alt="" draggable={false} onError={() => setBroken(true)} />;
}

// Text inside these pictures is drawn from data-t by CSS (files.css), so a file's button is named by
// its file name alone (WCAG 2.5.3, axe label-content-name-mismatch), as avatars do with initials.

/** The picture for any row: folder, image, document page or file. */
export function Art({ e, big }: { e: Entry; big?: boolean }) {
  return (
    <span className={cx("rap-fl-art", big && "is-big")} aria-hidden="true">
      {e.kind === "folder" ? (
        <FolderArt shared={!e.mine} />
      ) : e.doc ? (
        <DocArt kind={e.doc.kind} preview={e.doc.preview} name={e.name} />
      ) : e.type === "Image" && !e.node?.trashed_at ? (
        <ImageArt e={e} />
      ) : (
        <FileArt e={e} />
      )}
    </span>
  );
}

/** The small coloured icon used in lists and columns. */
export function Glyph({ e }: { e: Entry }) {
  const [icon, tone] =
    e.kind === "folder"
      ? ["folder", "folder"]
      : e.type === "Document"
        ? ["file", "docs"]
        : e.type === "Spreadsheet"
          ? ["grid", "sheets"]
          : e.type === "Presentation"
            ? ["play", "slides"]
            : e.type === "Image"
              ? ["image", "media"]
              : e.type === "Video"
                ? ["video", "media"]
                : ["file", e.type === "PDF" ? "pdf" : "other"];
  return (
    <span className="rap-fl-glyph" data-tone={tone} aria-hidden>
      <Ic n={icon} s={14} />
    </span>
  );
}

export const TagDots = ({ tags }: { tags: Entry["tags"] }) =>
  tags.length ? (
    <span className="rap-fl-dots" aria-label={`Tags: ${tags.map((t) => t.name).join(", ")}`} role="img">
      {tags.slice(0, 3).map((t) => (
        <i key={t.name} data-tag={t.color} />
      ))}
    </span>
  ) : null;
