import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";

// The last onboarding step leads with its result and next actions; the invite card comes after them.
it("shows the invite card below the 'ready' panel, not above it", () => {
  const src = readFileSync(join(__dirname, "onboarding.tsx"), "utf8");
  const ready = src.indexOf("You’re ready to explore");
  const invite = src.indexOf("{step === 4 && <ReferralCard />}");
  expect(ready).toBeGreaterThan(0);
  expect(invite).toBeGreaterThan(ready);
});
