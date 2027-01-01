import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), put: vi.fn(), patch: vi.fn(), delete: vi.fn() }));
vi.mock("@/lib/api", () => ({
  default: m,
  extractErrorMessage: (e: { response?: { data?: { detail?: string } } }, f: string) => e?.response?.data?.detail ?? f,
}));
vi.mock("@/lib/auth", () => ({ useAuth: () => ({ user: { id: "u1", role: "COMPANY" } }) }));
import { Candidates, CoDash } from "./rap_home";
import { TalentMatching } from "./rap_talent";

const stages = [
  { key: "applied", label: "Applied" },
  { key: "screen", label: "Screening" },
  { key: "hired", label: "Hired" },
  { key: "rejected", label: "Rejected" },
];
const row = (id: string, full_name: string, status: string, job = "j1") => ({
  application: { id, status, answers: [] },
  job: { id: job, title: job === "j1" ? "Writer" : "Designer" },
  candidate: { id: `p-${id}`, full_name },
});
let adaStage = "applied";
let adaStatus = "SUBMITTED";

beforeEach(() => {
  for (const f of Object.values(m)) f.mockReset().mockResolvedValue({ data: {} });
  adaStage = "applied";
  adaStatus = "SUBMITTED";
  window.location.hash = "#candidates?job=j1";
  m.get.mockImplementation((url: string) => {
    const data = url.endsWith("/stage-history")
      ? [{ id: "e1", from_stage: "applied", to_stage: "screen", note: "Good", actor_name: "Olu", created_at: "2026-12-01T10:00:00Z" }]
      : url.endsWith("/pipeline")
        ? {
            job_id: "j1",
            stages,
            cards: [
              { application_id: "a1", full_name: "Ada", status: adaStatus, stage: adaStage },
              { application_id: "a3", full_name: "Cy", status: "REJECTED", stage: "rejected" },
            ],
            closed: [{ application_id: "a2", full_name: "Bo", status: "WITHDRAWN", stage: "closed" }],
          }
        : url === "/applications/company"
          ? [row("a1", "Ada", adaStatus), row("a2", "Bo", "WITHDRAWN"), row("a3", "Cy", "REJECTED"), row("a4", "Dina", "SUBMITTED", "j2")]
          : url.includes("summary")
            ? null
            : [];
    return Promise.resolve({ data, headers: {} });
  });
  m.patch.mockImplementation((_url: string, body: { stage: string }) => {
    adaStage = body.stage;
    return Promise.resolve({ data: {} });
  });
});

describe("Applicants of one job", () => {
  it("opens on the job in the address with its own stages, including people not selected", async () => {
    render(<Candidates />);
    expect(within(await screen.findByRole("group", { name: "Applied stage" })).getByText("Ada")).toBeInTheDocument();
    expect(within(screen.getByRole("group", { name: "Rejected stage" })).getByText("Cy")).toBeInTheDocument();
    expect(screen.getByText(/Withdrawn or cancelled: Bo/)).toBeInTheDocument();
    expect(screen.queryByText("Dina")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /^All jobs/ }));
    expect(within(await screen.findByRole("group", { name: "New stage" })).getByRole("button", { name: /^Dina/ })).toBeInTheDocument();
    expect(screen.queryByText("Cy")).not.toBeInTheDocument();
    expect(window.location.hash).toBe("#candidates");
  });

  it("moves a person with a note and shows the history", async () => {
    render(<Candidates />);
    fireEvent.click(await screen.findByRole("button", { name: /^Ada, Writer, Applied/ }));
    fireEvent.change(screen.getByLabelText("Note for Ada"), { target: { value: "Good" } });
    fireEvent.change(screen.getAllByLabelText("Move Ada to").at(-1)!, { target: { value: "screen" } });
    await waitFor(() =>
      expect(m.patch).toHaveBeenCalledWith("/applications/a1/stage", { stage: "screen", note: "Good" }),
    );
    expect(await screen.findByText("Ada moved to Screening.")).toBeInTheDocument();
    await waitFor(() =>
      expect(within(screen.getByRole("group", { name: "Screening stage", hidden: true })).getByText("Ada")).toBeInTheDocument(),
    );
    fireEvent.click(screen.getByRole("button", { name: "History" }));
    expect(await screen.findByText(/Applied → Screening by Olu · “Good”/)).toBeInTheDocument();
  });

  it("asks before hiring and shows why a move was refused", async () => {
    m.patch.mockReset().mockRejectedValue({ response: { data: { detail: "This application is already decided." } } });
    const confirm = vi.spyOn(window, "confirm").mockReturnValueOnce(false).mockReturnValueOnce(true);
    render(<Candidates />);
    fireEvent.change(await screen.findByLabelText("Move Ada to"), { target: { value: "hired" } });
    expect(confirm).toHaveBeenCalledWith(expect.stringContaining("Hire Ada?"));
    expect(m.patch).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText("Move Ada to"), { target: { value: "hired" } });
    expect(await screen.findByRole("alert")).toHaveTextContent("already decided");
  });

  it("withdraws an unanswered invitation after asking", async () => {
    adaStatus = "INVITED";
    vi.spyOn(window, "confirm").mockReturnValue(true);
    render(<Candidates />);
    fireEvent.click(await screen.findByRole("button", { name: /^Ada/ }));
    expect(screen.queryByLabelText("Move Ada to")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Withdraw invitation" }));
    await waitFor(() => expect(m.post).toHaveBeenCalledWith("/applications/a1/cancel-invitation"));
  });
});

it("invites a suggested person to the job in the address and explains the match", async () => {
  window.location.hash = "#ride?job=j2";
  m.get.mockImplementation((url: string) =>
    Promise.resolve({
      data:
        url === "/jobs/company"
          ? [{ id: "j1", title: "Writer" }, { id: "j2", title: "Designer" }]
          : url === "/matching/candidates/j2"
            ? [{ id: "m1", overall_score: 91, skill_score: 90, experience_score: 80, timezone_score: 100, compensation_score: 70, matching_skills: ["Figma"], missing_skills: ["Print"], reasoning: "Strong portfolio.", engineer: { id: "e7", user_id: "u7", full_name: "Mina" } }]
            : [],
      headers: {},
    }),
  );
  render(<TalentMatching />);
  fireEvent.click(await screen.findByRole("button", { name: "91% match: why Mina" }));
  expect(screen.getByRole("dialog", { name: "Why Mina" })).toHaveTextContent("Strong portfolio.");
  fireEvent.click(screen.getByRole("button", { name: "Close" }));
  fireEvent.click(screen.getByRole("button", { name: "Invite" }));
  await waitFor(() => expect(m.post).toHaveBeenCalledWith("/applications/jobs/j2/invite/e7"));
  expect(await screen.findByRole("button", { name: "Invited" })).toBeDisabled();
});

it("puts the people who wait for an answer first on the hiring home", async () => {
  m.get.mockImplementation((url: string) =>
    Promise.resolve({
      data:
        url === "/companies/me/hiring-summary"
          ? { organisation: { id: "o1", name: "Acme" }, open_jobs: 2, new_applicants: 1 }
          : url === "/applications/company"
            ? [row("a1", "Ada", "SUBMITTED"), row("a5", "Eli", "SHORTLISTED")]
            : null,
      headers: {},
    }),
  );
  render(<CoDash />);
  const waiting = await screen.findByRole("region", { name: "1 waiting for your answer" });
  fireEvent.click(await within(waiting).findByRole("button", { name: /Ada/ }));
  expect(within(waiting).queryByText("Eli")).not.toBeInTheDocument();
  expect(window.location.hash).toBe("#candidates?job=j1");
});
