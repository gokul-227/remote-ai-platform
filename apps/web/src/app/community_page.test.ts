import { describe, expect, it, vi } from "vitest";
vi.mock("next/navigation", () => ({ notFound: vi.fn() }));
import { eventWhen } from "./CommunityPage";

describe("public event time", () => {
  it("reads like a date, not a raw server string", () => {
    expect(eventWhen("2027-01-08T16:28:10Z", "2027-01-08T17:28:10Z")).toBe("Friday, January 8, 2027 · 4:28 PM – 5:28 PM UTC");
  });
  it("omits an end time on another day and ignores bad dates", () => {
    expect(eventWhen("2027-01-08T16:00:00Z", "2027-01-09T10:00:00Z")).toBe("Friday, January 8, 2027 · 4:00 PM UTC");
    expect(eventWhen("nope")).toBe("");
  });
});
