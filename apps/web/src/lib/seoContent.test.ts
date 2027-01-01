import { describe, expect, it } from "vitest";
import {
  DESCRIPTION_MAX,
  TITLE_MAX,
  buildDescription,
  buildTitle,
  enrichStats,
  filterRelatedGroups,
  fitText,
  formatPostingDate,
  isIndexableInSnapshot,
  monthYear,
  titleMonth,
  salaryCoverage,
  shortMonthYear,
} from "./seoContent";
import type { LandingStats } from "./landing";
import type { Snapshot } from "./landingSnapshot";
import type { PublicJob } from "./site";

const baseStats = (over: Partial<LandingStats> = {}): LandingStats => ({
  total: 120,
  new_last_7_days: 14,
  top_companies: [
    { name: "Acme", count: 9 },
    { name: "Beta", count: 4 },
  ],
  ...over,
});

const job = (id: string, over: Partial<PublicJob> = {}): PublicJob => ({
  id,
  title: "Python Developer",
  company_name: "Acme",
  description: "Build APIs",
  is_remote: true,
  ...over,
});

describe("title and description builders", () => {
  it("titles use the current month at render time, never a data date (F093)", () => {
    expect(titleMonth(new Date("2027-01-01T00:30:00Z"))).toEqual({ short: "Jan 2027", long: "January 2027" });
    expect(titleMonth(new Date("2026-12-31T23:59:59Z"))).toEqual({ short: "Dec 2026", long: "December 2026" });
  });

  it("formats UTC month/year and dates deterministically", () => {
    expect(monthYear("2026-12-19T00:00:00Z")).toBe("December 2026");
    expect(shortMonthYear("2026-12-19T00:00:00Z")).toBe("Dec 2026");
    expect(formatPostingDate("2026-12-18T12:00:00Z")).toBe("Dec 18, 2026");
    expect(formatPostingDate("not-a-date")).toBeNull();
    expect(formatPostingDate(null)).toBeNull();
  });

  it("keeps titles unique with count, month/year and page within TITLE_MAX", () => {
    const short = buildTitle({ heading: "Remote Python jobs", count: 120, month: "Dec 2026" });
    expect(short).toBe("Remote Python jobs (120) · Dec 2026 | Remote AI Platform");
    expect(short.length).toBeLessThanOrEqual(TITLE_MAX);

    const paged = buildTitle({ heading: "Remote Python jobs", count: 120, month: "Dec 2026", page: 2 });
    expect(paged).toContain("(120)");
    expect(paged).toContain("Dec 2026");
    expect(paged).toMatch(/page 2|p\.2/);
    expect(paged.length).toBeLessThanOrEqual(TITLE_MAX);

    const longHeading = buildTitle({
      heading: "Remote Site reliability (SRE) jobs in the United Arab Emirates",
      count: 1450,
      capped: true,
      month: "Dec 2026",
      page: 3,
    });
    expect(longHeading.length).toBeLessThanOrEqual(TITLE_MAX);
    expect(longHeading).toContain("(1,450+)");
    expect(longHeading).toContain("Dec 2026");
    expect(longHeading).toContain("p.3");
  });

  it("joins factual clauses into descriptions within DESCRIPTION_MAX", () => {
    const desc = buildDescription([
      "120 open remote Python roles (December 2026)",
      "14 new this week",
      "25% list pay",
      null,
      false,
      "Employers include Acme and Beta",
      "An extra very long trailing sentence that should be skipped rather than overflowing the SEO description limit",
    ]);
    expect(desc.length).toBeLessThanOrEqual(DESCRIPTION_MAX);
    expect(desc).toContain("120 open remote Python roles");
    expect(desc).toContain("25% list pay");
    expect(desc.endsWith(".")).toBe(true);
    expect(fitText("One two three four five six", 15)).toBe("One two three…");
  });
});

