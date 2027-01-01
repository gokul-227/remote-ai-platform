import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

// Empty lists say what is missing, and only ask to "Pick All" when another filter is picked.

const { api } = vi.hoisted(() => ({ api: vi.fn() }));
vi.mock("@/lib/client", () => ({ api, ApiError: class extends Error {} }));

import { Trends } from "./dashboard";
import { Contracts, People } from "./modules";
import { ProjectPortfolio } from "./operations";

beforeEach(() => {
  api.mockReset();
  api.mockResolvedValue({ data: [], total: 0 });
});
afterEach(cleanup);

it("an empty user directory on All explains where accounts come from", async () => {
  render(<People writable meId="s1" />);
  expect(await screen.findByText("No member accounts yet")).toBeTruthy();
  expect(screen.queryByText(/Pick All/)).toBeNull();
});

it("an empty contract list on All does not ask to pick All", async () => {
  render(<Contracts />);
  expect(await screen.findByText("No contracts yet")).toBeTruthy();
  expect(screen.queryByText(/Pick All/)).toBeNull();
});

it("an empty project portfolio on All does not ask to pick All", async () => {
  render(<ProjectPortfolio writable />);
  expect(await screen.findByText("No projects yet")).toBeTruthy();
  expect(screen.queryByText(/Pick All/)).toBeNull();
});

it("the 14-day chart card says when there are no daily figures instead of staying blank", async () => {
  render(<Trends />);
  expect(await screen.findByText("No daily figures yet")).toBeTruthy();
});

it("deploy status never claims all containers are healthy when none reported", async () => {
  const { DeployStatus } = await import("./dashboard");
  api.mockResolvedValue({ data: { environment: "local", containers: [], healthy: true, checked_at: new Date().toISOString() }, total: null });
  render(<DeployStatus />);
  expect(await screen.findByText("No containers reported")).toBeTruthy();
  expect(screen.queryByText("All containers healthy")).toBeNull();
});

it("the dashboard activity card shows loading, not 'no figures', while figures are on their way", async () => {
  const { Overview } = await import("./modules");
  api.mockImplementation(() => new Promise(() => {}));
  render(<Overview />);
  expect(await screen.findByText("Activity (24 h)")).toBeTruthy();
  expect(screen.queryByText("No figures yet.")).toBeNull();
});
