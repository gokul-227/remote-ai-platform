import { renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

const post = vi.fn((_path: string, _body: unknown) => Promise.reject(new Error("offline")));
vi.mock("@/lib/api", () => ({ default: { post: (path: string, body: unknown) => post(path, body) } }));
import { useTrackView } from "./Analytics";

describe("view beacon", () => {
  it("sends one view per item and never throws when the API fails", () => {
    renderHook(() => useTrackView("job", "j1"));
    renderHook(() => useTrackView("job", "j1"));
    renderHook(() => useTrackView("profile", "p1"));
    renderHook(() => useTrackView("post", null));
    expect(post).toHaveBeenCalledTimes(2);
    expect(post).toHaveBeenCalledWith("/analytics/views", { kind: "job", target_id: "j1" });
  });
});
