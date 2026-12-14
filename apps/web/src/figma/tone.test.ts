import { describe, expect, it } from "vitest";
import { navTone } from "./tone";
import { navTone as fromShell } from "./rap_shell";

// v6 (D-35): menu tiles, notification kinds and channel "#" tiles share one stable colour choice.
describe("navTone", () => {
  it("is stable and stays within the eight tile tones", () => {
    for (const name of ["chat", "users", "Design team", "bell", "", "Release planning"]) {
      const t = navTone(name);
      expect(t).toBe(navTone(name));
      expect(t).toBeGreaterThanOrEqual(0);
      expect(t).toBeLessThan(8);
    }
  });
  it("is the same function the shell exports", () => {
    expect(fromShell).toBe(navTone);
  });
});
