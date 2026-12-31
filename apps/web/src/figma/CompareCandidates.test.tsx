import { render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock("@/lib/api", () => ({
  default: { get: mocks.get },
  extractErrorMessage: (e: { response?: { data?: { detail?: string } } }, f: string) => e?.response?.data?.detail ?? f,
}));
import { CompareCandidates } from "./CompareCandidates";

const row = (id: string, name: string, rate: number | null, extra: object = {}) => ({
  application: { id, answers: [{ question_id: "q1", answer: `${name}: 2 weeks` }] },
  job: { title: "Writer", screening_questions: [{ id: "q1", question: "Notice period?" }] },
  stage: "screen",
  candidate: { full_name: name, headline: null, skills: ["Writing"], years_of_experience: 3, location: "Lisbon", hourly_rate: rate },
  match: null,
  averages: [],
  recommendations: {},
  ...extra,
});

beforeEach(() => {
  mocks.get.mockReset();
});

describe("Compare candidates", () => {
  it("puts each candidate in a column with rate, answers and scorecard averages", async () => {
    mocks.get.mockResolvedValue({
      data: [
        row("a", "Ada", 50, {
          match: { overall_score: 81.4, skill_score: 90, experience_score: 70, timezone_score: 60, availability_score: 50, matching_skills: [], missing_skills: ["SEO"] },
          averages: [{ criterion: "Craft", average: 4.5, count: 2 }],
          recommendations: { strong_yes: 1, yes: 1 },
        }),
        row("b", "Bo", null, { averages: [{ criterion: "craft", average: 3, count: 1 }] }),
      ],
    });
    render(<CompareCandidates ids={["a", "b"]} onClose={vi.fn()} />);
    expect(await screen.findByRole("columnheader", { name: /Ada/ })).toBeInTheDocument();
    expect(mocks.get).toHaveBeenCalledWith("/applications/compare", { params: { ids: "a,b" } });
    const cells = (label: string) =>
      within(screen.getByRole("rowheader", { name: label }).closest("tr") as HTMLElement)
        .getAllByRole("cell")
        .map((c) => c.textContent);
    expect(cells("Match")).toEqual(["81%", "—"]);
    expect(cells("Rate")).toEqual(["USD 50/hr", "—"]);
    expect(cells("Notice period?")).toEqual(["Ada: 2 weeks", "Bo: 2 weeks"]);
    expect(cells("Scorecards: Craft")).toEqual(["4.5/5 (2)", "3/5 (1)"]);
    expect(cells("Recommendations")).toEqual(["Strong yes 1, Yes 1", "—"]);
    expect(cells("Missing skills")).toEqual(["SEO", "—"]);
  });

  it("shows the reason when the comparison is refused", async () => {
    mocks.get.mockRejectedValue({ response: { data: { detail: "This job is not your organisation's" } } });
    render(<CompareCandidates ids={["a", "b"]} onClose={vi.fn()} />);
    expect(await screen.findByRole("alert")).toHaveTextContent("This job is not your organisation's");
  });
});
