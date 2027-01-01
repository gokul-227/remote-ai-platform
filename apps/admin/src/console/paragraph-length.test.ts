import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";

// Helper text stays short: a paragraph over 25 words belongs behind <MoreInfo> or in a list of steps.
it("no static paragraph in the console runs over 25 words", () => {
  const long: string[] = [];
  for (const f of readdirSync(__dirname).filter((n) => n.endsWith(".tsx") && !n.includes(".test."))) {
    const src = readFileSync(join(__dirname, f), "utf8");
    for (const m of src.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/g)) {
      let text = m[1];
      // Drop expressions (innermost first) so only the words a person always reads are counted.
      while (/\{[^{}]*\}/.test(text)) text = text.replace(/\{[^{}]*\}/g, " ");
      text = text.replace(/<[^>]+>/g, " ");
      const words = text.match(/[A-Za-z][\w’'-]*/g) ?? [];
      if (words.length > 25) long.push(`${f}: ${text.replace(/\s+/g, " ").trim().slice(0, 80)}`);
    }
  }
  expect(long).toEqual([]);
});
