import { describe, expect, it } from "vitest";
import {
  activeCount,
  chips,
  clearAll,
  describe as describeFilters,
  facetCount,
  facetOptions,
  filterEnabled,
  parseFilters,
  toApiParams,
  toQueryString,
  toggle,
  withValue,
} from "./jobFilters";

describe("job filter URL state", () => {
  it("round-trips through a shareable query string", () => {
    const f = parseFilters("#jobs?workplace=remote&workplace=hybrid&posted_within=7d&query=%22data+eng%22&junk=1");
    expect(f).toEqual({ workplace: ["remote", "hybrid"], posted_within: "7d", query: '"data eng"' });
    expect(parseFilters(toQueryString(f))).toEqual(f);
    // Stable order: scalars first, then lists.
    expect(toQueryString(f)).toBe("query=%22data+eng%22&posted_within=7d&workplace=remote&workplace=hybrid");
  });

  it("parses server searchParams objects and drops duplicates and blanks", () => {
    expect(parseFilters({ seniority: ["entry", "entry", " "], sort: "recent", tz: "2" })).toEqual({
      seniority: ["entry"],
      tz: "2",
    });
  });

  it("adds salary units whenever an amount is set, and drops them with it", () => {
    let f = withValue({}, "min_salary", "90000");
    expect(f).toMatchObject({ min_salary: "90000", salary_currency: "USD", salary_period: "year" });
    expect(toApiParams(f)).toEqual({ min_salary: "90000", salary_currency: "USD", salary_period: "year" });
    f = withValue(f, "min_salary", undefined);
    expect(f).toEqual({});
    expect(parseFilters("max_salary=50")).toMatchObject({ salary_currency: "USD", salary_period: "year" });
  });

  it("toggles multi-value filters and builds removable chips", () => {
    let f = toggle({}, "job_type", "contract");
    f = toggle(f, "job_type", "freelance");
    f = toggle(f, "job_type", "contract");
    expect(f.job_type).toEqual(["freelance"]);
    f = { ...f, apply: "platform", has_salary: "true", sort: "salary" };
    const labels = chips(f).map((c) => c.label);
    expect(labels).toEqual(["Freelance", "Has salary", "Easy Apply"]);
    expect(activeCount(f)).toBe(3); // sort is not a filter
    const without = chips(f)[0].remove(f);
    expect(without.job_type).toBeUndefined();
    expect(clearAll(f)).toEqual({ sort: "salary" });
    expect(describeFilters(f)).toBe("Freelance · Has salary · Easy Apply");
    expect(describeFilters({})).toBe("All jobs");
  });

  it("reads facet counts, zero for absent values, undefined when not loaded", () => {
    const facets = { workplace: [{ value: "remote", count: 12 }], has_salary: [{ value: true, count: 3 }] };
    expect(facetCount(facets, "workplace", "remote")).toBe(12);
    expect(facetCount(facets, "workplace", "hybrid")).toBe(0);
    expect(facetCount(facets, "has_salary", true)).toBe(3);
    expect(facetCount(undefined, "workplace", "remote")).toBeUndefined();
  });
  it("sends supported filters to the API and retains explicit preview controls", () => {
    const f = parseFilters("title=Designer&few_applicants=true&workplace=remote");
    expect(toApiParams(f)).toEqual({ workplace: ["remote"], title: ["Designer"], few_applicants: "true" });
    expect(filterEnabled("title", "title,benefits")).toBe(true);
    expect(filterEnabled("in_network", "all")).toBe(true);
    expect(filterEnabled("in_network", "")).toBe(false);
  });
});

describe("LinkedIn-style filters (API v2 param names)", () => {
  it("round-trips the new params and keeps the currency for yearly pay", () => {
    const f = parseFilters(
      "?city=Berlin&title=developer&benefits=equity&min_salary_yearly=100000&salary_currency=EUR&easy_apply=true&few_applicants=true&in_network=true&near_lat=52.5&near_lng=13.4&radius_km=25",
    );
    expect(f.city).toEqual(["Berlin"]);
    expect(f.benefits).toEqual(["equity"]);
    const api = toApiParams(f);
    expect(api.salary_currency).toBe("EUR");
    expect(api.min_salary_yearly).toBe("100000");
    expect(api.easy_apply).toBe("true");
    expect(parseFilters(toQueryString(f))).toEqual(f);
    const labels = chips(f).map((c) => c.label);
    expect(labels).toContain("EUR 100k+ /yr");
    expect(labels).toContain("Under 10 applicants");
    expect(labels).toContain("Within 25 km");
    expect(labels).toContain("Equity");
  });
});

it("keeps sample choices available without presenting partial counts", () => {
  const options = facetOptions({ skill: [{ value: "React", count: 7 }] }, true);
  expect(options?.skill[0].value).toBe("React");
  expect(facetCount(options, "skill", "React")).toBeUndefined();
  expect(facetCount(options, "skill", "SQL")).toBeUndefined();
});
