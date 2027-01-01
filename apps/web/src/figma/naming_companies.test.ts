import { describe, expect, it } from "vitest";
import { catalog } from "./rap_shell";

// Employers are "Companies" wherever people look for them (navigation, page head, search); the API
// keeps its /organisations paths, but the words on screen do not mix the two.
describe("companies naming", () => {
  it("labels the employer group and its pages as Companies in the navigation", () => {
    const labels = Object.values(catalog).flatMap((a) => a.groups.flatMap((g) => [g.label, ...g.items.map((i) => i[1])]));
    expect(labels).toContain("Companies");
    expect(labels.filter((l) => /organi[sz]ation/i.test(l))).toEqual([]);
    expect(catalog.People.blurb).not.toMatch(/organi[sz]ation/i);
  });
});
