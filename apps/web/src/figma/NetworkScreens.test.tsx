import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { get, post, patch } = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), patch: vi.fn() }));
vi.mock("@/lib/api", () => ({ default: { get, post, patch }, extractErrorMessage: (_: unknown, m: string) => m }));
vi.mock("@/lib/auth", () => ({ useAuth: () => ({ user: { id: "me", full_name: "Ada" } }) }));

import { InvitationsScreen, MemberGrid, MemberScreen, MyNetwork } from "./NetworkScreens";
import { MemberListNotice } from "./MemberListing";

const member = (n: number, extra = {}) => ({
  id: `u${n}`,
  full_name: `Person ${n}`,
  joined_at: "2026-12-14T10:00:00Z",
  connection: "none",
  ...extra,
});
const page = (rows: unknown[], total: number) => ({ data: rows, headers: { "x-total-count": String(total) } });

describe("Network screens", () => {
  beforeEach(() => {
    for (const f of [get, post, patch]) f.mockReset();
    localStorage.clear();
    window.location.hash = "";
    get.mockResolvedValue({ data: [], headers: {} });
  });

  it("lists members without a profile, loads the next page and keeps its place after a request", async () => {
    get.mockImplementation((_: string, c: { params: { skip: number } }) =>
      Promise.resolve(c.params.skip === 0 ? page([member(1), member(2)], 3) : page([member(3)], 2)),
    );
    post.mockResolvedValue({ data: {} });
    const notice = vi.fn();
    render(<MemberGrid onNotice={notice} />);
    expect(await screen.findByText("3 people you can connect with")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Connect with Person 1" }));
    await waitFor(() => expect(notice).toHaveBeenCalledWith("Connection request sent to Person 1"));
    fireEvent.click(screen.getByRole("button", { name: "Show more people" }));
    expect(await screen.findByText("Person 3")).toBeInTheDocument();
    // Person 1 left the "not connected" list, so the second page starts one earlier.
    expect(get.mock.calls.at(-1)![1].params).toMatchObject({ skip: 1, exclude_connected: true });
    fireEvent.click(screen.getByRole("button", { name: "Person 2" }));
    expect(window.location.hash).toBe("#member/u2");
  });

  it("offers a retry when the list fails", async () => {
    get.mockRejectedValueOnce(new Error("down")).mockResolvedValue(page([member(1)], 1));
    render(<MemberGrid onNotice={() => {}} />);
    fireEvent.click(await screen.findByRole("button", { name: /try again/i }));
    expect(await screen.findByText("Person 1")).toBeInTheDocument();
  });

  it("answers an invitation and opens the sender's page even without a profile", async () => {
    get.mockImplementation((path: string) =>
      Promise.resolve({
        headers: {},
        data:
          path === "/connections"
            ? [
                {
                  id: "c1",
                  status: "PENDING",
                  sender_id: "u9",
                  receiver_id: "me",
                  sender: { id: "u9", full_name: "Grace" },
                },
              ]
            : [],
      }),
    );
    patch.mockResolvedValue({ data: {} });
    render(<InvitationsScreen />);
    const list = await screen.findByRole("region", { name: "Received invitations" });
    fireEvent.click(await within(list).findByRole("button", { name: "Accept invitation from Grace" }));
    await waitFor(() => expect(patch).toHaveBeenCalledWith("/connections/c1", { status: "ACCEPTED" }));
    fireEvent.click(within(list).getByRole("button", { name: "Grace" }));
    expect(window.location.hash).toBe("#member/u9");
  });

  it("keeps connections, catch-up and invitations on one page", async () => {
    render(<MyNetwork />);
    expect(screen.getByRole("heading", { level: 1, name: "My network" })).toBeInTheDocument();
    expect(await screen.findByText("No pending invitations")).toBeInTheDocument();
    for (const name of ["Grow", "Catch up", "Connections"])
      expect(screen.getByRole("tab", { name })).toBeInTheDocument();
  });

  it("shows a basic page for a member without a profile", async () => {
    get.mockImplementation((path: string) =>
      Promise.resolve({ headers: {}, data: path === "/members/u4" ? member(4) : [] }),
    );
    render(<MemberScreen id="u4" />);
    expect(await screen.findByRole("heading", { level: 1, name: "Person 4" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Connect" })).toBeInTheDocument();
  });

  it("tells each member once that others can see them, and links to the setting", () => {
    const { unmount } = render(<MemberListNotice />);
    fireEvent.click(screen.getByRole("button", { name: "Change setting" }));
    expect(window.location.hash).toBe("#privacydata");
    unmount();
    render(<MemberListNotice />);
    expect(screen.queryByText(/Members can now find each other/)).toBeNull();
  });

  it("keeps the member page available and checks portfolio links before displaying them", async () => {
    get.mockImplementation((path: string) =>
      Promise.resolve({
        headers: {},
        data:
          path === "/members/u7"
            ? member(7, { engineer_profile_id: "p", headline: "Designer", skills: ["Layout"] })
            : path === "/engineers/p"
              ? {
                  projects: [
                    { title: "Draft", url: "javascript:void(0)" },
                    { title: "Portfolio", url: "https://example.org/" },
                  ],
                }
              : [],
      }),
    );
    render(<MemberScreen id="u7" />);
    expect(await screen.findByText("Designer")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("tab", { name: "Skills" }));
    expect(screen.getByText("Layout")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("tab", { name: "Projects" }));
    expect(await screen.findByRole("link", { name: "Portfolio" })).toHaveAttribute("href", "https://example.org/");
    expect(screen.queryByRole("link", { name: "Draft" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Full profile" }));
    expect(window.location.hash).toBe("#engineer/p");
  });
});

it("only shows this member’s own activity from the visible feed", async () => {
  get.mockImplementation((path: string) =>
    Promise.resolve({
      headers: {},
      data:
        path === "/members/u8"
          ? member(8)
          : path === "/social/feed"
            ? {
                posts: [
                  { id: "one", author_id: "u8", content: "Personal post" },
                  { id: "two", author_id: "u8", company_id: "company", content: "Company post" },
                  { id: "three", author_id: "other", content: "Another post" },
                ],
              }
            : [],
    }),
  );
  render(<MemberScreen id="u8" />);
  fireEvent.click(await screen.findByRole("tab", { name: "Activity" }));
  expect(await screen.findByText("Personal post")).toBeVisible();
  expect(screen.queryByText("Company post")).toBeNull();
  expect(screen.queryByText("Another post")).toBeNull();
});
