import { afterEach, describe, expect, it, vi } from "vitest";
import { HOURS_PAIRS, findPair, pairHeading, pairPath, windowLabel } from "./workHours";
import { landingCandidates, params, pairFilter, visaFilter } from "./landing";
import { landingSitemap, staticSitemap } from "./sitemaps";
import { placePay, placePayIndexable, type Snapshot } from "./landingSnapshot";
import { hoursSpec, visaSpec } from "@/app/remote-jobs/specs";

afterEach(() => vi.unstubAllGlobals());

describe("working-hours pages", () => {
  it("names each pair plainly and finds it by URL", () => {
    const india = findPair("europe", "india")!;
    expect(pairPath(india)).toBe("/remote-jobs/hours/europe/india");
    expect(pairHeading(india)).toBe("Remote jobs on European hours, open to India");
    expect(windowLabel("europe")).toBe("UTC-1 to UTC+3");
    expect(windowLabel("north-america")).toBe("UTC-10 to UTC-4");
    expect(findPair("europe", "mars")).toBeUndefined();
    expect(new Set(HOURS_PAIRS.map(pairPath)).size).toBe(HOURS_PAIRS.length);
  });

  it("asks the API for remote jobs with named hours, open to the country", () => {
    const filter = pairFilter(findPair("north-america", "philippines")!);
    expect(params(filter).toString()).toBe("remote=true&hours=north-america&open_to=PH");
    expect(params(filter, true).toString()).toBe("is_remote=true&hours=north-america&open_to=PH");
    expect(params(visaFilter, true).toString()).toBe("is_remote=true&visa_sponsorship=true");
  });

  it("builds the landing specs and 404s unknown pairs", () => {
    expect(hoursSpec("europe", "atlantis")).toBeNull();
    const spec = hoursSpec("europe", "india")!;
    expect(spec.trail.map(([, href]) => href)).toEqual([
      "/",
      "/remote-jobs",
      "/remote-jobs/hours",
      "/remote-jobs/hours/europe/india",
    ]);
    expect(spec.note).toContain("UTC-1 to UTC+3");
    const visa = visaSpec();
    expect(visa.heading).toBe("Remote jobs that mention visa sponsorship");
    // What the ad says, never a promise.
    expect(visa.note).toContain("not a promise");
    expect(landingCandidates([]).map((c) => c.path)).toEqual(
      expect.arrayContaining(["/remote-jobs/visa-sponsorship", "/remote-jobs/hours/europe/india"]),
    );
  });
});

describe("sitemap for the new pages", () => {
  const snapshotBody: Snapshot = {
    updated: "2027-01-01",
    salaries: {},
    counts: {
      "/remote-jobs/visa-sponsorship": 7,
      "/remote-jobs/hours/europe/india": 6,
      "/remote-jobs/hours/europe/pakistan": 2,
    },
    explorer: {
      "backend/germany": [{ currency: "EUR", period: "year", count: 12, median: 70000 }],
      "backend/india": [{ currency: "INR", period: "year", count: 6, median: 1800000 }],
      "frontend/uk": [{ currency: "GBP", period: "year", count: 4, median: 60000 }],
    },
  };

  it("lists only pages with enough jobs or stated salaries", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(snapshotBody))));
    const xml = await landingSitemap();
    expect(xml).toContain("/remote-jobs/visa-sponsorship</loc>");
    expect(xml).toContain("/remote-jobs/hours/europe/india</loc>");
    expect(xml).not.toContain("/remote-jobs/hours/europe/pakistan</loc>");
    expect(xml).toContain("/remote-jobs/hours</loc>");
    expect(xml).toContain("/remote-salaries/backend/in/germany</loc>");
    expect(xml).not.toContain("/remote-salaries/backend/in/india</loc>");
    expect(staticSitemap()).toContain("/tools/job-scam-check</loc>");
  });

  it("shows bands of 5+ ads and indexes from 10", () => {
    expect(placePay(snapshotBody, "backend", "india")).toHaveLength(1);
    expect(placePay(snapshotBody, "frontend", "uk")).toHaveLength(0);
    expect(placePayIndexable(snapshotBody, "backend", "india")).toBe(false);
    expect(placePayIndexable(snapshotBody, "backend", "germany")).toBe(true);
  });
});
