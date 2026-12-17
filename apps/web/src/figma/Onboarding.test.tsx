import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { Onboarding } from "./rap_home";

const mocks = vi.hoisted(() => ({
  api: { get: vi.fn(), post: vi.fn(), put: vi.fn() },
  user: { id: "me", has_professional_profile: false },
  goRoute: vi.fn(),
}));
vi.mock("@/lib/auth", () => ({ useAuth: () => ({ user: mocks.user, updateUser: vi.fn() }) }));
vi.mock("@/lib/api", () => ({ default: mocks.api, extractErrorMessage: () => "Request failed" }));
vi.mock("./live", async (orig) => ({ ...(await orig<typeof import("./live")>()), goRoute: mocks.goRoute }));
afterEach(() => {
  cleanup();
  mocks.user.has_professional_profile = false;
  vi.clearAllMocks();
});

it("allows leaving without creating a profile", () => {
  render(<Onboarding />);
  fireEvent.click(screen.getByText("Set up later"));
  expect(mocks.goRoute).toHaveBeenCalledWith("home");
  expect(mocks.api.post).not.toHaveBeenCalled();
});

async function save() {
  fireEvent.click(await screen.findByText("Build it myself"));
  fireEvent.click(screen.getByText("Continue"));
  fireEvent.click(screen.getByText("Save profile"));
  expect(await screen.findByText(/ready to explore/)).toBeInTheDocument();
}

it("allows private setup without resume, headline or skills", async () => {
  render(<Onboarding />);
  await save();
  expect(mocks.api.post).toHaveBeenCalledWith(
    "/engineers/me",
    expect.objectContaining({ is_public: false, is_open_to_work: false }),
  );
});

it("requires a retry after a load error and updates existing fields without replacing the profile", async () => {
  mocks.user.has_professional_profile = true;
  mocks.api.get
    .mockRejectedValueOnce(new Error())
    .mockResolvedValueOnce({ data: { is_public: true, skills: ["SQL"] } });
  render(<Onboarding />);
  expect(await screen.findByRole("alert")).toBeInTheDocument();
  expect(screen.queryByText("Build it myself")).toBeNull();
  fireEvent.click(screen.getByText("Retry"));
  await save();
  expect(mocks.api.post).not.toHaveBeenCalled();
  expect(mocks.api.put).toHaveBeenCalledWith(
    "/engineers/me",
    expect.objectContaining({ is_public: true, skills: ["SQL"] }),
  );
  expect(mocks.api.put.mock.calls[0][1]).not.toHaveProperty("is_open_to_work");
});
