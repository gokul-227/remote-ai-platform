import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";

// A new owner keeps the editor after the first save, also when the list of memberships cannot be read.
const h = vi.hoisted(() => ({ memberships: "after-save" as "after-save" | "fails" | "recruiter", made: false }));
const company = { id: "c1", name: "Acme", industry: "Design" };
vi.mock("@/lib/api", () => ({
  default: {
    get: (path: string) => {
      if (path === "/companies/me")
        return Promise.resolve(h.made ? { status: 200, data: company } : { status: 204, data: null });
      if (path === "/organisations/memberships/me") {
        if (h.memberships === "fails") return Promise.reject(new Error("offline"));
        return Promise.resolve({
          data: h.made
            ? [{ membership_id: null, role: h.memberships === "recruiter" ? "recruiter" : "owner", status: "active", organisation: company }]
            : [],
        });
      }
      return Promise.resolve({ data: [] });
    },
    post: () => {
      h.made = true;
      return Promise.resolve({ data: company });
    },
  },
  extractErrorMessage: (_e: unknown, f: string) => f,
}));
vi.mock("@/lib/auth", () => ({
  useAuth: () => ({ user: { id: "me", full_name: "Ada", role: "COMPANY" } }),
}));
import { CoProfile } from "./rap_pages";

beforeEach(() => {
  h.made = false;
});

it.each(["after-save", "fails"] as const)("a new owner can keep editing (memberships: %s)", async (mode) => {
  h.memberships = mode;
  render(<CoProfile />);
  fireEvent.change(await screen.findByLabelText(/name/i), { target: { value: "Acme" } });
  fireEvent.click(screen.getByRole("button", { name: /create company profile/i }));
  expect(await screen.findByText("Company profile saved.")).toBeInTheDocument();
  await waitFor(() => expect(screen.getByLabelText("Industry")).toBeInTheDocument());
  expect(screen.queryByText(/You are a/)).not.toBeInTheDocument();
});

it("a recruiter sees the page without the editor", async () => {
  h.made = true;
  h.memberships = "recruiter";
  render(<CoProfile />);
  expect(await screen.findByText(/You are a Recruiter/)).toBeInTheDocument();
  expect(screen.queryByLabelText("Industry")).not.toBeInTheDocument();
});
