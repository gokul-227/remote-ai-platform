import { afterEach, describe, expect, it, vi } from "vitest";
import { HUB, THEMEN, fetchThema, liveThemen, themaBySlug, themaPath, themaQuery, zahl } from "./homeoffice";
import { homeofficeSitemap } from "./sitemaps";
import { themaMetadata } from "@/app/homeoffice-jobs/Homeoffice";

const answer = (total: number) =>
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response("[]", { status: 200, headers: { "x-total-count": String(total) } })),
  );
afterEach(() => vi.unstubAllGlobals());

describe("German home-office pages", () => {
  it("asks for remote jobs only, and keeps every alternative title", () => {
    for (const t of [HUB, ...THEMEN]) expect(new URLSearchParams(themaQuery(t)).get("is_remote")).toBe("true");
    const q = new URLSearchParams(themaQuery(themaBySlug("call-center")!, 3));
    expect(q.getAll("title")).toContain("kundenservice");
    expect(q.getAll("title").length).toBeGreaterThan(3);
    expect(q.get("skip")).toBe("60");
  });

  it("has unique slugs, headings and advice", () => {
    expect(new Set(THEMEN.map((t) => t.slug)).size).toBe(THEMEN.length);
    expect(new Set(THEMEN.map((t) => t.heading)).size).toBe(THEMEN.length);
    const tips = THEMEN.flatMap((t) => t.tips);
    expect(new Set(tips).size).toBe(tips.length);
    expect(themaPath(HUB)).toBe("/homeoffice-jobs");
    expect(themaBySlug("nope")).toBeNull();
  });

  it("offers a page to search engines only with enough jobs", async () => {
    answer(4);
    expect(await liveThemen()).toEqual([]);
    await expect(homeofficeSitemap()).rejects.toThrow();
    const thin = await themaMetadata(themaBySlug("minijob"), Promise.resolve({}));
    expect(thin.robots).toEqual({ index: false, follow: true });
    answer(1234);
    expect(await liveThemen()).toHaveLength(THEMEN.length + 1);
    expect(await homeofficeSitemap()).toContain("/homeoffice-jobs/teilzeit</loc>");
    const meta = await themaMetadata(themaBySlug("minijob"), Promise.resolve({}));
    expect(meta.robots).toBeUndefined();
    expect(meta.title).toContain("Minijobs im Homeoffice: 1.234 Stellen");
    expect(meta.alternates?.canonical).toBe("/homeoffice-jobs/minijob");
  });

  it("does not hide a page when the job list cannot be read for a moment", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new Error("down"))));
    expect((await fetchThema(HUB)).unavailable).toBe(true);
    expect((await themaMetadata(HUB, Promise.resolve({}))).robots).toBeUndefined();
  });

  it("writes German numbers", () => {
    expect(zahl(3865)).toBe("3.865");
    expect(zahl(1000, true)).toBe("über 1.000");
  });
});
