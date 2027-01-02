import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), put: vi.fn(), patch: vi.fn() }));
vi.mock("@/lib/auth", () => ({ useAuth: () => ({ user: { id: "me", full_name: "Ada", role: "ENGINEER" } }) }));
vi.mock("@/lib/api", () => ({ default: h, extractErrorMessage: (_e: unknown, f: string) => f }));
import { Notifications, foldRepeats } from "./account/Notifications";
import { notificationTarget } from "./notification_routes";
import { hashId } from "./hash_id";

const CONV = "11111111-2222-4333-8444-555555555555";
const MEET = "66666666-7777-4888-9999-000000000000";
beforeEach(() => {
  Object.values(h).forEach((f) => f.mockReset());
  h.patch.mockResolvedValue({});
});
const list = (rows: object[]) =>
  h.get.mockResolvedValue({ data: rows, headers: { "x-total-count": String(rows.length) } });
const now = new Date().toISOString();

it("opens the exact place the server named, and the area when it named none", () => {
  expect(notificationTarget({ kind: "project", link: "projects/p1?item=t1" }).route).toBe("projects/p1?item=t1");
  expect(notificationTarget({ kind: "project", link: null }).route).toBe("projects");
  expect(notificationTarget({ kind: "project", link: "https://elsewhere.example" }).route).toBe("projects");
  expect(notificationTarget("message").route).toBe("messenger");
  expect(hashId(["messenger"], `#messenger/${CONV}`)).toBe(CONV);
  expect(hashId(["messenger"], "#messenger/new")).toBeNull();
  expect(hashId(["channels"], `#messenger/${CONV}`)).toBeNull();
});

it("keeps one line per task even when the titles match", () => {
  const row = (id: string, link: string) => ({ id, title: "You have a new task", kind: "project", link, read: false });
  expect(foldRepeats([row("1", "projects/a?item=1"), row("2", "projects/a?item=2")])).toHaveLength(2);
  expect(foldRepeats([row("1", "projects/a"), row("2", "projects/a")])).toHaveLength(1);
});

it("replies to a message from the list and keeps the words when sending fails", async () => {
  list([{ id: "n1", title: "New message", body: "Ava: Free at three?", kind: "message", link: `messenger/${CONV}`, is_read: false, created_at: now }]);
  render(<Notifications />);
  fireEvent.click(await screen.findByRole("button", { name: "Reply" }));
  const box = screen.getByRole("textbox", { name: "Your reply" });
  fireEvent.change(box, { target: { value: "Yes, see you" } });
  h.post.mockRejectedValueOnce(new Error("offline"));
  fireEvent.click(screen.getByRole("button", { name: "Send" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("Couldn’t send");
  expect(box).toHaveValue("Yes, see you");
  h.post.mockResolvedValueOnce({ data: {} });
  fireEvent.click(screen.getByRole("button", { name: "Send" }));
  expect(await screen.findByRole("status")).toHaveTextContent("Reply sent");
  expect(h.post).toHaveBeenLastCalledWith(`/conversations/${CONV}/messages`, { content: "Yes, see you" });
  await waitFor(() => expect(h.patch).toHaveBeenCalledWith("/notifications/n1/read"));
});

it("accepts a meeting invitation from the list", async () => {
  list([{ id: "n2", title: "Meeting invitation", body: "You were invited to “Plan”.", kind: "meeting", link: `meetings/${MEET}`, is_read: false, created_at: now }]);
  h.post.mockResolvedValue({ data: {} });
  render(<Notifications />);
  fireEvent.click(await screen.findByRole("button", { name: "Accept" }));
  expect(await screen.findByRole("status")).toHaveTextContent("You accepted");
  expect(h.post).toHaveBeenCalledWith(`/meetings/${MEET}/respond`, { response: "ACCEPTED" });
});
