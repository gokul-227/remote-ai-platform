import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const get = vi.fn();
const post = vi.fn();
const del = vi.fn();
vi.mock("@/lib/api", () => ({
  default: {
    get: (...a: unknown[]) => get(...a),
    post: (...a: unknown[]) => post(...a),
    delete: (...a: unknown[]) => del(...a),
  },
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
    del.mockReset();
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
  it("asks before deleting a post and retries comments that failed to load", async () => {
    let commentsDown = true;
    get.mockImplementation((path: string) => {
      if (path === "/social/stream")
        return Promise.resolve({ data: { items: [item("p1", "Hello world")], has_more: false } });
      if (path === "/social/posts/p1/comments") {
        if (commentsDown) return Promise.reject(new Error("down"));
        return Promise.resolve({ data: [{ id: "c1", content: "Nice post", author: { full_name: "Grace Hopper" } }] });
      }
      return Promise.resolve({ data: [] });
    });
    del.mockResolvedValue({ data: {} });
    render(<Feed />);
    await screen.findByText("Hello world");
    fireEvent.click(screen.getByRole("button", { name: "Comment" }));
    expect(await screen.findByText("We couldn’t load the comments.")).toBeInTheDocument();
    commentsDown = false;
    fireEvent.click(screen.getByRole("button", { name: /try again/i }));
    expect(await screen.findByText("Nice post")).toBeInTheDocument();
    const menu = screen.getByLabelText(/Post options for/);
    fireEvent.click(menu);
    expect(menu.closest("details")).toHaveAttribute("open");
    fireEvent.click(screen.getByRole("button", { name: "Delete post" }));
    expect(menu.closest("details")).not.toHaveAttribute("open");
    expect(del).not.toHaveBeenCalled();
    expect(screen.getByText(/Delete this post\?/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    await waitFor(() => expect(del).toHaveBeenCalledWith("/social/posts/p1"));
    await waitFor(() => expect(screen.queryByText("Hello world")).not.toBeInTheDocument());
  });
});

it("puts posting first, then a job strip that arrow keys and the next button move through", async () => {
  const title = "Principal distributed systems engineer for international infrastructure";
  get.mockImplementation((path: string) =>
    Promise.resolve({
      data:
        path === "/social/stream"
          ? { items: [item("1", "Fresh post")], has_more: false }
          : path === "/jobs"
            ? [{ id: "opening", title, company_name: "Acme" }]
            : [],
    }),
  );
  render(<Feed />);
  const composer = screen.getByRole("button", { name: /on your mind/ });
  const card = await screen.findByRole("button", { name: title + " Acme" });
  expect(composer.compareDocumentPosition(card) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  card.focus();
  fireEvent.keyDown(card, { key: "ArrowRight" });
  expect(screen.getByRole("button", { name: "All jobs" })).toHaveFocus();
  fireEvent.keyDown(document.activeElement!, { key: "ArrowLeft" });
  expect(card).toHaveFocus();
  fireEvent.click(screen.getByRole("button", { name: "Next jobs" }));
  expect(card).not.toHaveFocus();
});

it("keeps feed filters closed until they are asked for", async () => {
  get.mockResolvedValue({ data: [] });
  render(<Feed />);
  const toggle = screen.getByRole("button", { name: "Filters" });
  expect(screen.queryByRole("combobox", { name: "Feed order" })).toBeNull();
  fireEvent.click(toggle);
  expect(toggle).toHaveAttribute("aria-expanded", "true");
  expect(screen.getByRole("combobox", { name: "Feed order" })).toBeVisible();
});

it.each([0, 6])("keeps inline jobs on compact feeds only when the member feed has %i posts", async (count) => {
  const media = Object.assign(document.createDocumentFragment(), { matches: false });
  vi.stubGlobal("matchMedia", () => media);
  try {
    const posts = Array.from({ length: count }, (_, i) => item(String(i), "Update " + i).post);
    get.mockImplementation(async (path: string) => {
      if (path === "/social/posts/public") return { data: { posts } };
      if (path === "/social/stream") return { data: { items: [], has_more: false } };
      if (path === "/jobs") return { data: [{ id: "opening", title: "Test role", company_name: "Acme" }] };
      return { data: [] };
    });
    render(<Feed />);
    fireEvent.click(screen.getByRole("button", { name: "Everyone" }));
    await screen.findByText(count ? "Update 5" : "Your feed is quiet");
    expect(screen.queryByRole("region", { name: "Jobs for you" })).not.toBeInTheDocument();
    // The stories strip asks for 6 matches; the compact-only inline block (3) must not load on wide feeds.
    expect(
      get.mock.calls.some(
        ([path, cfg]) =>
          path === "/matching/recommendations" && (cfg as { params?: { limit?: number } })?.params?.limit === 3,
      ),
    ).toBe(false);
    media.matches = true;
    fireEvent(media, new Event("change"));
    expect(await screen.findByRole("region", { name: "Jobs for you" })).toBeVisible();
    media.matches = false;
    fireEvent(media, new Event("change"));
    expect(screen.queryByRole("region", { name: "Jobs for you" })).not.toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Stories" })).toBeVisible();
  } finally {
    vi.unstubAllGlobals();
  }
});

it("loads every comment on a long thread and keeps one just written", async () => {
  const all = Array.from({ length: 53 }, (_, i) => ({
    id: "c" + i,
    content: "Reply " + i,
    author: { full_name: "Grace Hopper" },
  }));
  const pages: number[] = [];
  get.mockImplementation((path: string, config?: { params?: { page: number; page_size: number } }) => {
    if (path === "/social/stream")
      return Promise.resolve({ data: { items: [item("p1", "Long thread")], has_more: false } });
    if (path === "/social/posts/p1/comments") {
      const { page, page_size } = config!.params!;
      pages.push(page);
      return Promise.resolve({ data: all.slice((page - 1) * page_size, page * page_size) });
    }
    return Promise.resolve({ data: [] });
  });
  post.mockImplementation(() => {
    const mine = { id: "mine", content: "My own reply", author: { full_name: "Ada" } };
    all.push(mine);
    return Promise.resolve({ data: mine });
  });
  render(<Feed />);
  await screen.findByText("Long thread");
  fireEvent.click(screen.getByRole("button", { name: "Comment" }));
  expect(await screen.findByText("Reply 49")).toBeInTheDocument();
  expect(screen.queryByText("Reply 50")).not.toBeInTheDocument();
  fireEvent.change(screen.getByLabelText("Write a comment"), { target: { value: "My own reply" } });
  fireEvent.click(screen.getByRole("button", { name: "Send comment" }));
  expect(await screen.findByText("My own reply")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "View more comments" }));
  expect(await screen.findByText("Reply 52")).toBeInTheDocument();
  expect(screen.getAllByText("My own reply")).toHaveLength(1);
  expect(pages).toEqual([1, 2]);
  expect(screen.queryByRole("button", { name: "View more comments" })).not.toBeInTheDocument();
});

it("opens the composer from the Home shortcut", async () => {
  get.mockImplementation((path: string) =>
    Promise.resolve({ data: path === "/social/stream" ? { items: [], has_more: false } : [] }),
  );
  window.location.hash = "feed/compose";
  render(<Feed />);
  expect(await screen.findByLabelText("Post content")).toBeInTheDocument();
  window.location.hash = "";
});

it("posts once however often the button is pressed, and says so", async () => {
  get.mockResolvedValue({ data: { items: [], has_more: false } });
  let finish: (v: unknown) => void = () => {};
  post.mockClear();
  post.mockImplementation(() => new Promise((resolve) => (finish = resolve)));
  render(<Feed />);
  fireEvent.click(screen.getByRole("button", { name: /on your mind/ }));
  expect(screen.getByRole("button", { name: "Post" })).toBeDisabled();
  fireEvent.change(screen.getByLabelText("Post content"), { target: { value: "Once" } });
  const send = screen.getByRole("button", { name: "Post" });
  fireEvent.click(send);
  fireEvent.click(send);
  expect(post).toHaveBeenCalledTimes(1);
  finish({ data: item("once", "Once").post });
  expect(await screen.findByText("Your post is live")).toBeInTheDocument();
});
