import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ get: vi.fn(), put: vi.fn() }));
vi.mock("@/lib/api", () => ({
  default: { get: mocks.get, put: mocks.put },
  extractErrorMessage: (_e: unknown, fallback: string) => fallback,
}));
vi.mock("@/lib/auth", () => ({ useAuth: () => ({ user: { id: "u1" } }) }));
import { MatchAlertControl } from "./MatchAlert";

beforeEach(() => {
  mocks.get.mockReset().mockImplementation(() => Promise.reject({ response: { status: 404 } }));
  mocks.put.mockReset();
});

describe("Match alert", () => {
  it("turns on with the chosen score and frequency", async () => {
    mocks.put.mockResolvedValue({ data: { id: "m1", alerts: true, frequency: "weekly", min_score: 80 } });
    render(<MatchAlertControl />);
    expect(screen.getByText("Get an alert when new jobs match your profile.")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Minimum match"), { target: { value: "80" } });
    fireEvent.change(screen.getByLabelText("How often"), { target: { value: "weekly" } });
    fireEvent.click(screen.getByRole("button", { name: "Turn on" }));
    expect(
      await screen.findByText("Match alert on: new jobs that match your profile at 80% or more, weekly."),
    ).toBeInTheDocument();
    expect(mocks.put).toHaveBeenCalledWith("/jobs/saved-searches/match-alert", {
      alerts: true,
      frequency: "weekly",
      min_score: 80,
    });
  });

  it("shows the saved alert and turns it off", async () => {
    mocks.get.mockResolvedValue({ data: { id: "m1", alerts: true, frequency: "daily", min_score: 70 } });
    mocks.put.mockResolvedValue({ data: { id: "m1", alerts: false, frequency: "daily", min_score: 70 } });
    render(<MatchAlertControl />);
    fireEvent.click(await screen.findByRole("button", { name: "Turn off" }));
    expect(await screen.findByRole("button", { name: "Turn on" })).toBeInTheDocument();
    expect(mocks.put).toHaveBeenCalledWith("/jobs/saved-searches/match-alert", {
      alerts: false,
      frequency: "daily",
      min_score: 70,
    });
  });
});
