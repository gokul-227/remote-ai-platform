import AxeBuilder from "@axe-core/playwright";
import { test, expect } from "@playwright/test";
import { signUp, unique, expectNoHorizontalOverflow } from "./support";

for (const theme of ["light", "dark"] as const) {
  test(`recovered workspace screens fit phones and desktop in ${theme}`, async ({ page }, info) => {
    test.setTimeout(240_000);
    await page.emulateMedia({ colorScheme: theme });
    await signUp(page, { as: "professional", name: "Workspace Review", email: unique(`review-${theme}`) });
    for (const width of [320, 1440]) {
      await page.setViewportSize({ width, height: 1000 });
      for (const route of [
        "events",
        "channels",
        "meetings",
        "files",
        "docs",
        "sheets",
        "slides",
        "projects",
        "settings",
        "billing",
        "security",
        "help",
        "contracts",
        "earnings",
        "applications",
        "network",
      ]) {
        await page.goto(`/#${route}`);
        await expect(page.locator(".rap-content").getByRole("heading").first()).toBeVisible();
        await page.waitForLoadState("networkidle");
        await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
        await expectNoHorizontalOverflow(page);
        const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
        const serious = results.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
        expect(serious.map((v) => `${route}@${width}: ${v.id}: ${v.nodes[0]?.target.join(" ")}`)).toEqual([]);
        if (["events", "files", "meetings", "docs"].includes(route))
          await page.screenshot({ path: info.outputPath(`${route}-${width}-${theme}.png`), fullPage: true });
      }
    }
  });
}

test("all tools search filters accessible member routes", async ({ page }) => {
  await signUp(page, { as: "professional", name: "Tool Finder", email: unique("tool-finder") });
  await page.goto("/#events");
  await page.getByRole("button", { name: "All features", exact: true }).click();
  const dialog = page.getByRole("dialog").last();
  await dialog.getByLabel("Find a tool").fill("Events");
  await dialog.getByRole("button", { name: "Events", exact: true }).click();
  await expect(page).toHaveURL(/#events$/);
  await expect(dialog).toBeHidden();
});

test("Enter opens a matching tool without reopening the menu over it", async ({ page }) => {
  await signUp(page, { as: "professional", name: "Keyboard Review", email: unique("tool-keyboard") });
  await page.goto("/#feed");
  for (const width of [390, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    // Phones reach the tool finder through the Menu tab; wider screens have it in the top bar.
    if (width < 768) {
      await page.getByRole("button", { name: "Menu", exact: true }).click();
      await page.getByRole("button", { name: "Browse all tools", exact: true }).click();
    } else await page.getByRole("button", { name: "All features", exact: true }).click();
    const finder = page.getByLabel("Find a tool");
    await finder.fill("delete account");
    await finder.press("Enter");
    await expect(page).toHaveURL(/#privacydata$/);
    await expect(finder).toBeHidden();
    await page.goto("/#feed");
  }
});
