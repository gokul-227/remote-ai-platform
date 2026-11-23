import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { applyTheme, markMember, readTheme, saveTheme } from "./theme";
import { THEME_BOOT_SCRIPT } from "./theme_boot";

afterEach(() => {
  localStorage.clear();
  delete document.documentElement.dataset.theme;
});

describe("theme", () => {
  it("defaults to the device setting and persists a choice", () => {
    expect(readTheme()).toBe("system");
    saveTheme("dark");
    expect(readTheme()).toBe("dark");
  });
  it("keeps guests on the light theme", () => {
    applyTheme("dark", false);
    expect(document.documentElement.dataset.theme).toBe("light");
    applyTheme("dark", true);
    expect(document.documentElement.dataset.theme).toBe("dark");
  });
  it("boot script paints a member's saved theme before hydration", () => {
    saveTheme("dark");
    new Function(THEME_BOOT_SCRIPT)();
    expect(document.documentElement.dataset.theme).toBeUndefined();
    markMember(true);
    new Function(THEME_BOOT_SCRIPT)();
    expect(document.documentElement.dataset.theme).toBe("dark");
  });
  it("product CSS uses tokens, not hard-coded colours, outside the token block", () => {
    const css = readFileSync(join(__dirname, "index.css"), "utf8");
    const body = css.slice(css.indexOf("@theme inline"));
    const after = body.slice(body.indexOf("}") + 1);
    expect(after.match(/#[0-9a-fA-F]{3,8}\b/g) ?? []).toEqual([]);
  });
});
