import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
  patch: vi.fn(),
  user: { id: "me", role: "ENGINEER" } as { id: string; role: string } | null,
}));
vi.mock("@/lib/api", () => ({
  default: { get: h.get, post: h.post, patch: h.patch },
  extractErrorMessage: (_: unknown, m: string) => m,
}));
vi.mock("@/lib/auth", () => ({ useAuth: () => ({ user: h.user }) }));

import { Discover, InvitationsScreen, MyNetwork } from "./People";

const member = (n: number, extra = {}) => ({
  id: `u${n}`,
  full_name: `Person ${n}`,
  joined_at: "2026-12-14T10:00:00Z",
  connection: "none",
  ...extra,
});
const ok = (data: unknown, total?: number) => ({
  data,
  headers: total === undefined ? {} : { "x-total-count": String(total) },
});
const asked = {
  id: "c1",
  status: "PENDING",
  sender_id: "u9",
  receiver_id: "me",
  sender: { id: "u9", full_name: "Grace" },
};
/** Answers by path; anything else is an empty list. */
const serve = (paths: Record<string, unknown>) =>
  h.get.mockImplementation((path: string, c?: { params?: Record<string, unknown> }) => {
    const v = paths[path];
    return Promise.resolve(typeof v === "function" ? v(c?.params ?? {}) : ok(v ?? [], 0));
  });
const last = (path: string) => h.get.mock.calls.filter(([p]) => p === path).at(-1)?.[1]?.params;

beforeEach(() => {
  for (const f of [h.get, h.post, h.patch]) f.mockReset();
  h.user = { id: "me", role: "ENGINEER" };
  h.post.mockResolvedValue({ data: {} });
  h.patch.mockResolvedValue({ data: {} });
  localStorage.clear();
  window.location.hash = "";
  serve({});
});

