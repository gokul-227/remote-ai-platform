import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
const { get, post } = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock("@/lib/api", () => ({
  default: { get, post, put: vi.fn(), delete: vi.fn(), patch: vi.fn() },
  extractErrorMessage: (_e: unknown, m: string) => m,
}));
vi.mock("@/lib/auth", () => ({ useAuth: () => ({ user: { id: "me", full_name: "Ada Lovelace" } }) }));
import { Feed } from "./rap_social";
import { CompanyPosts } from "./CompanyPosts";
import { PostImageView } from "./PostImage";

const png = () => new File([new Uint8Array([137, 80, 78, 71])], "pic.png", { type: "image/png" });

beforeEach(() => {
  vi.clearAllMocks();
  URL.createObjectURL = vi.fn(() => "blob:preview");
  URL.revokeObjectURL = vi.fn();
  post.mockImplementation((path: string) =>
    Promise.resolve({ data: path === "/files/upload" ? { id: "file-1" } : { id: "p1" } }),
  );
});

it("member composer uploads an image through Files and attaches it to a public post", async () => {
  get.mockResolvedValue({ data: { items: [], has_more: false } });
  render(<Feed />);
  fireEvent.click(await screen.findByRole("button", { name: "Write a post" }));
  fireEvent.change(screen.getByLabelText("Post content"), { target: { value: "With a picture" } });
  fireEvent.change(screen.getByLabelText("Image file"), { target: { files: [png()] } });
  await waitFor(() => expect(post).toHaveBeenCalledWith("/files/upload", expect.any(FormData)));
  expect(await screen.findByAltText("pic.png")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Post" }));
  await waitFor(() =>
    expect(post).toHaveBeenCalledWith("/social/posts", {
      content: "With a picture",
      visibility: "PUBLIC",
      image_file_id: "file-1",
    }),
  );
});

it("member composer refuses non-raster files and disables images for connections-only posts", async () => {
  get.mockResolvedValue({ data: { items: [], has_more: false } });
  render(<Feed />);
  fireEvent.click(await screen.findByRole("button", { name: "Write a post" }));
  const svg = new File(["<svg/>"], "x.svg", { type: "image/svg+xml" });
  fireEvent.change(screen.getByLabelText("Image file"), { target: { files: [svg] } });
  expect(await screen.findByText("Choose a JPEG, PNG, GIF or WebP image.")).toBeInTheDocument();
  expect(post).not.toHaveBeenCalledWith("/files/upload", expect.anything());
  fireEvent.change(screen.getByLabelText("Post visibility"), { target: { value: "Connections" } });
  expect(screen.getByRole("button", { name: "Add image" })).toBeDisabled();
});

it("company composer attaches an uploaded image and company posts render images", async () => {
  get.mockResolvedValue({
    data: {
      can_post: true,
      has_more: false,
      posts: [
        {
          id: "cp1",
          content: "Team offsite",
          image_url: "https://api.example/api/v1/social/posts/cp1/image",
          like_count: 0,
          comment_count: 0,
          created_at: new Date().toISOString(),
        },
      ],
    },
  });
  render(<CompanyPosts company={{ id: "c1", name: "Acme" }} />);
  const img = await screen.findByAltText("Image shared by Acme");
  expect(img.getAttribute("src")).toBe("https://api.example/api/v1/social/posts/cp1/image");
  fireEvent.change(screen.getByLabelText("Post as Acme"), { target: { value: "Hello" } });
  fireEvent.change(screen.getByLabelText("Image file"), { target: { files: [png()] } });
  await screen.findByAltText("pic.png");
  fireEvent.click(screen.getByRole("button", { name: "Post" }));
  await waitFor(() =>
    expect(post).toHaveBeenCalledWith("/social/companies/c1/posts", { content: "Hello", image_file_id: "file-1" }),
  );
});

it("never renders non-http image sources", () => {
  const { container } = render(<PostImageView src="javascript:alert(1)" />);
  expect(container.querySelector("img")).toBeNull();
});
