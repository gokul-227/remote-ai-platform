import { test, expect } from "@playwright/test";
import { API, signUp, unique, apiAs, expectNoHorizontalOverflow } from "./support";
for (const kind of ["SHEET", "SLIDES"])
  test(kind, async ({ page, request, baseURL }) => {
    expect([API, baseURL].every((url) => new URL(url!).hostname.match(/^(localhost|127[.]0[.]0[.]1)$/))).toBe(true);
    await signUp(page, { as: "professional", name: "Office Review", email: unique("office") });
    const sheet = kind === "SHEET";
    const content = sheet
      ? { rows: 180, cols: 26, cells: { A1: "10", B1: "20", Z180: "end" } }
      : { slides: Array.from({ length: 36 }, (_, i) => ({ title: "Page " + i, body: "Content", notes: "Notes" })) };
    const res = await apiAs(request, page, "post", "/documents", { kind, title: "Review", content });
    expect(res.status()).toBe(201);
    await page.goto("/#" + (sheet ? "sheets" : "slides") + "/" + (await res.json()).id);
    const btn = (name: string) => page.getByRole("button", { name, exact: true });
    if (sheet) {
      const cell = (id: string) => page.locator('[data-cell="' + id + '"]');
      await cell("A1").focus();
      await page.keyboard.press("ArrowRight");
      await expect(cell("B1")).toBeFocused();
      await page.keyboard.press("Control+End");
      await expect(cell("Z180")).toBeFocused();
      await page.keyboard.press("F2");
      const input = page.getByLabel("Edit Z180");
      await expect(input).toBeFocused();
      await input.fill("42");
      await input.press("Enter");
      await expect(cell("Z180")).toBeFocused();
      await btn("Save").click();
      await expect(page.getByText("All changes saved", { exact: true })).toBeVisible();
      await page.reload();
      // Only rows near the screen are drawn, so go to the end of the sheet first.
      await cell("A1").focus();
      await page.keyboard.press("Control+End");
      await expect(cell("Z180")).toContainText("42");
      await btn("Share").press("Enter");
      await btn("Create link").click();
      const link = page.getByLabel("New share link");
      await expect(link).toBeVisible();
      await btn("Revoke").click();
      await expect(link).toBeHidden();
      await page.keyboard.press("Escape");
      await expect(btn("Share")).toBeFocused();
    } else {
      await page.setViewportSize({ width: 375, height: 812 });
      const last = page.getByRole("list", { name: "Slides" }).getByRole("button").last();
      await last.click();
      await expect(last).toHaveAttribute("aria-current", "step");
      const title = page.getByLabel("Slide title");
      await expect(title).toHaveValue("Page 35");
      await title.fill("Closing");
      await btn("Save").click();
      await expect(page.getByText("All changes saved", { exact: true })).toBeVisible();
      await page.reload();
      await last.click();
      await expect(title).toHaveValue("Closing");
      await expectNoHorizontalOverflow(page);
      await btn("Present").click();
      await btn("Presenter view").click();
      await expect(btn("Hide presenter view")).toBeVisible();
      await expectNoHorizontalOverflow(page);
      await page.keyboard.press("Escape");
      await expect(title).toBeVisible();
    }
  });
