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
import { Events } from "./community/Events";
import { countdown, icsFile } from "./community/calendar";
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
    expect(screen.getByRole("button", { name: "Full" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Maybe" }));
    await waitFor(() => expect(put).toHaveBeenCalledWith("/events/event/rsvp", { status: "interested" }));
  });
  it("hosts an event: says what is missing, keeps the length, and opens the result", async () => {
    render(<Events id="new" />);
    const send = () => fireEvent.click(screen.getByRole("button", { name: "Create event" }));
    send();
    expect(screen.getByRole("alert")).toHaveTextContent("Give your event a name.");
    fireEvent.change(screen.getByLabelText("Event title"), { target: { value: "New community event" } });
    fireEvent.change(screen.getByLabelText("Starts"), { target: { value: "2030-06-01T15:00" } });
    fireEvent.click(screen.getByRole("button", { name: "1 hour" }));
    fireEvent.change(screen.getByLabelText("Starts"), { target: { value: "2030-06-01T17:00" } });
    expect(screen.getByLabelText("Ends (optional)")).toHaveValue("2030-06-01T18:00");
    fireEvent.click(screen.getByRole("button", { name: "In person" }));
    send();
    expect(screen.getByRole("alert")).toHaveTextContent("Add the place.");
    expect(post).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText("Place"), { target: { value: "Berlin" } });
    send();
    await waitFor(() => expect(window.location.hash).toBe("#events/event"));
    expect(post).toHaveBeenCalledWith(
      "/events",
      expect.objectContaining({
        title: "New community event",
        location: "Berlin",
        online_url: null,
        timezone: expect.any(String),
        starts_at: new Date("2030-06-01T17:00").toISOString(),
        ends_at: new Date("2030-06-01T18:00").toISOString(),
      }),
    );
  });
  it("makes a video room for an online event without an own link", async () => {
    render(<Events id="new" />);
    fireEvent.change(screen.getByLabelText("Event title"), { target: { value: "Online clinic" } });
    fireEvent.change(screen.getByLabelText("Starts"), { target: { value: "2030-06-01T15:00" } });
    fireEvent.click(screen.getByRole("button", { name: "Create event" }));
    await waitFor(() =>
      expect(post).toHaveBeenCalledWith("/events", expect.objectContaining({ online_url: null, location: null, video_room: true })),
    );
  });
  it("lets only the host change an event, and asks before cancelling it", async () => {
    get.mockImplementation((path: string) => Promise.resolve({ data: path === "/events/event" ? event : [] }));
    patch.mockResolvedValue({ data: event });
    const { unmount } = render(<Events id="event" />);
    fireEvent.click(await screen.findByRole("button", { name: "Cancel event" }));
    expect(patch).not.toHaveBeenCalled();
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Cancel event" }));
    expect(await screen.findByText("Event cancelled. We told your guests.")).toBeInTheDocument();
    expect(patch).toHaveBeenCalledWith("/events/event", { is_cancelled: true });
    unmount();
    member = { id: "guest" };
    render(<Events id="event/edit" />);
    expect(await screen.findByText("Only the host can change this")).toBeInTheDocument();
  });
  it("asks guests to sign up and remembers the Events destination", () => {
    member = null;
    render(<Events />);
    fireEvent.click(screen.getByRole("button", { name: "Sign up to host" }));
    expect(window.location.hash).toBe("#register");
    expect(sessionStorage.getItem("rap-return-to")).toBe("events");
  });
});

describe("calendar", () => {
  const now = new Date("2030-06-01T08:00:00");
  it("says when in everyday words", () => {
    const at = (starts_at: string, ends_at: string | null = null) => countdown({ starts_at, ends_at }, now);
    expect(at("2030-06-01T20:00:00")).toBe("Today");
    expect(at("2030-06-02T07:00:00")).toBe("Tomorrow");
    expect(at("2030-06-04T07:00:00")).toBe("In 3 days");
    expect(at("2030-06-01T07:00:00", "2030-06-01T09:00:00")).toBe("On now");
    expect(at("2030-06-01T07:00:00")).toBe("Finished");
  });
  it("writes a calendar file that survives commas, line breaks and long text", () => {
    const file = icsFile(
      { ...event, title: "Tea, talk; and 🎉", description: "One\nTwo " + "ü".repeat(80) },
      "https://example.com/#events/event",
      now,
    );
    expect(file).toContain("SUMMARY:Tea\\, talk\\; and 🎉\r\n");
    expect(file).toContain("DTSTART:20300601T120000Z\r\nDTEND:20300601T130000Z\r\n");
    expect(file).toContain("DESCRIPTION:One\\nTwo ");
    for (const line of file.split("\r\n")) expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75);
  });
});
