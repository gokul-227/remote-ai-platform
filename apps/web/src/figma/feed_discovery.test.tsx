import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
const get = vi.fn();
vi.mock("@/lib/api", () => ({
  default: { get: (...args: unknown[]) => get(...args) },
  extractErrorMessage: () => "Request failed",
}));
vi.mock("@/lib/auth", () => ({ useAuth: () => ({ user: { id: "member", full_name: "Member" } }) }));
import { Feed } from "./rap_social";
describe("community feed discovery", () => {
  beforeEach(() => get.mockReset());
  it("uses bounded pages and resets pagination for audience, search and global sorting", async () => {
    get.mockResolvedValue({ data: { posts: [], has_more: true }, headers: {} });
    render(<Feed />);
    fireEvent.click(screen.getByRole("tab", { name: "Member posts" }));
    await waitFor(() =>
      expect(get).toHaveBeenCalledWith("/social/feed", { params: { page: 1, page_size: 20, q: "", order: "latest" } }),
    );
    fireEvent.click(await screen.findByRole("button", { name: "Next posts" }));
    await waitFor(() =>
      expect(get).toHaveBeenLastCalledWith("/social/feed", {
        params: { page: 2, page_size: 20, q: "", order: "latest" },
      }),
    );
    fireEvent.change(screen.getByRole("combobox", { name: "Feed audience" }), { target: { value: "public" } });
    await waitFor(() =>
      expect(get).toHaveBeenLastCalledWith("/social/posts/public", {
        params: { page: 1, page_size: 20, q: "", order: "latest" },
      }),
    );
    fireEvent.change(screen.getByRole("textbox", { name: "Search post content" }), {
      target: { value: "100% remote" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Search posts" }));
    await waitFor(() =>
      expect(get).toHaveBeenLastCalledWith("/social/posts/public", {
        params: { page: 1, page_size: 20, q: "100% remote", order: "latest" },
      }),
    );
    fireEvent.change(screen.getByRole("combobox", { name: "Feed order" }), { target: { value: "most_liked" } });
    await waitFor(() =>
      expect(get).toHaveBeenLastCalledWith("/social/posts/public", {
        params: { page: 1, page_size: 20, q: "100% remote", order: "most_liked" },
      }),
    );
  });
  it("reports an API failure and retries instead of showing a false empty feed", async () => {
    get.mockResolvedValueOnce({ data: { items: [{ type: "welcome" }], has_more: false }, headers: {} });
    render(<Feed />);
    await screen.findByText("Welcome to your feed");
    get.mockRejectedValueOnce(new Error("offline"));
    fireEvent.click(screen.getByRole("tab", { name: "Member posts" }));
    await screen.findByRole("alert");
    expect(screen.queryByText("Your feed is quiet")).not.toBeInTheDocument();
    get.mockResolvedValue({ data: { posts: [], has_more: false }, headers: {} });
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    await screen.findByText("Your feed is quiet");
  });
  it("opens on the For you stream with external posts, a report button and lazy images", async () => {
    get.mockResolvedValue({
      data: {
        items: [
          {
            type: "external",
            tier: "trending",
            external: {
              id: "e1",
              title: "Remote onboarding that works",
              url: "https://blog.example/onboarding",
              image_url: "https://blog.example/og.png",
              author_name: "Ada",
              tags: ["remote"],
              published_at: new Date().toISOString(),
              source: { name: "NEWS_FEEDS", label: "Example Blog" },
            },
          },
          { type: "jobs", jobs: [{ id: "j1", title: "Backend engineer", slug: "be", company_name: "Acme" }] },
        ],
        next_cursor: null,
        has_more: false,
      },
      headers: {},
    });
    const { container } = render(<Feed />);
    await screen.findByText("Remote onboarding that works");
    expect(get).toHaveBeenCalledWith("/social/stream", { params: { limit: 20 } });
    expect(screen.getByText(/Ada/)).toBeInTheDocument();
    expect(container.querySelector("img")?.getAttribute("loading")).toBe("lazy");
    expect(screen.getByRole("button", { name: "Report" })).toBeInTheDocument();
    expect(screen.getByText("Jobs for you")).toBeInTheDocument();
  });
});
