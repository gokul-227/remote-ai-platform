import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";

// Screens say "organisation" (the navigation's spelling). Mixed spellings read as two different
// things. Comments, the API's own messages (live.ts) and the legal texts are out of scope.
it("screens spell organisation one way", () => {
  const dir = join(__dirname);
  const bad: string[] = [];
  for (const f of readdirSync(dir, { recursive: true, encoding: "utf8" }).filter(
    (n) => n.endsWith(".tsx") && !n.includes(".test."),
  )) {
    readFileSync(join(dir, f), "utf8")
      .split("\n")
      .forEach((line, i) => {
        const code = line.replace(/\/\/.*$/, "").replace(/\/\*.*?\*\//g, "");
        if (/^\s*(\*|\/\*)/.test(line)) return;
        if (/[Oo]rganization/.test(code)) bad.push(`${f}:${i + 1}`);
      });
  }
  expect(bad).toEqual([]);
});
