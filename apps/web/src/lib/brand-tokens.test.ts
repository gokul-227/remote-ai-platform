import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { BRAND } from "./brand";

// tools/brand/tokens.json is the one design-token source; generate.mjs writes the CSS.
const root = join(__dirname, "..", "..", "..", "..");
const tokens = JSON.parse(readFileSync(join(root, "tools/brand/tokens.json"), "utf8"));
const css = (p: string) => readFileSync(join(root, p), "utf8");

describe("design tokens", () => {
  it("BRAND constants match tokens.json", () => {
    expect(BRAND.blue).toBe(tokens.color.blue);
    expect(BRAND.blueHover).toBe(tokens.color["blue-hover"]);
    expect(BRAND.navy).toBe(tokens.color.navy);
    expect(BRAND.charcoal).toBe(tokens.color.charcoal);
    expect(BRAND.mist).toBe(tokens.color.mist);
    expect(BRAND.sky).toBe(tokens.color.sky);
    expect(BRAND.dark).toBe(tokens.color.dark);
  });
  it("generated web and admin CSS carry every colour token", () => {
    for (const file of ["apps/web/src/figma/brand-tokens.css", "apps/admin/src/app/brand-tokens.css"])
      for (const [k, v] of Object.entries(tokens.color))
        expect(css(file).toLowerCase()).toContain(`--rap-${k}: ${String(v).toLowerCase()};`);
  });
  it("web and admin share the same light and dark theme tokens", () => {
    const web = css("apps/web/src/figma/brand-tokens.css");
    const admin = css("apps/admin/src/app/brand-tokens.css");
    expect(tokens.theme.light.primary.toLowerCase()).toBe("#0866ff");
    for (const mode of ["light", "dark"] as const)
      for (const [k, v] of Object.entries(tokens.theme[mode] as Record<string, string>)) {
        expect(web).toContain(`--rap-${k}: ${v};`);
        expect(admin).toContain(`--rap-${k}: ${v};`);
      }
    expect(web).toContain(':root[data-theme="dark"]');
    expect(admin).toContain(':root[data-theme="dark"]');
  });
  it("uses the approved light and dark values (photo-led look, owner decision 2027-01-01: Facebook guides navigation, not colour)", () => {
    const L = tokens.theme.light;
    const D = tokens.theme.dark;
    expect([L.bg, L.surface, L.text, L["text-2"], L.border, L["surface-3"], L["surface-pressed"]]).toEqual([
      "#eaf2ff", "#ffffff", "#080809", "#65686c", "#ced0d4", "#e2e5e9", "#d8dadf",
    ]);
    expect([L["surface-hover"], L["surface-2"], L.primary, L["primary-hover"], L["primary-soft"], L["primary-text"]]).toEqual([
      "#f2f2f2", "#f0f2f5", "#0866ff", "#0055dc", "#ebf5ff", "#0064d1",
    ]);
    expect([L.danger, L.success]).toEqual(["#e41e3f", "#31a24c"]);
    expect([D.bg, D.surface, D.text, D["text-2"], D.border, D["surface-2"], D["surface-hover"]]).toEqual([
      "#071126", "#0f1d38", "#e8eefb", "#b4c2dc", "#24385f", "#182a4c", "#223760",
    ]);
    expect([D.primary, D["primary-text"], D["primary-soft"]]).toEqual(["#0866ff", "#62abff", "rgba(45, 136, 255, 0.2)"]);
    expect(tokens.font.sans.startsWith("system-ui, -apple-system")).toBe(true);
  });
});
