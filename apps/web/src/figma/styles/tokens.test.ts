import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";

// "--x: var(--x)" cancels the colour instead of inheriting it: cards turned transparent in dark mode.
it("no style sheet defines a colour as itself", () => {
  const wrong = readdirSync(__dirname, { recursive: true, encoding: "utf8" })
    .filter((file) => file.endsWith(".css"))
    .flatMap((file) =>
      [...readFileSync(join(__dirname, file), "utf8").matchAll(/(--[\w-]+)\s*:\s*var\(\1\)/g)].map((m) => `${file}: ${m[0]}`),
    );
  expect(wrong).toEqual([]);
});
