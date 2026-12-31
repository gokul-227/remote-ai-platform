import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock("@/lib/api", () => ({
  default: { get: mocks.get, post: mocks.post },
  extractErrorMessage: (e: { response?: { data?: { detail?: string } } }, f: string) => e?.response?.data?.detail ?? f,
}));
import { InterviewList, ScheduleInterview } from "./Interviews";

beforeEach(() => {
  mocks.get.mockReset();
  mocks.post.mockReset();
});

describe("Interviews", () => {
  it("sends the chosen time with an offset and the length as the end time", async () => {
    const done = vi.fn();
    mocks.post.mockResolvedValue({ data: { id: "m1", title: "Interview", starts_at: "x", ends_at: "y", status: "SCHEDULED" } });
    render(<ScheduleInterview applicationId="a1" name="Ada" onDone={done} />);
    fireEvent.click(screen.getByRole("button", { name: "Send invitation" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Choose a date and time.");
    fireEvent.change(screen.getByLabelText("Date and time"), { target: { value: "2030-01-02T10:00" } });
    fireEvent.change(screen.getByLabelText("Length"), { target: { value: "60" } });
    fireEvent.change(screen.getByLabelText("Agenda (optional)"), { target: { value: "System design" } });
    fireEvent.click(screen.getByRole("button", { name: "Send invitation" }));
    await waitFor(() => expect(done).toHaveBeenCalled());
    const [url, body] = mocks.post.mock.calls[0];
    expect(url).toBe("/applications/a1/interviews");
    expect(body.starts_at).toMatch(/Z$/);
    expect(new Date(body.ends_at).getTime() - new Date(body.starts_at).getTime()).toBe(3_600_000);
    expect(body.agenda).toBe("System design");
  });

  it("shows the server's reason when scheduling is refused", async () => {
    mocks.post.mockRejectedValue({ response: { data: { detail: "This application is closed." } } });
    render(<ScheduleInterview applicationId="a1" name="Ada" onDone={vi.fn()} />);
    fireEvent.change(screen.getByLabelText("Date and time"), { target: { value: "2030-01-02T10:00" } });
    fireEvent.click(screen.getByRole("button", { name: "Send invitation" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("This application is closed.");
  });

  it("lists the applicant's interviews with a calendar download, none for cancelled ones", async () => {
    mocks.get.mockResolvedValue({
      data: [
        { id: "m1", title: "First interview", starts_at: "2030-01-02T10:00:00Z", ends_at: "2030-01-02T11:00:00Z", status: "SCHEDULED" },
        { id: "m2", title: "Old one", starts_at: "2030-01-01T10:00:00Z", ends_at: "2030-01-01T11:00:00Z", status: "CANCELLED" },
      ],
    });
    render(<InterviewList applicationId="a1" />);
    expect(await screen.findByText("First interview")).toBeInTheDocument();
    expect(mocks.get).toHaveBeenCalledWith("/applications/a1/interviews");
    expect(screen.getAllByRole("button", { name: "Add to calendar" })).toHaveLength(1);
    expect(screen.getByText(/cancelled/)).toBeInTheDocument();
  });

  it("renders nothing when there are no interviews", async () => {
    mocks.get.mockResolvedValue({ data: [] });
    const { container } = render(<InterviewList applicationId="a1" />);
    await waitFor(() => expect(mocks.get).toHaveBeenCalled());
    expect(container).toBeEmptyDOMElement();
  });
});
