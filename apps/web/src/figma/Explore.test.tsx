import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";

const goRoute = vi.fn();
let user: { id: string } | null = { id: "u1" };
vi.mock("./live", async (orig) => ({ ...(await orig<typeof import("./live")>()), goRoute: (r: string) => goRoute(r) }));
vi.mock("@/lib/auth", () => ({ useAuth: () => ({ user }) }));

import { Explore, FEATURE_HELP } from "./Explore";
import { catalog } from "./rap_shell";
import { REG } from "./App";

beforeEach(() => {
  goRoute.mockReset();
  user = { id: "u1" };
});

const routes = Object.values(catalog).flatMap((a) => a.groups.flatMap((g) => g.items.map(([r]) => r)));

it("explains every screen in the navigation catalog in one sentence", () => {
  const missing = routes.filter((r) => !FEATURE_HELP[r]);
  expect(missing).toEqual([]);
});

it("is itself a routed screen listed in the catalog", () => {
  expect(routes).toContain("explore");
  expect(REG.explore).toBeTruthy();
});

it("lists every area and opens a feature on click", () => {
  render(<Explore />);
  for (const area of Object.keys(catalog)) expect(screen.getByRole("region", { name: area })).toBeTruthy();
  fireEvent.click(within(screen.getByRole("region", { name: "Freelance" })).getByRole("button", { name: /Contracts/ }));
  expect(goRoute).toHaveBeenCalledWith("contracts");
});

it("offers start-here journeys as numbered steps", () => {
  render(<Explore />);
  const hire = screen.getByRole("region", { name: "Hire someone" });
  fireEvent.click(within(hire).getByRole("button", { name: /Post a job/ }));
  expect(goRoute).toHaveBeenCalledWith("postjob");
});

it("filters by words in the description and recovers from no results", () => {
  render(<Explore />);
  fireEvent.change(screen.getByRole("searchbox", { name: "Search features" }), { target: { value: "calendar" } });
  expect(screen.getByRole("button", { name: /Timeline/ })).toBeTruthy();
  expect(screen.queryByRole("region", { name: "Account" })).toBeNull();
  fireEvent.change(screen.getByRole("searchbox", { name: "Search features" }), { target: { value: "zzzz" } });
  fireEvent.click(screen.getByRole("button", { name: "Show everything" }));
  expect(screen.getByRole("region", { name: "Account" })).toBeTruthy();
});

it("tells a visitor which features need an account", () => {
  user = null;
  render(<Explore />);
  const jobs = within(screen.getByRole("region", { name: "Jobs" }));
  expect(jobs.getByRole("button", { name: /Search jobs/ }).textContent).not.toContain("Sign in to use");
  expect(jobs.getByRole("button", { name: /Job tracker/ }).textContent).toContain("Sign in to use");
});
