import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useRef } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

// Regressions found while reviewing every console screen with populated data (January 2027).

const { api } = vi.hoisted(() => ({ api: vi.fn() }));
vi.mock("@/lib/client", () => ({ api, ApiError: class extends Error {} }));

import { actionLabel, useHeadActionSpace } from "./kit";
import { RecentActivity } from "./modules";
import { StaffRoles } from "./staff";

function serve(routes: Record<string, unknown>) {
  api.mockImplementation(async (path: string) => {
    const hit = Object.keys(routes)
      .filter((k) => path.startsWith(k))
      .sort((a, b) => b.length - a.length)[0];
    const data = hit ? routes[hit] : [];
    return { data, total: Array.isArray(data) ? data.length : null };
  });
}
beforeEach(() => {
  api.mockReset();
});
afterEach(cleanup);

it("names recorded actions in plain words and keeps a readable fallback", () => {
  expect(actionLabel("admin.user.status")).toBe("Changed account access");
  expect(actionLabel("staff.roles.update")).toBe("Changed staff roles");
  expect(actionLabel("admin.something_new")).toBe("Something new");
  expect(actionLabel(null)).toBe("—");
});

it("shows plain action words in the dashboard's recent activity", async () => {
  serve({
    "/admin/audit-events": [
      {
        id: "a1",
        actor_id: "s2",
        actor_role: "ADMIN",
        actor_name: "Jordan Lee",
        action: "admin.moderation.decision",
        resource_type: "report",
        resource_id: "r1",
        resource_label: "Post by a member",
        payload: {},
        created_at: new Date().toISOString(),
      },
    ],
  });
  render(<RecentActivity />);
  expect(await screen.findByText("Decided a report")).toBeTruthy();
  expect(screen.queryByText(/Admin moderation decision/)).toBeNull();
});

it("confirms staff role changes with the person's name and plain role names", async () => {
  serve({
    "/admin/me/permissions": { roles: ["super_admin"], implicit_super_admin: false },
    "/admin/staff-roles": [
      { user_id: "s2", email: "jordan.lee@example.test", full_name: "Jordan Lee", is_active: true, roles: ["support"], implicit: false },
    ],
  });
  render(<StaffRoles writable meId="self" />);
  fireEvent.click(await screen.findByRole("button", { name: "Actions for jordan.lee@example.test" }));
  fireEvent.click(screen.getByRole("button", { name: "Change roles" }));
  fireEvent.click(screen.getByRole("checkbox", { name: /Ops admin/i }));
  fireEvent.click(screen.getByRole("button", { name: "Continue" }));
  const title = await screen.findByText(/Set roles for Jordan Lee/);
  expect(title.textContent).toContain("jordan.lee@example.test");
  expect(title.textContent).toMatch(/Support, Ops admin/i);
  expect(title.textContent).not.toContain("ops_admin");
});

function Head({ floating }: { floating: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  useHeadActionSpace(ref);
  return (
    <div ref={ref}>
      <div className="page-head">
        <div className="page-head-copy">Description</div>
      </div>
      <div className="page">
        <section>
          <div className="module-head" style={{ position: floating ? "absolute" : "static" }}>
            <h2>Title</h2>
            <button>Action</button>
          </div>
        </section>
      </div>
    </div>
  );
}

it("reserves room in the page header for actions that float beside the description", async () => {
  const rect = vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({ width: 260 } as DOMRect);
  const { container, rerender } = render(<Head floating />);
  const copy = container.querySelector<HTMLElement>(".page-head-copy")!;
  await waitFor(() => expect(copy.style.paddingRight).toBe("276px"));
  rerender(<Head floating={false} />);
  await act(async () => {
    window.dispatchEvent(new Event("resize"));
    await new Promise((r) => setTimeout(r, 30));
  });
  expect(copy.style.paddingRight).toBe("");
  rect.mockRestore();
});
