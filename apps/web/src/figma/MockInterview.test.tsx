import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock("@/lib/api", () => ({
  default: { get: mocks.get, post: mocks.post },
  extractErrorMessage: (e: { response?: { data?: { detail?: string } } }, fallback: string) =>
    e?.response?.data?.detail ?? fallback,
}));
import { MockInterviewPanel, type PracticeSession } from "./MockInterview";

const base: PracticeSession = {
  id: "s1",
  application_id: "a1",
  role: "Platform Engineer",
  status: "ACTIVE",
  question_count: 2,
  answered: 0,
  summary: null,
  turns: [{ position: 1, category: "role", question: "Why this role?", answer: null, feedback: null }],
};
const fb = { good: ["Clear."], improve: ["Give a result."], score: 4 };

beforeEach(() => {
  mocks.get.mockReset().mockResolvedValue({ data: [] });
  mocks.post.mockReset();
});

describe("Practice interview", () => {
  it("runs a session: question, answer, feedback, then the summary", async () => {
    mocks.post
      .mockResolvedValueOnce({ data: base })
      .mockResolvedValueOnce({
        data: {
          ...base,
          answered: 1,
          turns: [
            { ...base.turns[0], answer: "I like platforms.", feedback: fb },
            { position: 2, category: "technical", question: "How do you deploy?", answer: null, feedback: null },
          ],
        },
      })
      .mockResolvedValueOnce({
        data: {
          ...base,
          status: "COMPLETED",
          answered: 2,
          summary: { overall: "Good practice.", strengths: ["Clear"], improve: ["Results"], score: 4 },
          turns: [
            { ...base.turns[0], answer: "I like platforms.", feedback: fb },
            { position: 2, category: "technical", question: "How do you deploy?", answer: "With CI.", feedback: fb },
          ],
        },
      });
    render(<MockInterviewPanel applicationId="a1" />);
    fireEvent.click(screen.getByRole("button", { name: "Start a practice interview" }));
    expect(await screen.findByText("Why this role?")).toBeInTheDocument();
    expect(mocks.post).toHaveBeenCalledWith("/interviews/practice", { application_id: "a1", questions: 5 });
    expect(screen.getByRole("button", { name: "Send answer" })).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Your answer"), { target: { value: "I like platforms." } });
    fireEvent.click(screen.getByRole("button", { name: "Send answer" }));
    expect(await screen.findByText("How do you deploy?")).toBeInTheDocument();
    expect(screen.getByText("Give a result.")).toBeInTheDocument();
    expect((screen.getByLabelText("Your answer") as HTMLTextAreaElement).value).toBe("");
    fireEvent.change(screen.getByLabelText("Your answer"), { target: { value: "With CI." } });
    fireEvent.click(screen.getByRole("button", { name: "Send answer" }));
    expect(await screen.findByTestId("mock-summary")).toHaveTextContent("Good practice.");
    expect(screen.queryByLabelText("Your answer")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Practise again" })).toBeEnabled();
  });

  it("keeps the answer when feedback fails, and resumes an open session", async () => {
    mocks.get.mockImplementation((url: string) =>
      Promise.resolve({ data: url === "/interviews/practice" ? [{ id: "s1", application_id: "a1", status: "ACTIVE" }] : base }),
    );
    mocks.post.mockRejectedValue({ response: { data: { detail: "This practice session reached its AI limit." } } });
    render(<MockInterviewPanel applicationId="a1" />);
    expect(await screen.findByText("Why this role?")).toBeInTheDocument();
    await waitFor(() => expect(mocks.get).toHaveBeenCalledWith("/interviews/practice/s1"));
    fireEvent.change(screen.getByLabelText("Your answer"), { target: { value: "Draft" } });
    fireEvent.click(screen.getByRole("button", { name: "Send answer" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("reached its AI limit");
    expect((screen.getByLabelText("Your answer") as HTMLTextAreaElement).value).toBe("Draft");
  });
});
