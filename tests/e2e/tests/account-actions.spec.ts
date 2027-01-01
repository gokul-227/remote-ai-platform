import { expect, test } from "@playwright/test";
import { signUp, unique } from "./support";

test("notification preferences persist when reopened from the inbox", async ({ page }) => {
  await signUp(page, { as: "professional", name: "Inbox Tester", email: unique("inbox") });
  await page.goto("/#notifications");
  await page.getByRole("button", { name: "Manage notification settings" }).click();
  await expect(page).toHaveURL(/#notifysettings$/);
  const digest = page.getByLabel("Digest frequency");
  const email = page.getByLabel("Email for Messages and mentions");
  // The timing of the summary is asked only once something goes into a summary. Every change saves itself.
  await expect(digest).toHaveCount(0);
  await email.selectOption("digest");
  await digest.selectOption("240");
  await expect(page.getByRole("status").filter({ hasText: "Saved" })).toBeVisible();
  await page.waitForLoadState("networkidle");
  await page.reload();
  await expect(digest).toHaveValue("240");
  await expect(email).toHaveValue("digest");
});

test("a member can decline an assistant action before anything is sent", async ({ page }) => {
  await signUp(page, { as: "professional", name: "Assistant Tester", email: unique("assistant") });
  const actions: string[] = [];
  await page.route("**/api/v1/assistant/chat", (route) =>
    route.fulfill({
      json: {
        reply: "Review this invitation.",
        pending_action: { id: "invitation", summary: "Invite Sam", effect: "CONSEQUENTIAL" },
      },
    }),
  );
  await page.route("**/api/v1/assistant/actions/**", (route) => {
    actions.push(new URL(route.request().url()).pathname);
    return route.fulfill({ json: { status: "CANCELLED" } });
  });
  await page.goto("/#assistant");
  const input = page.getByLabel("Message the assistant");
  await input.fill("Invite Sam");
  await input.press("Enter");
  await expect(page.getByText("Review this invitation.")).toBeVisible();
  await expect(page.getByText(/Other people will see this/)).toBeVisible();
  expect(actions).toEqual([]);
  await page.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(page.getByText("Cancelled. Nothing changed.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Confirm", exact: true })).toHaveCount(0);
  expect(actions).toEqual(["/api/v1/assistant/actions/invitation/cancel"]);
});
