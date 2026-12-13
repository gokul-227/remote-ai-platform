import { render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";

const request = vi.hoisted(() => vi.fn());
const noOrg = { response: { status: 404, data: { detail: "Create your organisation profile first" } } };
vi.mock("@/lib/api", () => ({
  default: {
    get: (path: string, config: unknown) =>
      path === "/applications/company" ? request(path, config) : Promise.resolve({ data: [] }),
    post: vi.fn(),
    patch: vi.fn(),
    delete: vi.fn(),
  },
  extractErrorMessage: (_e: unknown, f: string) => f,
}));
vi.mock("@/lib/auth", () => ({
  useAuth: () => ({ user: { id: "me", full_name: "Ada", role: "ENGINEER", has_professional_profile: true } }),
}));
import { Candidates } from "./rap_home";
import { needsOrganisation } from "./OrgSetup";

it("members without an organisation are asked to set one up on Applicants, not shown an error (A-08)", async () => {
  request.mockRejectedValue(noOrg);
  render(<Candidates />);
  expect(await screen.findByTestId("org-setup")).toBeInTheDocument();
  expect(screen.queryByText(/couldn’t load your applicants/i)).not.toBeInTheDocument();
});

it("only the organisation 404 counts", () => {
  expect(needsOrganisation(noOrg)).toBe(true);
  expect(needsOrganisation({ response: { status: 404, data: { detail: "Job not found" } } })).toBe(false);
  expect(needsOrganisation({ response: { status: 500 } })).toBe(false);
});

it("optional reads show setup for an empty organisation response", async () => {
  request.mockResolvedValue({ status: 204 });
  render(<Candidates />);
  expect(await screen.findByTestId("org-setup")).toBeInTheDocument();
  expect(request).toHaveBeenCalledWith("/applications/company", {
    params: { limit: 100, allow_missing: true },
  });
});
