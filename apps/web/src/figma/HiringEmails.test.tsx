import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ get: vi.fn(), put: vi.fn() }));
vi.mock("@/lib/api", () => ({
  default: { get: mocks.get, put: mocks.put },
  extractErrorMessage: (e: { response?: { data?: { detail?: string } } }, f: string) => e?.response?.data?.detail ?? f,
}));
import { HiringEmails, JobEmailsToggle } from "./HiringEmails";

const rows = [
  { event: "received", label: "Application received", subject: "We received {job_title}", body: "Hi {candidate_name}", enabled: false, saved: false },
  { event: "rejected", label: "Not selected", subject: "About {job_title}", body: "Sorry", enabled: true, saved: true },
];

beforeEach(() => {
  mocks.get.mockReset();
  mocks.put.mockReset();
});

describe("Candidate emails", () => {
  it("edits and saves a template", async () => {
    mocks.get.mockResolvedValue({ data: rows });
    mocks.put.mockResolvedValue({ data: { ...rows[0], subject: "Thanks for {job_title}", enabled: true, saved: true } });
    render(<HiringEmails />);
    fireEvent.click(await screen.findByRole("button", { name: "Edit (1 on)" }));
    const subject = screen.getAllByLabelText("Subject")[0];
    fireEvent.change(subject, { target: { value: "Thanks for {job_title}" } });
    fireEvent.click(screen.getAllByRole("button", { name: "Save" })[0]);
    await waitFor(() =>
      expect(mocks.put).toHaveBeenCalledWith("/companies/me/hiring-emails/received", {
        subject: "Thanks for {job_title}",
        body: "Hi {candidate_name}",
        enabled: true,
      }),
    );
    expect(await screen.findByRole("status")).toHaveTextContent("Saved.");
  });

  it("shows why a template was refused", async () => {
    mocks.get.mockResolvedValue({ data: rows });
    mocks.put.mockRejectedValue({ response: { data: { detail: "unknown variable {email}" } } });
    render(<HiringEmails />);
    fireEvent.click(await screen.findByRole("button", { name: /Edit/ }));
    fireEvent.click(screen.getAllByRole("button", { name: "Save" })[0]);
    expect(await screen.findByRole("alert")).toHaveTextContent("unknown variable {email}");
  });

  it("turns a job's emails off", async () => {
    mocks.get.mockResolvedValue({ data: { enabled: true } });
    mocks.put.mockResolvedValue({ data: { enabled: false } });
    render(<JobEmailsToggle jobId="j1" />);
    const box = await screen.findByLabelText("Send your candidate emails for this job");
    expect(box).toBeChecked();
    fireEvent.click(box);
    await waitFor(() => expect(mocks.put).toHaveBeenCalledWith("/applications/jobs/j1/status-emails", { enabled: false }));
    await waitFor(() => expect(box).not.toBeChecked());
  });
});
