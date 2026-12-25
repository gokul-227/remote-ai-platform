import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock("@/lib/api", () => ({
  default: { get: mocks.get, post: mocks.post },
  extractErrorMessage: (e: { response?: { data?: { detail?: string } } }, fallback: string) =>
    e?.response?.data?.detail ?? fallback,
}));
import { TailorCvCard, type TailorReport } from "./TailorCv";

const report = (applied = false): TailorReport => ({
  id: "r1",
  job_id: "j1",
  job_title: "Platform Engineer",
  prompt_version: "1",
  created_at: null,
  dropped: 1,
  suggestions: [
    {
      id: 0,
      field: "headline",
      index: null,
      label: "Headline",
      original: "Backend Engineer",
      suggested: "Python Backend Engineer",
      reason: "Lead with Python.",
      applied,
    },
  ],
});

beforeEach(() => {
  mocks.get.mockReset().mockRejectedValue({ response: { status: 404 } });
  mocks.post.mockReset();
});

describe("Tailor my profile card", () => {
  it("shows suggestions side by side and changes nothing until one is accepted", async () => {
    mocks.post.mockResolvedValueOnce({ data: report() });
    render(<TailorCvCard jobId="j1" />);
    fireEvent.click(screen.getByRole("button", { name: "Suggest changes" }));
    const result = await screen.findByTestId("tailor-result");
    expect(mocks.post).toHaveBeenCalledTimes(1);
    expect(mocks.post).toHaveBeenCalledWith("/engineers/me/tailor/j1");
    expect(within(result).getByText("Backend Engineer")).toBeInTheDocument();
    expect(within(result).getByText("Python Backend Engineer")).toBeInTheDocument();
    expect(result).toHaveTextContent("1 suggestion was left out because it added facts your profile doesn’t have.");

    mocks.post.mockResolvedValueOnce({ data: report(true) });
    fireEvent.click(within(result).getByRole("button", { name: "Accept" }));
    expect(await screen.findByText("Accepted")).toBeInTheDocument();
    expect(mocks.post).toHaveBeenLastCalledWith("/engineers/me/tailor/reports/r1/apply/0");
  });

  it("reopens the last suggestions and shows a used-up allowance", async () => {
    mocks.get.mockResolvedValue({ data: report(true) });
    render(<TailorCvCard jobId="j1" />);
    expect(await screen.findByText("Accepted")).toBeInTheDocument();
    mocks.post.mockRejectedValue({ response: { status: 402, data: { detail: "You've used 10 AI calls." } } });
    fireEvent.click(screen.getByRole("button", { name: "Suggest again" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("You've used 10 AI calls.");
  });
});
