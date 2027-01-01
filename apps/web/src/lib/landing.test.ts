import { afterEach, describe, expect, it, vi } from "vitest";
import {
  MIN_INDEXABLE_JOBS,
  PAGE_SIZE,
  landingCandidates,
  countLabel,
  landingIntro,
  lastPage,
  pageHref,
  parsePage,
  roleSkill,
} from "./landing";
import { PLACES, TOPICS } from "./seo";
import { websiteJsonLd } from "./brand";
import { employerSpec, placeSpec, roleSkillSpec, topicPlaceSpec, topicSpec } from "@/app/remote-jobs/specs";
import { landingMetadata } from "@/app/remote-jobs/Landing";
import { GONE_HTML, proxy } from "@/proxy";
import { NextRequest } from "next/server";

const stats = {
  total: 120,
  new_last_7_days: 14,
  latest_posted_at: "2026-12-18T00:00:00Z",
  top_companies: [
    { name: "Acme", count: 9 },
    { name: "Beta", count: 4 },
  ],
  top_locations: [
    { name: "Germany", count: 12 },
    { name: "United States", count: 10 },
  ],
  top_timezones: [{ name: "UTC+1 to UTC+2", count: 6 }],
  salary_listed_count: 30,
  salary_sample_size: 120,
  salary: { currency: "USD", period: "year", count: 20, low: 90000, median: 130000, high: 180000 },
};

afterEach(() => vi.unstubAllGlobals());

describe("landing intro", () => {
  it("uses only the real aggregates", () => {
    const text = landingIntro("remote Python roles", stats).join(" ");
    expect(text).toContain("120 open remote Python roles");
    expect(text).toContain("14 of them posted in the last 7 days");
    expect(text).toContain("newest posted Dec 18, 2026");
    expect(text).toContain("Acme (9), Beta (4)");
    expect(text).toContain("Germany (12), United States (10)");
    expect(text).toContain("UTC+1 to UTC+2 (6)");
    expect(text).toContain("25% of open listings (30 of 120) publish pay");
    expect(text).toContain("$90,000 to $180,000 a year");
    expect(text).not.toMatch(/guarantee|top 10|#1/i);
  });
  it("says nothing for empty pages and skips pay with too few samples", () => {
    expect(landingIntro("x", null)).toEqual([]);
    expect(landingIntro("x", { ...stats, total: 0 })).toEqual([]);
    const few = landingIntro("x", {
      ...stats,
      salary_listed_count: 0,
      salary_sample_size: 0,
      salary: { ...stats.salary, count: 1 },
    }).join(" ");
    expect(few).not.toContain("publish pay");
  });
});

describe("pagination", () => {
  it("parses only sane page numbers and builds real hrefs", () => {
    expect(parsePage(undefined)).toBe(1);
    expect(parsePage("3")).toBe(3);
    expect(parsePage("0")).toBeNull();
    expect(parsePage("abc")).toBeNull();
    expect(parsePage(["1", "2"])).toBeNull();
    expect(pageHref("/remote-jobs/python", 1)).toBe("/remote-jobs/python");
    expect(pageHref("/remote-jobs/python", 2)).toBe("/remote-jobs/python?page=2");
    expect(lastPage(0)).toBe(1);
    expect(PAGE_SIZE).toBeLessThanOrEqual(30);
    expect(lastPage(PAGE_SIZE + 1)).toBe(2);
  });
});

describe("landing specs", () => {
  it("resolves every page type and rejects unknown slugs", () => {
    expect(topicSpec("python")?.heading).toBe("Remote Python jobs");
    expect(topicSpec("nope")).toBeNull();
    expect(placeSpec("germany")?.filter).toEqual({ location: "germany|deutschland" });
    expect(topicPlaceSpec("python", "germany")?.filter).toEqual({ query: "python", location: "germany|deutschland" });
    expect(roleSkillSpec("backend", "python")?.filter).toEqual({ query: "backend python" });
    expect(roleSkillSpec("python", "backend")).toBeNull();
    expect(roleSkill("in", "python")).toBeNull();
    expect(employerSpec({ slug: "acme", name: "Acme", count: 5 })?.filter).toEqual({ employer: "Acme" });
    expect(employerSpec({ slug: "acme", name: "Acme", count: 5 })?.noindex).toBeUndefined();
    expect(employerSpec({ slug: "acme", name: "Acme", count: 0 })).toMatchObject({ heading: "Jobs at Acme", noindex: true });
  });
  it("breadcrumb trails end at the page itself", () => {
    for (const spec of [
      topicSpec("react"),
      placeSpec("uk"),
      topicPlaceSpec("react", "uk"),
      roleSkillSpec("frontend", "react"),
    ]) {
      expect(spec!.trail[0]).toEqual(["Remote AI Platform", "/"]);
      expect(spec!.trail.at(-1)![1]).toBe(spec!.path);
    }
  });
  it("enumerates role×place, role×skill and employer pages with unique paths", () => {
    const all = landingCandidates([{ slug: "acme", name: "Acme", count: 4 }]);
    const paths = all.map((c) => c.path);
    expect(new Set(paths).size).toBe(paths.length);
    expect(paths).toContain("/remote-jobs/python/in/germany");
    expect(paths).toContain("/remote-jobs/backend/python");
    expect(paths).toContain("/remote-jobs/at/acme");
    expect(all.length).toBeGreaterThan(TOPICS.length * PLACES.length);
  });
});

describe("landing metadata", () => {
  const stub = (total: number) =>
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify({ ...stats, total }), { status: 200 })),
    );
  it("is self-canonical with a data-driven description", async () => {
    stub(120);
    // F093: the month is the current one at render time, even if the newest job is older.
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-20T12:00:00Z"));
    const md = await landingMetadata(topicSpec("python"), Promise.resolve({ page: "2" }));
    vi.useRealTimers();
    expect(md.alternates?.canonical).toBe("/remote-jobs/python?page=2");
    expect(md.title).toContain("Remote Python jobs (120)");
    expect(md.title).toContain("Dec 2026");
    expect(String(md.title)).toMatch(/page 2|p\.2/);
    expect(String(md.title).length).toBeLessThanOrEqual(65);
    expect(md.description).toContain("14 new this week");
    expect(md.description).toContain("25% list pay");
    expect(md.description).toContain("December 2026");
    expect(String(md.description).length).toBeLessThanOrEqual(158);
    expect(md.openGraph?.title).toBe(md.title);
    expect(md.twitter?.title).toBe(md.title);
    expect(md.robots).toBeUndefined();
  });
  it("uses the current month, not the newest job's, in the title (F093)", async () => {
    stub(120);
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2027-02-03T08:00:00Z"));
    const md = await landingMetadata(topicSpec("python"), Promise.resolve({}));
    vi.useRealTimers();
    expect(md.title).toContain("Feb 2027");
    expect(md.description).toContain("February 2027");
  });
  it("noindexes thin and out-of-range pages", async () => {
    stub(MIN_INDEXABLE_JOBS - 1);
    expect((await landingMetadata(topicSpec("python"), Promise.resolve({}))).robots).toEqual({
      index: false,
      follow: true,
    });
    stub(120);
    expect((await landingMetadata(topicSpec("python"), Promise.resolve({ page: "99" }))).robots).toMatchObject({
      index: false,
    });
  });
});

