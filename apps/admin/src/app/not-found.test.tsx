import { render, screen } from "@testing-library/react";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import NotFound from "./not-found";

describe("admin not-found", () => {
  it("shows a real not-found screen with a way back", () => {
    render(<NotFound />);
    expect(screen.getByRole("heading", { name: "Page not found" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Open the console" }).getAttribute("href")).toBe("/");
  });

  it("static server answers unknown paths with 404 and noindex", () => {
    const caddy = readFileSync(path.join(__dirname, "../../docker/Caddyfile"), "utf8");
    expect(caddy).not.toMatch(/try_files[^\n]* \/index\.html\s*$/m);
    expect(caddy).toMatch(/handle_errors 404/);
    expect(caddy).toMatch(/rewrite \* \/404\.html/);
    expect(caddy).toMatch(/X-Robots-Tag "noindex, nofollow"/);
  });
});
