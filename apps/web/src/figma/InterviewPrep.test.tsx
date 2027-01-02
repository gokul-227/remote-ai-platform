import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock("@/lib/api", () => ({
  default: { get: mocks.get, post: mocks.post },
  extractErrorMessage: (e: { response?: { data?: { detail?: string } } }, fallback: string) =>
    e?.response?.data?.detail ?? fallback,
}));
import { InterviewPrepPanel, type InterviewPrep } from "./InterviewPrep";

const prep: InterviewPrep = {
  id: "p1",
  application_id: "a1",
  job_title: "Platform Engineer",
  prompt_version: "1",
  created_at: null,
  questions: [
    {
      category: "technical",
      question: "How do you design a Python API?",
      why: "The job is Python-heavy.",
      answer: "At Northwind Labs I built APIs in Python.",
      check: [],
    },
    {
      category: "role",
      question: "Tell us about Kubernetes.",
      why: "",
      answer: "I ran Kubernetes for 5 years.",
      check: ["adds the number 5"],
    },
  ],
  tips: ["Revisit your Northwind Labs work."],
};

beforeEach(() => {
  mocks.get.mockReset().mockImplementation(() => Promise.reject({ response: { status: 404 } }));
  mocks.post.mockReset();
});

describe("Interview prep", () => {
  it("prepares questions with outlines, checks and tips", async () => {
    mocks.post.mockResolvedValue({ data: prep });
    render(<InterviewPrepPanel applicationId="a1" />);
    fireEvent.click(screen.getByRole("button", { name: "Prepare questions" }));
    expect(await screen.findByText("How do you design a Python API?")).toBeInTheDocument();
    expect(mocks.post).toHaveBeenCalledWith("/applications/a1/interview-prep");
    expect(screen.getByText("Technical")).toBeInTheDocument();
    expect(screen.getByText("Check: the outline adds the number 5.")).toBeInTheDocument();
    expect(screen.getByText("Revisit your Northwind Labs work.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Prepare again" })).toBeEnabled();
  });

  it("reopens saved preparation without an AI call", async () => {
    mocks.get.mockResolvedValue({ data: prep });
    render(<InterviewPrepPanel applicationId="a1" />);
    expect(await screen.findByText("Tell us about Kubernetes.")).toBeInTheDocument();
    expect(mocks.get).toHaveBeenCalledWith("/applications/a1/interview-prep?allow_missing=true");
    expect(mocks.post).not.toHaveBeenCalled();
  });
});
