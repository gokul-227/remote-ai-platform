import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
const post = vi.fn();
const put = vi.fn();
vi.mock("@/lib/api", () => ({
  default: { get: vi.fn(), post: (...a: unknown[]) => post(...a), put: (...a: unknown[]) => put(...a) },
  extractErrorMessage: (_e: unknown, fallback: string) => fallback,
}));
import { ProfileImageControl } from "./ProfileImages";
import { Av } from "./rap_kit";

const png = () => new File([new Uint8Array([137, 80, 78, 71])], "cover.png", { type: "image/png" });

describe("Profile images", () => {
  beforeEach(() => {
    post.mockReset();
    put.mockReset();
  });

  it("uploads through Files, then sets the cover", async () => {
    post.mockResolvedValue({ data: { id: "file-1" } });
    put.mockResolvedValue({ data: {} });
    const changed = vi.fn();
    render(<ProfileImageControl kind="cover" hasImage={false} onChanged={changed} />);
    expect(screen.getByRole("button", { name: "Add cover image" })).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Cover image file"), { target: { files: [png()] } });
    await waitFor(() => expect(changed).toHaveBeenCalledWith("Cover image updated"));
    expect(post.mock.calls[0][0]).toBe("/files/upload");
    expect(put).toHaveBeenCalledWith("/engineers/me/cover", { file_id: "file-1" });
  });

  it("refuses non-raster files before uploading", async () => {
    render(<ProfileImageControl kind="photo" hasImage={false} onChanged={vi.fn()} />);
    const svg = new File(["<svg/>"], "me.svg", { type: "image/svg+xml" });
    fireEvent.change(screen.getByLabelText("Profile photo file"), { target: { files: [svg] } });
    expect(await screen.findByRole("alert")).toHaveTextContent("JPEG, PNG, GIF or WebP");
    expect(post).not.toHaveBeenCalled();
  });

  it("removes the photo", async () => {
    put.mockResolvedValue({ data: {} });
    const changed = vi.fn();
    render(<ProfileImageControl kind="photo" hasImage onChanged={changed} />);
    fireEvent.click(screen.getByRole("button", { name: "Remove profile photo" }));
    await waitFor(() => expect(changed).toHaveBeenCalledWith("Profile photo removed"));
    expect(put).toHaveBeenCalledWith("/auth/me/photo", { file_id: null });
  });

  it("shows a photo, and initials when there is none, it fails, or it is not http(s)", () => {
    const { container, rerender } = render(<Av name="Ada Lovelace" src="https://api.example/photo" />);
    const img = container.querySelector("img")!;
    expect(img).toHaveAttribute("src", "https://api.example/photo");
    fireEvent.error(img);
    expect(container.querySelector("img")).toBeNull();
    expect(container.querySelector("[data-ini]")).toHaveAttribute("data-ini", "AL");
    rerender(<Av name="Ada Lovelace" src="javascript:alert(1)" />);
    expect(container.querySelector("img")).toBeNull();
    rerender(<Av name="Ada Lovelace" />);
    expect(container.querySelector("[data-ini]")).toHaveAttribute("data-ini", "AL");
  });
});
