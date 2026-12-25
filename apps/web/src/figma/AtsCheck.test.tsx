import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ post: vi.fn(), go: vi.fn() }));
vi.mock("@/lib/api", () => ({
  default: { post: mocks.post },
  extractErrorMessage: (e: { response?: { data?: { detail?: string } } }, fallback: string) =>
    e?.response?.data?.detail ?? fallback,
}));
vi.mock("./live", () => ({ goRoute: mocks.go }));
import { AtsCheckCard } from "./AtsCheck";

beforeEach(() => {
  mocks.post.mockReset();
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
