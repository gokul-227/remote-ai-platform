import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ get: vi.fn(), put: vi.fn(), post: vi.fn(), del: vi.fn() }));
vi.mock("@/lib/api", () => ({
  default: { get: mocks.get, put: mocks.put, post: mocks.post, delete: mocks.del },
  extractErrorMessage: (e: { response?: { data?: { detail?: string } } }, f: string) => e?.response?.data?.detail ?? f,
}));
import { TeamAssessment } from "./Scorecards";

const interview = { id: "m1", title: "Interview: Writer", starts_at: "2030-01-02T10:00:00Z", ends_at: "2030-01-02T11:00:00Z", status: "SCHEDULED" };
const theirs = {
  id: "s1",
  meeting_id: "m1",
  meeting_title: "Interview: Writer",
  meeting_starts_at: interview.starts_at,
  author_name: "Rae Recruiter",
  mine: false,
  ratings: [{ criterion: "Craft", score: 4 }],
  recommendation: "strong_yes",
  notes: "Clear writer",
};

beforeEach(() => {
  for (const m of Object.values(mocks)) m.mockReset();
  mocks.get.mockImplementation((url: string) =>
    Promise.resolve({
      data: url.endsWith("/interviews")
        ? [interview]
        : url.endsWith("/scorecards")
          ? [theirs]
          : [{ id: "n1", author_name: null, mine: true, body: "Ask about notice", created_at: "2030-01-01T00:00:00Z" }],
    }),
  );
  mocks.put.mockResolvedValue({ data: {} });
  mocks.post.mockResolvedValue({ data: {} });
  mocks.del.mockResolvedValue({});
});

describe("Team assessment", () => {
  it("shows teammates' scorecards and saves your own with the default criteria", async () => {
    render(<TeamAssessment applicationId="a1" />);
    expect(await screen.findByText(/Craft 4\/5/)).toHaveTextContent("Rae Recruiter");
    expect(screen.getByText(/Strong yes/)).toBeInTheDocument();
    expect(screen.getByText("Only your organisation sees scorecards and notes.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Add your scorecard" }));
    fireEvent.change(screen.getByLabelText("Communication"), { target: { value: "5" } });
    fireEvent.change(screen.getByLabelText("Recommendation"), { target: { value: "yes" } });
    fireEvent.click(screen.getByRole("button", { name: "Save scorecard" }));
    await waitFor(() => expect(mocks.put).toHaveBeenCalled());
    const [url, body] = mocks.put.mock.calls[0];
    expect(url).toBe("/applications/interviews/m1/scorecard");
    expect(body.recommendation).toBe("yes");
    expect(body.ratings).toContainEqual({ criterion: "Communication", score: 5 });
    expect(body.ratings).toHaveLength(4);
  });

  it("adds and removes team notes", async () => {
    render(<TeamAssessment applicationId="a1" />);
    expect(await screen.findByText("Ask about notice")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("New team note"), { target: { value: " Strong portfolio " } });
    fireEvent.click(screen.getByRole("button", { name: "Add note" }));
    await waitFor(() => expect(mocks.post).toHaveBeenCalledWith("/applications/a1/notes", { body: "Strong portfolio" }));
    fireEvent.click(screen.getByRole("button", { name: "Remove your note" }));
    await waitFor(() => expect(mocks.del).toHaveBeenCalledWith("/applications/notes/n1"));
  });

  it("shows the reason when the assessment is refused", async () => {
    mocks.get.mockRejectedValue({ response: { data: { detail: "This job is not your organisation's" } } });
    render(<TeamAssessment applicationId="a1" />);
    expect(await screen.findByRole("alert")).toHaveTextContent("This job is not your organisation's");
  });
});
