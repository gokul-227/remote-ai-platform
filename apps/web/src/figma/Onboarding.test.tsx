import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { Onboarding } from "./rap_home";

const mocks = vi.hoisted(() => ({
  api: { get: vi.fn().mockResolvedValue({ data: null }), post: vi.fn(), put: vi.fn() },
  user: { id: "me", full_name: "Priya Nair", has_professional_profile: false },
  goRoute: vi.fn(),
}));
vi.mock("@/lib/auth", () => ({ useAuth: () => ({ user: mocks.user, updateUser: vi.fn() }) }));
vi.mock("@/lib/api", () => ({ default: mocks.api, extractErrorMessage: () => "Request failed" }));
vi.mock("./live", async (orig) => ({ ...(await orig<typeof import("./live")>()), goRoute: mocks.goRoute }));
afterEach(() => {
  cleanup();
  sessionStorage.clear();
  mocks.user.has_professional_profile = false;
  vi.clearAllMocks();
});

const find = () => fireEvent.click(screen.getByRole("button", { name: /Find work/ }));
const pick = () =>
  fireEvent.change(screen.getByLabelText("Resume file"), {
    target: { files: [new File(["resume"], "cv.pdf", { type: "application/pdf" })] },
  });
async function save() {
  fireEvent.click(await screen.findByRole("button", { name: "Save profile" }));
  expect(await screen.findByRole("heading", { level: 1, name: /ready to explore/ })).toBeInTheDocument();
}

it("asks first what brings someone here and sends people who hire to their job form", () => {
  render(<Onboarding />);
  expect(screen.getByRole("heading", { level: 1, name: "Welcome, Priya" })).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: /Hire people/ }));
  expect(mocks.goRoute).toHaveBeenCalledWith("postjob");
  fireEvent.click(screen.getByRole("button", { name: "Look around first" }));
  expect(mocks.goRoute).toHaveBeenCalledWith("home");
  expect(mocks.api.post).not.toHaveBeenCalled();
});

it("returns to the page a visitor signed up from", () => {
  sessionStorage.setItem("rap-return-to", "jobdetail/j1");
  render(<Onboarding />);
  fireEvent.click(screen.getByRole("button", { name: "Back to where you were" }));
  expect(mocks.goRoute).toHaveBeenCalledWith("jobdetail/j1");
});

it("allows leaving the form without creating a profile", () => {
  render(<Onboarding />);
  find();
  fireEvent.click(screen.getByText("Set up later"));
  expect(mocks.goRoute).toHaveBeenCalledWith("home");
  expect(mocks.api.post).not.toHaveBeenCalled();
});

it("allows private setup without resume, headline or skills", async () => {
  render(<Onboarding />);
  find();
  await save();
  expect(mocks.api.post).toHaveBeenCalledWith(
    "/engineers/me",
    expect.objectContaining({ is_public: false, is_open_to_work: false }),
    { headers: { "If-None-Match": "*" } },
  );
});

it("shows jobs that fit as soon as the profile is saved, and the way to everything else", async () => {
  mocks.api.get.mockImplementation((url: string) =>
    Promise.resolve({
      data: url === "/matching/recommendations" ? [{ id: "m1", overall_score: 88, job: { id: "j5", title: "Illustrator", company_name: "Acme" } }] : null,
    }),
  );
  render(<Onboarding />);
  find();
  fireEvent.click(screen.getByRole("radio", { name: "Available now" }));
  fireEvent.change(screen.getByLabelText("Add a skill"), { target: { value: "Drawing" } });
  mocks.user.has_professional_profile = true;
  await save();
  expect(mocks.api.post.mock.calls[0][1]).toMatchObject({ skills: ["Drawing"], availability: "Available now", is_open_to_work: true });
  fireEvent.click(await screen.findByRole("button", { name: /Illustrator/ }));
  expect(mocks.goRoute).toHaveBeenCalledWith("jobdetail/j5");
  fireEvent.click(screen.getByText("See recommended jobs"));
  expect(mocks.goRoute).toHaveBeenCalledWith("recs");
  fireEvent.click(screen.getByText("Explore everything"));
  expect(mocks.goRoute).toHaveBeenCalledWith("explore");
  mocks.api.get.mockResolvedValue({ data: null });
});

it("requires a retry after a load error and updates existing fields without replacing the profile", async () => {
  mocks.user.has_professional_profile = true;
  mocks.api.get.mockRejectedValueOnce(new Error()).mockResolvedValueOnce({ data: { is_public: true, skills: ["SQL"] } });
  render(<Onboarding />);
  expect(await screen.findByRole("alert")).toBeInTheDocument();
  expect(screen.queryByText("Save profile")).toBeNull();
  fireEvent.click(screen.getByText("Try again"));
  await save();
  expect(mocks.api.post).not.toHaveBeenCalled();
  expect(mocks.api.put).toHaveBeenCalledWith("/engineers/me", expect.objectContaining({ is_public: true, skills: ["SQL"] }));
  expect(mocks.api.put.mock.calls[0][1]).not.toHaveProperty("is_open_to_work");
});

it.each(["manual", "resume"])("stops a stale %s setup before replacing an existing profile", async (mode) => {
  mocks.api.post.mockRejectedValueOnce({ response: { status: 412 } });
  render(<Onboarding />);
  find();
  if (mode === "manual") fireEvent.click(screen.getByText("Save profile"));
  else pick();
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
  expect(await screen.findByLabelText("Timezone")).toHaveValue("");
  const input = screen.getByLabelText("Hourly rate (USD)");
  fireEvent.change(input, { target: { value: "-1" } });
  fireEvent.click(screen.getByText("Save profile"));
  expect(await screen.findByRole("alert")).toHaveTextContent("hourly rate");
  expect(mocks.api.put).not.toHaveBeenCalled();
  fireEvent.change(input, { target: { value: "0" } });
  await save();
  expect(mocks.api.put).toHaveBeenCalledWith("/engineers/me", expect.objectContaining({ hourly_rate: 0, timezone: null }));
});

it("fills the page from the chosen resume and leaves what was typed alone", async () => {
  mocks.api.post.mockResolvedValue({ data: { ai_parse_status: "parsed" } });
  mocks.api.get.mockResolvedValue({
    data: {
      primary_role: "Writer",
      headline: "From the file",
      location: "Berlin",
      skills: ["Editing"],
      experience: [{ title: "Reporter", company: "Daily" }],
      education: [{ institution: "College", degree: "BA" }],
    },
  });
  render(<Onboarding resume />);
  expect(mocks.api.post).not.toHaveBeenCalled();
  fireEvent.change(screen.getByLabelText("Professional headline"), { target: { value: "My own words" } });
  pick();
  expect(await screen.findByDisplayValue("Writer")).toBeInTheDocument();
  expect(screen.getByLabelText("Professional headline")).toHaveValue("My own words");
  expect(screen.getByRole("button", { name: "Remove Editing" })).toBeInTheDocument();
  expect(screen.getByText("Reporter")).toBeInTheDocument();
  expect(screen.getByText("College")).toBeInTheDocument();
});

it("keeps the original job in reach when deferring CV setup", () => {
  sessionStorage.setItem("rap-return-to", "jobdetail/j1");
  render(<Onboarding />);
  find();
  fireEvent.click(screen.getByRole("button", { name: "Back to job" }));
  expect(mocks.goRoute).toHaveBeenCalledWith("jobdetail/j1");
  expect(mocks.api.post).not.toHaveBeenCalled();
});
