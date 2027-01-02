import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ post: vi.fn(), get: vi.fn(), go: vi.fn() }));
vi.mock("@/lib/api", () => ({
  default: { post: mocks.post, get: mocks.get },
  extractErrorMessage: (e: { response?: { data?: { detail?: string } } }, fallback: string) =>
    e?.response?.data?.detail ?? fallback,
}));
vi.mock("./live", () => ({ goRoute: mocks.go }));
import { AtsCheckCard } from "./AtsCheck";

beforeEach(() => {
  mocks.post.mockReset();
  mocks.get.mockReset();
  mocks.get.mockRejectedValue({ response: { status: 404 } });
  mocks.go.mockReset();
});

describe("ATS check card", () => {
  it("shows the score, missing skills and fixes for the job", async () => {
    mocks.post.mockResolvedValue({
      data: {
        score: 72,
        readable: true,
        file_format: "pdf",
        word_count: 420,
        sections: { summary: true, experience: true, education: false, skills: true },
        has_contact: true,
        matched_skills: ["Python"],
        missing_skills: ["Kubernetes"],
        fixes: ["The job asks for “Kubernetes”. If you have used it, say where in your CV."],
      },
    });
    render(<AtsCheckCard jobId="j1" />);
    fireEvent.click(screen.getByRole("button", { name: "Check my CV" }));
    expect(await screen.findByText("72/100")).toBeInTheDocument();
    expect(mocks.post).toHaveBeenCalledWith("/jobs/j1/ats-check");
    expect(screen.getByText(/Job skills not in your CV/).parentElement).toHaveTextContent("Kubernetes");
    expect(screen.getByText(/Sections found/)).toHaveTextContent("Summary, Experience, Skills");
    expect(screen.getByRole("listitem")).toHaveTextContent("Kubernetes");
    expect(screen.getByRole("button", { name: "Check again" })).toBeEnabled();
  });

  it("sends a member without a CV to their profile", async () => {
    mocks.post.mockRejectedValue({
      response: { status: 409, data: { detail: "Upload your CV on your profile first." } },
    });
    render(<AtsCheckCard jobId="j1" />);
    fireEvent.click(screen.getByRole("button", { name: "Check my CV" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Upload your CV");
    fireEvent.click(screen.getByRole("button", { name: "Go to my profile" }));
    expect(mocks.go).toHaveBeenCalledWith("profile");
  });
});

const MATCH = {
  id: "r1",
  matches: [
    { point: "You build Python services.", job_quote: "write Python services", resume_quote: "Built Python APIs" },
  ],
  missing: [{ point: "Kubernetes is not in your resume.", job_quote: "run them on Kubernetes", resume_quote: null }],
  changes: [
    { point: "If you have used Kubernetes, say where.", job_quote: "run them on Kubernetes", resume_quote: null },
  ],
  dropped: 1,
};

describe("How does my resume match this job?", () => {
  it("explains the match with quotes from the job and the resume", async () => {
    mocks.post.mockResolvedValue({ data: MATCH });
    render(<AtsCheckCard jobId="j1" />);
    fireEvent.click(await screen.findByRole("button", { name: "Explain with AI" }));
    const result = await screen.findByTestId("resume-match");
    expect(mocks.post).toHaveBeenCalledWith("/jobs/j1/resume-match");
    expect(within(result).getByText("What matches")).toBeInTheDocument();
    expect(within(result).getByText("What to change in your resume first")).toBeInTheDocument();
    expect(within(result).getByText("Built Python APIs")).toBeInTheDocument();
    expect(result).toHaveTextContent("We left out 1 point");
    expect(screen.queryByRole("button", { name: "Explain with AI" })).toBeNull();
  });

  it("shows a saved result on open without a new AI call", async () => {
    mocks.get.mockResolvedValue({ data: MATCH });
    render(<AtsCheckCard jobId="j1" />);
    expect(await screen.findByTestId("resume-match")).toHaveTextContent("You build Python services.");
    expect(mocks.get).toHaveBeenCalledWith("/jobs/j1/resume-match", { params: { optional: true } });
    expect(mocks.post).not.toHaveBeenCalled();
  });

  it.each([
    [402, "You have used this week’s AI allowance"],
    [503, "The AI is not available right now"],
  ])("says clearly when the answer is %s", async (status, text) => {
    mocks.post.mockRejectedValue({ response: { status, data: {} } });
    render(<AtsCheckCard jobId="j1" />);
    fireEvent.click(await screen.findByRole("button", { name: "Explain with AI" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(text);
  });

  it("passes on the server's message for a short job or a missing resume", async () => {
    mocks.post.mockRejectedValue({
      response: { status: 422, data: { detail: "This job’s description is too short" } },
    });
    render(<AtsCheckCard jobId="j1" />);
    fireEvent.click(await screen.findByRole("button", { name: "Explain with AI" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("too short");
    expect(screen.queryByRole("button", { name: "Go to my profile" })).toBeNull();
  });
});
