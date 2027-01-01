import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { useOutboundApply } from "./useOutboundApply";

const post = vi.hoisted(() => vi.fn().mockResolvedValue({}));
vi.mock("@/lib/api", () => ({ default: { post } }));

function Example() {
  const { openExternal, prompt } = useOutboundApply(vi.fn());
  return <><button onClick={() => openExternal("1", "Writer", "https://example.org")}>Open</button>{prompt}</>;
}

it("asks on return and confirms separately from opening", async () => {
  const open = vi.spyOn(window, "open").mockReturnValue(null);
  render(<Example />);
  fireEvent.click(screen.getByText("Open"));
  expect(post).toHaveBeenCalledWith("/applications/external/1");
  fireEvent.focus(window);
  fireEvent.click(await screen.findByText("Yes"));
  await waitFor(() => expect(post).toHaveBeenCalledWith("/applications/external/1?answer=yes"));
  open.mockRestore();
});
