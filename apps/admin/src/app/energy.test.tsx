import { cleanup, render } from "@testing-library/react";
import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { HEAD_SCENES } from "@/console/Console";
import { EmptyStateArt, PageHeadArt } from "@/console/illustrations";
import NotFound from "./not-found";

const energy = readFileSync(path.join(__dirname, "energy.css"), "utf8");
const v4 = readFileSync(path.join(__dirname, "v4.css"), "utf8");
const layout = readFileSync(path.join(__dirname, "layout.tsx"), "utf8");
const dark = energy.slice(energy.indexOf(':root[data-theme="dark"]'));

afterEach(() => {
  cleanup();
  delete document.documentElement.dataset.theme;
  localStorage.clear();
});

describe("console colour layer", () => {
  it("is loaded after the v4 layer", () => {
    expect(layout.indexOf('"./energy.css"')).toBeGreaterThan(layout.indexOf('"./v4.css"'));
  });

  it("defines the hero gradient, head tint, glow, hover and six category colours in both themes", () => {
    for (const t of ["--rap-hero-gradient", "--rap-head-tint", "--rap-head-glow", "--rap-card-hover"]) expect(energy).toContain(`${t}:`);
    for (const c of ["blue", "violet", "emerald", "amber", "rose", "cyan"])
      for (const part of ["", "-soft", "-strong"]) expect(dark).toContain(`--cat-${c}${part}:`);
    expect(energy).toMatch(/--rap-hero-1: #0866ff;[\s\S]*--rap-hero-2: #4f46e5;[\s\S]*--rap-hero-3: #06b6d4;/);
  });

  it("puts white text on the hero only through the scrim", () => {
    expect(energy).toMatch(/\.auth-hero \{[^}]*background: var\(--rap-hero-on\)/);
    expect(energy).toMatch(/--rap-hero-on: linear-gradient\(var\(--rap-hero-scrim\)/);
  });

  it("no longer hides empty-state and sign-in pictures", () => {
    expect(v4).not.toMatch(/\.empty-art[^{]*\{[^}]*display: none/);
    expect(v4).not.toMatch(/\.signin-art[^{]*\{[^}]*display: none/);
  });

  it("drops the page-head picture on phones", () => {
    expect(energy).toMatch(/@media \(max-width: 760px\) \{\s*\.page-head-art \{\s*display: none;/);
  });
});

describe("pictures", () => {
  it("page-head picture is decoration and carries the section icon", () => {
    const { container } = render(<PageHeadArt><i data-icon /></PageHeadArt>);
    const art = container.querySelector(".page-head-art");
    expect(art?.getAttribute("aria-hidden")).toBe("true");
    expect(art?.querySelector(".pha-badge [data-icon]")).toBeTruthy();
  });

  it("each console area has its own page-head drawing", () => {
    const scenes = Object.values(HEAD_SCENES);
    expect(new Set(scenes).size).toBe(scenes.length);
    const drawn = scenes.map((scene) => {
      const { container } = render(<PageHeadArt scene={scene} />);
      const art = container.querySelector(".page-head-art")!;
      expect(art.getAttribute("data-scene")).toBe(scene);
      return art.querySelector("g")!.innerHTML;
    });
    expect(new Set(drawn).size).toBe(drawn.length);
  });

  it("empty-state picture takes its colours from the theme, not fixed values", () => {
    const { container } = render(<EmptyStateArt variant="flag" />);
    const svg = container.querySelector("svg.empty-art")!;
    expect(svg.getAttribute("data-variant")).toBe("flag");
    expect(svg.innerHTML).not.toMatch(/fill="#(?!fff)/);
    render(<EmptyStateArt variant="unknown" />);
    expect(document.querySelectorAll('svg.empty-art[data-variant="inbox"]').length).toBe(1);
  });

  it("the 404 page follows the stored dark theme and shows a picture", () => {
    localStorage.setItem("rap-theme", "dark");
    const { container } = render(<NotFound />);
    expect(document.documentElement.dataset.theme).toBe("dark");
    expect(container.querySelector(".not-found-card svg.empty-art")).toBeTruthy();
  });
});

describe("page head actions", () => {
  it("screen actions floating in the head replace the picture instead of covering it", () => {
    expect(energy).toMatch(
      /@media \(min-width: 901px\) \{\s*\.main:has\(> \.page > section:first-child > \.module-head > h2 \+ \*\) > \.page-head \.page-head-art \{\s*display: none;/,
    );
  });
});
