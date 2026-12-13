import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
const query = vi.fn();
const get = vi.fn();
const patch = vi.fn();
vi.mock("@/lib/auth", () => ({ useAuth: () => ({ user: { id: "me" } }) }));
vi.mock("@/lib/api", () => ({
  default: {
    get: (...a: unknown[]) => get(...a),
    post: vi.fn(),
    put: vi.fn(),
    patch: (...a: unknown[]) => patch(...a),
  },
  extractErrorMessage: (_e: unknown, f: string) => f,
}));
vi.mock("./live", async (original) => ({
  ...(await original<typeof import("./live")>()),
  useApi: (...args: unknown[]) => query(...args),
}));
vi.mock("./rap_billing_extras", () => ({ CompanyBranding: () => null, MessageCreditNote: () => null }));
vi.mock("./NetworkColdStart", () => ({
  InviteBanner: () => null,
  InviteLink: () => null,
  PeopleYouMayKnow: () => null,
}));
vi.mock("./FeedCards", () => ({ PeopleCarousel: () => null, JobsForYou: () => null, PostSkeleton: () => null }));
import { ErrorState, LoadingState } from "./NetworkStates";
import { Messenger } from "./rap_social";
import { Network } from "./rap_jobs";
import { CoProfile } from "./rap_pages";

beforeEach(() => {
  query.mockReset();
  get.mockReset();
  patch.mockReset();
  query.mockReturnValue({ data: [], loading: false, error: null, reload: vi.fn() });
  get.mockResolvedValue({ data: [] });
});

it("states announce loading and offer a retry on error", () => {
  const retry = vi.fn();
  render(
    <>
      <LoadingState text="Loading things…" />
      <ErrorState retry={retry} />
    </>,
  );
  expect(screen.getByRole("status")).toHaveTextContent("Loading things…");
  fireEvent.click(screen.getByRole("button", { name: "Try again" }));
  expect(retry).toHaveBeenCalled();
});

it("messenger shows a retryable error when conversations fail to load", () => {
  const reload = vi.fn();
  query.mockReturnValue({ data: undefined, loading: false, error: new Error("x"), reload });
  render(<Messenger />);
  expect(screen.getByRole("alert")).toHaveTextContent("We couldn’t load your conversations.");
  fireEvent.click(screen.getByRole("button", { name: "Try again" }));
  expect(reload).toHaveBeenCalled();
});

it("messenger shows a loading state for a thread before its messages arrive", () => {
  get.mockReturnValue(new Promise(() => {}));
  query.mockReturnValue({
    data: [{ id: "c1", other_participant: { full_name: "Ada Lovelace" }, unread_count: 0 }],
    loading: false,
    error: null,
    reload: vi.fn(),
  });
  render(<Messenger />);
  expect(screen.getByText("Loading messages…")).toBeInTheDocument();
  expect(screen.queryByText(/say hello/)).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Conversation details" })).toHaveAttribute("aria-expanded", "false");
});

it("invitation actions name the sender and ignore double clicks", async () => {
  let resolve: () => void = () => {};
  patch.mockReturnValue(new Promise<void>((r) => (resolve = r)));
  query.mockImplementation((path: string | null) =>
    path === "/connections"
      ? {
          data: [{ id: "i1", status: "PENDING", receiver_id: "me", sender: { id: "s", full_name: "Grace Hopper" } }],
          loading: false,
          error: null,
          reload: vi.fn(),
        }
      : { data: [], loading: false, error: null, reload: vi.fn() },
  );
  render(<Network view="invitations" />);
  const accept = screen.getByRole("button", { name: "Accept invitation from Grace Hopper" });
  fireEvent.click(accept);
  fireEvent.click(accept);
  expect(patch).toHaveBeenCalledTimes(1);
  expect(accept).toBeDisabled();
  resolve();
  await waitFor(() => expect(accept).not.toBeDisabled());
  // One navigation per page (D-28): the section rail marks the current screen, not an in-page panel.
  expect(screen.queryByText("Manage my network")).toBeNull();
});

it("company page shows an error, not a blank create form, when loading fails", async () => {
  get.mockRejectedValueOnce({ response: { status: 500 } });
  render(<CoProfile />);
  expect(await screen.findByRole("alert")).toHaveTextContent("We couldn’t load your company page.");
  get.mockResolvedValueOnce({ data: { id: "o", name: "Acme" } });
  fireEvent.click(screen.getByRole("button", { name: "Try again" }));
  await waitFor(() => expect(screen.queryByRole("alert")).not.toBeInTheDocument());
});

it("company page offers the create form when none exists yet", async () => {
  get.mockRejectedValueOnce({ response: { status: 404 } });
  render(<CoProfile />);
  await waitFor(() => expect(screen.queryByText(/Loading your company page/)).not.toBeInTheDocument());
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
});

it("messages that fail to load show a retry instead of loading forever, and chats show photos", async () => {
  query.mockReturnValue({
    data: [
      {
        id: "c1",
        participant_one_id: "me",
        participant_two_id: "u2",
        other_participant: { id: "u2", full_name: "Ada Lovelace", avatar_url: "https://img.example/ada.png" },
        unread_count: 0,
      },
    ],
    loading: false,
    error: null,
    reload: vi.fn(),
  });
  get.mockRejectedValueOnce(new Error("down"));
  render(<Messenger />);
  expect(await screen.findByText("We couldn’t load these messages.")).toBeInTheDocument();
  get.mockResolvedValue({
    data: [{ id: "m1", sender_id: "u2", content: "Hello there", created_at: "2026-12-12T10:00:00Z" }],
  });
  fireEvent.click(screen.getByRole("button", { name: /try again/i }));
  expect(await screen.findByText("Hello there")).toBeInTheDocument();
  expect(document.querySelector('img[src="https://img.example/ada.png"]')).not.toBeNull();
});
