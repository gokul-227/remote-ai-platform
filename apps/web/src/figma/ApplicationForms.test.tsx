import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), put: vi.fn(), del: vi.fn() }));
vi.mock("@/lib/api", () => ({
  default: { get: mocks.get, post: mocks.post, put: mocks.put, delete: mocks.del },
  extractErrorMessage: (e: { response?: { data?: { detail?: string } } }, f: string) => e?.response?.data?.detail ?? f,
}));
import { ApplicationForms, UseFormOnJob } from "./ApplicationForms";
import { ScreeningField } from "./ScreeningField";

beforeEach(() => {
  for (const m of Object.values(mocks)) m.mockReset();
});

describe("Application forms", () => {
  it("builds a form with typed questions", async () => {
    mocks.get.mockResolvedValue({ data: [] });
    mocks.post.mockResolvedValue({ data: {} });
    render(<ApplicationForms />);
    fireEvent.click(await screen.findByRole("button", { name: "New form" }));
    fireEvent.change(screen.getByLabelText("Form name"), { target: { value: "Basics" } });
    fireEvent.change(screen.getByLabelText("Question 1"), { target: { value: "Which time zone?" } });
    fireEvent.change(screen.getByLabelText("Type of question 1"), { target: { value: "choice" } });
    fireEvent.change(screen.getByLabelText(/Options, one per line/), { target: { value: "Europe\nAmericas, Asia" } });
    fireEvent.click(screen.getByRole("button", { name: "Add a question" }));
    fireEvent.change(screen.getByLabelText("Question 2"), { target: { value: "Years with Go?" } });
    fireEvent.change(screen.getByLabelText("Type of question 2"), { target: { value: "number" } });
    fireEvent.change(screen.getByLabelText(/Smallest/), { target: { value: "0" } });
    fireEvent.click(screen.getByRole("button", { name: "Save form" }));
    await waitFor(() => expect(mocks.post).toHaveBeenCalled());
    const [url, body] = mocks.post.mock.calls[0];
    expect(url).toBe("/companies/me/application-forms");
    expect(body.name).toBe("Basics");
    expect(body.questions[0]).toMatchObject({ id: "q1", type: "choice", options: ["Europe", "Americas", "Asia"] });
    expect(body.questions[1]).toMatchObject({ id: "q2", type: "number", min_value: 0, max_value: null });
  });

  it("uses a form on a job unless people have applied", async () => {
    mocks.get.mockResolvedValue({ data: [{ id: "f1", name: "Basics", questions: [] }] });
    mocks.post.mockResolvedValue({ data: [{ id: "q1", question: "Q?" }] });
    const { unmount } = render(<UseFormOnJob jobId="j1" hasApplications={false} />);
    fireEvent.change(await screen.findByLabelText(/Application form/), { target: { value: "f1" } });
    fireEvent.click(screen.getByRole("button", { name: "Use for this job" }));
    expect(await screen.findByRole("status")).toHaveTextContent("This job now asks 1 question.");
    expect(mocks.post).toHaveBeenCalledWith("/applications/jobs/j1/form", { form_id: "f1" });
    unmount();
    render(<UseFormOnJob jobId="j1" hasApplications />);
    expect(await screen.findByText("Questions stay fixed once people have applied.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Use for this job" })).toBeDisabled();
  });

  it("renders each question type for the applicant", () => {
    const onChange = vi.fn();
    const { rerender } = render(
      <ScreeningField q={{ id: "a", question: "Zone?", type: "choice", options: ["Europe", "Asia"] }} value="" onChange={onChange} />,
    );
    fireEvent.change(screen.getByLabelText("Zone?"), { target: { value: "Asia" } });
    expect(onChange).toHaveBeenLastCalledWith("Asia");
    rerender(<ScreeningField q={{ id: "b", question: "EU?", type: "yes_no" }} value="" onChange={onChange} />);
    fireEvent.change(screen.getByLabelText("EU?"), { target: { value: "no" } });
    expect(onChange).toHaveBeenLastCalledWith("no");
    rerender(<ScreeningField q={{ id: "c", question: "Years?", type: "number", min_value: 0, max_value: 9 }} value="" onChange={onChange} />);
    expect(screen.getByLabelText("Years?")).toHaveAttribute("max", "9");
    rerender(<ScreeningField q={{ id: "d", question: "CV", type: "file" }} value="" onChange={onChange} files={[{ id: "f1", name: "cv.pdf" }]} />);
    fireEvent.change(screen.getByLabelText("CV"), { target: { value: "f1" } });
    expect(onChange).toHaveBeenLastCalledWith("f1");
    rerender(<ScreeningField q={{ id: "e", question: "Why?" }} value="" onChange={onChange} />);
    expect(screen.getByLabelText("Why?").tagName).toBe("TEXTAREA");
  });
});
