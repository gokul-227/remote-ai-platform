import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
const get = vi.fn();
const post = vi.fn();
vi.mock("@/lib/api", () => ({
  default: { get: (...a: unknown[]) => get(...a), post: (...a: unknown[]) => post(...a), put: vi.fn(), patch: vi.fn() },
  extractErrorMessage: () => "Request failed",
}));
vi.mock("@/lib/auth", () => ({
  useAuth: () => ({ user: { id: "me", full_name: "Ada Lovelace", role: "ENGINEER" } }),
}));
import { Workspace, WORKSPACE_TOOL_BLURBS, workspaceTools } from "./workplace/Workplace";
import { catalog } from "./rap_shell";
import { readBook } from "./sheet_book";
import { TEMPLATES } from "./workspace_templates";

describe("Workspace hub", () => {
  beforeEach(() => {
    get.mockReset();
    post.mockReset();
    get.mockResolvedValue({ data: [], headers: {} });
  });

  it("offers something new first, then recent files, and opens a file from the expanded list", async () => {
    const docs = Array.from({ length: 5 }, (_, i) => ({
      id: `file-${i}`,
      kind: "SHEET",
      title: `Budget ${i}`,
      owner_id: "me",
      updated_at: "2026-01-02T00:00:00Z",
    }));
    get.mockImplementation(async (path) => ({ data: path === "/documents" ? docs : [], headers: {} }));
    render(<Workspace />);
    const recent = await screen.findByRole("region", { name: "Recent work" });
    const create = screen.getByRole("region", { name: "Create new" });
    expect(create.compareDocumentPosition(recent) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(within(recent).getAllByRole("button", { name: /^Open Budget/ })).toHaveLength(4);
    fireEvent.click(within(recent).getByText("Show all 5 recent files"));
    fireEvent.click(within(recent).getByRole("button", { name: "Open Budget 4" }));
    expect(location.hash).toBe("#sheets/file-4");
  });

  it("keeps the launcher available while recovering document errors", async () => {
    let failed = true;
    get.mockImplementation(async (path) => {
      if (failed && path === "/documents") throw new Error("offline");
      return { data: [], headers: {} };
    });
    render(<Workspace />);
    const retry = await screen.findByText("Retry files");
    expect(screen.getByRole("region", { name: "Create new" })).toBeVisible();
    failed = false;
    fireEvent.click(retry);
    await waitFor(() => expect(screen.queryByText("Retry files")).toBeNull());
    expect(screen.getByRole("region", { name: "Your apps" })).toHaveTextContent("Code review");
    expect(screen.queryByRole("region", { name: "Recent work" })).toBeNull();
  });

  it("describes every Workspace tool in the navigation catalog", () => {
    const routes = workspaceTools().flatMap((g) => g.items.map(([r]) => r));
    expect(routes).toEqual(expect.arrayContaining(["projects", "files", "docs", "browser", "repos"]));
    expect(catalog.Workplace.groups.map((g) => g.label)).toEqual(
      expect.arrayContaining(["Projects", "Files", "Tools"]),
    );
    expect(routes.length).toBeGreaterThan(0);
    for (const r of routes) expect(WORKSPACE_TOOL_BLURBS[r], `blurb for #${r}`).toBeTruthy();
    expect(workspaceTools().flatMap((g) => g.items.map(([r]) => r))).toEqual(routes);
  });

  it("shows every tool with its description and opens it", async () => {
    render(<Workspace />);
    const tools = screen.getByRole("region", { name: "All tools", hidden: true });
    for (const g of workspaceTools())
      for (const [route, label] of g.items) {
        const btn = within(tools).getByRole("button", { name: label, hidden: true });
        expect(btn).toHaveAttribute("title", WORKSPACE_TOOL_BLURBS[route]);
      }
    fireEvent.click(within(tools).getByRole("button", { name: "Timeline", hidden: true }));
    expect(location.hash).toBe("#timeline");
  });

  it("creates a document from a template with its starter content", async () => {
    post.mockResolvedValue({ data: { id: "d1", kind: "SHEET" } });
    render(<Workspace />);
    const templates = screen.getByRole("region", { name: "Start from a template" });
    fireEvent.click(within(templates).getByRole("button", { name: "Spreadsheets" }));
    fireEvent.click(within(templates).getByRole("button", { name: /^Project budget/ }));
    await waitFor(() => expect(post).toHaveBeenCalled());
    const [path, body] = post.mock.calls[0] as [string, { kind: string; title: string; content: unknown }];
    expect(path).toBe("/documents");
    expect(body.kind).toBe("SHEET");
    expect(body.title).toBe("Project budget");
    expect(body.content).toEqual(TEMPLATES.find((t) => t.id === "project-budget")!.content);
  });
});

describe("workspace templates", () => {
  const textNodes = (n: any): any[] =>
    n?.type === "text" ? [n] : (n?.content ?? []).flatMap((c: any) => textNodes(c));

  it("have unique ids and stay small", () => {
    expect(new Set(TEMPLATES.map((t) => t.id)).size).toBe(TEMPLATES.length);
    for (const t of TEMPLATES) expect(JSON.stringify(t.content).length).toBeLessThan(20_000);
  });

  it("documents are ProseMirror docs without empty text nodes", () => {
    for (const t of TEMPLATES.filter((x) => x.kind === "DOC")) {
      expect(t.content.type).toBe("doc");
      for (const n of textNodes(t.content)) expect(n.text.length, t.id).toBeGreaterThan(0);
    }
  });

  it("spreadsheets read back as a workbook keeping their formulas", () => {
    for (const t of TEMPLATES.filter((x) => x.kind === "SHEET")) {
      const book = readBook(t.content);
      expect(book.sheets.length).toBeGreaterThan(0);
      expect(Object.values(book.sheets[0].cells).some((v) => v.startsWith("=SUM("))).toBe(true);
    }
  });

  it("presentations have titled slides", () => {
    for (const t of TEMPLATES.filter((x) => x.kind === "SLIDES")) {
      const slides = (t.content as { slides: { title: string }[] }).slides;
      expect(slides.length).toBeGreaterThan(1);
      for (const s of slides) expect(s.title).toBeTruthy();
    }
  });
});
