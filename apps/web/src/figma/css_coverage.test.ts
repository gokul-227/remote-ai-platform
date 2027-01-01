import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// Every `rap-*` class a screen uses must have a style rule. Parallel work once
// shipped feed cards whose classes had no CSS, so they rendered as plain text.
const dir = join(__dirname);
const styles = readdirSync(join(dir, "styles"))
  .filter((n) => n.endsWith(".css"))
  .map((n) => join("styles", n));
const css = ["index.css", "brand-tokens.css", ...styles].map((f) => readFileSync(join(dir, f), "utf8")).join("\n");
const defined = new Set([...css.matchAll(/\.(rap-[a-zA-Z0-9_-]+)/g)].map((m) => m[1]));

describe("CSS coverage", () => {
  it("every rap-* className used in screens has a style rule", () => {
    const used = new Set<string>();
    for (const f of readdirSync(dir, { recursive: true, encoding: "utf8" }).filter(
      (n) => n.endsWith(".tsx") && !n.includes(".test."),
    )) {
      const src = readFileSync(join(dir, f), "utf8");
      for (const m of src.matchAll(/className="([^"]*)"/g))
        for (const c of m[1].split(/\s+/)) if (c.startsWith("rap-")) used.add(c);
    }
    expect([...used].filter((c) => !defined.has(c)).sort()).toEqual([]);
  });
});

describe("dark covers", () => {
  it("the solid cover colour has a dark value, so covers are not bright blocks at night", () => {
    const foundation = readFileSync(join(dir, "styles", "foundation.css"), "utf8");
    expect(foundation).toMatch(/:root \{\s*--rap-cover-solid: #c9d7f2;/);
    expect(foundation).toMatch(/:root\[data-theme="dark"\] \{\s*--rap-cover-solid: #27364f;/);
    expect(readFileSync(join(dir, "styles", "v4.css"), "utf8")).toContain("background: var(--rap-cover-solid) !important;");
  });
});
