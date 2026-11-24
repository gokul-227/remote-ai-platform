import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const get = vi.fn();
const post = vi.fn();
vi.mock("@/lib/api", () => ({
  default: { get: (...a: unknown[]) => get(...a), post: (...a: unknown[]) => post(...a) },
  extractErrorMessage: () => "Request failed",
}));
vi.mock("@/lib/auth", () => ({ useAuth: () => ({ user: { id: "member", full_name: "Ada Lovelace" } }) }));
import { Feed } from "./rap_social";

const item = (id: string, content: string) => ({
  type: "post",
  tier: "network",
  post: {
    id,
    content,
    author_id: "member",
    author: { full_name: "Ada Lovelace" },
    visibility: "PUBLIC",
    like_count: 0,
    comment_count: 0,
    liked_by_me: false,
    created_at: new Date().toISOString(),
  },
});

describe("interactive For you feed", () => {
  beforeEach(() => {
    get.mockReset();
    post.mockReset();
  });
  it("retains reactions and refreshes the default stream after publishing", async () => {
    let published = false;
    get.mockImplementation((path: string) =>
      Promise.resolve({
        data:
          path === "/social/stream"
            ? {
                items: [...(published ? [item("new", "My new update")] : []), item("old", "Existing update")],
                has_more: false,
              }
            : [],
      }),
    );
    post.mockImplementation((path: string) => {
      if (path === "/social/posts") published = true;
      return Promise.resolve({ data: { liked: true, like_count: 1 } });
    });
    render(<Feed />);
    await screen.findByText("Existing update");
    fireEvent.click(screen.getByRole("button", { name: "Like" }));
    expect(await screen.findByRole("button", { name: "Liked" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Comment" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /on your mind/ }));
    fireEvent.change(screen.getByLabelText("Post content"), { target: { value: "My new update" } });
    fireEvent.click(screen.getByRole("button", { name: "Post" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(await screen.findByText("My new update")).toBeInTheDocument();
    expect(screen.getByText("Existing update")).toBeInTheDocument();
  });
});
