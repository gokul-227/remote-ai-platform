import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { sure, SureHost } from "./sure";

beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function () {
    this.setAttribute("open", "");
  };
});
afterEach(() => vi.restoreAllMocks());

const ask = async () => {
  let said: Promise<boolean>;
  await act(async () => {
    said = sure("Delete “Plan”?", "Delete", "It cannot come back.");
  });
  return said!;
};

it("says yes only for the named button", async () => {
  render(<SureHost />);
  let said: Promise<boolean> | undefined;
  act(() => void (said = sure("Delete “Plan”?", "Delete", "It cannot come back.")));
  expect(screen.getByRole("dialog", { name: "Delete “Plan”?" })).toHaveTextContent("It cannot come back.");
  fireEvent.click(screen.getByRole("button", { name: "Delete" }));
  await expect(said).resolves.toBe(true);
  act(() => void (said = sure("Leave?", "Leave")));
  fireEvent.click(screen.getByRole("button", { name: "Keep as it is" }));
  await expect(said).resolves.toBe(false);
  expect(screen.queryByRole("dialog")).toBeNull();
});

it("keeps Escape away from the window underneath", async () => {
  const under = vi.fn();
  document.addEventListener("keydown", under);
  render(<SureHost />);
  let said: Promise<boolean> | undefined;
  act(() => void (said = sure("Leave?", "Leave")));
  fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
  expect(under).not.toHaveBeenCalled();
  fireEvent(screen.getByRole("dialog"), new Event("cancel", { cancelable: true }));
  await expect(said).resolves.toBe(false);
  document.removeEventListener("keydown", under);
});

it("lets the browser ask when the window is not on the page", async () => {
  const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
  await expect(ask()).resolves.toBe(true);
  expect(confirm).toHaveBeenCalledWith("Delete “Plan”? It cannot come back.");
});
