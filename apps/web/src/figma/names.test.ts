import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { displayName, needsName, UNNAMED } from "./live";

describe("displayName", () => {
  it("shows the person's real name and never the placeholder or a role", () => {
    expect(displayName({ full_name: "Grace Hopper" })).toBe("Grace Hopper");
    expect(displayName({ display_name: "Ada", full_name: "Member" })).toBe("Ada");
    expect(displayName({ full_name: "Member" })).toBe(UNNAMED);
    expect(displayName(null)).toBe(UNNAMED);
    expect(displayName("  ")).toBe(UNNAMED);
    expect(needsName({ full_name: "Member" })).toBe(true);
  });

  it("no screen falls back to a generic word instead of the shared helper", () => {
    const dir = __dirname;
    const offenders = readdirSync(dir)
      .filter((f) => f.endsWith(".tsx") && !f.includes(".test."))
      .flatMap((f) =>
        readFileSync(join(dir, f), "utf8")
          .split("\n")
          .map((line, i) => ({ f, i: i + 1, line }))
          .filter(({ line }) => /(full_name|author_name)\s*\|\|\s*"(Member|Professional|Candidate)"/.test(line)),
      );
    expect(offenders).toEqual([]);
  });
});
