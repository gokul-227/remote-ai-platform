import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// Onboarding saves new profiles as private unless the member ticks the directory box,
// so the sign-up form must not promise a public profile by default.
describe("sign-up privacy copy", () => {
  it("matches the private-by-default onboarding", () => {
    const auth = readFileSync(join(__dirname, "rap_auth.tsx"), "utf8");
    const onboarding = readFileSync(join(__dirname, "home", "onboarding.tsx"), "utf8");
    expect(onboarding).toContain("isPublic: false");
    expect(auth).not.toMatch(/public by default/i);
  });
});
