import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
const get = vi.fn(),
  post = vi.fn(),
  put = vi.fn(),
  patch = vi.fn();
let member: { id: string } | null = { id: "host" };
vi.mock("@/lib/api", () => ({
  default: {
    get: (...a: unknown[]) => get(...a),
    post: (...a: unknown[]) => post(...a),
    put: (...a: unknown[]) => put(...a),
    patch: (...a: unknown[]) => patch(...a),
  },
  extractErrorMessage: () => "Request failed",
}));
vi.mock("@/lib/auth", () => ({ useAuth: () => ({ user: member }) }));
import { Events } from "./rap_events";
const event = {
  id: "event",
  title: "Remote meetup",
  organizer_id: "host",
  organizer_name: "Ada Lovelace",
  starts_at: "2030-06-01T12:00:00Z",
  ends_at: null,
  timezone: "UTC",
  description: "Meet the community",
  location: "Berlin",
  online_url: null,
  capacity: 1,
  going: 1,
  interested: 0,
  my_rsvp: null,
  is_full: true,
  is_cancelled: false,
  group_id: null,
};
beforeEach(() => {
  get.mockReset();
  post.mockReset();
  put.mockReset();
  patch.mockReset();
  member = { id: "host" };
  window.sessionStorage.clear();
  get.mockImplementation((path: string) => Promise.resolve({ data: path === "/events" ? [event] : { groups: [] } }));
  put.mockResolvedValue({ data: event });
  post.mockResolvedValue({ data: event });
});
describe("Events", () => {
  it("shows real capacity and lets members register interest in a full event", async () => {
    render(<Events />);
    await screen.findAllByText("Remote meetup");
    expect(screen.getByRole("button", { name: "Going" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Interested" }));
    await waitFor(() => expect(put).toHaveBeenCalledWith("/events/event/rsvp", { status: "interested" }));
  });
  it("validates a place and creates an event with an explicit timezone", async () => {
    render(<Events />);
    fireEvent.click(screen.getByRole("button", { name: "Create event" }));
    const dialog = within(screen.getByRole("dialog"));
    fireEvent.change(dialog.getByLabelText("Event title"), { target: { value: "New community event" } });
    fireEvent.change(dialog.getByLabelText("Starts"), { target: { value: "2030-06-01T15:00" } });
    fireEvent.click(dialog.getByRole("button", { name: "Create event" }));
    expect(await dialog.findByRole("alert")).toHaveTextContent("Add a place or an online link.");
    expect(post).not.toHaveBeenCalled();
    fireEvent.change(dialog.getByLabelText("Place"), { target: { value: "Berlin" } });
    fireEvent.click(dialog.getByRole("button", { name: "Create event" }));
    await waitFor(() =>
      expect(post).toHaveBeenCalledWith(
        "/events",
        expect.objectContaining({
          title: "New community event",
          location: "Berlin",
          timezone: expect.any(String),
          starts_at: new Date("2030-06-01T15:00").toISOString(),
        }),
      ),
    );
  });
  it("asks guests to sign up and remembers the Events destination", () => {
    member = null;
    render(<Events />);
    fireEvent.click(screen.getByRole("button", { name: "Sign up to host" }));
    expect(window.location.hash).toBe("#register");
    expect(sessionStorage.getItem("rap-return-to")).toBe("events");
  });
});
