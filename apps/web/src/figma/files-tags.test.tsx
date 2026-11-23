import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
const { put, get } = vi.hoisted(() => ({ put: vi.fn(), get: vi.fn() }));
vi.mock("@/lib/api", () => ({ default: { put, get }, extractErrorMessage: () => "Couldn’t save tags." }));
vi.mock("@/lib/auth", () => ({ useAuth: () => ({ user: { id: "owner" } }) }));
vi.mock("./rap_office", () => ({ Office: () => null }));
import { Files, FileTagsEditor } from "./rap_files";
const node = {
  id: "node",
  name: "Brief",
  owner_id: "owner",
  parent_id: null,
  project_id: null,
  company_id: null,
  kind: "file" as const,
  mime: "text/plain",
  size: 10,
  current_version: 1,
  trashed_at: null,
  updated_at: "2026-11-01",
  starred: false,
  role: "owner",
  tags: [{ name: "Client", color: "blue" as const }],
};
beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  put.mockResolvedValue({ data: [] });
  get.mockImplementation((path: string) =>
    Promise.resolve({
      data:
        path === "/files"
          ? [node, { ...node, id: "shared", name: "Shared brief", owner_id: "other", role: "editor", tags: [] }]
          : path === "/files/tags"
            ? ["Client"]
            : [],
    }),
  );
});
it("edits names and colours, adds and removes tags, and persists the replacement", async () => {
  const changed = vi.fn(),
    close = vi.fn();
  render(<FileTagsEditor node={node} onClose={close} onChanged={changed} />);
  fireEvent.change(screen.getByLabelText("Tag 1 name"), { target: { value: " Ready " } });
  fireEvent.change(screen.getByLabelText("Tag 1 colour"), { target: { value: "green" } });
  fireEvent.click(screen.getByText("Add tag"));
  fireEvent.click(screen.getByText("Remove tag 2"));
  fireEvent.click(screen.getByText("Save tags"));
  await waitFor(() =>
    expect(put).toHaveBeenCalledWith("/files/node/tags", { tags: [{ name: "Ready", color: "green" }] }),
  );
  expect(changed).toHaveBeenCalledOnce();
  expect(close).toHaveBeenCalledOnce();
});
it("validates duplicates and retains unsaved edits after API failure", async () => {
  const close = vi.fn();
  put.mockRejectedValue(new Error("offline"));
  render(<FileTagsEditor node={node} onClose={close} onChanged={vi.fn()} />);
  fireEvent.click(screen.getByText("Add tag"));
  fireEvent.change(screen.getByLabelText("Tag 2 name"), { target: { value: "client" } });
  fireEvent.click(screen.getByText("Save tags"));
  expect(screen.getByRole("alert")).toHaveTextContent("unique");
  expect(put).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText("Remove tag 2"));
  fireEvent.click(screen.getByText("Save tags"));
  expect(await screen.findByRole("alert")).toHaveTextContent("Couldn’t save tags");
  expect(close).not.toHaveBeenCalled();
  expect(screen.getByLabelText("Tag 1 name")).toHaveValue("Client");
});
it("integrates owner-only editing, badges and server filtering in Files", async () => {
  render(<Files />);
  expect(await screen.findByText("Client", { selector: "span" })).toBeVisible();
  expect(screen.getByRole("button", { name: "Edit tags for Brief" })).toBeVisible();
  expect(screen.queryByRole("button", { name: "Edit tags for Shared brief" })).not.toBeInTheDocument();
  fireEvent.change(screen.getByLabelText("Filter by tag"), { target: { value: "Client" } });
  await waitFor(() =>
    expect(get).toHaveBeenCalledWith("/files", { params: { view: "mine", sort: "name", tag: "Client" } }),
  );
});
it("allows removing every tag", async () => {
  render(<FileTagsEditor node={node} onClose={vi.fn()} onChanged={vi.fn()} />);
  fireEvent.click(screen.getByText("Remove tag 1"));
  fireEvent.click(screen.getByText("Save tags"));
  await waitFor(() => expect(put).toHaveBeenCalledWith("/files/node/tags", { tags: [] }));
});

it.each(["Icons", "Columns", "Gallery"])("keeps tags editable in the %s view", async (mode) => {
  render(<Files />);
  await screen.findByRole("button", { name: "Edit tags for Brief" });
  fireEvent.click(screen.getByRole("radio", { name: mode }));
  const tiles = within(screen.getByRole("list", { name: "My files" }));
  expect(tiles.getByText("Client", { selector: "span" })).toBeVisible();
  fireEvent.click(tiles.getByRole("button", { name: "Edit tags for Brief" }));
  expect(screen.getByRole("dialog")).toBeVisible();
  expect(screen.getByLabelText("Tag 1 name")).toHaveValue("Client");
});
