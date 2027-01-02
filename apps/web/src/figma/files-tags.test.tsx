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
  fireEvent.click(screen.getByRole("radio", { name: "green" }));
  fireEvent.click(screen.getByText("Another tag"));
  fireEvent.click(screen.getByLabelText("Remove tag 2"));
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
  fireEvent.click(screen.getByText("Another tag"));
  fireEvent.change(screen.getByLabelText("Tag 2 name"), { target: { value: "client" } });
  fireEvent.click(screen.getByText("Save tags"));
  expect(screen.getByRole("alert")).toHaveTextContent("unique");
  expect(put).not.toHaveBeenCalled();
  fireEvent.click(screen.getByLabelText("Remove tag 2"));
  fireEvent.click(screen.getByText("Save tags"));
  expect(await screen.findByRole("alert")).toHaveTextContent("Couldn’t save tags");
  expect(close).not.toHaveBeenCalled();
  expect(screen.getByLabelText("Tag 1 name")).toHaveValue("Client");
});
const select = (name: string) => fireEvent.click(screen.getByRole("button", { name }), { detail: 1 });

it("lets only the owner edit tags, and filters by a tag on the server", async () => {
  render(<Files />);
  expect(await screen.findByRole("button", { name: "Brief" })).toHaveAttribute(
    "aria-description",
    expect.stringContaining("Tags: Client"),
  );
  expect(screen.getByRole("button", { name: "Edit tags" })).toBeDisabled();
  select("Shared brief");
  expect(screen.getByRole("button", { name: "Edit tags" })).toBeDisabled();
  select("Brief");
  expect(screen.getByRole("button", { name: "Edit tags" })).toBeEnabled();
  fireEvent.click(screen.getByRole("button", { name: "Tag Client" }));
  await waitFor(() =>
    expect(get).toHaveBeenCalledWith("/files", { params: { view: "mine", sort: "name", tag: "Client" } }),
  );
});
it("lists Docs, Sheets and Slides next to uploads, but not shared ones in My files", async () => {
  const doc = { kind: "DOC", version: 1, updated_at: "2026-11-02", owner_id: "owner", preview: { lines: [] } };
  get.mockImplementation((path: string) =>
    Promise.resolve({
      data:
        path === "/files"
          ? [node]
          : path === "/documents"
            ? [
                { ...doc, id: "d1", title: "Launch notes", my_role: "OWNER" },
                { ...doc, id: "d2", title: "Someone else’s", my_role: "VIEW" },
              ]
            : [],
    }),
  );
  render(<Files />);
  expect(await screen.findByRole("button", { name: "Launch notes" })).toBeVisible();
  expect(screen.getByRole("button", { name: "Brief" })).toBeVisible();
  expect(screen.queryByRole("button", { name: "Someone else’s" })).not.toBeInTheDocument();
});
it("offers only allowed actions in the menu", async () => {
  render(<Files />);
  await screen.findByRole("button", { name: "Brief" });
  fireEvent.contextMenu(screen.getByRole("button", { name: "Shared brief" }));
  const menu = screen.getByRole("menu", { name: "Shared brief" });
  expect(within(menu).getByRole("menuitem", { name: /^Rename/ })).toBeVisible();
  expect(within(menu).queryByRole("menuitem", { name: "Tags…" })).not.toBeInTheDocument();
  fireEvent.keyDown(menu, { key: "Escape" });
  expect(screen.queryByRole("menu")).not.toBeInTheDocument();
});
it("allows removing every tag", async () => {
  render(<FileTagsEditor node={node} onClose={vi.fn()} onChanged={vi.fn()} />);
  fireEvent.click(screen.getByLabelText("Remove tag 1"));
  fireEvent.click(screen.getByText("Save tags"));
  await waitFor(() => expect(put).toHaveBeenCalledWith("/files/node/tags", { tags: [] }));
});

it.each(["List", "Columns", "Gallery"])("keeps tags editable in the %s view", async (mode) => {
  render(<Files />);
  await screen.findByRole("button", { name: "Brief" });
  fireEvent.click(screen.getByRole("radio", { name: mode }));
  fireEvent.click(await screen.findByRole("button", { name: "Brief" }), { detail: 1 });
  fireEvent.click(screen.getByRole("button", { name: "Edit tags" }));
  expect(screen.getByRole("dialog")).toBeVisible();
  expect(screen.getByLabelText("Tag 1 name")).toHaveValue("Client");
});