describe("Discover", () => {
  it("lists members, connects, and keeps its place on the next page", async () => {
    serve({
      "/members": (p: { skip: number }) => (p.skip === 0 ? ok([member(1), member(2)], 3) : ok([member(3)], 2)),
    });
    render(<Discover />);
    expect(await screen.findByText("3 people")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Connect with Person 1" }));
    expect(await screen.findByRole("button", { name: "Request sent to Person 1" })).toBeDisabled();
    expect(h.post).toHaveBeenCalledWith("/connections", { receiver_id: "u1" });
    fireEvent.click(screen.getByRole("button", { name: "Show more people" }));
    expect(await screen.findByText("Person 3")).toBeInTheDocument();
    // Person 1 left the "new to you" list, so the second page starts one earlier.
    expect(last("/members")).toMatchObject({ skip: 1, exclude_connected: true });
    fireEvent.click(screen.getByRole("button", { name: "Person 2" }));
    expect(window.location.hash).toBe("#member/u2");
  });

  it("finds everyone when searching, and says so when nobody matches", async () => {
    render(<Discover />);
    fireEvent.change(screen.getByRole("searchbox", { name: "Search people" }), { target: { value: " Python " } });
    fireEvent.submit(screen.getByRole("search"));
    expect(await screen.findByText("Nobody matches that search")).toBeInTheDocument();
    expect(last("/members")).toMatchObject({ q: "Python", exclude_connected: false });
    fireEvent.click(screen.getByRole("button", { name: "Show everyone" }));
    await waitFor(() => expect(last("/members")).not.toHaveProperty("q"));
  });

  it("offers a retry when the list fails", async () => {
    let fail = true;
    serve({ "/members": () => (fail ? Promise.reject(new Error("down")) : ok([member(1)], 1)) });
    render(<Discover />);
    const again = await screen.findByRole("button", { name: /try again/i });
    fail = false;
    fireEvent.click(again);
    expect(await screen.findByText("Person 1")).toBeInTheDocument();
  });

  it("searches professional profiles with filters and clears them all", async () => {
    serve({
      "/engineers/search": [{ id: "p1", user_id: "u1", full_name: "Robin", headline: "Copywriter", hourly_rate: 60 }],
    });
    render(<Discover />);
    fireEvent.click(screen.getByRole("button", { name: "Filters" }));
    fireEvent.click(screen.getByLabelText("Available now"));
    fireEvent.change(screen.getByLabelText("Time zone"), { target: { value: "America" } });
    fireEvent.change(screen.getByLabelText("Highest hourly rate (USD)"), { target: { value: "75" } });
    fireEvent.change(screen.getByLabelText("Sort by"), { target: { value: "rate" } });
    expect(await screen.findByText("$60/hr")).toBeInTheDocument();
    await waitFor(() =>
      expect(last("/engineers/search")).toMatchObject({
        available_now: true,
        timezone_region: "America",
        max_rate: 75,
        sort: "rate",
      }),
    );
    expect(screen.getByRole("button", { name: "Filters 3" })).toHaveAttribute("aria-expanded", "true");
    fireEvent.click(screen.getByRole("button", { name: "Clear all" }));
    expect(screen.getByLabelText("Available now")).not.toBeChecked();
    expect(screen.getByLabelText("Time zone")).toHaveValue("");
    expect(screen.getByLabelText("Highest hourly rate (USD)")).toHaveValue(null);
  });

  it("offers the right next step for people you already know", async () => {
    serve({
      "/connections": [
        asked,
        { ...asked, id: "c2", status: "ACCEPTED", sender_id: "me", receiver_id: "u1", receiver: { id: "u1" } },
      ],
      "/members": () => ok([member(1), member(9)], 2),
    });
    render(<Discover />);
    expect(await screen.findByText("1 person wants to connect")).toBeInTheDocument();
    expect(await screen.findByRole("button", { name: "Answer Person 9" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Message Person 1" }));
    expect(window.location.hash).toBe("#messenger");
  });

  it("lets someone with an open job invite a person to it", async () => {
    serve({
      "/jobs/company": [{ id: "j1", title: "Writer", is_active: true }],
      "/members": () => ok([member(1, { engineer_profile_id: "p1" })], 1),
    });
    render(<Discover />);
    fireEvent.click(await screen.findByRole("button", { name: "Invite Person 1 to a job" }));
    fireEvent.click(screen.getByRole("button", { name: "Writer" }));
    await waitFor(() => expect(h.post).toHaveBeenCalledWith("/applications/jobs/j1/invite/p1"));
  });

  it("shows visitors public profiles and asks them to sign in to connect", async () => {
    h.user = null;
    serve({ "/engineers": [{ id: "p1", user_id: "u1", full_name: "Robin" }] });
    render(<Discover />);
    fireEvent.click(await screen.findByRole("button", { name: "Connect with Robin" }));
    expect(window.location.hash).toBe("#login");
    expect(h.post).not.toHaveBeenCalled();
    expect(h.get.mock.calls.some(([p]) => p === "/members")).toBe(false);
  });
});

describe("Invitations", () => {
  it("answers once, even on a double click, and opens the sender's page", async () => {
    serve({ "/connections": [asked] });
    let done: (v: unknown) => void = () => {};
    h.patch.mockReturnValue(new Promise((r) => (done = r)));
    render(<InvitationsScreen />);
    const list = await screen.findByRole("region", { name: "Received invitations" });
    const accept = within(list).getByRole("button", { name: "Accept invitation from Grace" });
    fireEvent.click(accept);
    fireEvent.click(accept);
    expect(h.patch).toHaveBeenCalledTimes(1);
    expect(h.patch).toHaveBeenCalledWith("/connections/c1", { status: "ACCEPTED" });
    await act(async () => done({ data: {} }));
    expect(await screen.findByText("You and Grace are now connected")).toBeInTheDocument();
    fireEvent.click(within(list).getByRole("button", { name: "Grace" }));
    expect(window.location.hash).toBe("#member/u9");
  });
});

describe("Connections", () => {
  it("writes to a connection and keeps invites and activity one tap away", async () => {
    serve({
      "/connections": [
        {
          ...asked,
          id: "c2",
          status: "ACCEPTED",
          sender_id: "me",
          receiver_id: "u1",
          receiver: { id: "u1", full_name: "Ada" },
          updated_at: "2026-12-20T10:00:00Z",
        },
      ],
    });
    render(<MyNetwork />);
    expect(await screen.findByRole("button", { name: "Message Ada" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "More ways to invite" }));
    expect(screen.getByRole("button", { name: "Create invite link" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Recent activity" }));
    expect(await screen.findByText("Connected with Ada")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Meet more people" }));
    expect(window.location.hash).toBe("#suggestions");
  });

  it("points a new member to the first connection", async () => {
    render(<MyNetwork />);
    expect(await screen.findByText("Your first connection starts here")).toBeInTheDocument();
  });
});
