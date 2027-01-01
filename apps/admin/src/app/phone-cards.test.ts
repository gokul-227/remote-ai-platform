import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const css = readFileSync(path.join(__dirname, "globals.css"), "utf8");

function block(selector: string): string {
  const start = css.indexOf(`${selector} {`);
  expect(start, selector).toBeGreaterThan(-1);
  return css.slice(start, css.indexOf("}", start));
}

describe("staff console look", () => {
  it("the security card in the right column is a plain card, not a gradient", () => {
    expect(css).not.toMatch(/\.rail-promo[^{]*\{[^}]*gradient/);
    expect(block(".rail-pill")).not.toContain("255 255 255");
  });

  it("on phones cards run edge to edge with square corners and an 8 px gap", () => {
    const start = css.indexOf("@media (max-width: 679px)");
    expect(start).toBeGreaterThan(-1);
    const phone = css.slice(start, css.indexOf("\n}\n", start));
    expect(phone).toContain(".main > .page-head");
    expect(phone).toMatch(/\.page > section > :is\(\.card, \.toolbar[^{]*\{\s*margin-inline: -12px;/);
    expect(phone).toMatch(/border-radius: 0;/);
    expect(phone).toMatch(/margin-bottom: 8px;/);
  });

  it("bar charts in phone cards stretch across the card", () => {
    expect(css).toContain(".card:has(> table) :is(td:first-child, td[data-label=\"\"], td:not([data-label])) > * {");
    expect(block(".card:has(> table) td.funnel-bar-cell .bar-track")).toMatch(/justify-self: stretch;/);
  });

  it("wrapped table text keeps a minimum width so ordinary words are not split", () => {
    expect(block(".cell-text")).toMatch(/min-width: 14ch;/);
  });
});
