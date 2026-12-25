import { fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ post: vi.fn() }));
vi.mock("@/lib/api", () => ({
  default: { post: mocks.post },
  extractErrorMessage: (e: { response?: { data?: { detail?: string } } }, fallback: string) =>
    e?.response?.data?.detail ?? fallback,
}));
import { CoverDraftButton } from "./CoverDraft";

function Form({ start = "" }: { start?: string }) {
  const [note, setNote] = useState(start);
  return (
    <>
      <textarea aria-label="Cover note" value={note} onChange={(e) => setNote(e.target.value)} />
      <CoverDraftButton jobId="j1" hasText={!!note.trim()} onDraft={setNote} />
    </>
  );
}

beforeEach(() => {
  mocks.post.mockReset();
});

describe("Draft with AI", () => {
  it("fills the cover note for editing and lists what to check", async () => {
    mocks.post.mockResolvedValue({
      data: { text: "I build Python services.", prompt_version: "1", check: ["adds the number 10"] },
    });
    render(<Form />);
    fireEvent.click(screen.getByRole("button", { name: "Draft with AI" }));
    expect(await screen.findByDisplayValue("I build Python services.")).toBeInTheDocument();
    expect(mocks.post).toHaveBeenCalledWith("/applications/jobs/j1/draft");
    expect(screen.getByRole("status")).toHaveTextContent("Check before sending: the draft adds the number 10.");
  });

  it("asks before replacing what the member wrote, and shows errors", async () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    render(<Form start="My own words" />);
    fireEvent.click(screen.getByRole("button", { name: "Draft with AI" }));
    expect(confirm).toHaveBeenCalled();
    expect(mocks.post).not.toHaveBeenCalled();

    confirm.mockReturnValue(true);
    mocks.post.mockImplementation(() =>
      Promise.reject({ response: { data: { detail: "You’ve used your AI calls." } } }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Draft with AI" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("You’ve used your AI calls.");
    expect(screen.getByDisplayValue("My own words")).toBeInTheDocument();
    confirm.mockRestore();
  });
});

it("does not submit the application form it sits in", async () => {
  mocks.post.mockResolvedValue({ data: { text: "Draft", prompt_version: "1", check: [] } });
  const submit = vi.fn((e: { preventDefault: () => void }) => e.preventDefault());
  render(
    <form onSubmit={submit}>
      <Form />
    </form>,
  );
  fireEvent.click(screen.getByRole("button", { name: "Draft with AI" }));
  expect(await screen.findByDisplayValue("Draft")).toBeInTheDocument();
  expect(submit).not.toHaveBeenCalled();
});
