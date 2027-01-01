import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { Onboarding } from "./rap_home";

const mocks = vi.hoisted(() => ({
  api: { get: vi.fn().mockResolvedValue({ data: null }), post: vi.fn(), put: vi.fn() },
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
    { headers: { "If-None-Match": "*" } },
  );
});

it("offers recommended jobs as the next step once the profile is saved", async () => {
  render(<Onboarding />);
  await save();
  fireEvent.click(screen.getByText("See recommended jobs"));
  expect(mocks.goRoute).toHaveBeenCalledWith("recs");
});

it("points a new member to every feature once the profile is saved", async () => {
  render(<Onboarding />);
  await save();
  fireEvent.click(screen.getByText("Explore everything"));
  expect(mocks.goRoute).toHaveBeenCalledWith("explore");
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

it.each(["manual", "resume"])("stops a stale %s setup before replacing an existing profile", async (mode) => {
  mocks.api.post.mockRejectedValueOnce({ response: { status: 412 } });
  render(<Onboarding />);
  if (mode === "manual") {
    fireEvent.click(screen.getByText("Build it myself"));
    fireEvent.click(screen.getByText("Continue"));
    fireEvent.click(screen.getByText("Save profile"));
  } else {
    fireEvent.click(screen.getByText("Start with your resume"));
    fireEvent.change(screen.getByLabelText("Resume file"), {
      target: { files: [new File(["resume"], "resume.pdf", { type: "application/pdf" })] },
    });
    fireEvent.click(screen.getByText("Import with AI"));
  }
  expect(await screen.findByRole("alert")).toHaveTextContent("Nothing was overwritten");
  expect(mocks.api.post).toHaveBeenCalledTimes(1);
  expect(mocks.api.post).toHaveBeenCalledWith(
    "/engineers/me",
    mode === "manual" ? expect.objectContaining({ skills: [] }) : { is_public: false, is_open_to_work: false },
    { headers: { "If-None-Match": "*" } },
  );
  expect(mocks.api.put).not.toHaveBeenCalled();
});

it("keeps a cleared timezone blank, rejects negative rates and saves zero", async () => {
  mocks.user.has_professional_profile = true;
  mocks.api.get.mockResolvedValueOnce({ data: { hourly_rate: 20, timezone: null } });
  render(<Onboarding />);
  fireEvent.click(await screen.findByText("Build it myself"));
  fireEvent.click(screen.getByText("Continue"));
  expect(screen.getByLabelText("Timezone")).toHaveValue("");
  const input = screen.getByLabelText("Hourly rate (USD)");
  fireEvent.change(input, { target: { value: "-1" } });
  fireEvent.click(screen.getByText("Save profile"));
  expect(await screen.findByRole("alert")).toHaveTextContent("hourly rate");
  expect(mocks.api.put).not.toHaveBeenCalled();
  fireEvent.change(input, { target: { value: "0" } });
  fireEvent.click(screen.getByText("Save profile"));
  expect(await screen.findByText(/ready to explore/)).toBeInTheDocument();
  expect(mocks.api.put).toHaveBeenCalledWith(
    "/engineers/me",
    expect.objectContaining({ hourly_rate: 0, timezone: null }),
  );
});

it("makes the selected resume the primary action before reviewing imported details", async () => {
  mocks.api.post.mockResolvedValue({ data: { ai_parse_status: "parsed" } });
  mocks.api.get.mockResolvedValue({ data: { primary_role: "Writer", location: "Berlin",
    experience: [{ title: "Reporter", company: "Daily" }], education: [{ institution: "College", degree: "BA" }] } });
  render(<Onboarding />);
  fireEvent.click(screen.getByText("Start with your resume"));
  fireEvent.change(screen.getByLabelText("Resume file"), {
    target: { files: [new File(["resume"], "cv.pdf", { type: "application/pdf" })] },
  });
  expect(screen.queryByText("Review profile")).toBeNull();
  fireEvent.click(screen.getByText("Import with AI"));
  fireEvent.click(await screen.findByText("Review profile"));
  expect(screen.getByDisplayValue("Writer")).toBeInTheDocument();
  expect(screen.getByText("Reporter")).toBeInTheDocument();
  expect(screen.getByText("College")).toBeInTheDocument();
});

it("starts at file selection for a checker referral and waits for permission to upload", () => {
  const { container } = render(<Onboarding resume />);
  expect(container.querySelector('input[type="file"]')).toBeInTheDocument();
  expect(screen.getByText("Import with AI").closest("button")).toBeDisabled();
  expect(mocks.api.post).not.toHaveBeenCalled();
});
