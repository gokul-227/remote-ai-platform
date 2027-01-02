import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { Jobs, People, Support, Verifications, Moderation } from "./modules";
import { FeatureFlags } from "./staff";
import { ProjectPortfolio } from "./operations";
import { Background } from "./background";
const { api } = vi.hoisted(() => ({ api: vi.fn() }));
vi.mock("@/lib/client", () => ({ api, ApiError: class extends Error {} }));
afterEach(cleanup);
beforeEach(() => {
  api.mockReset();
});
const now = "2026-11-24T12:00:00Z";
async function confirm(reason = "Reviewed by staff", title?: string) {
  const dialog = screen.getByRole("dialog", title ? { name: title } : undefined);
  fireEvent.change(within(dialog).getAllByRole("textbox")[0], { target: { value: reason } });
  fireEvent.click(within(dialog).getByRole("button", { name: "Confirm" }));
}
it("keeps user suspension behind both the audit reason and typed identity", async () => {
  api.mockResolvedValue({
    data: [
      {
        id: "member",
        email: "member@example.test",
        full_name: "Member",
        role: "ENGINEER",
        is_active: true,
        created_at: now,
      },
    ],
  });
  render(<People writable meId="staff" />);
  fireEvent.click(await screen.findByRole("button", { name: "Actions for member@example.test" }));
  fireEvent.click(screen.getByRole("button", { name: "Suspend" }));
  await confirm();
  expect(api.mock.calls.some(([, init]) => init?.method)).toBe(false);
  fireEvent.change(screen.getByLabelText(/Type/), { target: { value: "member@example.test" } });
  fireEvent.click(screen.getByRole("button", { name: "Confirm" }));
  await waitFor(() =>
    expect(api).toHaveBeenCalledWith("/admin/users/member/status", {
      method: "PATCH",
      json: { is_active: false, reason: "Reviewed by staff" },
    }),
  );
});
it("hides jobs using the existing API contract", async () => {
  api.mockResolvedValue({ data: [{ id: "job", title: "Example role", company_name: "Example", is_active: true }] });
  render(<Jobs writable />);
  fireEvent.click(await screen.findByRole("button", { name: "Actions for Example role" }));
  fireEvent.click(screen.getByRole("button", { name: "Hide" }));
  await confirm();
  await waitFor(() =>
    expect(api).toHaveBeenCalledWith("/admin/jobs/job/status", {
      method: "PATCH",
      json: { is_active: false, reason: "Reviewed by staff" },
    }),
  );
});
it("reviews identity with verifier notes", async () => {
  api.mockResolvedValue({
    data: [{ id: "v", user_id: "member", user_name: "Pat Doe", user_email: "pat@example.test", verification_type: "IDENTITY", status: "SELF_REPORTED", created_at: now }],
  });
  render(<Verifications writable />);
  // Members submit as SELF_REPORTED: the request must count as waiting and be decidable.
  fireEvent.click(await screen.findByRole("button", { name: "Verify Identity for pat@example.test" }));
  expect(api).toHaveBeenCalledWith("/trust/verifications?status=ALL&limit=200");
  expect(screen.getByRole("button", { name: /^Waiting\s*1$/ })).toBeTruthy();
  expect(screen.getByText("Pat Doe")).toBeTruthy();
  expect(screen.getByRole("dialog", { name: "Verify Identity for pat@example.test?" })).toBeTruthy();
  await confirm();
  await waitFor(() =>
    expect(api).toHaveBeenCalledWith("/trust/verifications/v/review", {
      method: "PATCH",
      json: { status: "VERIFIED", verifier_notes: "Reviewed by staff" },
    }),
  );
});
it("dismisses a moderation report with the decision note", async () => {
  api.mockResolvedValue({
    data: [{ id: "r", target_type: "POST", target_id: "post", target_label: "Hiring event", reason: "Spam", status: "OPEN", created_at: now }],
  });
  render(<Moderation writable />);
  fireEvent.click(await screen.findByRole("button", { name: "Dismiss" }));
  await confirm("Reviewed by staff", "Dismiss report: Hiring event");
  await waitFor(() =>
    expect(api).toHaveBeenCalledWith("/moderation/reports/r", {
      method: "PATCH",
      json: { status: "DISMISSED", decision: "NO_ACTION", note: "Reviewed by staff" },
    }),
  );
});
it("offers only Close report when the reported post no longer exists", async () => {
  api.mockResolvedValue({
    data: [{ id: "r", target_type: "POST", target_id: "post", target_label: null, reason: "Spam", status: "OPEN", created_at: now }],
  });
  render(<Moderation writable />);
  fireEvent.click(await screen.findByRole("button", { name: "Close report" }));
  expect(screen.queryByRole("button", { name: "Remove post" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Dismiss" })).toBeNull();
  await confirm("Author deleted it", "Close report: post no longer exists");
  await waitFor(() =>
    expect(api).toHaveBeenCalledWith("/moderation/reports/r", {
      method: "PATCH",
      json: { status: "RESOLVED", decision: "REMOVE_POST", note: "Author deleted it" },
    }),
  );
  expect(await screen.findByText(/told it is no longer on the platform/)).toBeTruthy();
});
it("updates projects with their expected state", async () => {
  api.mockResolvedValue({
    data: [{ id: "p", title: "Launch", organisation: "Example", status: "ACTIVE", task_count: 1, created_at: now }],
    total: 1,
  });
  render(<ProjectPortfolio writable />);
  fireEvent.change(await screen.findByLabelText("Change status for Launch"), { target: { value: "COMPLETED" } });
  await confirm();
  await waitFor(() =>
    expect(api).toHaveBeenCalledWith("/admin/operations/projects/p/status", {
      method: "PATCH",
      json: { status: "COMPLETED", expected_status: "ACTIVE", reason: "Reviewed by staff" },
    }),
  );
});
it("changes feature flags only with the required staff permissions", async () => {
  api.mockImplementation(async (path: string) => ({
    data:
      path === "/admin/me/permissions"
        ? { roles: ["ops_admin"] }
        : [{ name: "EXAMPLE", effective: false, env_default: false, override: null }],
  }));
  render(<FeatureFlags writable />);
  fireEvent.click(await screen.findByRole("button", { name: "Actions for EXAMPLE" }));
  fireEvent.click(screen.getByRole("button", { name: "Turn on" }));
  await confirm();
  await waitFor(() =>
    expect(api).toHaveBeenCalledWith("/admin/feature-flags/EXAMPLE", {
      method: "PUT",
      json: { enabled: true, reason: "Reviewed by staff" },
    }),
  );
});
it("opens support from a keyboard-accessible button and versions status changes", async () => {
  const ticket = {
    id: "t",
    subject: "Need help",
    category: "ACCOUNT",
    severity: "NORMAL",
    status: "OPEN",
    assignee_id: null,
    version: 4,
    overdue: false,
    requester_email: "member@example.test",
    sla_due_at: now,
    created_at: now,
  };
  api.mockImplementation(async (path: string) => ({
    data: path === "/admin/support/tickets/t" ? { ticket, messages: [] } : [ticket],
  }));
  render(<Support writable meId="staff" />);
  fireEvent.click(await screen.findByRole("button", { name: "Need help" }));
  // The value a ticket already has cannot be chosen: the API would answer "Nothing to change".
  expect((await screen.findByRole<HTMLOptionElement>("option", { name: "Open (now)" })).value).toBe("");
  expect(screen.queryByRole("option", { name: "Open" })).toBeNull();
  expect(screen.getByRole<HTMLOptionElement>("option", { name: "Normal (now)" }).value).toBe("");
  // One main button: an unassigned ticket offers Assign to me; the rest waits in More.
  expect(screen.getByRole("button", { name: "Assign to me" })).toBeTruthy();
  expect(screen.getByText("More: status, severity, assignee")).toBeTruthy();
  fireEvent.change(await screen.findByLabelText("Status"), { target: { value: "RESOLVED" } });
  await confirm(undefined, "Set status to Resolved?");
  await screen.findByText("Marked resolved. The member is told.");
  await waitFor(() =>
    expect(api).toHaveBeenCalledWith("/admin/support/tickets/t", {
      method: "PATCH",
      json: { status: "RESOLVED", expected_version: 4, reason: "Reviewed by staff" },
    }),
  );
});
it("keeps background imports blocked without source permission", async () => {
  api.mockImplementation(async (path: string) => ({
    data: path.endsWith("/overview")
      ? { runs_by_status: {}, dead_letters_open: 0, undispatched_outbox: 0, liveness: {}, dispatch_disabled: false }
      : path.endsWith("/sources")
        ? [
            {
              name: "example",
              enabled: true,
              cron: "0 * * * *",
              max_per_run: 100,
              permission_confirmed: false,
              consecutive_failures: 0,
            },
          ]
        : [],
  }));
  render(<Background writable />);
  fireEvent.click(await screen.findByRole("button", { name: "Actions for example" }));
  expect((screen.getByRole("button", { name: "Import now" }) as HTMLButtonElement).disabled).toBe(true);
});
it("lists risk flags with their reasons and closes one without acting on the item", async () => {
  api.mockImplementation(async (path: string) => ({
    data: path.startsWith("/moderation/risk-flags")
      ? [
          {
            id: "f",
            target_type: "POST",
            target_id: "post",
            rule: "blocked_terms",
            reason: "Uses a phrase common in scams: “gift card”.",
            status: "OPEN",
            created_at: now,
            target_label: "Send a gift card",
          },
        ]
      : [],
  }));
  render(<Moderation writable />);
  fireEvent.click(await screen.findByRole("button", { name: /Risk flags/ }));
  expect(await screen.findByText("Uses a phrase common in scams: “gift card”.")).toBeTruthy();
  expect(screen.getByText("1 shown")).toBeTruthy();
  expect(screen.getByText("Send a gift card")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Mark reviewed" }));
  await confirm();
  await waitFor(() =>
    expect(api).toHaveBeenCalledWith("/moderation/risk-flags/f", {
      method: "PATCH",
      json: { status: "REVIEWED", note: "Reviewed by staff" },
    }),
  );
  expect(api).not.toHaveBeenCalledWith(expect.stringMatching(/^\/moderation\/reports\//), expect.anything());

});

it("shows emails given up and waiting in background processing", async () => {
  api.mockImplementation(async (path: string) => ({
    data: path.endsWith("/overview")
      ? {
          runs_by_status: {},
          dead_letters_open: 0,
          undispatched_outbox: 0,
          emails_pending: 4,
          emails_failed_7d: 2,
          liveness: {},
          dispatch_disabled: false,
        }
      : [],
  }));
  render(<Background writable />);
  const card = (await screen.findByText("Emails given up (7 days)")).closest(".card") as HTMLElement;
  expect(card.textContent).toContain("2");
  expect(card.textContent).toContain("4 waiting to be sent");
  expect(card.className).toContain("accent-red");
});
it("names the job outcome on job scam flags", async () => {
  api.mockImplementation(async (path: string) => ({
    data: path.startsWith("/moderation/risk-flags")
      ? [
          {
            id: "j",
            target_type: "JOB",
            target_id: "job",
            rule: "job_scam",
            reason: "Scam score 60: asks applicants to pay. Hidden until reviewed.",
            status: "OPEN",
            created_at: now,
            target_label: "Data entry",
          },
        ]
      : [],
  }));
  render(<Moderation writable />);
  fireEvent.click(await screen.findByRole("button", { name: /Risk flags/ }));
  expect(await screen.findByRole("button", { name: "Confirmed: keep hidden" })).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Not a scam: show job" }));
  await confirm();
  await waitFor(() =>
    expect(api).toHaveBeenCalledWith("/moderation/risk-flags/j", {
      method: "PATCH",
      json: expect.objectContaining({ status: "DISMISSED" }),
    }),
  );
});

it("keeps internal notes separate from replies and preserves the unsent draft", async () => {
  const ticket = {
    id: "t", subject: "Profile help", category: "ACCOUNT", severity: "NORMAL",
    status: "OPEN", created_at: now, sla_due_at: now,
  };
  api.mockImplementation(async (path: string) => ({
    data: path.endsWith("/t") ? { ticket, messages: [] } : [ticket],
  }));
  render(<Support writable meId="staff" />);
  fireEvent.click(await screen.findByRole("button", { name: ticket.subject }));
  const toggle = await screen.findByRole("checkbox", { name: /Internal note/ });
  fireEvent.click(toggle);
  fireEvent.change(screen.getByLabelText("Internal note for staff"), { target: { value: "Staff only" } });
  fireEvent.click(toggle);
  const reply = screen.getByLabelText<HTMLTextAreaElement>("Reply");
  expect(reply.value).toBe("");
  fireEvent.change(reply, { target: { value: "Open settings" } });
  fireEvent.click(screen.getByText("Send reply"));
  await screen.findByText("Reply sent.");
  expect(api).toHaveBeenCalledWith("/admin/support/tickets/t/messages", {
    method: "POST", json: { body: "Open settings", internal: false },
  });
  fireEvent.click(toggle);
  expect(screen.getByLabelText<HTMLTextAreaElement>("Internal note for staff").value).toBe("Staff only");
});

it("distinguishes revoking a verified credential from rejecting a new request", async () => {
  api.mockImplementation(async (path: string) => ({
    data: path.includes("company-proofs") ? [] : [
      { id: "v", user_id: "member", verification_type: "EDUCATION", status: "VERIFIED", created_at: now },
    ],
  }));
  render(<Verifications writable />);
  fireEvent.click(await screen.findByRole("button", { name: "Revoke" }));
  await confirm("Evidence expired", "Revoke Education for member?");
  expect(await screen.findByText("Revoked: Education for member. The member is told.")).toBeTruthy();
  expect(api).toHaveBeenCalledWith("/trust/verifications/v/review", {
    method: "PATCH",
    json: { status: "REJECTED", verifier_notes: "Evidence expired" },
  });
});

it("lets staff expand review notes and search by the displayed member ID", async () => {
  api.mockImplementation(async (path: string) => ({
    data: path.includes("company-proofs") ? [] : [
      { id: "v", user_id: "member-42", verification_type: "EDUCATION", status: "REJECTED",
        verifier_notes: "Document expired", created_at: now },
    ],
  }));
  render(<Verifications writable />);
  fireEvent.change(await screen.findByRole("searchbox"), { target: { value: "member-42" } });
  const toggle = screen.getByText("Review notes");
  fireEvent.click(toggle);
  expect(screen.getByText("Document expired").closest("details")?.open).toBe(true);
  fireEvent.click(toggle);
  expect(toggle.closest("details")?.open).toBe(false);
});
