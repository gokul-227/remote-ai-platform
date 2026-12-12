import { render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";

const get = vi.fn(() => Promise.resolve({ data: [], headers: {} }));
vi.mock("@/lib/api", () => ({
  default: { get: (...a: unknown[]) => get(...(a as [])), post: vi.fn(), delete: vi.fn() },
  extractErrorMessage: (_e: unknown, f: string) => f,
}));
vi.mock("@/lib/auth", () => ({
  useAuth: () => ({ user: { id: "me", full_name: "Ada", role: "ENGINEER", has_professional_profile: false } }),
}));
import { Recs } from "./rap_home";

it("members without a profile are invited to create one instead of seeing a load error (A-13)", async () => {
  render(<Recs />);
  expect(await screen.findByText("Create your professional profile to see matches")).toBeInTheDocument();
  expect(screen.queryByText(/couldn’t load your matches/i)).not.toBeInTheDocument();
  expect(get).not.toHaveBeenCalledWith("/matching/recommendations", expect.anything());
});
