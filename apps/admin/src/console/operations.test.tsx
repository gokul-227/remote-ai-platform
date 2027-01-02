import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { api, ApiError } from "@/lib/client";
import { PlatformOperations } from "./operations";

vi.mock("@/lib/client", async (original) => ({
  ...(await original<typeof import("@/lib/client")>()),
  api: vi.fn(),
}));
const call = vi.mocked(api);

beforeEach(() => call.mockReset());
afterEach(cleanup);

it("drops the loaded figures, and their cards, when a refresh is refused", async () => {
  call.mockResolvedValueOnce({
    data: {
      measured_at: "2026-12-20T09:00:00Z",
      projects_by_status: { ACTIVE: 3 },
      documents_by_kind: { DOC: 2 },
      open_tasks: 41,
      overdue_tasks: 0,
      upcoming_meetings: 0,
      support_active: 0,
      email_pending: 0,
      email_dead: 0,
    },
  } as never);
  render(<PlatformOperations />);
  expect(await screen.findByText("41")).toBeTruthy();
  // What needs attention comes first and opens its queue.
  const headings = screen.getAllByRole("heading", { level: 3 }).map((h) => h.textContent);
  expect(headings.indexOf("Needs attention")).toBeLessThan(headings.indexOf("Delivery workload"));
  expect(screen.getByRole("link", { name: /Active support tickets/ }).getAttribute("href")).toBe("#tickets");

  call.mockRejectedValueOnce(new ApiError(403, "Staff access required"));
  fireEvent.click(screen.getByRole("button", { name: "Refresh" }));
  expect(await screen.findByText(/Staff access required/)).toBeTruthy();
  expect(screen.queryByText("41")).toBeNull();
  expect(screen.queryByText("Open work items")).toBeNull();
});
