import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import api from "@/lib/api";
import { MakeTask } from "./MakeTask";

vi.mock("@/lib/api", () => ({ default: { post: vi.fn() }, extractErrorMessage: () => "Try again" }));
vi.mock("./live", () => ({
  useApi: () => ({ data: [{ id: "board", title: "Launch" }] }),
  goRoute: vi.fn(),
}));

it("keeps edits after a failed save and shares only the reviewed text on retry", async () => {
  vi.mocked(api.post).mockRejectedValueOnce(new Error("offline"));
  render(<MakeTask from="Sender" where="#team" text="Original message" onClose={vi.fn()} />);
  const field = screen.getByLabelText("Description");
  expect(field).toHaveValue("From Sender in #team\n\nOriginal message");
  fireEvent.change(field, { target: { value: "Approved excerpt" } });
  fireEvent.change(screen.getByLabelText("Task"), { target: { value: "Review" } });
  const save = screen.getByRole("button", { name: "Make task" });
  fireEvent.click(save);
  await screen.findByRole("alert");
  expect(field).toHaveValue("Approved excerpt");
  fireEvent.click(save);
  await screen.findByText("Open the board");
  expect(api.post).toHaveBeenLastCalledWith("/projects/tasks", {
    project_id: "board",
    title: "Review",
    description: "Approved excerpt",
  });
});
