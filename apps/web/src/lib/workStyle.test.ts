import { expect, it } from "vitest";
import { jobPlace } from "./workStyle";

it("keeps the work style separate from geography", () => {
  expect(jobPlace({ location: "Berlin" })).toBe("Berlin · Work style not stated");
  expect(jobPlace({ workplace_type: "hybrid", is_remote: true })).toBe("Hybrid");
  expect(jobPlace({ location: "Remote", is_remote: null })).toBe("Work style not stated");
  expect(jobPlace({ is_remote: false })).toBe("On-site");
  expect(jobPlace({ location: "Remote", is_remote: true })).toBe("Remote");
});
