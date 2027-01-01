import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
  put: vi.fn(),
  del: vi.fn(),
  user: { id: "me", role: "ENGINEER", full_name: "Ada" } as Record<string, string> | null,
}));
vi.mock("@/lib/api", () => ({
  default: { get: h.get, post: h.post, put: h.put, delete: h.del, patch: vi.fn() },
  extractErrorMessage: (_: unknown, m: string) => m,
}));
vi.mock("@/lib/auth", () => ({ useAuth: () => ({ user: h.user }) }));

import { Av } from "./rap_kit";
import { MemberListNotice } from "./MemberListing";
import { MemberScreen, PersonPage, Profile } from "./ProfilePage";

const serve = (paths: Record<string, unknown>) =>
  h.get.mockImplementation((path: string) => {
    const v = paths[path] ?? (path === "/analytics/me" ? fail(404) : undefined);
    return typeof v === "function" ? v() : Promise.resolve({ data: v ?? [], headers: {} });
  });
const fail = (status: number) => () => Promise.reject({ response: { status } });
const mine = { id: "p-me", user_id: "me", full_name: "Ada", headline: "Designer", skills: ["Figma"], is_public: true };

beforeEach(() => {
  for (const f of [h.get, h.post, h.put, h.del]) f.mockReset();
  for (const f of [h.post, h.put, h.del]) f.mockResolvedValue({ data: {} });
  h.user = { id: "me", role: "ENGINEER", full_name: "Ada" };
  localStorage.clear();
  sessionStorage.clear();
  window.location.hash = "";
});

