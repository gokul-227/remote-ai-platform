import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { Background, cronWords } from "./background";
import { Chips, compareValues, useSort } from "./kit";
import { FailingJobs, RecentActivity } from "./modules";

const { api } = vi.hoisted(() => ({ api: vi.fn() }));
vi.mock("@/lib/client", () => ({ api, ApiError: class extends Error {} }));
beforeEach(() => {
  api.mockReset();
});
afterEach(cleanup);

function Sortable() {
  const rows = [
    { n: 10, t: "b" },
    { n: null, t: "c" },
    { n: 9, t: "a" },
  ];
  const sort = useSort(rows, { n: (r) => r.n });
  return (
    <table>
      <thead>
        <tr>{sort.th("n", "Count")}</tr>
      </thead>
      <tbody>
        {sort.sorted.map((r) => (
          <tr key={r.t}>
            <td>{r.t}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

it("sorts by a column both ways, keeps blanks last, then returns to the API's order", () => {
  render(<Sortable />);
  const order = () => screen.getAllByRole("cell").map((c) => c.textContent);
  const header = screen.getByRole("columnheader", { name: "Count" });
  const button = within(header).getByRole("button");
  expect(order()).toEqual(["b", "c", "a"]);
  fireEvent.click(button);
  expect(order()).toEqual(["a", "b", "c"]);
  expect(header.getAttribute("aria-sort")).toBe("ascending");
  fireEvent.click(button);
  expect(order()).toEqual(["b", "a", "c"]);
  expect(header.getAttribute("aria-sort")).toBe("descending");
  fireEvent.click(button);
  expect(order()).toEqual(["b", "c", "a"]);
  expect(compareValues("item 10", "item 9")).toBeGreaterThan(0);
});

it("filter chips report the pressed choice and its count", () => {
  const pick = vi.fn();
  render(
    <Chips
      label="Show"
      value="all"
      onChange={pick}
      options={[
        ["all", "All", 12],
        ["bad", "Failed", 0],
      ]}
    />,
  );
  expect(screen.getByRole("button", { name: /All/ }).getAttribute("aria-pressed")).toBe("true");
  fireEvent.click(screen.getByRole("button", { name: /Failed/ }));
  expect(pick).toHaveBeenCalledWith("bad");
});

it("says simple schedules in plain words and leaves the rest as written", () => {
  expect(cronWords("5 */6 * * *")).toBe("Every 6 hours at :05");
  expect(cronWords("47 * * * *")).toBe("Every hour at :47");
  expect(cronWords("30 2 * * *")).toBe("Daily at 02:30 UTC");
  expect(cronWords("0 9 * * 1")).toBeNull();
  expect(cronWords("*/5 * * * *")).toBeNull();
});

const source = {
  name: "example",
  enabled: true,
  cron: "0 * * * *",
  max_per_run: 100,
  permission_confirmed: true,
  consecutive_failures: 2,
  last_error: "Timed out",
  last_success_at: null,
};

it("changes an import schedule through the reason dialog, only once the value differs", async () => {
  api.mockImplementation(async (path: string) => ({
    data: path.endsWith("/overview")
      ? { runs_by_status: {}, dead_letters_open: 0, undispatched_outbox: 0, liveness: {}, dispatch_disabled: false }
      : path.endsWith("/sources")
        ? [source]
        : [],
  }));
  render(<Background writable />);
  fireEvent.click(await screen.findByRole("button", { name: "Actions for example" }));
  fireEvent.click(screen.getByRole("button", { name: "Schedule" }));
  const dialog = screen.getByRole("dialog", { name: "Change schedule for example" });
  const confirm = within(dialog).getByRole("button", { name: "Confirm" }) as HTMLButtonElement;
  fireEvent.change(within(dialog).getByLabelText(/Reason/), { target: { value: "Fewer runs" } });
  expect(confirm.disabled).toBe(true);
  fireEvent.change(within(dialog).getByLabelText(/Cron schedule/), { target: { value: "0 */2 * * *" } });
  fireEvent.click(confirm);
  await waitFor(() =>
    expect(api).toHaveBeenCalledWith("/admin/background/sources/example", {
      method: "PATCH",
      json: { reason: "Fewer runs", cron: "0 */2 * * *" },
    }),
  );
});

it("lists failing jobs from the API, and only claims none when both answers arrived", async () => {
  api.mockImplementation(async (path: string) => ({ data: path.endsWith("/sources") ? [source] : [] }));
  const { unmount } = render(<FailingJobs />);
  expect(await screen.findByText("example import")).toBeTruthy();
  expect(screen.getByText("Timed out")).toBeTruthy();
  unmount();

  api.mockImplementation(async (path: string) => {
    if (path.endsWith("/sources")) throw new Error("down");
    return { data: [] };
  });
  render(<FailingJobs />);
  expect(await screen.findByRole("alert")).toBeTruthy();
  expect(screen.queryByText("No failing jobs")).toBeNull();
});

it("shows the latest audit entries on the dashboard", async () => {
  api.mockResolvedValue({
    data: [
      {
        id: "1",
        actor_id: "s",
        actor_role: "ADMIN",
        action: "admin.user.role",
        resource_type: "user",
        resource_id: "u",
        payload: {},
        created_at: new Date().toISOString(),
      },
    ],
  });
  render(<RecentActivity />);
  expect(await screen.findByText("Changed account type")).toBeTruthy();
  expect(screen.getByText("Staff · User")).toBeTruthy();
});
