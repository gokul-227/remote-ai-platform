import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { ROLES, SKILLS } from "@/lib/landing";
import { TOPICS, PLACES } from "@/lib/seo";
import { Salary, salaryMetadata } from "./Salary";

afterEach(() => vi.unstubAllGlobals());

it("keeps the worker catalogue aligned with every web filter", () => {
  const catalogue = JSON.parse(readFileSync("../api/app/domains/jobs/seo_catalogue.json", "utf8"));
  expect(catalogue).toEqual({
    roles: ROLES,
    skills: SKILLS,
    topics: Object.fromEntries(TOPICS.map((t) => [t.slug, t.jobType ? { job_type: t.jobType } : { query: t.query }])),
    places: Object.fromEntries(PLACES.map((p) => [p.slug, p.match])),
  });
});

function fixture(count: number) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () =>
      Response.json({
        updated: "2026-12-19",
        counts: {},
        jobs: { backend: [{ id: "sample", title: "Backend", company: "Example" }] },
        salaries: {
          backend: [
            { count, median: 31, p25: 25, p75: 40, currency: "KES", period: "hour", levels: [], employers: [] },
          ],
        },
      }),
    ),
  );
}
it("renders server figures and matching JSON-LD", async () => {
  fixture(20);
  const html = renderToStaticMarkup(await Salary({ role: "backend" }));
  expect(html).toContain("Based on 20 salaries");
  expect(html).toContain("KES per hour");
  expect(html).toContain("/jobs/sample");
  expect(html).toContain("2026-12-19");
  const doc = new DOMParser().parseFromString(html, "text/html");
  const objects = Array.from(doc.querySelectorAll('script[type="application/ld+json"]'), (s) =>
    JSON.parse(s.textContent!),
  );
  expect(objects).toContainEqual(
    expect.objectContaining({
      "@type": "Occupation",
      estimatedSalary: [
        {
          "@type": "MonetaryAmountDistribution",
          currency: "KES",
          duration: "PT1H",
          median: 31,
          percentile25: 25,
          percentile75: 40,
        },
      ],
    }),
  );
  expect(objects).toContainEqual(expect.objectContaining({ "@type": "BreadcrumbList" }));
  // F093: the month is the current one at render time, not the snapshot's (updated 2026-12-19).
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2027-01-15T12:00:00Z"));
  const meta = await salaryMetadata("backend");
  vi.useRealTimers();
  expect(meta.alternates?.canonical).toBe("/remote-salaries/backend");
  expect(meta.title).toContain("(20)");
  expect(meta.title).toContain("Jan 2027");
  expect(meta.title).not.toContain("Dec 2026");
  expect(meta.description).not.toContain("December 2026");
  expect(String(meta.title).length).toBeLessThanOrEqual(65);
  expect(String(meta.description).length).toBeLessThanOrEqual(158);
  expect(meta.openGraph?.title).toBe(meta.title);
  expect(meta.robots).toBeUndefined();
});
it("suppresses small samples and noindexes thin pages", async () => {
  fixture(19);
  for (const role of ["backend", undefined]) {
    expect((await salaryMetadata(role)).robots).toEqual({ index: false, follow: true });
    const html = renderToStaticMarkup(await Salary({ role }));
    expect(html).toContain("Not enough salary data yet");
    expect(html).not.toContain("MonetaryAmountDistribution");
  }
});
