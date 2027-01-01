import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { Messenger } from "./inbox/Messages";
import { Notifications } from "./account/Notifications";

const { goRoute, useApi, post } = vi.hoisted(() => ({ goRoute: vi.fn(), useApi: vi.fn(), post: vi.fn() }));
vi.mock("@/lib/auth", () => ({ useAuth: () => ({ user: { id: "me" } }) }));
vi.mock("@/lib/api", () => ({ default: { post }, extractErrorMessage: () => "Could not load" }));
vi.mock("./live", async (orig) => ({ ...(await orig<typeof import("./live")>()), goRoute, useApi }));

afterEach(() => {
  cleanup();
  sessionStorage.clear();
  vi.clearAllMocks();
});

it("picks a person for a new message in place, without leaving Messages or creating a conversation", () => {
  useApi.mockReturnValue({ data: [] });
  render(<Messenger />);
  fireEvent.click(screen.getAllByRole("button", { name: /New message/ })[0]);
  expect(screen.getByRole("searchbox", { name: "Search people by name" })).toBeInTheDocument();
  expect(goRoute).not.toHaveBeenCalled();
  expect(post).not.toHaveBeenCalled();
});

it("starts a chat for a selected network contact once", async () => {
  sessionStorage.setItem("rap-contact-id", "contact");
  const reload = vi.fn();
  useApi.mockReturnValue({ data: [], reload });
  post.mockResolvedValue({ data: { id: "conversation" } });
  render(<Messenger />);
  await waitFor(() => expect(reload).toHaveBeenCalledOnce());
  expect(post).toHaveBeenCalledWith("/conversations", { participant_id: "contact" });
  expect(sessionStorage.getItem("rap-contact-id")).toBeNull();
});

it("keeps settings reachable from the header and the unread empty state", () => {
  useApi.mockReturnValue({
    data: [{ id: "n1", title: "Seen", kind: "message", is_read: true, created_at: new Date().toISOString() }],
  });
  render(<Notifications />);
  const header = screen.getByRole("button", { name: "Manage notification settings" });
  expect(header).toHaveAttribute("title", "Manage notification settings");
  fireEvent.click(header);
  expect(goRoute).toHaveBeenLastCalledWith("notifysettings");
  fireEvent.click(screen.getByRole("button", { name: "Unread" }));
  expect(screen.getByText("No unread notifications")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Notification settings" }));
  expect(goRoute).toHaveBeenCalledTimes(2);
  expect(goRoute).toHaveBeenLastCalledWith("notifysettings");
});