describe("Your own profile", () => {
  it("shows the next steps and opens the right editor for each", async () => {
    serve({ "/engineers/me": mine });
    render(<Profile />);
    const next = await screen.findByRole("region", { name: "Next steps for your profile" });
    expect(within(next).getByText("1/7")).toBeInTheDocument();
    fireEvent.click(within(next).getByRole("button", { name: "Tell your story in a few lines" }));
    fireEvent.change(screen.getByLabelText("What should people know about you?"), { target: { value: " Hello " } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(h.put).toHaveBeenCalledWith("/engineers/me", { bio: "Hello" }));
    expect(await screen.findByText("Profile updated")).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("keeps what was typed when saving fails", async () => {
    serve({ "/engineers/me": mine });
    h.put.mockRejectedValueOnce(new Error("down"));
    render(<Profile />);
    fireEvent.click(await screen.findByRole("button", { name: "Edit profile" }));
    fireEvent.change(screen.getByLabelText("Hourly rate (USD)"), { target: { value: "70" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("That didn't work. Please try again.")).toBeInTheDocument();
    expect(screen.getByLabelText("Hourly rate (USD)")).toHaveValue(70);
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(h.put).toHaveBeenCalledTimes(2));
    expect(h.put.mock.calls[1][1]).toMatchObject({ headline: "Designer", hourly_rate: 70, location: null });
  });

  it("counts a skill that was typed but not added", async () => {
    serve({ "/engineers/me": mine });
    render(<Profile />);
    fireEvent.click(await screen.findByRole("button", { name: "Edit skills" }));
    fireEvent.change(screen.getByLabelText("Add a skill"), { target: { value: "Python" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(h.put).toHaveBeenCalledWith("/engineers/me", { skills: ["Figma", "Python"] }));
  });

  it("turns open to work on, and makes a hidden profile public", async () => {
    serve({ "/engineers/me": { ...mine, is_public: false, is_open_to_work: false } });
    render(<Profile />);
    const open = await screen.findByRole("switch", { name: /Open to work/ });
    expect(open).not.toBeChecked();
    expect(screen.getByText("Only you see this page")).toBeInTheDocument();
    await act(async () => void fireEvent.click(open));
    expect(h.put).toHaveBeenCalledWith("/engineers/me", { is_open_to_work: true });
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Make it public" })));
    expect(h.put).toHaveBeenLastCalledWith("/engineers/me", { is_public: true });
  });

  it("saves a project with its link and skills", async () => {
    serve({ "/engineers/me": mine });
    render(<Profile />);
    fireEvent.click(await screen.findByRole("button", { name: "Add project" }));
    fireEvent.change(screen.getByLabelText("Project name"), { target: { value: "Shop" } });
    fireEvent.change(screen.getByLabelText("What you did"), { target: { value: "Design" } });
    fireEvent.change(screen.getByLabelText(/^Tools and skills/), { target: { value: "Figma, CSS," } });
    fireEvent.click(screen.getByRole("button", { name: "Save projects" }));
    await waitFor(() =>
      expect(h.put).toHaveBeenCalledWith("/engineers/me", {
        projects: [{ title: "Shop", description: "Design", technologies: ["Figma", "CSS"], url: null }],
      }),
    );
  });

  it("tells a missing profile from a failed load", async () => {
    serve({ "/engineers/me": fail(404) });
    const a = render(<Profile />);
    expect(await screen.findByRole("button", { name: "Build my profile" })).toBeInTheDocument();
    a.unmount();
    serve({ "/engineers/me": fail(500) });
    render(<Profile />);
    expect(await screen.findByText("We couldn’t load your profile.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Build my profile" })).toBeNull();
  });
});

describe("Someone else's profile", () => {
  const person = { id: "p7", user_id: "u7", full_name: "Robin Lee", headline: "Writer" };

  it("leaves out empty parts and connects", async () => {
    serve({ "/engineers/p7": person });
    render(<PersonPage id="p7" />);
    expect(await screen.findByRole("heading", { level: 1, name: "Robin Lee" })).toBeInTheDocument();
    expect(screen.getByText("Robin has not filled in this page yet.")).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Experience" })).toBeNull();
    await waitFor(() => expect(screen.getByRole("button", { name: "Connect" })).toBeEnabled());
    fireEvent.click(screen.getByRole("button", { name: "Connect" }));
    await waitFor(() => expect(h.post).toHaveBeenCalledWith("/connections", { receiver_id: "u7" }));
  });

  it("blocks after asking, and returns focus to the menu on Escape", async () => {
    serve({ "/engineers/p7": person });
    render(<PersonPage id="p7" />);
    const more = await screen.findByRole("button", { name: "More…" });
    fireEvent.click(more);
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("menu")).toBeNull();
    expect(more).toHaveFocus();
    fireEvent.click(more);
    fireEvent.click(screen.getByRole("menuitem", { name: "Block" }));
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Block" }));
    await waitFor(() => expect(h.post).toHaveBeenCalledWith("/blocks", { user_id: "u7" }));
    expect(await screen.findByText(/Robin Lee is blocked/)).toBeInTheDocument();
  });

  it("only links to safe addresses", async () => {
    serve({
      "/engineers/p7": {
        ...person,
        portfolio_url: "javascript:alert(1)",
        github_url: "https://example.org/me",
        projects: [
          { title: "Draft", description: "", url: "javascript:void(0)" },
          { title: "Shop", description: "", url: "https://example.org/" },
        ],
      },
    });
    render(<PersonPage id="p7" />);
    expect(await screen.findByRole("link", { name: "Shop" })).toHaveAttribute("href", "https://example.org/");
    expect(screen.getByText("Draft").closest("a")).toBeNull();
    expect(screen.queryByRole("link", { name: "Portfolio" })).toBeNull();
    expect(screen.getByRole("link", { name: "GitHub" })).toBeInTheDocument();
  });

  it("says when a profile is not available", async () => {
    serve({ "/engineers/p7": fail(404) });
    render(<PersonPage id="p7" />);
    expect(await screen.findByText("This profile isn’t available")).toBeInTheDocument();
  });
});

describe("A member without a profile", () => {
  const member = { id: "u8", full_name: "Person 8", joined_at: "2026-12-14T10:00:00Z", connection: "none" };

  it("has a page with their own posts only", async () => {
    serve({
      "/members/u8": member,
      "/social/feed": {
        posts: [
          { id: "one", author_id: "u8", content: "Personal post" },
          { id: "two", author_id: "u8", company_id: "company", content: "Company post" },
          { id: "three", author_id: "other", content: "Another post" },
        ],
      },
    });
    render(<MemberScreen id="u8" />);
    expect(await screen.findByRole("heading", { level: 1, name: "Person 8" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Connect" })).toBeInTheDocument();
    expect(await screen.findByText("Personal post")).toBeVisible();
    expect(screen.queryByText("Company post")).toBeNull();
    expect(screen.queryByText("Another post")).toBeNull();
  });

  it("opens the full profile when there is one", async () => {
    serve({
      "/members/u8": { ...member, engineer_profile_id: "p8" },
      "/engineers/p8": { id: "p8", user_id: "u8", full_name: "Person 8", bio: "All about me" },
    });
    render(<MemberScreen id="u8" />);
    expect(await screen.findByText("All about me")).toBeInTheDocument();
  });
});

it("tells each member once that others can see them, and links to the setting", () => {
  const { unmount } = render(<MemberListNotice />);
  fireEvent.click(screen.getByRole("button", { name: "Change setting" }));
  expect(window.location.hash).toBe("#privacydata");
  unmount();
  render(<MemberListNotice />);
  expect(screen.queryByText(/Your member listing/)).toBeNull();
});

it("shows initials when a photo had already failed before the page became interactive", () => {
  const proto = HTMLImageElement.prototype;
  const spies = [
    vi.spyOn(proto, "complete", "get").mockReturnValue(true),
    vi.spyOn(proto, "currentSrc", "get").mockReturnValue("https://x.test/a.png"),
  ];
  const { container } = render(<Av name="Ada Lovelace" src="https://x.test/a.png" />);
  expect(container.querySelector("img")).toBeNull();
  expect(container.querySelector(".rap-av-ini")).toHaveAttribute("data-ini", "AL");
  spies.forEach((s) => s.mockRestore());
});
