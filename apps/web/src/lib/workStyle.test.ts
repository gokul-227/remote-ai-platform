import { expect, it } from "vitest";
import { geography, jobPlace } from "./workStyle";

it("keeps the work style separate from geography", () => {
  expect(geography({ location: "On-site" })).toBe("");
  expect(geography({ location: "Berlin, Germany (hybrid)" })).toBe("Berlin, Germany");
  expect(geography({ location: "Remote, Europe" })).toBe("Europe");
  expect(jobPlace({ location: "Berlin" })).toBe("Work style not stated · Berlin");
  expect(jobPlace({ workplace_type: "hybrid", is_remote: true })).toBe("Hybrid");
  expect(jobPlace({ location: "Remote", is_remote: null })).toBe("Work style not stated");
  expect(jobPlace({ is_remote: false })).toBe("On-site");
});

it("says from where a remote job can be done", () => {
  expect(jobPlace({ location: "Remote", is_remote: true })).toBe("Remote · from anywhere");
  expect(jobPlace({ location: "Remote, Kenya", is_remote: true })).toBe("Remote · from Kenya");
  expect(jobPlace({ location: "Remote (EU)", is_remote: true })).toBe("Remote · from EU");
  expect(jobPlace({ location: "Remote in Germany", is_remote: true })).toBe("Remote · from Germany");
  expect(jobPlace({ location: "Worldwide", workplace_type: "remote" })).toBe("Remote · from anywhere");
});

it("names the place for hybrid and on-site jobs", () => {
  expect(jobPlace({ location: "Berlin, Germany (hybrid)", workplace_type: "hybrid" })).toBe("Hybrid · Berlin, Germany");
  expect(jobPlace({ location: "Hamburg, Germany (on-site)", is_remote: false })).toBe("On-site · Hamburg, Germany");
});
