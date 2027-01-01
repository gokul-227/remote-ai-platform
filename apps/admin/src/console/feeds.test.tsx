import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";

const api = vi.hoisted(() => vi.fn());
vi.mock("@/lib/client", async (original) => ({ ...(await original<object>()), api }));
import { NewsFeeds } from "./feeds";

const feed = (over = {}) => ({
  id: "f1", label: "Design Weekly", url: "https://example.test/rss", category: "design", enabled: true,
  last_fetched_at: null, last_new_items: 4, consecutive_failures: 2, last_error: "timeout", ...over,
});
beforeEach(() => void cleanup());
beforeEach(() => api.mockReset().mockResolvedValue({ data: [feed()], total: 1 }));

it("lists feeds with their health and turns one off", async () => {
  render(<NewsFeeds writable />);
  await screen.findByText("Design Weekly");
  screen.getByText("timeout");
  fireEvent.click(screen.getByRole("button", { name: "Turn off Design Weekly" }));
  await waitFor(() =>
    expect(api).toHaveBeenCalledWith("/admin/feed/feeds/f1", { method: "PATCH", json: { enabled: false } }),
  );
});

it("asks the API for failing feeds only, and is read-only without write access", async () => {
  render(<NewsFeeds writable={false} />);
  expect(((await screen.findByRole("button", { name: "Turn off Design Weekly" })) as HTMLButtonElement).disabled).toBe(true);
  fireEvent.click(screen.getByRole("button", { name: /Failing/ }));
  await waitFor(() => expect(api).toHaveBeenCalledWith("/admin/feed/feeds?limit=1000&failing=true"));
});
