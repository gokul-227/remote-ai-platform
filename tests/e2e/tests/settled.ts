import type { Page } from "@playwright/test";

/** Waits until one-off animations and fades have ended, so colours are measured as people see them. */
export async function settled(page: Page) {
  await page.waitForFunction(() =>
    document
      .getAnimations()
      .every((a) => a.playState !== "running" || a.effect?.getComputedTiming().endTime === Infinity),
  );
}
