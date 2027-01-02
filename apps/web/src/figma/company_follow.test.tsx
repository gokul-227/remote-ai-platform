import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
const { get, put, del } = vi.hoisted(() => ({ get: vi.fn(), put: vi.fn(), del: vi.fn() }));
vi.mock("@/lib/api", () => ({
  default: { get, put, delete: del, post: vi.fn(), patch: vi.fn() },
  extractErrorMessage: (_e: unknown, m: string) => m,
}));
vi.mock("@/lib/auth", () => ({ useAuth: () => ({ user: { id: "me" } }) }));
import { FollowButton, followersLabel, useFollowedCompanies } from "./CompanyFollow";

function FollowingCount() {
  const ids = useFollowedCompanies();
  return <p>Following ({ids?.size ?? "…"})</p>;
}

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

it("resynchronizes an initial value and clears old company state immediately", async () => {
  const { rerender } = render(<FollowButton companyId="c1" name="Acme" initial />);
  rerender(<FollowButton companyId="c1" name="Acme" initial={false} />);
  expect(screen.getByRole("button", { name: "Follow Acme" })).toHaveAttribute("aria-pressed", "false");
  get.mockReturnValue(new Promise(() => {}));
  rerender(<FollowButton companyId="c2" name="New company" />);
  expect(screen.getByRole("button", { name: "Follow New company" })).toHaveAttribute("aria-pressed", "false");
});

it("does not publish an old company's late follow mutation", async () => {
  let finish: ((value: unknown) => void) | undefined;
  put.mockReturnValue(
    new Promise((resolve) => {
      finish = resolve;
    }),
  );
  const onChange = vi.fn();
  const { rerender } = render(<FollowButton companyId="c1" name="Acme" initial={false} onChange={onChange} />);
  fireEvent.click(screen.getByRole("button", { name: "Follow Acme" }));
  rerender(<FollowButton companyId="c2" name="New company" initial={false} onChange={onChange} />);
  finish?.({ data: { company_id: "c1", following: true, followers: 5 } });
  await waitFor(() => expect(screen.getByRole("button", { name: "Follow New company" })).not.toBeDisabled());
  expect(onChange).not.toHaveBeenCalled();
});

it("keeps the Following count in step when a card follows or unfollows", async () => {
  get.mockImplementation(async (path: string) =>
    path === "/companies/following" ? { data: [] } : { data: { company_id: "c1", following: false, followers: 4 } },
  );
  render(
    <>
      <FollowingCount />
      <FollowButton companyId="c1" name="Acme" initial={false} />
    </>,
  );
  await screen.findByText("Following (0)");
  fireEvent.click(screen.getByRole("button", { name: "Follow Acme" }));
  await screen.findByText("Following (1)");
  fireEvent.click(await screen.findByRole("button", { name: "Unfollow Acme" }));
  await screen.findByText("Following (0)");
});
