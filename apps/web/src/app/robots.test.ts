import { afterEach, describe, expect, it, vi } from "vitest";
import { BULK_CRAWLERS } from "@/lib/bulkCrawlers";
import robots from "./robots";

afterEach(() => vi.unstubAllEnvs());

describe("robots.txt", () => {
  it("keeps bulk crawlers off single job pages, and nobody who brings visitors", () => {
    vi.stubEnv("NEXT_PUBLIC_DEPLOY_ENV", "production");
    const rules = robots().rules as { userAgent: string | string[]; disallow?: string }[];
    expect(rules[0]).toEqual({ userAgent: "*", allow: "/" });
    expect(rules[1]).toMatchObject({ userAgent: BULK_CRAWLERS, disallow: "/jobs/" });
    for (const name of ["Googlebot", "Bingbot", "OAI-SearchBot", "ChatGPT-User", "Claude-SearchBot", "PerplexityBot"])
      expect(BULK_CRAWLERS).not.toContain(name);
  });
  it("lets nobody crawl a build that is not production", () => {
    vi.stubEnv("NEXT_PUBLIC_DEPLOY_ENV", "preview");
    expect(robots().rules).toEqual({ userAgent: "*", disallow: "/" });
  });
});
