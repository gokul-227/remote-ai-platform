import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";

const match = {
  id: "m1",
  status: "recommended",
  overall_score: 88,
  reasoning: "",
  job: { id: "j1", title: "Copy editor", company_name: "Acme", is_remote: true, job_type: "full-time" },
};
const mocks = vi.hoisted(() => ({ dismissed: false, patch: vi.fn() }));
vi.mock("@/lib/api", () => ({
  default: {
    get: (path: string) =>
      Promise.resolve({
        data: path === "/matching/recommendations" ? (mocks.dismissed ? [] : [match]) : [],
        headers: {},
      }),
    post: vi.fn(),
    delete: vi.fn(),
    patch: (...a: unknown[]) => {
      mocks.dismissed = true;
      return mocks.patch(...a);
    },
  },
  extractErrorMessage: (_e: unknown, f: string) => f,
}));
vi.mock("@/lib/auth", () => ({
  useAuth: () => ({ user: { id: "me", full_name: "Ada", role: "ENGINEER", has_professional_profile: true } }),
}));
import { Recs } from "./rap_home";

it("'Not relevant' records the feedback and hides the match (A-10)", async () => {
  mocks.patch.mockResolvedValue({ data: {} });
  render(<Recs />);
  fireEvent.click(await screen.findByRole("button", { name: "Not relevant" }));
  expect(mocks.patch).toHaveBeenCalledWith("/matching/m1/status", { status: "dismissed" });
  await waitFor(() => expect(screen.queryByText("Copy editor")).not.toBeInTheDocument());
});
