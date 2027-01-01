import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { Funnel, MatchQuality } from "./modules";

const { api } = vi.hoisted(() => ({ api: vi.fn() }));
vi.mock("@/lib/client", () => ({ api, ApiError: class extends Error {} }));
afterEach(() => {
  cleanup();
  api.mockReset();
});

it("sums the last 30 days of each funnel event and ignores older days", async () => {
  const today = new Date().toISOString().slice(0, 10);
  api.mockResolvedValue({
    data: {
      origins: [{ landing: "/remote-jobs", utm_source: "newsletter", count: 2 }],
      rows: [
        { event_name: "signup_completed", day: today, count: 7 },
        { event_name: "signup_completed", day: "2020-01-01", count: 500 },
        { event_name: "profile_completed", day: today, count: 3 },
      ],
    },
  });
  render(<Funnel />);
  expect(await screen.findByText("7")).toBeTruthy();
  expect(screen.getByText("newsletter")).toBeTruthy();
  expect(screen.getByText("3")).toBeTruthy();
  expect(screen.queryByText("507")).toBeNull();
});

it("shows saved-or-applied and not-relevant rates per score band", async () => {
  api.mockResolvedValue({ data: [{ band: "80–100", shown: 4, positive: 1, dismissed: 2, saved: 1, applied: 0 }] });
  render(<MatchQuality />);
  expect(await screen.findByText("80–100")).toBeTruthy();
  expect(screen.getByRole("columnheader", { name: "Generated matches" })).toBeTruthy();
  expect(screen.getByText(/members may never have seen/)).toBeTruthy();
  expect(screen.getByText("25%")).toBeTruthy();
  expect(screen.getByText("50%")).toBeTruthy();
});
