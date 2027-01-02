import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, it, expect, vi } from "vitest";
import api from "@/lib/api";
import { PersonPage } from "./ProfilePage";
import { JobDetail } from "./rap_pages";
vi.mock("@/lib/auth", () => ({ useAuth: () => ({ user: { id: "me", role: "COMPANY" } }) }));
vi.mock("@/lib/api", () => ({
  default: { get: vi.fn(), post: vi.fn(async () => ({})) },
  extractErrorMessage: () => "",
}));
afterEach(() => {
  sessionStorage.removeItem("rap-person-id");
  localStorage.removeItem("rap-selected-job");
  window.location.hash = "";
  vi.clearAllMocks();
});
function responses(data: Record<string, unknown>) {
  vi.mocked(api.get).mockImplementation(async (path) => ({ data: data[path] ?? [] }));
}
it("shows shared skills and only related roles, and sends required screening answers", async () => {
  localStorage.setItem("rap-selected-job", "role");
  const job = {
    id: "role",
    title: "Data lead",
    skills: ["SQL"],
    source: "DIRECT",
    screening_questions: [{ id: "one", question: "When can you start?" }],
  };
  responses({
    "/jobs/role": job,
    "/jobs": [
      job,
      { id: "related", title: "Data analyst", skills: ["sql"] },
      { id: "other", title: "Designer", skills: ["Art"] },
    ],
    "/matching/jobs/role": {
      matching_skills: ["SQL"],
      missing_skills: ["Scala"],
      overall_score: 75,
      skill_score: 50,
      availability_score: 50,
      experience_score: 50,
      timezone_score: 50,
      compensation_score: 50,
    },
  });
  render(<JobDetail />);
  expect(await screen.findByText("Data analyst")).toBeVisible();
  expect(screen.queryByText("Designer")).toBeNull();
  fireEvent.click(screen.getByText("75% match"));
  expect(screen.getByText("Matching skills")).toBeVisible();
  expect(screen.getByText(/Scala/)).toBeVisible();
  fireEvent.click(screen.getByText("Apply now"));
  const submit = screen.getByText("Submit application");
  expect(submit).toBeDisabled();
  fireEvent.change(screen.getByLabelText("When can you start?"), { target: { value: "  Monday " } });
  fireEvent.click(submit);
  expect(api.post).toHaveBeenCalledWith("/applications/jobs/role", {
    answers: [{ question_id: "one", answer: "Monday" }],
  });
});
it("offers hiring by shortlisted user ID, alongside the freelancer’s history and reviews", async () => {
  sessionStorage.setItem("rap-person-id", "profile");
  responses({
    "/engineers/profile": {
      id: "profile",
      user_id: "worker",
      hourly_rate: 40,
      experience: [{ title: "Data lead", company: "Studio", start_date: "2020" }],
    },
    "/applications/company": [{ candidate: { id: "worker" }, application: { status: "SHORTLISTED" } }],
    "/trust/reviews/worker": [{ id: "review", rating: 4, comment: "Clear updates" }],
    "/trust/scores/worker": { overall_score: 60 },
  });
  render(<PersonPage />);
  expect(await screen.findByText("Clear updates")).toBeVisible();
  expect(screen.getByText("Data lead")).toBeVisible();
  expect(screen.getByText("$40/hr")).toBeVisible();
  fireEvent.click(screen.getByText("Hire"));
  expect(location.hash).toBe("#contracts?hire=worker");
});

it("offers only open jobs for a profile invitation", async () => {
  sessionStorage.setItem("rap-person-id", "profile");
  responses({
    "/engineers/profile": { id: "profile", user_id: "worker" },
    "/jobs/company": [
      { id: "job", title: "Open role", is_active: true },
      { id: "expired", title: "Expired role", is_active: true, expired_at: "2025-01-01" },
      { id: "paused", title: "Paused role", is_active: false },
    ],
  });
  render(<PersonPage />);
  fireEvent.click(await screen.findByRole("button", { name: "More…" }));
  fireEvent.click(screen.getByRole("menuitem", { name: "Invite to job" }));
  const open = await screen.findByRole("button", { name: "Open role" });
  expect(screen.queryByText("Expired role")).toBeNull();
  expect(screen.queryByText("Paused role")).toBeNull();
  fireEvent.click(open);
  expect(api.post).toHaveBeenCalledWith("/applications/jobs/job/invite/profile");
});

it("gives the hiring company its management actions instead of Easy Apply", async () => {
  localStorage.setItem("rap-selected-job", "role");
  responses({
    "/jobs/role": { id: "role", title: "Data lead", company_id: "co", source: "DIRECT", remote_preference: "Any" },
    "/companies/co": { id: "co", name: "Studio" },
    "/companies/me": { id: "co", name: "Studio" },
  });
  render(<JobDetail />);
  fireEvent.click(await screen.findByRole("button", { name: "View applicants" }));
  expect(location.hash).toBe("#candidates");
  expect(screen.queryByText("Apply now")).toBeNull();
  expect(screen.queryByText("How you match")).toBeNull();
  expect(screen.getByText("Any time zone")).toBeVisible();
});
