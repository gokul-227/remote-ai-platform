import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ post: vi.fn() }));
vi.mock("@/lib/api", () => ({
  default: { post: mocks.post },
  extractErrorMessage: (e: { response?: { data?: { detail?: string } } }, f: string) => e?.response?.data?.detail ?? f,
}));
import { BulkJobs } from "./BulkJobs";

const preview = {
  published: 0,
  valid: 1,
  invalid: 1,
  ignored_columns: ["Colour"],
  rows: [
    { row: 2, title: "Backend Engineer", ok: true, errors: [] },
    { row: 3, title: null, ok: false, errors: ["title is required"] },
  ],
};

beforeEach(() => {
  mocks.post.mockReset();
});

const upload = (text: string) =>
  fireEvent.change(screen.getByLabelText("CSV file"), { target: { files: [new File([text], "jobs.csv", { type: "text/csv" })] } });

describe("Bulk job posting", () => {
  it("previews every row, then posts the valid ones", async () => {
    const posted = vi.fn();
    mocks.post
      .mockResolvedValueOnce({ data: preview })
      .mockResolvedValueOnce({ data: { ...preview, published: 1, rows: [{ ...preview.rows[0], job_id: "j1" }, preview.rows[1]] } });
    render(<BulkJobs onPosted={posted} />);
    upload("Title,Description\nBackend Engineer,Build\n");
    expect(await screen.findByText("jobs.csv: 1 ready to post, 1 with problems.")).toBeInTheDocument();
    expect(mocks.post).toHaveBeenCalledWith("/jobs/bulk", { csv: "Title,Description\nBackend Engineer,Build\n", publish: false });
    expect(screen.getByText("title is required")).toBeInTheDocument();
    expect(screen.getByText("Ignored columns: Colour")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Post 1 job" }));
    expect(await screen.findByText("Posted 1 job; 1 row not posted.")).toBeInTheDocument();
    expect(mocks.post).toHaveBeenLastCalledWith("/jobs/bulk", expect.objectContaining({ publish: true }));
    expect(screen.getByText("Posted")).toBeInTheDocument();
    await waitFor(() => expect(posted).toHaveBeenCalled());
  });

  it("explains a refused file", async () => {
    mocks.post.mockRejectedValue({ response: { data: { detail: "The header row needs the columns: title" } } });
    render(<BulkJobs />);
    upload("Name\nx\n");
    expect(await screen.findByRole("alert")).toHaveTextContent("needs the columns: title");
  });
});
