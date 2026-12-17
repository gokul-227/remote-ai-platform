import { expect, test } from "@playwright/test";
import { minimalPdf } from "./resumeFixture";
import { apiAs, signUp, unique } from "./support";

test("queued resume fills a draft and saves the member's edits", async ({ page, request }) => {
  await signUp(page, { as: "professional", email: unique("resume"), name: "Riley Sample" });
  await page.getByRole("button", { name: /start with your resume/i }).click();
  await page.getByLabel("Resume file").setInputFiles({
    name: "field-guide.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from(minimalPdf("RAP-FIELD-GUIDE-321 Museum illustrator - Illustration and Watercolor")),
  });
  const queued = page.waitForResponse(
    (r) => r.request().method() === "POST" && r.url().endsWith("/engineers/me/resume"),
  );
  await page.getByRole("button", { name: /import with ai/i }).click();
  expect((await (await queued).json()).ai_parse_status).toBe("processing");
  await expect(page.getByRole("status")).toContainText(/review and edit/i, { timeout: 60_000 });
  await page.getByRole("button", { name: "Review profile" }).click();
  const headline = page.getByLabel("Professional headline");
  await expect(headline).toHaveValue("Museum illustrator");
  await expect(page.getByLabel("About you")).toHaveValue("I illustrate field guides for museums.");
  await expect(page.getByLabel(/skills/i)).toHaveValue(/Watercolor/);
  await headline.fill("Scientific illustrator");
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByRole("button", { name: "Save profile" }).click();
  await expect(page.getByRole("heading", { name: /ready to explore/i })).toBeVisible();

  const saved = await apiAs(request, page, "get", "/engineers/me");
  expect(saved.ok()).toBeTruthy();
  expect(await saved.json()).toMatchObject({
    is_public: false,
    headline: "Scientific illustrator",
    parsed_resume_data: { headline: "Museum illustrator" },
    resume_parse_status: "parsed",
  });
});