describe("salary coverage and page-row enrichment", () => {
  it("reports real percentage and marks capped or partial samples", () => {
    expect(salaryCoverage(baseStats())).toBeNull();
    expect(salaryCoverage(baseStats({ total: 100, salary_listed_count: 25, salary_sample_size: 100 }))).toEqual({
      listed: 25,
      sample: 100,
      pct: 25,
      isSample: false,
    });
    expect(
      salaryCoverage(baseStats({ total: 1000, total_capped: true, salary_listed_count: 10, salary_sample_size: 50 })),
    ).toEqual({ listed: 10, sample: 50, pct: 20, isSample: true });
  });

  it("computes fallback locations, time zones, newest date and pay % from real jobs only", () => {
    const jobs = [
      job("1", {
        posted_at: "2026-12-10T00:00:00Z",
        location: "Germany",
        tz_min: 1,
        tz_max: 2,
        salary_min: 80000,
        currency: "EUR",
        salary_period: "year",
      }),
      job("2", {
        posted_at: "2026-12-18T00:00:00Z",
        location: "germany",
        tz_min: 1,
        tz_max: 2,
      }),
      job("3", {
        posted_at: "2026-12-15T00:00:00Z",
        location: "United States",
        tz_min: -5,
        tz_max: -5,
      }),
      job("4", {
        posted_at: "2026-12-12T00:00:00Z",
        location: "United States",
        salary_min: 0,
        currency: "USD",
        salary_period: "year",
      }),
    ];
    const enriched = enrichStats(baseStats(), jobs)!;
    expect(enriched.latest_posted_at).toBe("2026-12-18T00:00:00.000Z");
    expect(enriched.top_locations).toEqual([
      { name: "Germany", count: 2 },
      { name: "United States", count: 2 },
    ]);
    expect(enriched.top_timezones).toEqual([{ name: "UTC+1 to UTC+2", count: 2 }]);
    expect(enriched.salary_listed_count).toBe(1);
    expect(enriched.salary_sample_size).toBe(4);
  });
});

describe("snapshot-based link filtering", () => {
  const snap: Snapshot = {
    updated: "2026-12-19",
    counts: {
      "/remote-jobs/python": 40,
      "/remote-jobs/rust": 2,
      "/remote-jobs/golang": 10,
      "/remote-jobs/backend/python": 0,
    },
    salaries: {
      backend: [
        {
          count: 25,
          median: 120000,
          p25: 100000,
          p75: 150000,
          currency: "USD",
          period: "year",
          levels: [],
          employers: [],
        },
      ],
      frontend: [
        {
          count: 10,
          median: 100000,
          p25: 90000,
          p75: 110000,
          currency: "USD",
          period: "year",
          levels: [],
          employers: [],
        },
      ],
    },
  };

  it("drops thin sibling links, empty salary pages and sorts by live count", () => {
    const groups = filterRelatedGroups(
      [
        {
          title: "Related categories",
          links: [
            { href: "/remote-jobs/golang", label: "Go" },
            { href: "/remote-jobs/rust", label: "Rust" },
            { href: "/remote-jobs/python", label: "Python" },
            { href: "/remote-jobs/at/acme", label: "Acme" },
          ],
        },
        {
          title: "Pay",
          links: [
            { href: "/remote-salaries/backend", label: "Backend salaries" },
            { href: "/remote-salaries/frontend", label: "Frontend salaries" },
          ],
        },
      ],
      snap,
    );
    expect(groups[0].links.map((l) => l.href)).toEqual([
      "/remote-jobs/python",
      "/remote-jobs/golang",
      "/remote-jobs/at/acme",
    ]);
    expect(groups[1].links.map((l) => l.href)).toEqual(["/remote-salaries/backend"]);
  });

  it("enforces thin-page threshold consistently in hub/sitemap helper", () => {
    expect(isIndexableInSnapshot("/remote-jobs/python", snap, false)).toBe(true);
    expect(isIndexableInSnapshot("/remote-jobs/rust", snap, true)).toBe(false);
    expect(isIndexableInSnapshot("/remote-jobs/unknown", snap, true)).toBe(true);
    expect(isIndexableInSnapshot("/remote-jobs/unknown", snap, false)).toBe(false);
    expect(isIndexableInSnapshot("/remote-jobs/python", null, true)).toBe(true);
    expect(isIndexableInSnapshot("/remote-jobs/python", null, false)).toBe(false);
  });
});