describe("structured data", () => {
  it("WebSite declares a SearchAction that points at a real search URL", () => {
    const ld = websiteJsonLd("https://s") as unknown as { potentialAction: { target: { urlTemplate: string } } };
    expect(ld.potentialAction.target.urlTemplate).toBe("https://s/remote-jobs?q={search_term_string}");
  });
});

describe("410 proxy", () => {
  const id = "52b9b391-db5a-4615-a575-11ad2492069f";
  it("answers 410 for long-gone jobs", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify({ state: "gone" }))),
    );
    const res = await proxy(new NextRequest(`https://s/jobs/${id}`));
    expect(res.status).toBe(410);
    expect(await res.text()).toBe(GONE_HTML);
  });
  it("returns 410 with escaped live alternatives for recent expirations", async () => {
    vi.stubGlobal("fetch", vi.fn()
      .mockResolvedValueOnce(Response.json({ state: "expired" }))
      .mockResolvedValueOnce(Response.json([{ id, title: "<Dev>" }])));
    const res = await proxy(new NextRequest(`https://s/jobs/${id}`));
    expect(res.status).toBe(410);
    expect(await res.text()).toContain("&lt;Dev&gt;");
  });
  it("lets live and unknown jobs through, and fails open", async () => {
    for (const r of [
      new Response(JSON.stringify({ state: "live" })),
      new Response("{}", { status: 404 }),
    ]) {
      vi.stubGlobal(
        "fetch",
        vi.fn(async () => r),
      );
      expect((await proxy(new NextRequest(`https://s/jobs/${id}`))).status).toBe(200);
    }
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Promise.reject(new Error("down"))),
    );
    expect((await proxy(new NextRequest(`https://s/jobs/${id}`))).status).toBe(200);
    expect((await proxy(new NextRequest("https://s/jobs/not-a-uuid"))).status).toBe(200);
  });
});

describe("capped counts", () => {
  it("adds + only when the API reports the count cap", () => {
    expect(countLabel(10000, true)).toBe("10,000+");
    expect(countLabel(9876, false)).toBe("9,876");
    expect(countLabel(12)).toBe("12");
  });

  it("never states a capped total as an exact figure", () => {
    const [first] = landingIntro("remote jobs", {
      total: 10000,
      total_capped: true,
      new_last_7_days: 1000,
      new_last_7_days_capped: true,
      top_companies: [],
    });
    expect(first).toBe("There are 10,000+ open remote jobs right now, 1,000+ of them posted in the last 7 days.");
  });
});

describe("inventory gates", () => {
  it("requires five open roles for skill, role, place and skill by country", async () => {
    const specs = [
      topicSpec("kubernetes"),
      topicSpec("technical-writer"),
      placeSpec("estonia"),
      topicPlaceSpec("kubernetes", "estonia"),
    ];
    for (const count of [4, 5]) {
      vi.stubGlobal(
        "fetch",
        vi.fn(async () => Response.json({ ...stats, total: count })),
      );
      for (const spec of specs) {
        expect(spec).toBeTruthy();
        const md = await landingMetadata(spec, Promise.resolve({}));
        expect(md.robots).toEqual(count === 5 ? undefined : { index: false, follow: true });
        expect(md.alternates?.canonical).toBe(spec!.path);
      }
    }
  });
});
