import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { signUp, unique } from "./support";

/** Automated WCAG 2.1 A/AA checks on public screens; serious and critical issues fail the build. */
// Signed-out visitors get the server-rendered legal and help pages (#privacy etc. redirect there).
for (const route of ["#login", "#register", "#jobs", "#engineers", "#companies", "/privacy", "/terms", "/help"]) {
  test(`no serious accessibility violations on ${route}`, async ({ page }) => {
    await page.goto(route.startsWith("/") ? route : `/${route}`);
    await page.waitForLoadState("networkidle");
    const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
    const serious = results.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
    expect(serious.map((v) => `${v.id}: ${v.help} (${v.nodes.length}) e.g. ${v.nodes[0]?.target.join(" ")}`)).toEqual(
      [],
    );
  });
}

test("the account menu is a keyboard-operable dialog", async ({ page }) => {
  await signUp(page, { as: "professional", name: "Keys", email: unique("keys") });
  await page.goto("/#jobs");
  // A menu closes when the page changes, so open it once Jobs is there.
  await expect(page.getByRole("heading", { level: 1, name: "Find your next job" })).toBeVisible();
  const trigger = page.getByRole("button", { name: "Your account" });
  await trigger.focus();
  await page.keyboard.press("Enter");
  const menu = page.getByRole("dialog", { name: "Your account" });
  await expect(menu).toBeVisible();
  // Focus moved into the menu and stays there.
  await expect.poll(() => menu.evaluate((el) => el.contains(document.activeElement))).toBe(true);
  for (let i = 0; i < 20; i++) await page.keyboard.press("Tab");
  expect(await menu.evaluate((el) => el.contains(document.activeElement))).toBe(true);
  // Escape closes it and returns focus to the button that opened it.
  await page.keyboard.press("Escape");
  await expect(menu).toBeHidden();
  await expect(trigger).toBeFocused();
});

test("signed-out hash links to legal and help pages land on the public pages", async ({ page }) => {
  for (const name of ["privacy", "terms", "help"]) {
    await page.goto(`/#${name}`);
    await page.waitForURL(new RegExp(`/${name}$`));
    await expect(page.locator("h1")).toHaveCount(1);
  }
});
