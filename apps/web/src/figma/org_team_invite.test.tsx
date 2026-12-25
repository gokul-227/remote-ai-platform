import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";

const post = vi.hoisted(() => vi.fn());
vi.mock("@/lib/api", () => ({
  default: {
    get: (path: string) =>
      Promise.resolve({
        data: path.endsWith("/members")
          ? [{ id: "m0", user_id: "me", role: "owner", status: "active", full_name: "Ada", email: "a@x.test" }]
          : [],
      }),
    post,
    patch: vi.fn(),
    delete: vi.fn(),
  },
  extractErrorMessage: (_e: unknown, f: string) => f,
}));
vi.mock("@/lib/auth", () => ({
  useAuth: () => ({ user: { id: "me", full_name: "Ada", role: "COMPANY" } }),
}));
import { OrgTeam } from "./rap_pages";

it("does not say whether the invited email has an account", async () => {
  post.mockResolvedValue({ status: 202, data: { detail: "If they have an account, they'll get an invitation." } });
  render(<OrgTeam orgId="o1" />);
  const email = await screen.findByRole("textbox", { name: /email/i });
  fireEvent.change(email, { target: { value: "someone@example.com" } });
  fireEvent.click(screen.getByRole("button", { name: /invite/i }));
  expect(await screen.findByText(/If they have an account, they’ll get an invitation/)).toBeInTheDocument();
  expect(screen.queryByText(/Invitation sent/)).not.toBeInTheDocument();
  expect(post).toHaveBeenCalledWith("/organisations/o1/members", { email: "someone@example.com", role: "recruiter" });
});
