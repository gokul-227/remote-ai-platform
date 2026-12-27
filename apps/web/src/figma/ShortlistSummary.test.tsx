import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock("@/lib/api", () => ({
  default: { get: mocks.get, post: mocks.post },
  extractErrorMessage: (e: { response?: { data?: { detail?: string } } }, f: string) => e?.response?.data?.detail ?? f,
}));
import { ShortlistSummary, type Summary } from "./ShortlistSummary";

const summary: Summary = {
  summary: "C1 lists both skills.",
  created_at: null,
  dropped: 2,
  candidates: [
    {
      label: "C1",
      application_id: "a1",
      full_name: "Ada Applicant",
      facts: { "C1-F2": "Skills: Python, Go" },
      strengths: [{ text: "Has Python and Go.", facts: ["C1-F2"] }],
      gaps: [],
    },
    { label: "C2", application_id: "a2", full_name: null, facts: {}, strengths: [], gaps: [] },
  ],
};

beforeEach(() => {
  mocks.get.mockReset();
  mocks.post.mockReset();
});

describe("Shortlist summary", () => {
  it("runs on request and shows each point with the facts it rests on", async () => {
    mocks.get.mockRejectedValue({ response: { status: 404 } });
    mocks.post.mockResolvedValue({ data: summary });
    render(<ShortlistSummary jobId="j1" />);
    expect(screen.getByText(/your team decides/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Summarise the shortlist" }));
    expect(await screen.findByText("Has Python and Go.")).toBeInTheDocument();
    expect(mocks.post).toHaveBeenCalledWith("/applications/jobs/j1/shortlist-summary");
    expect(screen.getByText("(from: Skills: Python, Go)")).toBeInTheDocument();
    expect(screen.getByText("C1: Ada Applicant")).toBeInTheDocument();
    expect(screen.getByText("C2: No longer applying")).toBeInTheDocument();
    expect(screen.getByText(/2 points were left out/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Summarise again" })).toBeInTheDocument();
  });

  it("shows the saved summary and the reason a new one is refused", async () => {
    mocks.get.mockResolvedValue({ data: summary });
    mocks.post.mockRejectedValue({ response: { data: { detail: "A summary needs at least two active applicants." } } });
    render(<ShortlistSummary jobId="j1" />);
    expect(await screen.findByText("C1 lists both skills.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Summarise again" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("at least two active applicants");
  });
});
