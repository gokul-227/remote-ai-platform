import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
const { get, put, del } = vi.hoisted(() => ({ get: vi.fn(), put: vi.fn(), del: vi.fn() }));
vi.mock("@/lib/api", () => ({
  default: { get, put, delete: del, post: vi.fn(), patch: vi.fn() },
  extractErrorMessage: (_e: unknown, m: string) => m,
}));
vi.mock("@/lib/auth", () => ({ useAuth: () => ({ user: { id: "me" } }) }));
import { FollowButton, followersLabel } from "./CompanyFollow";

beforeEach(() => {
  vi.clearAllMocks();
  get.mockResolvedValue({ data: { company_id: "c1", following: false, followers: 4 } });
  put.mockResolvedValue({ data: { company_id: "c1", following: true, followers: 5 } });
  del.mockResolvedValue({ data: { company_id: "c1", following: false, followers: 4 } });
});

it("loads state, follows and unfollows a company page", async () => {
  const onChange = vi.fn();
  render(<FollowButton companyId="c1" name="Acme" onChange={onChange} />);
  await waitFor(() => expect(get).toHaveBeenCalledWith("/companies/c1/follow"));
  const btn = await screen.findByRole("button", { name: "Follow Acme" });
  expect(btn.getAttribute("aria-pressed")).toBe("false");
  fireEvent.click(btn);
  await waitFor(() => expect(put).toHaveBeenCalledWith("/companies/c1/follow"));
  const following = await screen.findByRole("button", { name: "Unfollow Acme" });
  expect(following.textContent).toContain("Following");
  expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ followers: 5 }));
  fireEvent.click(following);
  await waitFor(() => expect(del).toHaveBeenCalledWith("/companies/c1/follow"));
  await screen.findByRole("button", { name: "Follow Acme" });
});

it("uses a known initial state without fetching (company cards)", () => {
  render(<FollowButton companyId="c1" name="Acme" initial sm />);
  expect(screen.getByRole("button", { name: "Unfollow Acme" })).toBeTruthy();
  expect(get).not.toHaveBeenCalled();
  expect(followersLabel(1)).toBe("1 follower");
  expect(followersLabel(1200)).toBe("1,200 followers");
});
