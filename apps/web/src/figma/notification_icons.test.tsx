import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

// v6 (D-35): a notification shows a colour icon for its kind, not initials taken from its title.
const get = vi.fn();
vi.mock("@/lib/api", () => ({
  default: { get: (...a: unknown[]) => get(...a), post: vi.fn(), put: vi.fn(), patch: vi.fn() },
  extractErrorMessage: () => "Request failed",
}));
vi.mock("@/lib/auth", () => ({ useAuth: () => ({ user: { id: "me", full_name: "Ada Lovelace" } }) }));
import { Notifications } from "./account/Notifications";

describe("notification kind icons", () => {
  it("renders a toned icon tile per notification and no title initials", async () => {
    get.mockResolvedValue({
      data: [
        {
          id: "n1",
          title: "New message",
          body: "Priya Shah sent you a message.",
          kind: "message",
          is_read: false,
          created_at: new Date().toISOString(),
        },
      ],
      headers: {},
    });
    const { container } = render(<Notifications />);
    expect(await screen.findByText("Priya Shah sent you a message.")).toBeInTheDocument();
    const tile = container.querySelector(".rap-notif-icon");
    expect(tile).not.toBeNull();
    expect(Number(tile!.getAttribute("data-tone"))).toBeGreaterThanOrEqual(0);
    expect(screen.queryByText("Nm")).toBeNull();
  });
});
