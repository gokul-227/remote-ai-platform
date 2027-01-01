import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { settled } from "./settled";
import { API, apiAs, signUp, unique } from "./support";

test("populated Jobs uses full-page scrolling and opens details at the top on desktop and phone", async ({
  page,
  request,
}) => {
  expect(["localhost", "127.0.0.1"].includes(new URL(API).hostname)).toBe(true);
  await signUp(page, { as: "professional", name: "Jobs Layout", email: unique("jobs-layout") });
  expect((await apiAs(request, page, "post", "/companies/me", { name: "Layout Verification" })).status()).toBe(201);
  for (let i = 0; i < 12; i++) {
    const job = await apiAs(request, page, "post", "/jobs", {
      title: `Senior Software Engineer — Remote Product Team ${i}`,
      description:
        "Build reliable software with a remote team.\n\nResponsibilities\n- Develop accessible applications\n- Work with designers and customers",
      skills: ["TypeScript"],
      is_remote: true,
    });
    expect(job.status()).toBe(201);
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/#jobs");
  const rows = page.locator(".rap-job-row");
  await expect(rows.first()).toBeVisible();
  const details = page.getByRole("region", { name: "Job details" });
  await expect(details).toBeVisible();
  const geometry = await page.evaluate(() => {
    const list = document.querySelector(".rap-jobs-list") as HTMLElement;
    const detail = document.querySelector(".rap-job-detail") as HTMLElement;
    return {
      delta: Math.abs(list.getBoundingClientRect().top - detail.getBoundingClientRect().top),
      clipping: getComputedStyle(list).overflowY,
      listHeight: list.clientHeight,
      contentHeight: list.scrollHeight,
    };
  });
  expect(geometry.delta).toBeLessThanOrEqual(1);
  expect(geometry.clipping).toBe("visible");
  expect(geometry.contentHeight).toBeLessThanOrEqual(geometry.listHeight + 1);
  const box = await rows.first().boundingBox();
  await page.mouse.move(box!.x + 100, box!.y + 50);
  await page.mouse.wheel(0, 1000);
  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(500);
  await rows.last().getByRole("button").first().click();
  await expect.poll(async () => (await details.boundingBox())?.y).toBeLessThan(100);

  await page.setViewportSize({ width: 390, height: 844 });
  await page.reload();
  await rows.first().getByRole("button").first().click();
  await expect(details).toBeVisible();
  await expect(details.getByRole("button", { name: "Back to results" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
  await settled(page);
  const axe = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
  expect(axe.violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => v.id)).toEqual([]);
});
