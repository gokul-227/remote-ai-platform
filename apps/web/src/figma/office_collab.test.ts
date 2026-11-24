import { act, renderHook, waitFor } from "@testing-library/react";
import api from "@/lib/api";
vi.mock("@/lib/api", () => ({ default: { post: vi.fn() } }));
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  COLLAB_COLORS,
  collabColor,
  linkFor,
  linkFromHash,
  rememberDocLink,
  rememberPendingDocLink,
  takePendingDocLink,
  remoteDecorations,
  shareUrl,
  useCollabPresence,
} from "./office_collab";

const ID = "11111111-2222-3333-4444-555555555555";

describe("office collaboration helpers", () => {
  beforeEach(() => sessionStorage.clear());
  it("keeps a validated share capability across authentication without expanding return-route URLs", () => {
    const token = "a-valid-share-token_0123456789";
    expect(rememberPendingDocLink(token)).toBe(true);
    expect(takePendingDocLink()).toBe(token);
    expect(takePendingDocLink()).toBeNull();
    expect(rememberPendingDocLink("https://untrusted.test/redirect")).toBe(false);
    expect(rememberPendingDocLink("short")).toBe(false);
    expect(takePendingDocLink()).toBeNull();
  });

  it("gives each collaborator a stable palette colour", () => {
    expect(collabColor(ID)).toBe(collabColor(ID));
    expect(COLLAB_COLORS).toContain(collabColor(ID));
    expect(COLLAB_COLORS.every((c) => c.startsWith("var(--rap-"))).toBe(true);
  });

  it("sends a remembered link token only for that document's endpoints", () => {
    rememberDocLink(ID, "tok");
    expect(linkFor(`/documents/${ID}`)).toBe("tok");
    expect(linkFor(`/documents/${ID}/comments`)).toBe("tok");
    expect(linkFor("/documents/99999999-2222-3333-4444-555555555555")).toBeUndefined();
    expect(linkFor("/documents")).toBeUndefined();
    expect(linkFor("/files/x")).toBeUndefined();
  });

  it("reads the link from the hash", () => {
    expect(linkFromHash("#docs?link=abc")).toBe("abc");
    expect(linkFromHash("#docs")).toBeNull();
  });

  it("clamps remote selections to the local document", () => {
    const out = remoteDecorations({ content: { size: 10 } }, [
      { user_id: ID, name: "Ana", is_me: false, cursor: { anchor: 40, head: 2 } },
      { user_id: "b", name: null, is_me: false, cursor: { cell: "B4" } },
    ]);
    expect(out).toEqual([{ from: 2, to: 10, color: collabColor(ID), name: "Ana", id: ID }]);
  });
});

describe("presence privacy", () => {
  afterEach(() => vi.restoreAllMocks());
  it("clears collaborators when access is revoked", async () => {
    vi.spyOn(document, "hidden", "get").mockReturnValue(false);
    const member = { user_id: "other", name: "Ana", is_me: false, cursor: { head: 3 } };
    const post = vi.mocked(api.post).mockResolvedValueOnce({ data: { members: [member], version: 1 } });
    let poll: (() => void) | undefined;
    vi.spyOn(window, "setInterval").mockImplementation((callback) => {
      poll = callback as () => void;
      return 1 as unknown as ReturnType<typeof window.setInterval>;
    });
    const { result, unmount } = renderHook(() => useCollabPresence(ID));
    await act(async () => {});
    expect(post).toHaveBeenCalled();
    expect(result.current.others).toEqual([member]);
    act(() => result.current.setCursor({ head: 4 }));
    post.mockRejectedValueOnce({ response: { status: 404 } });
    await act(async () => poll?.());
    await waitFor(() => expect(result.current.available).toBe(false));
    expect(result.current.others).toEqual([]);
    expect(post).toHaveBeenLastCalledWith(`/documents/${ID}/presence`, { cursor: { head: 4 } });
    unmount();
  });
  it("uses a root-mounted fragment link", () => {
    const link = new URL(shareUrl("secret-token"));
    expect(link.pathname).toBe("/");
    expect(link.search).toBe("");
    expect(link.hash).toBe("#docs?link=secret-token");
    expect(linkFor("https://other.test/documents/" + ID)).toBeUndefined();
  });
});

it("immediately hides old document presence and rejects a late old response", async () => {
  vi.spyOn(document, "hidden", "get").mockReturnValue(false);
  const member = { user_id: "other", name: "Ana", is_me: false, cursor: { head: 3 } };
  let resolveOld: ((value: { data: unknown }) => void) | undefined;
  vi.mocked(api.post).mockImplementation((url) =>
    url === `/documents/${ID}/presence`
      ? new Promise((resolve) => {
          resolveOld = resolve;
        })
      : Promise.resolve({ data: { members: [], version: 2 } }),
  );
  const { result, rerender } = renderHook(({ id }) => useCollabPresence(id), { initialProps: { id: ID } });
  await waitFor(() => expect(resolveOld).toBeDefined());
  act(() => result.current.setCursor({ head: 9 }));
  rerender({ id: "new-document" });
  expect(result.current.others).toEqual([]);
  expect(result.current.version).toBeNull();
  expect(result.current.available).toBeNull();
  await act(async () => resolveOld?.({ data: { members: [member], version: 1 } }));
  await waitFor(() => expect(result.current.version).toBe(2));
  expect(result.current.others).toEqual([]);
  expect(api.post).toHaveBeenLastCalledWith("/documents/new-document/presence", { cursor: null });
  vi.restoreAllMocks();
});
