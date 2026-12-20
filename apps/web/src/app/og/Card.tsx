import { ImageResponse } from "next/og";
import { labels, preview } from "@/lib/preview";

// Next fetches remote fonts and emoji for missing glyphs. Restrict image text
// to the bundled font. Metadata and page content keep the full Unicode text.
function cardLine(value: string | null | undefined, limit: number) {
  const clean = value?.normalize("NFC").replace(/\s+/gu, " ").trim() ?? "";
  if (/[^ -~À-ÖØ-öø-ÿ’“”–—]/u.test(clean)) return "";
  return clean.length > limit ? clean.slice(0, limit).trimEnd() + "..." : clean;
}

export async function card(kind: string, id: string) {
  const data = await preview(kind, id);
  if (!data) return new Response(null, { status: 404 });
  const label = labels[kind as keyof typeof labels];
  const title = cardLine(data.title, 76) || "Explore this " + label.toLowerCase();
  const subtitle = cardLine(data.starts_at ? new Date(data.starts_at).toUTCString() : data.subtitle, 48);
  return new ImageResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        background: "linear-gradient(115deg,#11275e,#244bc0)",
        color: "white",
        padding: 65,
        flexDirection: "column",
        justifyContent: "space-between",
      }}
    >
      <svg width="390" height="500" viewBox="0 0 390 500" style={{ position: "absolute", right: 0, top: 60 }}>
        <circle cx="260" cy="250" r="220" stroke="#6882eb" strokeWidth="3" fill="none" />
        <circle cx="260" cy="250" r="160" fill="#604de1" />
        <path d="M140 305L245 174L322 310" stroke="#ade9ff" strokeWidth="18" fill="none" />
        <circle cx="140" cy="305" r="37" fill="#56f1ce" />
        <circle cx="245" cy="174" r="52" fill="#fff" />
        <circle cx="322" cy="310" r="28" fill="#ffcc5e" />
      </svg>
      <div style={{ display: "flex", fontSize: 34, color: "#a6f9de" }}>{label.toUpperCase()}</div>
      <div style={{ display: "flex", flexDirection: "column", width: 760 }}>
        <div
          style={{
            display: "flex",
            fontSize: title.length > 42 ? 48 : 64,
            fontWeight: 700,
            lineHeight: 1.13,
            wordBreak: "break-word",
          }}
        >
          {title}
        </div>
        {subtitle && (
          <div style={{ display: "flex", fontSize: 32, wordBreak: "break-word", color: "#dbedff", marginTop: 18 }}>
            {subtitle}
          </div>
        )}
      </div>
      <div style={{ display: "flex", fontSize: 34, fontWeight: 700 }}>Remote AI Platform</div>
    </div>,
    { width: 1200, height: 630, headers: { "Cache-Control": "no-store" } },
  );
}
