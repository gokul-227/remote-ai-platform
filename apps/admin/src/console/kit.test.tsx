import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { Drawer, fmt, Pager, ReasonDialog, RowMenu, State } from "./kit";

vi.mock("@/lib/client", () => ({ api: vi.fn(), ApiError: class extends Error {} }));
afterEach(cleanup);

it("keeps row actions behind the … menu and closes it after a pick", () => {
  const pick = vi.fn();
  render(
    <RowMenu label="Actions for a@b.c">
      <button className="menu-item" onClick={pick}>
        Suspend
      </button>
    </RowMenu>,
  );
  expect(screen.queryByRole("button", { name: "Suspend" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Actions for a@b.c" }));
  fireEvent.click(screen.getByRole("button", { name: "Suspend" }));
  expect(pick).toHaveBeenCalledOnce();
  expect(screen.queryByRole("group")).toBeNull();
});

it("pages with a range and disables Next on a short page", () => {
  const onPage = vi.fn();
  render(<Pager page={1} size={50} count={10} onPage={onPage} />);
  expect(screen.getByText("51–60")).toBeTruthy();
  expect((screen.getByRole("button", { name: "Next" }) as HTMLButtonElement).disabled).toBe(true);
  fireEvent.click(screen.getByRole("button", { name: "Previous" }));
  expect(onPage).toHaveBeenCalledWith(0);
});

it("shows an empty state with a next step", () => {
  render(<State empty emptyTitle="No tickets" emptyHint="Pick another filter." />);
  expect(screen.getByText("No tickets")).toBeTruthy();
  expect(screen.getByText("Pick another filter.")).toBeTruthy();
});

it("shows a plain error with a working retry action", () => {
  const retry = vi.fn();
  render(<State error="Could not load records." retry={retry} />);
  expect(screen.getByRole("alert").textContent).toContain("Could not load records.");
  fireEvent.click(screen.getByRole("button", { name: "Retry" }));
  expect(retry).toHaveBeenCalledOnce();
});

it("uses a dash for unavailable dashboard values", () => {
  expect(fmt(undefined)).toBe("–");
  expect(fmt(Number.NaN)).toBe("–");
});

it("names the confirmation target and closes with Escape", () => {
  const cancel = vi.fn();
  const opener = document.createElement("button");
  document.body.append(opener);
  opener.focus();
  const view = render(
    <ReasonDialog
      title="Suspend member@example.test?"
      confirmWord="member@example.test"
      danger
      onCancel={cancel}
      onConfirm={vi.fn(async () => {})}
    />,
  );
  const dialog = screen.getByRole("dialog", { name: "Suspend member@example.test?" });
  expect(dialog.textContent).toContain("member@example.test");
  fireEvent.keyDown(dialog, { key: "Escape" });
  expect(cancel).toHaveBeenCalledOnce();
  view.unmount();
  expect(document.activeElement).toBe(opener);
  opener.remove();
});

it("supports keyboard row actions and restores focus on Escape", () => {
  render(
    <RowMenu label="Actions">
      <button>First</button>
      <button disabled>Unavailable</button>
      <button>Last</button>
    </RowMenu>,
  );
  const trigger = screen.getByRole("button", { name: "Actions" });
  fireEvent.click(trigger);
  expect(document.activeElement).toBe(screen.getByRole("button", { name: "First" }));
  fireEvent.keyDown(document.activeElement!, { key: "ArrowDown" });
  expect(document.activeElement).toBe(screen.getByRole("button", { name: "Last" }));
  fireEvent.keyDown(document.activeElement!, { key: "Escape" });
  expect(screen.queryByRole("group")).toBeNull();
  expect(document.activeElement).toBe(trigger);
});

it("keeps Previous available after an empty last page and never shows an inverted range", () => {
  render(<Pager page={2} size={50} count={0} onPage={vi.fn()} />);
  expect(screen.getByText("0–0")).toBeTruthy();
  expect((screen.getByRole("button", { name: "Previous" }) as HTMLButtonElement).disabled).toBe(false);
});

it("traps drawer focus and restores it on close", () => {
  const opener = document.createElement("button");
  document.body.append(opener);
  opener.focus();
  const close = vi.fn();
  const view = render(
    <Drawer title="Details" onClose={close}>
      <button>Last action</button>
    </Drawer>,
  );
  const first = screen.getByRole("button", { name: "Close" });
  const last = screen.getByRole("button", { name: "Last action" });
  expect(document.activeElement).toBe(first);
  fireEvent.keyDown(first, { key: "Tab", shiftKey: true });
  expect(document.activeElement).toBe(last);
  fireEvent.keyDown(last, { key: "Tab" });
  expect(document.activeElement).toBe(first);
  fireEvent.keyDown(first, { key: "Escape" });
  expect(close).toHaveBeenCalledOnce();
  view.unmount();
  expect(document.activeElement).toBe(opener);
  opener.remove();
});
