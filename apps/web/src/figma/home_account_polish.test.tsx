import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
const get = vi.fn();
vi.mock("@/lib/api", () => ({
  default: { get: (...a: unknown[]) => get(...a), post: vi.fn(), put: vi.fn(), patch: vi.fn() },
  extractErrorMessage: () => "Request failed",
}));
vi.mock("@/lib/auth", () => ({ useAuth: () => ({ user: { id: "me", full_name: "Ada Lovelace" } }) }));
import { Search } from "./rap_pages";
import { NotificationPreferences } from "./rap_home";
import { Notifications } from "./rap_social";

describe("Home and Account polish", () => {
  beforeEach(() => {
    get.mockReset();
    sessionStorage.clear();
  });
  it("search page has its own labelled search form that runs the query", async () => {
    get.mockResolvedValue({
      data: { jobs: [{ id: "j1", title: "Data Analyst" }], engineers: [], companies: [] },
      headers: {},
    });
    render(<Search />);
    expect(screen.getByRole("search")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/Search people, jobs, companies/), { target: { value: "data" } });
    fireEvent.click(screen.getByRole("button", { name: "Search" }));
    expect(await screen.findByText("Data Analyst")).toBeInTheDocument();
    expect(get).toHaveBeenCalledWith(
      "/search",
      expect.objectContaining({ params: expect.objectContaining({ q: "data" }) }),
    );
  });
  it("search shows a retry when the request fails", async () => {
    sessionStorage.setItem("rap-search", "react");
    get.mockRejectedValue(new Error("down"));
    render(<Search />);
    expect(await screen.findByText(/Search is unavailable/)).toBeInTheDocument();
    get.mockResolvedValue({ data: { jobs: [], engineers: [], companies: [] }, headers: {} });
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText(/No results for/)).toBeInTheDocument();
  });
  it("notifications show an error state with retry, then an empty state with a settings action", async () => {
    get.mockRejectedValueOnce(new Error("down"));
    render(<Notifications />);
    expect(await screen.findByText("Notifications could not be loaded")).toBeInTheDocument();
    get.mockResolvedValue({ data: [], headers: {} });
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("You’re all caught up")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Notification settings" })).toBeInTheDocument();
  });
  it("notification preference controls have per-category names and a retry on failure", async () => {
    get.mockRejectedValueOnce(new Error("down"));
    render(<NotificationPreferences />);
    expect(await screen.findByText(/Couldn’t load your notification settings/)).toBeInTheDocument();
    get.mockResolvedValue({ data: { categories: {}, digest_minutes: 15, configured: true }, headers: {} });
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect((await screen.findAllByRole("checkbox", { name: /^In app for / })).length).toBeGreaterThan(0);
  });
});
