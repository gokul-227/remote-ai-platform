import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
const get = vi.fn();
const del = vi.fn();
const patch = vi.fn();
vi.mock("@/lib/api", () => ({
  default: { get: (...a: unknown[]) => get(...a), post: vi.fn(), delete: (...a: unknown[]) => del(...a), patch: (...a: unknown[]) => patch(...a) },
  extractErrorMessage: (_e: unknown, f: string) => f,
}));
vi.mock("@/lib/auth", () => ({ useAuth: () => ({ user: { id: "me", full_name: "Ada Lovelace" } }) }));
import { Applications, Recs, CoJobs, Candidates } from "./rap_home";
import { TalentMatching } from "./rap_talent";

const ok = (data: unknown) => Promise.resolve({ data, headers: {} });
const fail = () => Promise.reject(new Error("network"));

beforeEach(() => {
  get.mockReset();
  del.mockReset();
});

describe("Jobs section states", () => {
  it("Recs shows an error with a working retry instead of an empty state", async () => {
    let calls = 0;
    get.mockImplementation((p: string) => (p === "/matching/recommendations" && calls++ === 0 ? fail() : ok([])));
    render(<Recs />);
    expect(await screen.findByRole("heading", { level: 1, name: "Jobs for you" })).toBeInTheDocument();
    expect(await screen.findByText("We couldn’t load your matches")).toBeInTheDocument();
    expect(screen.queryByText("No matches yet")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("No matches yet")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Update job preferences" })).toBeInTheDocument();
  });

  it("Recs offers to clear a filter that hides every match", async () => {
    get.mockImplementation((p: string) =>
      ok(
        p === "/matching/recommendations"
          ? [{ id: "m1", overall_score: 80, job: { id: "j1", title: "Role A", job_type: "contract" } }]
          : [],
      ),
    );
    render(<Recs />);
    expect(await screen.findByText("Role A")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("tab", { name: "Full-time" }));
    fireEvent.click(screen.getByRole("button", { name: "Show all matches" }));
    expect(screen.getByText("Role A")).toBeInTheDocument();
  });

  it("Job tracker shows a load error rather than 'no applications'", async () => {
    get.mockImplementation((p: string) => (p === "/applications/me" ? fail() : ok([])));
    render(<Applications initial="Applied" />);
    expect(await screen.findByText("We couldn’t load your applications")).toBeInTheDocument();
    expect(screen.queryByText("Find your next opportunity")).not.toBeInTheDocument();
  });

  it("application details show a readable status, not the raw enum", async () => {
    get.mockImplementation((p: string) =>
      ok(
        p === "/applications/me"
          ? [{ application: { id: "a1", status: "REVIEWING", cover_note: "" }, job: { id: "j1", title: "Role" } }]
          : [],
      ),
    );
    render(<Applications initial="Applied" />);
    fireEvent.click(await screen.findByRole("button", { name: "View details" }));
    const dlg = await screen.findByRole("dialog");
    expect(dlg).toHaveTextContent("In review");
    expect(dlg).not.toHaveTextContent("REVIEWING");
  });

  it("a failed saved-job removal is reported", async () => {
    get.mockImplementation((p: string) => ok(p === "/saved-jobs" ? [{ id: "s1", title: "Saved role" }] : []));
    del.mockRejectedValue(new Error("x"));
    render(<Applications initial="Saved" />);
    expect(await screen.findByText("Saved role")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Remove" }));
    expect(await screen.findByText("We couldn’t remove that job. Please try again.")).toBeInTheDocument();
  });

  it("Manage postings distinguishes a load error from no postings", async () => {
    get.mockImplementation((p: string) => (p === "/jobs/company" ? fail() : ok([])));
    render(<CoJobs />);
    expect(await screen.findByText("We couldn’t load your job postings")).toBeInTheDocument();
    expect(screen.queryByText(/No job postings yet/)).not.toBeInTheDocument();
  });

  it("Applicants shows an empty state with one primary action", async () => {
    get.mockImplementation(() => ok([]));
    render(<Candidates />);
    expect(await screen.findByText("No applicants yet")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Find professionals" })).toBeInTheDocument();
  });

  it("Talent matching never shows two 'Post a job' buttons", async () => {
    get.mockImplementation(() => ok([]));
    render(<TalentMatching />);
    expect(await screen.findByText("Post a job to see matched talent")).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Post a job" })).toHaveLength(1);
  });

  it("Talent matching reports a postings load error", async () => {
    get.mockImplementation(() => fail());
    render(<TalentMatching />);
    expect(await screen.findByText("We couldn’t load your job postings.")).toBeInTheDocument();
    expect(screen.queryByText("Post a job to see matched talent")).not.toBeInTheDocument();
  });
});
it("separates paused and expired jobs and uses the posting's applicant count", async () => {
  get.mockImplementation((p: string) =>
    ok(
      p === "/jobs/company"
        ? [
            { id: "open", title: "Active role", is_active: true, applicant_count: 132 },
            { id: "paused", title: "Paused role", applicant_count: 0, is_active: false },
            { id: "expired", title: "Closed role", applicant_count: 0, expired_at: "2025-01-02", is_active: true },
          ]
        : [],
    ),
  );
  render(<CoJobs />);
  expect(await screen.findByText("Active role")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: /132 applicants for Active role/ })).toBeInTheDocument();
  fireEvent.click(screen.getByRole("tab", { name: "Paused" }));
  expect(screen.getByText("Paused role")).toBeInTheDocument();
  expect(screen.getByText("Reactivate")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("tab", { name: "Closed" }));
  expect(screen.getByText("Closed role")).toBeInTheDocument();
  expect(screen.queryByText("Paused role")).not.toBeInTheDocument();
});
it("shows a posting held by the scam check as under review, without a publish button", async () => {
  get.mockImplementation((p: string) =>
    ok(
      p === "/jobs/company"
        ? [{ id: "held", title: "Held role", is_active: false, risk_status: "HELD", applicant_count: 0 }]
        : [],
    ),
  );
  render(<CoJobs />);
  fireEvent.click(await screen.findByRole("tab", { name: "Paused" }));
  expect(screen.getByText("Held role")).toBeInTheDocument();
  expect(screen.getByText("Under review")).toBeInTheDocument();
  expect(screen.getByText(/checking this posting before it is shown/)).toBeInTheDocument();
  expect(screen.queryByText("Reactivate")).not.toBeInTheDocument();
});
it("navigates applicants with arrow keys and displays submitted answers separately", async () => {
  get.mockImplementation(() =>
    ok(
      ["First", "Second"].map((name, i) => ({
        application: {
          id: String(i),
          status: "SUBMITTED",
          cover_note: name + " note",
          answers: [{ question_id: "a", answer: name + " answer" }],
        },
        job: { title: "Role", screening_questions: [{ id: "a", question: "When?" }] },
        candidate: { full_name: name },
      })),
    ),
  );
  render(<Candidates />);
  const first = await screen.findByRole("button", { name: /^First/ });
  first.focus();
  fireEvent.keyDown(first, { key: "ArrowDown" });
  expect(screen.getByRole("button", { name: /^Second/ })).toHaveFocus();
  fireEvent.keyDown(document.activeElement!, { key: "ArrowUp" });
  expect(first).toHaveFocus();
  fireEvent.click(first);
  expect(screen.getByRole("dialog", { name: "First" })).toHaveTextContent("First note");
  expect(screen.getByText("First answer")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: /^Next: Second/ }));
  expect(screen.getByText("Second answer")).toBeInTheDocument();
  expect(screen.queryByText("First answer")).not.toBeInTheDocument();
});
it("selects two to four applicants and compares them side by side", async () => {
  const names = ["Ann", "Ben", "Cat", "Dan", "Eve"];
  get.mockImplementation((p: string) =>
    p === "/applications/compare"
      ? ok([])
      : ok(
          names.map((name, i) => ({
            application: { id: String(i), status: "SUBMITTED", answers: [] },
            job: { title: "Role" },
            candidate: { full_name: name },
          })),
        ),
  );
  render(<Candidates />);
  expect(await screen.findByRole("button", { name: "Compare Ann" })).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Compare Ann" }));
  expect(screen.getByRole("button", { name: "Compare side by side" })).toBeDisabled();
  for (const n of ["Ben", "Cat", "Dan"]) fireEvent.click(screen.getByRole("button", { name: "Compare " + n }));
  expect(screen.getByText("4 of 4 selected to compare")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Compare Eve" })).toBeDisabled();
  fireEvent.click(screen.getByRole("button", { name: "Compare side by side" }));
  expect(await screen.findByRole("heading", { name: "Compare candidates" })).toBeInTheDocument();
  const ids = get.mock.calls.find((c) => c[0] === "/applications/compare")?.[1]?.params?.ids;
  expect(ids?.split(",").sort()).toEqual(["0", "1", "2", "3"]);
});

it("starts a review in one click, confirms a rejection and says what happened", async () => {
  const rows = [
    { application: { id: "n1", status: "SUBMITTED", answers: [] }, job: { title: "Role" }, candidate: { full_name: "Nia" } },
  ];
  get.mockImplementation(() => ok(rows));
  patch.mockReset().mockImplementation((_url: string, body: { status?: string; stage?: string }) => {
    rows[0].application.status = body.status ?? "REJECTED";
    return Promise.resolve({ data: {} });
  });
  render(<Candidates />);
  fireEvent.click(await screen.findByRole("button", { name: "Start review Nia" }));
  expect(await screen.findByText("Moved to review. You can now shortlist or reject.")).toBeInTheDocument();
  expect(await screen.findByRole("button", { name: "Shortlist Nia" })).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: /^Nia/ }));
  const confirm = vi.spyOn(window, "confirm").mockReturnValueOnce(false).mockReturnValueOnce(true);
  await vi.waitFor(() => expect(screen.getByRole("button", { name: "Reject" })).not.toBeDisabled());
  fireEvent.click(screen.getByRole("button", { name: "Reject" }));
  await new Promise((r) => setTimeout(r, 20));
  expect(patch).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByRole("button", { name: "Reject" }));
  expect(await screen.findByText("Rejected. The application has left your list.")).toBeInTheDocument();
  expect(patch).toHaveBeenLastCalledWith("/applications/n1/stage", { stage: "rejected", note: null });
  confirm.mockRestore();
});
