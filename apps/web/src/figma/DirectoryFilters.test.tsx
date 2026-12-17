import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { Engineers } from "./rap_home";

const request = vi.hoisted(() => vi.fn((_path: string | null, _params?: Record<string, unknown>) => ({ data: [] })));
vi.mock("@/lib/auth", () => ({ useAuth: () => ({ user: null }) }));
vi.mock("./live", async (orig) => ({ ...(await orig<typeof import("./live")>()), useApi: request }));
const latest = () => request.mock.calls.filter(([path]) => path?.startsWith("/engineers")).at(-1)?.[1];
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("keeps search visible on mobile and resets both keyword and expanded filters", () => {
  vi.stubGlobal("matchMedia", () => ({ matches: false }));
  render(<Engineers />);
  const summary = screen.getByText("Filters", { selector: "summary" });
  expect(summary.closest("details")).not.toHaveAttribute("open");
  const input = screen.getByRole("searchbox", { name: "Search professionals" });
  fireEvent.change(input, { target: { value: "  UX  " } });
  fireEvent.click(screen.getByRole("button", { name: "Search directory" }));
  expect(latest()?.query).toBe("UX");
  fireEvent.click(summary);
  const available = screen.getByLabelText("Available now only");
  fireEvent.click(available);
  expect(available).toBeChecked();
  const rate = screen.getByLabelText("Maximum hourly rate (USD)");
  fireEvent.change(rate, { target: { value: "75" } });
  expect(rate).toHaveValue(75);
  fireEvent.click(screen.getByRole("button", { name: "Americas" }));
  expect(latest()).toMatchObject({
    query: "UX",
    timezone_region: "America",
    max_rate: 75,
    available_now: true,
    skip: 0,
  });
  fireEvent.change(rate, { target: { value: "0" } });
  expect(latest()?.max_rate).toBeUndefined();
  expect(summary.closest("details")).toHaveAttribute("open");
  fireEvent.click(screen.getByText("Clear search and filters"));
  expect(available).not.toBeChecked();
  expect(input).toHaveValue("");
  expect(latest()?.query).toBeUndefined();
  expect(latest()?.max_rate).toBeFalsy();
  expect(latest()?.available_now).toBeFalsy();
  expect(latest()?.timezone_region).toBeFalsy();
});

it("starts expanded on desktop and respects manual collapse after editing", () => {
  vi.stubGlobal("matchMedia", () => ({ matches: true }));
  render(<Engineers />);
  const summary = screen.getByText("Filters", { selector: "summary" });
  expect(summary.closest("details")).toHaveAttribute("open");
  fireEvent.click(summary);
  fireEvent.change(screen.getByRole("searchbox"), { target: { value: "SQL" } });
  expect(summary.closest("details")).not.toHaveAttribute("open");
});
