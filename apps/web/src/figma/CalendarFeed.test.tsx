import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";

const { get, post, del } = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), del: vi.fn() }));
vi.mock("@/lib/api", () => ({
  default: { get, post, delete: del },
  extractErrorMessage: (_e: unknown, m: string) => m,
}));
import { CalendarFeed } from "./CalendarFeed";

const URL_ = "https://api.example.com/api/v1/calendar/abcdefghijklmnopqrstuvwxyz0123456789ABCDEFG.ics";

beforeEach(() => {
  vi.clearAllMocks();
  Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: vi.fn().mockResolvedValue(undefined) } });
});

it("makes a link, copies it once and can turn the feed off", async () => {
  get.mockResolvedValue({ data: { active: false } });
  post.mockResolvedValue({ data: { active: true, url: URL_ } });
  del.mockResolvedValue({});
  render(<CalendarFeed />);
  fireEvent.click(await screen.findByRole("button", { name: "Copy calendar link" }));
  await waitFor(() => expect(navigator.clipboard.writeText).toHaveBeenCalledWith(URL_));
  expect(post).toHaveBeenCalledWith("/calendar/feed");
  expect((screen.getByLabelText("Calendar feed link") as HTMLInputElement).value).toBe(URL_);
  const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
  fireEvent.click(screen.getByRole("button", { name: "Turn off" }));
  await screen.findByText("Calendar feed turned off.");
  expect(del).toHaveBeenCalledWith("/calendar/feed");
  expect(screen.queryByLabelText("Calendar feed link")).toBeNull();
  confirm.mockRestore();
});

it("asks before replacing an active link and reports failures honestly", async () => {
  get.mockResolvedValue({ data: { active: true, last_used_at: null } });
  post.mockRejectedValue(new Error("down"));
  const confirm = vi.spyOn(window, "confirm").mockReturnValueOnce(false).mockReturnValueOnce(true);
  render(<CalendarFeed />);
  expect(await screen.findByText(/Feed on, not read yet/)).toBeTruthy();
  const remake = screen.getByRole("button", { name: "Make a new link" });
  fireEvent.click(remake);
  expect(post).not.toHaveBeenCalled();
  fireEvent.click(remake);
  await screen.findByText("Couldn’t make a calendar link.");
  expect(navigator.clipboard.writeText).not.toHaveBeenCalled();
  confirm.mockRestore();
});
