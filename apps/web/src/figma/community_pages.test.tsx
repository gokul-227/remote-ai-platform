import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { Events } from "./community/Events";
import { Groups } from "./community/Groups";

const { useApi } = vi.hoisted(() => ({ useApi: vi.fn() }));
vi.mock("./live", async (orig) => ({ ...(await orig<typeof import("./live")>()), useApi }));
vi.mock("@/lib/auth", () => ({ useAuth: () => ({ user: { id: "viewer" } }) }));

it("shows only related events and hides unsafe meeting links", () => {
  const event = {
    id: "current",
    title: "Workshop",
    starts_at: "2030-01-03T14:00:00Z",
    organizer_id: "host",
    organizer_name: "Host",
    going: 3,
    interested: 2,
    online_url: "javascript:void(0)",
  };
  useApi.mockImplementation((path) => ({
    data:
      path === "/events/current"
        ? event
        : path === "/events"
          ? [
              event,
              { ...event, id: "next", title: "Follow-up" },
              { ...event, id: "else", organizer_id: "another", title: "Unrelated" },
            ]
          : { groups: [] },
  }));
  render(<Events id="current" />);
  expect(screen.getByRole("heading", { name: "Workshop" })).toBeInTheDocument();
  expect(screen.getByText(/3 going · 2 maybe/)).toBeInTheDocument();
  expect(screen.getByRole("link", { name: /Follow-up/ })).toHaveAttribute("href", "#events/next");
  expect(screen.queryByText("Unrelated")).toBeNull();
  expect(screen.queryByText(/Open event link/)).toBeNull();
  expect(screen.queryByText("Edit event")).toBeNull();
});
it("distinguishes discussion errors from empty groups and links to member profiles", () => {
  useApi.mockImplementation((path) =>
    path === "/groups/community/posts"
      ? { error: new Error("offline"), reload: vi.fn() }
      : path === "/groups/community/members"
        ? { data: [{ id: "membership", user_id: "person", member: { full_name: "Community member" } }] }
        : path === "/groups/community"
          ? { data: { id: "community", name: "Community", member_count: 1, is_member: true } }
          : { data: { groups: [] } },
  );
  render(<Groups initial="community" />);
  expect(screen.getByText("Couldn’t load the discussion.")).toBeInTheDocument();
  expect(screen.queryByText("Welcome to Community")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Members" }));
  expect(screen.getByRole("link", { name: /Community member/ })).toHaveAttribute("href", "#member/person");
  expect(screen.queryByRole("button", { name: "Manage" })).toBeNull();
});

it.each([true, false])("offers a public group link only with server eligibility (%s)", (eligible) => {
  useApi.mockImplementation((path) => ({
    data:
      path === "/groups/community"
        ? { id: "community", name: "Community", member_count: 1, is_private: false, public_page: eligible }
        : { groups: [], posts: [] },
  }));
  render(<Groups initial="community" />);
  fireEvent.click(screen.getByRole("button", { name: "About" }));
  const link = screen.queryByRole("link", { name: "View public page and share" });
  if (eligible) expect(link).toHaveAttribute("href", "/groups/community");
  else expect(link).toBeNull();
});
