import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import api from "@/lib/api";
import { Files } from "./FilesApp";

vi.mock("@/lib/auth", () => ({ useAuth: () => ({ user: { id: "owner" } }) }));
vi.mock("@/lib/api", () => ({ default: { patch: vi.fn(), delete: vi.fn(), post: vi.fn() } }));
vi.mock("../live", () => ({
  timeAgo: () => "",
  useApi: (path: string, params?: { trash?: boolean }) => ({
    data:
      path === "/files"
        ? ["A.txt", "B.txt"].map((name) => ({
            id: name,
            name,
            kind: "file",
            owner_id: "owner",
            size: 5,
            mime: "text/plain",
          }))
        : path === "/documents"
          ? [{ id: "doc", title: "Report", kind: "DOC", my_role: params?.trash ? "OWNER" : "VIEW", preview: { lines: [{ text: "First line" }] } }]
          : path === "/files/quota"
            ? null
            : [],
    reload: vi.fn(),
  }),
}));

it("renames a file inline, preserving its extension selection and cancelling with Escape", async () => {
  render(<Files />);
  fireEvent.click(screen.getByRole("button", { name: "Recents" }));
  const file = () => screen.getByRole("button", { name: "A.txt" });
  fireEvent.keyDown(file(), { key: "F2" });
  const input = screen.getByRole("textbox", { name: "Name" }) as HTMLInputElement;
  expect(input.selectionEnd).toBe(1);
  fireEvent.keyDown(input, { key: "Escape" });
  expect(api.patch).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Actions for A.txt" }));
  fireEvent.click(screen.getByRole("menuitem", { name: /Rename/ }));
  const next = screen.getByRole("textbox", { name: "Name" });
  await waitFor(() => expect(next).toHaveFocus());
  fireEvent.change(next, { target: { value: "C.txt" } });
  fireEvent.keyDown(next, { key: "Enter" });
  await waitFor(() => expect(api.patch).toHaveBeenCalledWith("/files/A.txt", { name: "C.txt" }));
  expect(api.patch).toHaveBeenCalledTimes(1);
});

it("previews a view-only document and keeps rename unavailable", () => {
  render(<Files />);
  fireEvent.click(screen.getByRole("button", { name: "Recents" }));
  fireEvent.keyDown(screen.getByRole("button", { name: "Report" }), { key: "F2" });
  expect(screen.queryByRole("textbox", { name: "Name" })).toBeNull();
  fireEvent.keyDown(screen.getByRole("button", { name: "Report" }), { key: " " });
  expect(within(screen.getByRole("dialog")).getByText("First line")).toBeInTheDocument();
});

it("reverses the list and selects several files without modifier keys", () => {
  render(<Files />);
  fireEvent.click(screen.getByRole("button", { name: "Recents" }));
  fireEvent.click(screen.getByRole("radio", { name: "List" }));
  fireEvent.click(screen.getByRole("button", { name: "Name" }));
  expect(screen.getAllByRole("row")[1]).toHaveTextContent("A.txt");
  fireEvent.click(screen.getByRole("button", { name: "Name" }));
  expect(screen.getAllByRole("row")[1]).toHaveTextContent("Report");
  fireEvent.click(screen.getByRole("button", { name: "Select multiple items" }));
  for (const name of ["A.txt", "B.txt"]) fireEvent.click(screen.getByRole("button", { name }));
  expect(screen.getByRole("status")).toHaveTextContent("2 of 3 selected");
});

it("restores a native document from Trash through its owner endpoint", async () => {
  render(<Files />);
  fireEvent.click(screen.getByRole("button", { name: "Trash" }));
  fireEvent.click(screen.getByRole("button", { name: "Actions for Report" }));
  fireEvent.click(screen.getByRole("menuitem", { name: "Restore" }));
  await waitFor(() => expect(api.post).toHaveBeenCalledWith("/documents/doc/restore"));
});
