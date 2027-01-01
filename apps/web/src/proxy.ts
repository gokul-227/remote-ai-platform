import { internalPublicReadHeaders } from "@/lib/internalPublicRead";
import { NextResponse, type NextRequest } from "next/server";

// Closed listings return 410. If availability is unavailable, render the normal page.
const API_URL = process.env.API_INTERNAL_URL || process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";
const UUID = /^\/jobs\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/?$/i;

export const GONE_HTML = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Job no longer available | Remote AI Platform</title></head><body style="font-family:system-ui,sans-serif;max-width:40rem;margin:4rem auto;padding:0 1rem;color:#102A43"><h1>This job is no longer available</h1><p>The listing was removed or closed.</p><p><a href="/remote-jobs">Browse current remote jobs</a></p></body></html>`;

async function closedPage(id: string) {
  try {
    const response = await fetch(`${API_URL}/api/v1/jobs/${id}/alternatives`, {
      headers: internalPublicReadHeaders(), signal: AbortSignal.timeout(1500),
    });
    if (!response.ok) return GONE_HTML;
    const jobs: { id: string; title: string }[] = await response.json();
    const links = jobs.filter(j => UUID.test(`/jobs/${j.id}`)).map(j => {
      const title = j.title.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
      return `<li><a href="/jobs/${j.id}">${title}</a></li>`;
    });
    return links.length ? GONE_HTML.replace("</body>", () =>
      `<h2>Other open jobs</h2><ul>${links.join("")}</ul></body>`) : GONE_HTML;
  } catch {
    return GONE_HTML;
  }
}

export async function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  if (/^\/(?:login|signup|register|dashboard|app(?:\/.*)?)$/.test(pathname)) {
    const hash = pathname === "/login" ? "#login" : ["/signup", "/register"].includes(pathname) ? "#register" : "";
    return new NextResponse(null, {
      status: 301,
      headers: { Location: new URL("/" + search + hash, process.env.NEXT_PUBLIC_SITE_URL || request.url).href, "X-Robots-Tag": "noindex, nofollow" },
    });
  }
  const match = UUID.exec(request.nextUrl.pathname);
  if (!match) return NextResponse.next();
  try {
    const res = await fetch(`${API_URL}/api/v1/jobs/${match[1]}/availability`, {
      headers: internalPublicReadHeaders(),
      signal: AbortSignal.timeout(1500),
    });
    if (res.ok && ["gone", "expired"].includes((await res.json()).state))
      return new NextResponse(await closedPage(match[1]), {
        status: 410,
        headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "public, max-age=3600" },
      });
  } catch {
    // fall through to the page
  }
  return NextResponse.next();
}

export const config = { matcher: ["/jobs/:id", "/login", "/signup", "/register", "/dashboard", "/app/:path*"] };
