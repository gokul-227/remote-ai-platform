import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";

it("shows the jobs that fit before the invite card", () => {
  const source = readFileSync(join(__dirname, "onboarding.tsx"), "utf8");
  const ready = source.slice(source.indexOf("function Ready("));
  expect(ready.indexOf("rap-ready-job")).toBeGreaterThan(0);
  expect(ready.indexOf("<ReferralCard")).toBeGreaterThan(ready.indexOf("rap-ready-job"));
});
