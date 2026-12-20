import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";

const { get, post, put, del } = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), put: vi.fn(), del: vi.fn() }));
vi.mock("@/lib/api", () => ({
  default: { get, post, put, delete: del, patch: vi.fn() },
  extractErrorMessage: (_e: unknown, m: string) => m,
}));
vi.mock("@/lib/auth", () => ({ useAuth: () => ({ user: { id: "me", email: "me@example.com" } }) }));
import { ChannelView, Meetings, meetingRows, type Meeting } from "./rap_collab";

const channel = {
  id: "c1",
  kind: "GROUP" as const,
  name: "launch",
  topic: null,
  owner_id: "someone",
  muted: false,
  notify_level: "ALL" as const,
  unread: 0,
};
const message = (id: string, author: string, at: string, extra = {}) => ({
  id,
  author_id: author,
  author_name: author === "me" ? "Me" : "Brian",
  parent_id: null,
  body: `Body ${id}`,
  reply_count: 0,
  reactions: {},
  my_reactions: [],
  edited: false,
  deleted: false,
  created_at: at,
  ...extra,
});
const meeting = (id: string, phase: Meeting["phase"], starts_at: string): Meeting => ({
  id,
  organizer_id: "me",
  title: `Meeting ${id}`,
  agenda: null,
  starts_at,
  ends_at: starts_at,
  provider: "JITSI",
  status: "SCHEDULED",
  phase,
  participants: [],
});
const meetings = [
  meeting("old", "ENDED", "2026-12-01T10:00:00Z"),
  meeting("live", "JOINABLE", "2026-12-10T10:00:00Z"),
  meeting("next", "UPCOMING", "2026-12-20T10:00:00Z"),
];

beforeEach(() => {
  vi.clearAllMocks();
  post.mockResolvedValue({ data: {} });
  put.mockResolvedValue({ data: {} });
  get.mockImplementation((path: string, options?: { params?: { thread?: string } }) =>
    Promise.resolve({
      data:
        path === "/meetings"
          ? meetings
          : path.endsWith("/messages") && !options?.params?.thread
            ? [
                message("m1", "brian", "2026-12-10T10:00:00Z"),
                message("m2", "brian", "2026-12-10T10:02:00Z"),
                message("m3", "me", "2026-12-11T10:00:00Z"),
              ]
            : [],
    }),
  );
});

it("groups messages by sender and day, and offers edits only to people allowed to make them", async () => {
  const { container } = render(<ChannelView channel={channel} onRead={() => {}} />);
  await screen.findByText("Body m1");
  const rows = [...container.querySelectorAll<HTMLElement>(".rap-slack-msg")];
  expect(rows.map((r) => r.hasAttribute("data-grouped"))).toEqual([false, true, false]);
  expect(container.querySelectorAll(".rap-chat-day")).toHaveLength(2);
  fireEvent.click(within(rows[0]).getByRole("button", { name: "More actions" }));
  expect(within(rows[0]).queryByRole("button", { name: "Delete message" })).toBeNull();
  fireEvent.click(within(rows[2]).getByRole("button", { name: "More actions" }));
  expect(within(rows[2]).getByRole("button", { name: "Edit message" })).toBeTruthy();
  expect(within(rows[2]).getByRole("button", { name: "Delete message" })).toBeTruthy();
});

it("reacts from the message toolbar and opens a thread beside the channel", async () => {
  const { container } = render(<ChannelView channel={channel} onRead={() => {}} />);
  await screen.findByText("Body m1");
  const row = container.querySelector<HTMLElement>(".rap-slack-msg")!;
  fireEvent.click(within(row).getByRole("button", { name: "Add a reaction" }));
  fireEvent.click(within(row).getByRole("button", { name: "React with 🎉" }));
  await waitFor(() =>
    expect(put).toHaveBeenCalledWith(`/channels/c1/messages/m1/reactions/${encodeURIComponent("🎉")}`),
  );
  fireEvent.click(within(row).getByRole("button", { name: "Reply in thread" }));
  const thread = screen.getByRole("region", { name: "Thread" });
  expect(await within(thread).findByText("No replies yet. Start the thread below.")).toBeTruthy();
  expect(screen.getByRole("region", { name: "launch" })).toBeTruthy();
  fireEvent.click(within(thread).getByRole("button", { name: "Close thread" }));
  expect(screen.queryByRole("region", { name: "Thread" })).toBeNull();
});

it("keeps calls that have not started out of the recent list", () => {
  const ids = (calls: boolean, past: boolean, joining = false) =>
    meetingRows(meetings, calls, past, joining).map((m) => m.id);
  expect(ids(true, true)).toEqual(["live", "old"]);
  expect(ids(false, false)).toEqual(["live", "next"]);
  expect(ids(false, true)).toEqual(["old"]);
  expect(ids(false, false, true)).toEqual(["live"]);
});

it("filters the agenda to meetings that can be joined now", async () => {
  render(<Meetings />);
  await screen.findByText("Meeting next");
  fireEvent.click(screen.getByRole("button", { name: "Join", pressed: false }));
  expect(screen.getByRole("heading", { name: "Ready to join" })).toBeTruthy();
  expect(screen.queryByText("Meeting next")).toBeNull();
  expect(screen.getByText("Meeting live")).toBeTruthy();
});

it("starts a call without connections", async () => {
  render(<Meetings />);
  fireEvent.click(screen.getByRole("button", { name: /New meeting/ }));
  fireEvent.click(await screen.findByRole("button", { name: "Call now" }));
  await waitFor(() => expect(post).toHaveBeenCalledWith("/meetings", expect.objectContaining({ participant_ids: [] })));
});

it("copies an upcoming link without exposing the provider URL", async () => {
  const writeText = vi.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
  render(<Meetings />);
  const row = (await screen.findByText("Meeting next")).closest("article")!;
  fireEvent.click(within(row).getByText("Copy meeting link"));
  expect(writeText).toHaveBeenCalledWith(window.location.origin + "/#meetings/next");
});

it("confirms channel deletion before sending it", async () => {
  const confirm = vi.spyOn(window, "confirm").mockReturnValueOnce(false).mockReturnValueOnce(true);
  render(<ChannelView channel={{ ...channel, owner_id: "me" }} onRead={vi.fn()} />);
  const remove = await screen.findByRole("button", { name: "Delete channel" });
  fireEvent.click(remove);
  expect(del).not.toHaveBeenCalled();
  fireEvent.click(remove);
  expect(del).toHaveBeenCalledWith("/channels/c1");
  confirm.mockRestore();
});

it("copies the solo room without including the host display name only when joinable", async () => {
  const writeText = vi.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
  render(<Meetings />);
  const row = (await screen.findByText("Meeting live")).closest("article")!;
  expect(screen.getAllByText("Copy room link")).toHaveLength(1);
  get.mockResolvedValueOnce({ data: { url: "https://meet.jit.si/room#userInfo.displayName=Host" } });
  fireEvent.click(within(row).getByText("Copy room link"));
  await waitFor(() => expect(writeText).toHaveBeenCalledWith("https://meet.jit.si/room"));
  expect(get).toHaveBeenCalledWith("/meetings/live/join");
});
