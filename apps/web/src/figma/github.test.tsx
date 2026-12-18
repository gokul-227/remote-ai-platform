import { render, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import { parseRepo } from "./github/api";
import { Markdown } from "./github/markdown";
import { parsePatch, snippetOf } from "./github/review";

it("reads repository names and pull request addresses", () => {
  expect(parseRepo("octo/app")).toEqual({ owner: "octo", repo: "app" });
  expect(parseRepo("https://github.com/octo/app/pull/12/files")).toEqual({ owner: "octo", repo: "app", pull: 12 });
  expect(parseRepo("github.com/octo/app.git")).toEqual({ owner: "octo", repo: "app" });
  for (const bad of ["", "octo", "../x/y", "https://evil.example/octo/app"]) expect(parseRepo(bad)).toBeNull();
});

it("numbers both sides of a diff and maps review lines back to the file", () => {
  const rows = parsePatch(
    "@@ -3,3 +3,4 @@ def f():\n a = 1\n-b = 2\n+b = 3\n+c = 4\n d = 5\n\\ No newline at end of file",
  );
  expect(rows.map((r) => [r.kind, r.old, r.new])).toEqual([
    ["hunk", undefined, undefined],
    ["ctx", 3, 3],
    ["del", 4, undefined],
    ["add", undefined, 4],
    ["add", undefined, 5],
    ["ctx", 5, 6],
  ]);
  expect(snippetOf(rows)).toEqual({ code: "a = 1\nb = 3\nc = 4\nd = 5", lines: [3, 4, 5, 6] });
});

it("renders Markdown as elements, keeps linked badges and drops HTML", () => {
  const { container } = render(
    <Markdown
      text={
        "# Title\n\n[![CI](https://img.example/ci.svg)](https://ci.example/run) **bold** `code`\n\n<script>alert(1)</script>\n\n- [x] done\n- item\n\n| A | B |\n|---|---|\n| 1 | 2 |\n\n![logo](docs/logo.png)\n\n[unsafe](javascript:alert(1))"
      }
      base={{ owner: "octo", repo: "app", ref: "main", dir: "" }}
    />,
  );
  expect(screen.getByRole("heading", { level: 1, name: "Title" })).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "CI" })).toHaveAttribute("href", "https://ci.example/run");
  expect(screen.getByText("bold").tagName).toBe("STRONG");
  expect(container.querySelector("script")).toBeNull();
  expect(container.textContent).not.toContain("alert(1)</script>");
  expect(screen.getByRole("checkbox")).toBeChecked();
  expect(screen.getByRole("cell", { name: "2" })).toBeInTheDocument();
  expect(screen.getByAltText("logo")).toHaveAttribute(
    "src",
    "https://raw.githubusercontent.com/octo/app/main/docs/logo.png",
  );
  // A script address is never a live link: relative text resolves into the repository on github.com.
  expect(screen.getByRole("link", { name: "unsafe" }).getAttribute("href")).toMatch(
    /^https:\/\/github\.com\/octo\/app\//,
  );
});
