import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { GrowthScreen, rate, type Growth } from "./growth";

const { api } = vi.hoisted(() => ({ api: vi.fn() }));
vi.mock("@/lib/client", () => ({ api, ApiError: class extends Error {} }));
afterEach(() => {
  cleanup();
  api.mockReset();
});

const empty: Growth = {
  days: 90,
  since: "2026-10-03",
  events_recorded_since: null,
  signups_total: 0,
  signups_daily: [],
  signups_weekly: [],
  activation_eligible: 0,
  activated: 0,
  activation_rate: null,
  returning_members: 0,
  funnel: [
    { step: "visits", count: 0 },
    { step: "signups", count: 0 },
    { step: "activated", count: 0 },
    { step: "returning", count: 0 },
  ],
  cohorts: [],
  top_features: [],
  key_actions: [],
  signup_sources: [],
  referred_signups: 0,
  visit_sources: [],
  support_weekly: [],
  support_by_category: [],
};

it("shows empty states and no invented numbers when there is no data", async () => {
  api.mockResolvedValue({ data: empty });
  render(<GrowthScreen />);
  expect(await screen.findByText("No sign-up is 7 days old yet")).toBeTruthy();
  expect(screen.getByText("No sign-ups in this period.")).toBeTruthy();
  expect(screen.getByText("No sign-ups in the last 12 weeks.")).toBeTruthy();
  expect(screen.getByText(/No return visits have been recorded yet/)).toBeTruthy();
  expect(screen.getByText("No support requests in this period.")).toBeTruthy();
  expect(screen.getAllByText("–").length).toBeGreaterThan(0);
  expect(api).toHaveBeenCalledWith("/admin/growth?days=90");
});

it("renders the API's figures and changes period", async () => {
  api.mockResolvedValue({
    data: {
      ...empty,
      signups_total: 3,
      activation_eligible: 2,
      activated: 1,
      activation_rate: 0.5,
      signups_weekly: [{ day: "2026-11-30", count: 2 }],
      cohorts: [{ week_start: "2026-11-30", size: 2, d1: 0.5, d7: 0.25, d30: null }],
      signup_sources: [{ name: "launch", count: 1 }],
      events_recorded_since: "2026-12-02",
    },
  });
  render(<GrowthScreen />);
  expect(await screen.findByText("1 of 2 sign-ups at least 7 days old")).toBeTruthy();
  expect(screen.getAllByText("50%").length).toBe(2); // activation rate and day-1 retention
  expect(screen.getByText("25%")).toBeTruthy();
  expect(screen.getByRole("img", { name: /Sign-ups by campaign source\. Launch: 1/ })).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "30 days" }));
  expect(api).toHaveBeenLastCalledWith("/admin/growth?days=30");
});

it("formats rates and leaves unknown ones blank", () => {
  expect(rate(null)).toBe("–");
  expect(rate(0.3333)).toBe("33.3%");
  expect(rate(0)).toBe("0%");
});
