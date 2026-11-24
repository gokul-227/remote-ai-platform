import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
const { get, post, del } = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), del: vi.fn() }));
vi.mock("@/lib/api", () => ({
  default: { get, post, delete: del, patch: vi.fn() },
  extractErrorMessage: (_e: unknown, m: string) => m,
}));
vi.mock("@/lib/auth", () => ({ useAuth: () => ({ user: { id: "me" } }) }));
import { Browser } from "./rap_collab";

const bookmarks = [
  { id: "b1", title: "Docs", url: "https://docs.example.com/", folder: null, created_at: "2026-11-01" },
  { id: "b2", title: "Board", url: "https://board.example.com/", folder: "Work", created_at: "2026-11-01" },
];
const history = [{ id: "h1", url: "https://news.example.com/", title: "News", visited_at: "2026-11-20T00:00:00Z" }];

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  post.mockResolvedValue({ data: {} });
  del.mockResolvedValue({ data: null });
  get.mockImplementation((path: string) =>
    Promise.resolve({
      data: path === "/browser/bookmarks" ? bookmarks : path === "/browser/history" ? history : [],
    }),
  );
});

it("shows the bookmarks bar with folders and records visits to private history", async () => {
  render(<Browser />);
  const bar = await screen.findByRole("navigation", { name: "Bookmarks bar" });
  await within(bar).findByText("Docs");
  expect(within(bar).getByText("Work")).toBeTruthy();
  fireEvent.click(within(bar).getByText("Docs"));
  await waitFor(() =>
    expect(post).toHaveBeenCalledWith("/browser/history", {
      url: "https://docs.example.com/",
      title: "docs.example.com",
    }),
  );
  // The page is bookmarked, so the star removes it.
  fireEvent.click(await screen.findByLabelText("Remove bookmark"));
  await waitFor(() => expect(del).toHaveBeenCalledWith("/browser/bookmarks/b1"));
});

it("searches and clears history after confirmation", async () => {
  render(<Browser />);
  fireEvent.click(screen.getByLabelText("History"));
  const panel = await screen.findByRole("complementary", { name: "History" });
  await within(panel).findByText("News");
  fireEvent.change(within(panel).getByLabelText("Search history"), { target: { value: "news" } });
  await waitFor(() =>
    expect(get).toHaveBeenCalledWith("/browser/history", { params: expect.objectContaining({ q: "news" }) }),
  );
  fireEvent.click(within(panel).getByText("Clear history"));
  fireEvent.click(within(panel).getByText("Clear all"));
  await waitFor(() => expect(del).toHaveBeenCalledWith("/browser/history"));
});

it("toggles vertical tabs and remembers the choice; opens downloads", async () => {
  render(<Browser />);
  fireEvent.click(screen.getByLabelText("Vertical tabs"));
  expect(screen.getByRole("group", { name: "Browser tabs" })).toHaveClass("rap-browser-vtabs");
  expect(localStorage.getItem("rap-browser-vertical")).toBe("1");
  fireEvent.click(screen.getByLabelText("Downloads"));
  const panel = await screen.findByRole("complementary", { name: "Downloads" });
  expect(await within(panel).findByText("No downloads yet.")).toBeTruthy();
});
