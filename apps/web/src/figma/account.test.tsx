import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), put: vi.fn(), patch: vi.fn() }));
vi.mock("@/lib/auth", () => ({ useAuth: () => ({ user: { id: "me", full_name: "Ada", role: "ENGINEER" } }) }));
vi.mock("@/lib/api", () => ({ default: h, extractErrorMessage: (_e: unknown, f: string) => f }));
import { findHelp } from "./account/Help";
import { Notifications, foldRepeats } from "./account/Notifications";
import { Support } from "./account/Support";
import { NotificationPreferences } from "./home/notifications";

beforeEach(() => Object.values(h).forEach((f) => f.mockReset()));

describe("Help search", () => {
  const articles = [
    ["How do contracts work?", "Both sign."],
    ["How do I sign in?", "With an email code."],
  ] as const;
  it("ignores small words and needs every other word, title matches first", () => {
    expect(findHelp("how do I sign", articles).map((a) => a[0])).toEqual([
      "How do I sign in?",
      "How do contracts work?",
    ]);
    expect(findHelp("contracts code", articles)).toEqual([]);
    expect(findHelp("  ", articles)).toHaveLength(2);
  });
});

describe("Notifications", () => {
  const row = (id: string, title: string, read = false) => ({ id, title, kind: "message", read });
  it("folds only neighbours of the same kind, title and state", () => {
    const rows = [row("1", "A"), row("2", "A"), row("3", "A", true), row("4", "B"), row("5", "A")];
    expect(foldRepeats(rows).map((p) => p.map((x) => x.id).join())).toEqual(["1,2", "3", "4", "5"]);
  });
  it("shows how many repeats there are, and opens them one by one", async () => {
    const now = new Date().toISOString();
    h.get.mockResolvedValue({
      data: ["first", "second"].map((body, i) => ({
        id: `${i}`,
        title: "New message",
        body,
        kind: "message",
        created_at: now,
      })),
      headers: {},
    });
    render(<Notifications />);
    fireEvent.click(await screen.findByRole("button", { name: "Show 1 more: New message" }));
    expect(screen.getByText("second")).toBeInTheDocument();
  });
});

describe("Notification settings", () => {
  it("one tap sets every kind, and changes save in order", async () => {
    h.get.mockResolvedValue({
      data: { categories: { job: { in_app: false, email: "off", push: false } }, digest_minutes: 15, configured: true },
      headers: {},
    });
    h.put.mockResolvedValue({});
    render(<NotificationPreferences />);
    fireEvent.click(await screen.findByRole("button", { name: /One email a day/ }));
    await waitFor(() => expect(h.put).toHaveBeenCalledTimes(1));
    const sent = h.put.mock.calls[0][1];
    expect(sent.digest_minutes).toBe(1440);
    expect(sent.categories.job).toEqual({ in_app: true, email: "digest", push: false });
    expect(sent.categories.message).toEqual({ in_app: true, email: "digest" });
    expect(await screen.findByText("Saved")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /One email a day/ })).toHaveAttribute("aria-pressed", "true");
  });
  it("puts a choice back when it could not be saved", async () => {
    h.get.mockResolvedValue({ data: { categories: {}, digest_minutes: 15, configured: true }, headers: {} });
    h.put.mockRejectedValue(new Error("down"));
    render(<NotificationPreferences />);
    const box = await screen.findByRole("checkbox", { name: "In app for Meetings" });
    fireEvent.click(box);
    expect(await screen.findByText("Couldn’t save notification settings.")).toBeInTheDocument();
    expect(box).toBeChecked();
  });
});

describe("Support", () => {
  it("goes from a topic to a sent message to the open conversation", async () => {
    const ticket = {
      id: "t1",
      subject: "Can’t sign",
      category: "CONTRACT",
      status: "OPEN",
      updated_at: "",
      created_at: "",
    };
    h.get.mockImplementation((path: string) =>
      Promise.resolve({
        data:
          path === "/support/tickets"
            ? []
            : { ticket, messages: [{ id: "m", body: "The button does nothing", from_staff: false, created_at: "" }] },
        headers: {},
      }),
    );
    h.post.mockResolvedValue({ data: { ticket } });
    render(<Support />);
    fireEvent.click(screen.getByRole("button", { name: "Contracts and work" }));
    const form = screen.getByRole("form", { name: "New message: Contracts and work" });
    fireEvent.click(within(form).getByRole("button", { name: "Send" }));
    expect(within(form).getByRole("alert")).toHaveTextContent("Fill in both, then send.");
    fireEvent.change(within(form).getByLabelText("In one line"), { target: { value: "Can’t sign" } });
    fireEvent.change(within(form).getByLabelText("What happened?"), { target: { value: "The button does nothing" } });
    fireEvent.click(within(form).getByRole("button", { name: "Send" }));
    expect(await screen.findByRole("heading", { name: "Can’t sign", level: 1 })).toBeInTheDocument();
    expect(h.post).toHaveBeenCalledWith("/support/tickets", {
      subject: "Can’t sign",
      category: "CONTRACT",
      body: "The button does nothing",
    });
    expect(screen.getByText("We’ll reply soon")).toBeInTheDocument();
  });
});
