import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
const get = vi.fn();
vi.mock("@/lib/api", () => ({
  default: { get: (...args: unknown[]) => get(...args) },
  extractErrorMessage: () => "Request failed",
}));
vi.mock("@/lib/auth", () => ({ useAuth: () => ({ user: { id: "member", full_name: "Member" } }) }));
vi.mock("./ForYouStream", () => ({ ForYouStream: () => null }));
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
      expect(get).toHaveBeenCalledWith("/social/feed", {
        params: { page: 2, page_size: 20, q: "", order: "latest" },
      }),
    );
    fireEvent.change(screen.getByRole("combobox", { name: "Feed audience" }), { target: { value: "public" } });
    await waitFor(() =>
      expect(get).toHaveBeenCalledWith("/social/posts/public", {
        params: { page: 1, page_size: 20, q: "", order: "latest" },
      }),
    );
    fireEvent.change(screen.getByRole("textbox", { name: "Search post content" }), {
      target: { value: "100% remote" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Search posts" }));
    await waitFor(() =>
      expect(get).toHaveBeenCalledWith("/social/posts/public", {
        params: { page: 1, page_size: 20, q: "100% remote", order: "latest" },
      }),
    );
    fireEvent.change(screen.getByRole("combobox", { name: "Feed order" }), { target: { value: "most_liked" } });
    await waitFor(() =>
      expect(get).toHaveBeenCalledWith("/social/posts/public", {
        params: { page: 1, page_size: 20, q: "100% remote", order: "most_liked" },
      }),
    );
  });
  it("never looks empty: a quiet network falls back to public posts, then the web stream", async () => {
    get.mockImplementation((path: string) =>
      Promise.resolve({
        data:
          path === "/social/feed"
            ? { posts: [], has_more: false }
            : path === "/social/posts/public"
              ? {
                  posts: [
                    {
                      id: "p1",
                      content: "Hello from a public post",
                      author_id: "x",
                      author: { full_name: "Grace Hopper" },
                      like_count: 0,
                      comment_count: 0,
                    },
                  ],
                  has_more: false,
                }
              : [],
        headers: {},
      }),
    );
    render(<Feed />);
    fireEvent.click(screen.getByRole("tab", { name: "Member posts" }));
    expect(await screen.findByText("Hello from a public post")).toBeInTheDocument();
    expect(screen.getByText("Your feed is quiet")).toBeInTheDocument();
    expect(screen.getAllByText("Grace Hopper").length).toBeGreaterThan(0);
  });
  it("reports an API failure and retries instead of showing a false empty feed", async () => {
    get.mockRejectedValueOnce(new Error("offline"));
    render(<Feed />);
    fireEvent.click(screen.getByRole("tab", { name: "Member posts" }));
    await screen.findByRole("alert");
    expect(screen.queryByText("Your feed is quiet")).not.toBeInTheDocument();
    get.mockResolvedValue({ data: { posts: [], has_more: false }, headers: {} });
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    await screen.findByText("Your feed is quiet");
  });
});
