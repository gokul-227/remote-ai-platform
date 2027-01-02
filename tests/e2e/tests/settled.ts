import type { Page } from "@playwright/test";

/** Waits until one-off animations and fades have ended, so colours are measured as people see them. */
export async function settled(page: Page) {
  // Quiet for 400 ms in a row: a section that arrives with its data starts its entrance a moment later.
  await page.evaluate(
    () =>
      new Promise<void>((done) => {
        let quietSince = performance.now();
        const look = () => {
          const moving = document
            .getAnimations()
            .some((a) => a.playState === "running" && a.effect?.getComputedTiming().endTime !== Infinity);
          if (moving) quietSince = performance.now();
          if (performance.now() - quietSince >= 400) done();
          else requestAnimationFrame(look);
        };
        look();
      }),
  );
}
