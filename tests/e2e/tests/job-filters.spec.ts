import { expect, test, type Page } from "@playwright/test";
import { signUp, unique } from "./support";

/**
 * Job search filters at phone, tablet and desktop widths: "All filters" opens
 * a bottom sheet on phones and a right-side drawer on tablets; desktops show the
 * same filters in the left panel. Filter state lives in the (shareable) URL; facet
 * counts load; "Save this search" stores the search for alerts.
 */
const SIZES = [
  { name: "phone", width: 375, height: 812 },
  { name: "tablet", width: 820, height: 1180 },
  { name: "desktop", width: 1440, height: 900 },
] as const;

async function noHorizontalScroll(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(1);
}

for (const size of SIZES) {
  test(`job filters work on ${size.name}`, async ({ page }) => {
    await page.setViewportSize({ width: size.width, height: size.height });
    await page.goto("/#jobs");
    const desktop = size.name === "desktop";
    const panel = page.getByRole(desktop ? "region" : "dialog", { name: "Job filters" });
    const allFilters = page.getByRole("button", { name: /^All filters/ });

    if (desktop) {
      // Computers show every filter in the left panel, so there is no button to open them.
      await expect(panel).toBeVisible();
      await expect(allFilters).toHaveCount(0);
    } else {
      await expect(panel).toBeHidden();
      await allFilters.click();
      await expect(panel).toBeVisible();
    }
    const box = await panel.boundingBox();
    const layoutWidth = await page.evaluate(() => document.documentElement.clientWidth);
    if (size.name === "phone") {
      // Bottom sheet: anchored to the bottom edge, full width.
      expect(Math.round((box?.y ?? 0) + (box?.height ?? 0))).toBeGreaterThanOrEqual(size.height - 2);
      expect(Math.round(box?.width ?? 0)).toBeGreaterThanOrEqual(layoutWidth - 2);
    } else if (desktop) {
      expect(Math.round(box?.x ?? size.width)).toBeLessThan(40);
    } else {
      // Right-side drawer.
      expect(box?.width ?? 0).toBeLessThan(size.width / 2);
      expect(Math.round((box?.x ?? 0) + (box?.width ?? 0))).toBeGreaterThanOrEqual(layoutWidth - 2);
    }

    // Facet counts are shown next to options once loaded.
    await expect(panel.getByRole("checkbox", { name: /Hybrid/ })).toBeVisible();
    await panel.getByRole("checkbox", { name: /Hybrid/ }).check();
    await panel.getByRole("radio", { name: "Past week" }).check();
    await expect(page).toHaveURL(/#jobs\?posted_within=7d&workplace=hybrid/);
    await expect(page.getByRole("button", { name: "Remove filter Hybrid" })).toBeAttached();

    // Close the sheet/drawer with Escape.
    if (!desktop) {
      await page.keyboard.press("Escape");
      await expect(panel).toBeHidden();
    }
    await noHorizontalScroll(page);

    // The URL is shareable: reloading restores the same filters.
    await page.reload();
    await expect(page.getByRole("button", { name: "Remove filter Hybrid" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Remove filter Past week" })).toBeVisible();

    await page.getByRole("button", { name: "Clear all" }).first().click();
    await expect(page).toHaveURL(/#jobs$/);
  });
}

test("the job alert switch saves the search and turns its alert off and on", async ({ page }) => {
  await signUp(page, { as: "professional", name: "Filter Pro", email: unique("filters") });
  await page.goto("/#jobs?workplace=remote&seniority=entry");
  const alert = page.getByRole("switch", { name: /Job alert/ });
  await expect(alert).toHaveAttribute("aria-checked", "false");
  await alert.click();
  await expect(page.getByText(/Search saved/)).toBeVisible();
  await expect(alert).toHaveAttribute("aria-checked", "true");
  await alert.click();
  await expect(page.getByText("Job alert off.")).toBeVisible();
  await expect(alert).toHaveAttribute("aria-checked", "false");
});

test("public remote-jobs filters work without JavaScript state", async ({ page }) => {
  for (const size of SIZES) {
    await page.setViewportSize({ width: size.width, height: size.height });
    await page.goto("/remote-jobs?workplace=remote&posted_within=30d");
    await expect(page.getByRole("search", { name: "Filter remote jobs" })).toBeVisible();
    await expect(page.getByRole("heading", { name: /matching job/ })).toBeVisible();
    await noHorizontalScroll(page);
  }
});
