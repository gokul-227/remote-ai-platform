import { ImageResponse } from "next/og";
import { labels, preview } from "@/lib/preview";
import { LOGO_PNG } from "./logo";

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
  // Same look as the site: page grey, white card, accent blue, the owner's logo. No gradients.
  return new ImageResponse(
    <div style={{ width: "100%", height: "100%", display: "flex", background: "#F0F2F5", padding: 48 }}>
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          width: "100%",
          background: "#FFFFFF",
          borderRadius: 8,
          padding: 56,
          color: "#080809",
          boxShadow: "0 1px 2px rgba(0,0,0,0.2)",
        }}
      >
        <div style={{ display: "flex", fontSize: 30, fontWeight: 700, color: "#0064D1" }}>{label}</div>
        <div style={{ display: "flex", flexDirection: "column", width: 960 }}>
          <div
            style={{
              display: "flex",
              fontSize: title.length > 42 ? 52 : 64,
              fontWeight: 700,
              lineHeight: 1.13,
              wordBreak: "break-word",
            }}
          >
            {title}
          </div>
          {subtitle && (
            <div style={{ display: "flex", fontSize: 32, wordBreak: "break-word", color: "#65686C", marginTop: 18 }}>
              {subtitle}
            </div>
          )}
        </div>
        <div style={{ display: "flex", alignItems: "center", fontSize: 34, fontWeight: 700, color: "#0064D1" }}>
          {/* eslint-disable-next-line @next/next/no-img-element, jsx-a11y/alt-text */}
          <img src={LOGO_PNG} width={64} height={64} style={{ marginRight: 16 }} />
          Remote AI Platform
        </div>
      </div>
    </div>,
    { width: 1200, height: 630, headers: { "Cache-Control": "no-store" } },
  );
}
