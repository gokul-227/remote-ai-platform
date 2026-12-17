import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { ProfilePages, useProfileDirectory } from "./ProfileDirectory";

const query = vi.hoisted(() => vi.fn());
vi.mock("./live", () => ({ useApi: query }));
vi.mock("@/lib/auth", () => ({ useAuth: () => ({ user: null }) }));

function Directory({ term }: { term: string }) {
  const directory = useProfileDirectory(term);
  return <ProfilePages directory={directory} />;
}

it("retains earlier profiles, retries a failed page and resets on keyword search", () => {
  const reload = vi.fn();
  let failed = true;
  query.mockImplementation((path, { skip }) => {
    if (path.endsWith("search")) return { data: [], total: 0 };
    if (!skip) return { data: Array.from({ length: 100 }, (_, id) => ({ id })), total: 101 };
    return failed ? { error: true, reload } : { data: [{ id: 100 }], total: 101 };
  });
  const view = render(<Directory term="" />);
  fireEvent.click(screen.getByText("Load more profiles"));
  expect(query).toHaveBeenLastCalledWith("/engineers", { limit: 100, skip: 100 });
  fireEvent.click(screen.getByText("Retry"));
  expect(reload).toHaveBeenCalledOnce();
  failed = false;
  view.rerender(<Directory term="" />);
  expect(screen.getByText(/101 of 101/)).toBeTruthy();
  expect(screen.queryByRole("button")).toBeNull();
  view.rerender(<Directory term="design" />);
  expect(query).toHaveBeenLastCalledWith("/engineers/search", { query: "design", skip: 0, limit: 100 });
  expect(screen.getByText(/0 of 0/)).toBeTruthy();
});
