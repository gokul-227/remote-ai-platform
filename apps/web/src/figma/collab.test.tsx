import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const get = vi.fn();
const post = vi.fn();
vi.mock("@/lib/api", () => ({
  default: { get: (...a: unknown[]) => get(...a), post: (...a: unknown[]) => post(...a) },
  extractErrorMessage: (_e: unknown, fallback: string) => fallback,
}));
vi.mock("@/lib/auth", () => ({ useAuth: () => ({ user: { id: "worker" } }) }));

import { Assistant, forgetConversation } from "./assistant/Assistant";
import { Deliverables } from "./rap_collab";

const ok = (data: unknown) => Promise.resolve({ data, headers: {} });

describe("Assistant", () => {
  beforeEach(() => {
    forgetConversation();
    get.mockReset();
    post.mockReset();
  });

  it("never performs a write until the user confirms it", async () => {
    post.mockImplementation((path: string) =>
      path === "/assistant/chat"
        ? ok({
            reply: "I can add that.",
            tool: "create_task",
            kind: "WRITE",
            result: null,
            pending_action: { id: "a1", summary: "Create work item “Fix login”", expires_at: "2030-01-01T00:00:00Z" },
          })
        : ok({ status: "EXECUTED", result: { ok: true, link: "#projects" } }),
    );
    render(<Assistant />);
    fireEvent.change(screen.getByLabelText("Message the assistant"), { target: { value: "add a task" } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    await screen.findByText("Create work item “Fix login”");
    expect(post).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "Confirm" }));
    await screen.findByText(/Done\./);
    expect(post).toHaveBeenLastCalledWith("/assistant/actions/a1/confirm");
    expect(screen.getByRole("link", { name: "Open" })).toHaveAttribute("href", "#projects");
  });

  it("asks with one tap, keeps the chat when you come back, and can ask again after an error", async () => {
    post.mockRejectedValueOnce(new Error("down"));
    const first = render(<Assistant />);
    fireEvent.click(screen.getByRole("button", { name: "My open tasks" }));
    const again = await screen.findByRole("button", { name: "Ask again" });
    post.mockImplementation(() =>
      ok({
        reply: "One task.",
        tool: "t",
        kind: "READ",
        result: { ok: true, items: [{ title: "Fix login", link: "#projects" }] },
      }),
    );
    fireEvent.click(again);
    await screen.findByText("One task.");
    expect(post).toHaveBeenLastCalledWith("/assistant/chat", { message: "What are my open tasks?" });
    first.unmount();
    const go = vi.fn();
    render(<Assistant go={go} />);
    fireEvent.click(screen.getByRole("button", { name: "Fix login" }));
    expect(go).toHaveBeenCalledWith("projects");
    fireEvent.click(screen.getByRole("button", { name: "New chat" }));
    expect(screen.queryByText("One task.")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Start a document" }));
    expect(post).toHaveBeenCalledTimes(2);
    expect(screen.getByLabelText("Message the assistant")).toHaveValue("Create a doc called ");
  });
});

describe("Deliverables", () => {
  it("does not render an unsafe demo link as a link", async () => {
    get.mockImplementation(() =>
      ok([
        {
          id: "d1",
          milestone_id: "m1",
          kind: "DEMO",
          title: "Legacy demo",
          notes: null,
          version: 1,
          status: "SUBMITTED",
          review_note: null,
          repo_url: null,
          branch: null,
          commit_sha: null,
          file_name: null,
          file_size: null,
          demo_url: "javascript:alert(1)",
          environment: "staging",
          created_at: "2030-01-01T00:00:00Z",
        },
      ]),
    );
    render(
      <Deliverables
        contractId="c1"
        party="client"
        active
        milestones={[{ id: "m1", title: "MVP", status: "DELIVERED" }]}
      />,
    );
    const link = await screen.findByText("Open demo in a new tab");
    expect(link.closest("a")).not.toHaveAttribute("href");
    await waitFor(() => expect(screen.getByRole("button", { name: "Accept" })).toBeInTheDocument());

    // Asking for changes needs a reason, and cancelling sends nothing.
    post.mockReset();
    post.mockResolvedValue({ data: {} });
    fireEvent.click(screen.getByRole("button", { name: "Request changes" }));
    expect(screen.getByRole("button", { name: "Send request" })).toBeDisabled();
    fireEvent.change(screen.getByLabelText("What needs to change?"), { target: { value: " Larger type " } });
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(post).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Request changes" }));
    fireEvent.change(screen.getByLabelText("What needs to change?"), { target: { value: " Larger type " } });
    fireEvent.click(screen.getByRole("button", { name: "Send request" }));
    await waitFor(() =>
      expect(post).toHaveBeenCalledWith("/contracts/c1/deliverables/d1/review", {
        decision: "CHANGES_REQUESTED",
        note: "Larger type",
      }),
    );
  });
});

describe("canEmbed", () => {
  it("embeds only https pages on other sites", async () => {
    const { canEmbed } = await import("./rap_collab");
    expect(canEmbed("https://demo.example.com/app")).toBe(true);
    expect(canEmbed("http://demo.example.com")).toBe(false);
    expect(canEmbed("javascript:alert(1)")).toBe(false);
    expect(canEmbed("https://remoteaiplatform.com/#admin")).toBe(false);
    expect(canEmbed("https://api.remoteaiplatform.com/x")).toBe(false);
  });
});
