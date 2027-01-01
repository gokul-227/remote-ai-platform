import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

// Members, pinned messages and saved messages read their own endpoints and act on them.

const data: Record<string, unknown> = {
  "/channels/c1/members": [
    { user_id: "u1", name: "Ada Lovelace", avatar_url: null, role: "OWNER" },
    { user_id: "u2", name: "Grace Hopper", avatar_url: null, role: "MEMBER" },
  ],
  "/channels/c1/pins": [
    { id: "m1", author_name: "Ada Lovelace", body: "Launch on Thursday", created_at: "2026-12-19T09:00:00Z" },
  ],
  "/channels/saved": [
    {
      channel_id: "c1",
      channel_name: "launch",
      saved_at: "2026-12-19T09:05:00Z",
      message: { id: "m2", author_name: "Grace Hopper", body: "Run the load test", created_at: "2026-12-19T09:01:00Z" },
    },
  ],
};
vi.mock("@/lib/api", () => ({
  default: { get: vi.fn(async (path: string) => ({ data: data[path], headers: {} })) },
  extractErrorMessage: (_e: unknown, fallback: string) => fallback,
}));
vi.mock("@/lib/auth", () => ({ useAuth: () => ({ user: { id: "u1", email: "a@example.com" } }) }));

import { ChannelPeople, ChannelPins, SavedMessages } from "./ChannelExtras";

describe("channel extras", () => {
  it("lists members with the owner marked, and lets the owner add and remove people", async () => {
    render(<ChannelPeople channel={{ id: "c1", kind: "GROUP", owner_id: "u1", name: "launch" }} />);
    expect(await screen.findByLabelText("Members, 2")).toBeTruthy();
    expect(screen.getByText("Grace Hopper")).toBeTruthy();
    expect(screen.getByText("Owner")).toBeTruthy();
    expect(screen.getByRole("button", { name: /Add people/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Remove" })).toBeTruthy();
  });

  it("unpins a pinned message", async () => {
    const unpin = vi.fn(async () => {});
    render(<ChannelPins channelId="c1" onUnpin={unpin} />);
    fireEvent.click(await screen.findByRole("button", { name: /Unpin/ }));
    await waitFor(() => expect(unpin).toHaveBeenCalledWith("m1"));
  });

  it("opens the channel of a saved message and removes it", async () => {
    const open = vi.fn();
    const remove = vi.fn(async () => {});
    render(<SavedMessages onOpen={open} onRemove={remove} onBack={() => {}} />);
    fireEvent.click(await screen.findByRole("button", { name: /Open #launch/ }));
    expect(open).toHaveBeenCalledWith("c1");
    fireEvent.click(screen.getByRole("button", { name: /Remove/ }));
    await waitFor(() => expect(remove).toHaveBeenCalledWith("c1", "m2"));
  });
});

describe("typingLine", () => {
  it("names one or two people and summarises more", async () => {
    const { typingLine } = await import("./ChannelExtras");
    expect(typingLine([])).toBe("");
    expect(typingLine([{ user_id: "1", name: "Ada" }])).toBe("Ada is typing…");
    expect(
      typingLine([
        { user_id: "1", name: "Ada" },
        { user_id: "2", name: "Lin" },
      ]),
    ).toBe("Ada and Lin are typing…");
    expect(
      typingLine([
        { user_id: "1", name: "Ada" },
        { user_id: "2", name: "Lin" },
        { user_id: "3", name: "Sam" },
      ]),
    ).toBe("Several people are typing…");
  });
});
