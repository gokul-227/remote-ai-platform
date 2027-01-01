import { afterEach, describe, expect, it, vi } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { Brand } from "@/components/Brand";
import { renderToStaticMarkup } from "react-dom/server";
vi.mock("@/lib/site", async (orig) => ({
  ...(await orig<typeof import("@/lib/site")>()),
  SITE_URL: "https://remoteaiplatform.com",
  API_URL: "https://api.example.com",
}));
import { BRAND, breadcrumbJsonLd, organizationJsonLd, websiteJsonLd } from "./brand";
import { PLACES, fetchPlaceJobs } from "./seo";
import { landingSitemap, staticSitemap } from "./sitemaps";
import manifest from "@/app/manifest";
import { Breadcrumbs, JsonLd, PublicFooter } from "@/app/PublicChrome";

afterEach(() => vi.unstubAllGlobals());

describe("brand identity", () => {
  it("uses the Figma palette in the manifest", () => {
    const m = manifest();
    expect(m.theme_color).toBe("#0866FF");
    expect(m.icons?.some((i) => i.purpose === "maskable")).toBe(true);
  });
  it("describes the organisation and site for search engines", () => {
    const org = organizationJsonLd("https://s", "hi@s");
    expect(org.logo.url).toBe("https://s/icons/icon-512.png");
    expect(websiteJsonLd("https://s").publisher).toEqual({ "@id": "https://s/#organization" });
    const crumbs = breadcrumbJsonLd("https://s", [
      ["Home", "/"],
      ["Jobs", "/remote-jobs"],
    ]);
    expect(crumbs.itemListElement[1]).toMatchObject({ position: 2, item: "https://s/remote-jobs" });
    expect(BRAND.navy).toBe("#102A43");
  });
});

describe("logo", () => {
  it("ships the owner's logo in light and dark versions at every size", () => {
    const pub = join(__dirname, "..", "..", "public");
    for (const theme of ["light", "dark"])
      for (const px of [40, 80, 192, 512])
        for (const ext of ["webp", "png"]) expect(existsSync(join(pub, `brand/logo-${theme}-${px}.${ext}`))).toBe(true);
    for (const f of ["favicon-32.png", "favicon-48.png", "icons/maskable-512.png", "brand/email-logo.png"])
      expect(existsSync(join(pub, f))).toBe(true);
    // The old traced drawing is gone everywhere.
    expect(existsSync(join(pub, "brand-mark.svg"))).toBe(false);
  });
  it("shows the light logo in the light theme and the dark logo in the dark theme", () => {
    const html = renderToStaticMarkup(<Brand s={40} />);
    expect(html).toContain('src="/brand/logo-light-40.webp"');
    expect(html).toContain('src="/brand/logo-dark-40.webp"');
    expect(html).toContain("logo-light-80.webp 2x");
    expect(html).toContain('alt="Remote AI Platform"');
    const css = readFileSync(join(__dirname, "..", "figma", "index.css"), "utf8");
    expect(css).toContain('[data-theme="dark"] .rap-logo .rap-logo-light');
  });
});

describe("public chrome", () => {
  it("has a trust footer with privacy, terms, trust, status and contact", () => {
    const html = renderToStaticMarkup(<PublicFooter />);
    for (const href of ["/privacy", "/terms", "/trust", "/status", "/impressum", "mailto:"])
      expect(html).toContain(href);
    expect(html).toContain('href="https://admin.remoteaiplatform.com/status"');
  });
  it("marks the current breadcrumb and escapes JSON-LD", () => {
    const html = renderToStaticMarkup(
      <Breadcrumbs
        trail={[
          ["Home", "/"],
          ["Jobs", "/remote-jobs"],
        ]}
      />,
    );
    expect(html).toContain('aria-current="page"');
    expect(renderToStaticMarkup(<JsonLd data={{ x: "</script>" }} />)).not.toContain("</script><");
  });
});

describe("location landing pages", () => {
  it("are listed in the landing sitemap only when they have enough jobs", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        expect(url).toContain("/landing-snapshot");
        return Response.json({
          updated: "2026-01-02",
          salaries: {},
          counts: Object.fromEntries(PLACES.map((p) => ["/remote-jobs/in/" + p.slug, p.slug === "usa" ? 2 : 9])),
        });
      }),
    );
    const xml = await landingSitemap();
    vi.unstubAllGlobals();
    for (const p of PLACES.filter((p) => p.slug !== "usa")) expect(xml).toContain(`/remote-jobs/in/${p.slug}<`);
    expect(xml).not.toContain("/remote-jobs/in/usa<");
    expect(staticSitemap()).toContain("/trust");
  });
  it("query the API's location filter and read the total", async () => {
    const fetch = vi.fn(async (_url: string) => new Response("[]", { headers: { "x-total-count": "7" } }));
    vi.stubGlobal("fetch", fetch);
    expect((await fetchPlaceJobs(PLACES[0], 1)).total).toBe(7);
    expect(String(fetch.mock.calls[0][0])).toContain("location=usa");
  });
});
