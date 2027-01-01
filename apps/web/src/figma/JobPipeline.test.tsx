import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ get: vi.fn(), patch: vi.fn() }));
vi.mock("@/lib/api", () => ({
  default: { get: mocks.get, patch: mocks.patch },
  extractErrorMessage: (e: { response?: { data?: { detail?: string } } }, f: string) => e?.response?.data?.detail ?? f,
}));
import { JobPipeline, type Pipeline } from "./JobPipeline";

const stages = [
  { key: "applied", label: "Applied" },
  { key: "screen", label: "Screening" },
  { key: "hired", label: "Hired" },
  { key: "rejected", label: "Rejected" },
];
const pipeline = (stage: string): Pipeline => ({
  job_id: "j1",
  stages,
  cards: [{ application_id: "a1", full_name: "Ada", status: "SUBMITTED", stage }],
  closed: [{ application_id: "a2", full_name: "Bo", status: "WITHDRAWN", stage: "closed" }],
});

beforeEach(() => {
  mocks.get.mockReset();
  mocks.patch.mockReset().mockResolvedValue({ data: {} });
});

describe("Job pipeline", () => {
  it("shows a column per stage, moves a candidate with a note and shows the history", async () => {
    mocks.get.mockImplementation((url: string) =>
      Promise.resolve({
        data: url.endsWith("/stage-history")
          ? [
              {
                id: "e1",
                from_stage: "applied",
                to_stage: "screen",
                note: "Good",
                actor_name: "Olu",
                created_at: "2026-12-01T10:00:00Z",
              },
            ]
          : pipeline(mocks.patch.mock.calls.length ? "screen" : "applied"),
      }),
    );
    render(<JobPipeline jobId="j1" title="Writer" />);
    const applied = await screen.findByRole("group", { name: "Applied stage" });
    expect(within(applied).getByText("Ada")).toBeInTheDocument();
    expect(screen.getByText(/Withdrawn or cancelled: Bo/)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Note for Ada"), { target: { value: "Good" } });
    fireEvent.change(screen.getByLabelText("Move Ada to"), { target: { value: "screen" } });
    await waitFor(() =>
      expect(mocks.patch).toHaveBeenCalledWith("/applications/a1/stage", { stage: "screen", note: "Good" }),
    );
    const screening = await screen.findByRole("group", { name: "Screening stage" });
    await waitFor(() => expect(within(screening).getByText("Ada")).toBeInTheDocument());
    expect(screen.getByRole("status")).toHaveTextContent("Ada moved to Screening.");
    fireEvent.click(within(screening).getByRole("button", { name: "History" }));
    expect(await screen.findByText(/Applied → Screening by Olu · “Good”/)).toBeInTheDocument();
  });

  it("shows why a move was refused", async () => {
    mocks.get.mockResolvedValue({ data: pipeline("applied") });
    mocks.patch.mockRejectedValue({ response: { data: { detail: "This application is already decided." } } });
    render(<JobPipeline jobId="j1" title="Writer" />);
    fireEvent.change(await screen.findByLabelText("Move Ada to"), { target: { value: "hired" } });
    expect(await screen.findByRole("alert")).toHaveTextContent("already decided");
  });
  it("moves focus to the pipeline when it opens, so the choice visibly does something", async () => {
    mocks.get.mockResolvedValue({ data: pipeline("applied") });
    render(<JobPipeline jobId="j1" title="Designer" />);
    expect(document.activeElement).toBe(screen.getByRole("heading", { name: "Pipeline: Designer" }));
  });
});
