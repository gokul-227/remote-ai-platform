import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

it("lights every star up to the chosen one, not only the chosen one", () => {
  const css = readFileSync("src/figma/index.css", "utf8");
  const page = readFileSync("src/figma/rap_work.tsx", "utf8");
  expect(css).toContain('.rap-star-pick > button[data-on="true"]');
  expect(page).toContain("data-on={rating >= n}");
});
