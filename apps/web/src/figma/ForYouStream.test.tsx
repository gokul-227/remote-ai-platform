import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const get = vi.fn();
vi.mock("@/lib/api", () => ({
  default: { get: (...args: unknown[]) => get(...args) },
  extractErrorMessage: () => "Couldn't load your feed.",
}));
vi.mock("@/lib/auth", () => ({ useAuth: () => ({ user: { id: "member" } }) }));
import { ForYouStream } from "./ForYouStream";

const response = (items: unknown[], more = false, cursor: string | null = null) => ({
  data: { items, has_more: more, next_cursor: cursor },
});
const post = (id: string, content: string) => ({
  type: "post",
  tier: "community",
  post: { id, content, author: { full_name: "Grace Hopper" } },
});

describe("For you stream", () => {
  beforeEach(() => get.mockReset());

  it("shows the API welcome fallback without offering another empty page", async () => {
    get.mockResolvedValue(response([{ type: "welcome" }]));
    render(<ForYouStream />);
    expect(await screen.findByText("Welcome to your feed")).toBeInTheDocument();
    expect(get).toHaveBeenCalledWith("/social/stream", { params: { limit: 20 } });
    expect(screen.queryByRole("button", { name: "Load more" })).not.toBeInTheDocument();
  });

  it("appends the next cursor page and preserves previous posts and real names", async () => {
    get
      .mockResolvedValueOnce(response([post("one", "First post")], true, "next-page"))
      .mockResolvedValueOnce(response([post("two", "Second post")]));
    render(<ForYouStream />);
    await screen.findByText("First post");
    fireEvent.click(await screen.findByRole("button", { name: "Load more" }));
    expect(await screen.findByText("Second post")).toBeInTheDocument();
    expect(screen.getByText("First post")).toBeInTheDocument();
    expect(screen.getAllByText("Grace Hopper")).toHaveLength(2);
    expect(get).toHaveBeenLastCalledWith("/social/stream", { params: { limit: 20, cursor: "next-page" } });
  });

  it("shows a post once when the next page overlaps the previous one", async () => {
    get
      .mockResolvedValueOnce(response([post("one", "First post")], true, "next-page"))
      .mockResolvedValueOnce(response([post("one", "First post"), post("two", "Second post")]));
    render(<ForYouStream />);
    await screen.findByText("First post");
    fireEvent.click(await screen.findByRole("button", { name: "Load more" }));
    expect(await screen.findByText("Second post")).toBeInTheDocument();
    expect(screen.getAllByText("First post")).toHaveLength(1);
  });

  it("reports a failure and retries without showing an invented empty result", async () => {
    get.mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce(response([{ type: "welcome" }]));
    render(<ForYouStream />);
    await screen.findByRole("alert");
    expect(screen.queryByText("Welcome to your feed")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    await screen.findByText("Welcome to your feed");
    await waitFor(() => expect(screen.queryByRole("alert")).not.toBeInTheDocument());
  });
});

it("combines overlapping recommendations and keeps additional jobs accessible", async () => {
  const job = (id: string) => ({ id, title: "Role " + id, company_name: "Example" });
  get.mockResolvedValue(
    response([
      { type: "jobs", jobs: [job("1"), job("2")] },
      { type: "job", job: job("2") },
      { type: "jobs", jobs: [job("1"), job("3"), job("4"), job("5")] },
    ]),
  );
  render(<ForYouStream />);
  expect(await screen.findByRole("region", { name: "Jobs for you" })).toBeVisible();
  expect(screen.queryByText("Role 5")).toBeNull();
  fireEvent.click(screen.getByText("Show all 4 jobs"));
  for (const id of ["1", "2", "3", "4", "5"]) expect(screen.getAllByText("Role " + id)).toHaveLength(1);
  fireEvent.click(screen.getByText("Show fewer jobs"));
  expect(screen.queryByText("Role 5")).toBeNull();
});
