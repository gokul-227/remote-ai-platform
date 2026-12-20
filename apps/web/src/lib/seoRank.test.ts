import { afterEach, describe, expect, it, vi } from "vitest";
import { employerSitemap, sitemapIndex, isLandingHub, landingSitemap, staticSitemap } from "./sitemaps";
import { landingTotal, trendSentence } from "./landing";

afterEach(() => vi.unstubAllGlobals());
const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers });

describe("landing sitemap", () => {
  it("lists hubs when stats are unknown, combinations only when known big enough, and every employer", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        const u = String(url);
        if (u.includes("employer-sitemap"))
          return json({ total: 1, entries: [{ slug: "acme", latest_posted_at: "2026-01-02" }] });
        return json({
          updated: "2026-01-02",
          salaries: { backend: [{ count: 20 }], frontend: [{ count: 19 }] },
          counts: {
            "/remote-jobs/python/in/germany": 12,
            "/remote-jobs/rust": 1,
            "/remote-jobs/backend/python": 5,
            "/remote-jobs/backend/java": 4,
          },
        });
      }),
    );
    const xml = await landingSitemap();
    expect(xml).toContain("/remote-jobs/python</loc>"); // hub, unknown: kept
    expect(xml).toContain("/remote-jobs/in/germany</loc>");
    expect(xml).toContain("/remote-jobs/python/in/germany</loc>"); // known 12
    expect(xml).not.toContain("/remote-jobs/aws</loc>");
    expect(xml).not.toContain("/remote-jobs/in/estonia</loc>");
    expect(xml).not.toContain("/remote-jobs/rust</loc>"); // known thin
    expect(xml).not.toContain("/remote-jobs/java/in/germany</loc>"); // unknown combination
    expect(xml).toContain("/remote-jobs/backend/python<");
    expect(xml).not.toContain("/remote-jobs/backend/java<");
    expect(xml).toContain("/remote-salaries/backend<");
    expect(xml).not.toContain("/remote-salaries/frontend<");
    expect(fetch).toHaveBeenCalledTimes(1);
    const index = sitemapIndex({ jobs: 0, people: 0, companies: 0, posts: 0 }, 10001);
    expect(index).toContain("/sitemaps/employers/2.xml");
    expect(index).not.toContain("/sitemaps/employers/3.xml");
    expect(await employerSitemap(0)).toContain("/remote-jobs/at/acme</loc><lastmod>2026-01-02");
  });

  it("answers within its budget even when every lookup hangs", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) =>
        String(url).includes("employers")
          ? json([])
          : new Promise<Response>((r) => setTimeout(() => r(json({}, 503)), 5)),
      ),
    );
    const started = Date.now();
    const xml = await landingSitemap(20);
    expect(Date.now() - started).toBeLessThan(2000);
    expect(xml).toContain("/remote-jobs/python</loc>");
  });

  it("aborts the hung snapshot request at one deadline", async () => {
    const signals: AbortSignal[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn((_url: string, init: RequestInit) => {
        const signal = init.signal!;
        signals.push(signal);
        return new Promise<Response>((_resolve, reject) => {
          signal.addEventListener("abort", () => reject(signal.reason), { once: true });
        });
      }),
    );
    const started = Date.now();
    const xml = await landingSitemap(25);
    expect(Date.now() - started).toBeLessThan(500);
    expect(signals).toHaveLength(1);
    expect(new Set(signals).size).toBe(1);
    expect(signals.every((s) => s.aborted)).toBe(true);
    expect(xml).toContain("/remote-jobs/python</loc>");
    expect(xml).not.toContain("/remote-jobs/python/in/germany</loc>");
  });

  it("recognises hubs and lists guides and the HTML site map", () => {
    expect(isLandingHub("/remote-jobs/python")).toBe(true);
    expect(isLandingHub("/remote-jobs/in/germany")).toBe(true);
    expect(isLandingHub("/remote-jobs/python/in/germany")).toBe(false);
    expect(isLandingHub("/remote-jobs/backend/python")).toBe(false);
    const xml = staticSitemap();
    expect(xml).toContain("/guides/remote-salary-guide</loc>");
    expect(xml).toContain("/sitemap</loc>");
  });
});

describe("landing totals", () => {
  it("keeps a confirmed empty combination thin when stats fail", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) =>
        url.includes("landing-stats") ? json({}, 503) : json([], 200, { "x-total-count": "0" }),
      ),
    );
    expect((await landingTotal({ query: "backend python" })).total).toBe(0);
  });
  it("falls back to the job list, and reports unknown instead of zero", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) =>
        String(url).includes("landing-stats") ? json({}, 504) : json([{ id: "a" }], 200, { "x-total-count": "42" }),
      ),
    );
    expect((await landingTotal({ query: "python" })).total).toBe(42);
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => json({}, 504)),
    );
    expect((await landingTotal({ query: "python" })).total).toBeNull();
  });

  it("describes the weekly trend only with data", () => {
    expect(trendSentence([1, 2, 3, 4])).toContain("1, 2, 3 and 4");
    expect(trendSentence([0, 0, 0, 0])).toBeNull();
    expect(trendSentence(undefined)).toBeNull();
  });
});

it("publishes new categories only with enough inventory", async () => {
  const paths = [
    "/remote-jobs/aws",
    "/remote-jobs/business-analyst",
    "/remote-jobs/in/estonia",
    "/remote-jobs/aws/in/estonia",
  ];
  for (const total of [4, 5]) {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        json({ updated: "2026-12-01", salaries: {}, counts: Object.fromEntries(paths.map((path) => [path, total])) }),
      ),
    );
    const xml = await landingSitemap();
    for (const path of paths) expect(xml.includes(path + "</loc>")).toBe(total === 5);
  }
});
