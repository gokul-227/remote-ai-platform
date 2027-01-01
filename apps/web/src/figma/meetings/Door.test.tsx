import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
const post = vi.fn();
vi.mock("@/lib/api", () => ({
  default: { post: (...a: unknown[]) => post(...a) },
  extractErrorMessage: () => "Incorrect meeting passcode",
}));
import { Door, mustAsk } from "./Door";
import type { Meeting } from "../collab_meetings";

const meeting = (admission: string, extra: Partial<Meeting> = {}) =>
  ({
    id: "m",
    organizer_id: "host",
    title: "Sync",
    phase: "JOINABLE",
    waiting_room: true,
    participants: [{ user_id: "guest", full_name: "Sam Lee", response: "ACCEPTED", admission }],
    ...extra,
  }) as Meeting;

beforeEach(() => {
  post.mockReset().mockResolvedValue({ data: { admission: "WAITING" } });
});
afterEach(() => {
  vi.useRealTimers();
});

it("lets a guest ask, then wait, and joins only once let in", async () => {
  const reload = vi.fn();
  const { rerender } = render(<Door m={meeting("NONE")} me="guest" reload={reload} />);
  expect(mustAsk(meeting("NONE"), "guest")).toBe(true);
  fireEvent.click(screen.getByRole("button", { name: "Ask to join" }));
  await waitFor(() => expect(reload).toHaveBeenCalled());
  expect(post).toHaveBeenCalledWith("/meetings/m/admission", { passcode: null });
  vi.useFakeTimers();
  reload.mockClear();
  rerender(<Door m={meeting("WAITING")} me="guest" reload={reload} />);
  expect(screen.getByText(/Waiting for the host/)).toBeVisible();
  act(() => void vi.advanceTimersByTime(6000));
  expect(reload).toHaveBeenCalledTimes(1);
  expect(mustAsk(meeting("ADMITTED"), "guest")).toBe(false);
  expect(mustAsk(meeting("NONE"), "host")).toBe(false);
});

it("says when the passcode is wrong and keeps what was typed", async () => {
  post.mockRejectedValue(new Error("403"));
  render(<Door m={meeting("NONE", { passcode_required: true })} me="guest" reload={vi.fn()} />);
  fireEvent.change(screen.getByLabelText("Meeting passcode"), { target: { value: "wrong-one" } });
  fireEvent.click(screen.getByRole("button", { name: "Ask to join" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("Incorrect meeting passcode");
  expect(screen.getByLabelText("Meeting passcode")).toHaveValue("wrong-one");
});

it("shows the host who is at the door", async () => {
  const reload = vi.fn();
  render(<Door m={meeting("WAITING")} me="host" reload={reload} />);
  fireEvent.click(screen.getByRole("button", { name: "Let in Sam Lee" }));
  await waitFor(() => expect(post).toHaveBeenCalledWith("/meetings/m/admission/guest", { admission: "ADMITTED" }));
  expect(reload).toHaveBeenCalled();
});
