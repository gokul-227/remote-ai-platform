import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { get, post, patch } = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), patch: vi.fn() }));
vi.mock("@/lib/api", () => ({ default: { get, post, patch }, extractErrorMessage: (_: unknown, m: string) => m }));
vi.mock("@/lib/auth", () => ({ useAuth: () => ({ user: { id: "me", full_name: "Ada" } }) }));

import { MemberScreen } from "./NetworkScreens";
import { MemberListNotice } from "./MemberListing";

const member = (n: number, extra = {}) => ({
  id: `u${n}`,
  full_name: `Person ${n}`,
  joined_at: "2026-12-14T10:00:00Z",
  connection: "none",
  ...extra,
});

describe("Network screens", () => {
  beforeEach(() => {
    for (const f of [get, post, patch]) f.mockReset();
    localStorage.clear();
    window.location.hash = "";
    get.mockResolvedValue({ data: [], headers: {} });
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
    expect(screen.queryByText(/Your member listing/)).toBeNull();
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
