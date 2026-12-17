import { expect, test, type Page } from "@playwright/test";
import { signUp, unique } from "./support";

async function registerMember(page: Page, name: string) {
  await page.route(/^https?:\/\//, (route) =>
    new URL(route.request().url()).hostname === "localhost" ? route.continue() : route.abort(),
  );
  await signUp(page, { as: "professional", name, email: unique("member") });
  await page.getByRole("button", { name: /build it myself/i }).click();
  await page.getByLabel("Professional headline").fill("Illustrator");
  await page.getByLabel(/skills/i).fill("Drawing");
  await page.getByRole("button", { name: "Continue" }).click();
  const directory = page.getByRole("checkbox", { name: "Show my profile in the public directory" });
  await expect(directory).not.toBeChecked();
  await directory.check();
  const saved = page.waitForResponse(
    (response) => response.url().endsWith("/engineers/me") && response.request().method() === "POST",
  );
  await page.getByRole("button", { name: "Save profile" }).click();
  const response = await saved;
  expect(response.ok()).toBeTruthy();
  return (await response.json()).id;
}

test("members connect, exchange messages and see the conversation after reload", async ({
  page: sender,
  browser,
  baseURL,
}) => {
  const recipient = await browser.newPage({ baseURL });
  try {
    await registerMember(sender, "Alice Sender");
    const profileId = await registerMember(recipient, "Robin Recipient");
    await sender.goto(`/#engineer/${profileId}`);
    await sender.getByRole("button", { name: "Connect", exact: true }).click();
    await expect(sender.getByRole("button", { name: "Pending", exact: true })).toBeVisible();

    await recipient.goto("/#invitations");
    const accept = recipient.getByRole("button", { name: "Accept invitation from Alice Sender" });
    await accept.click();
    await expect(accept).toHaveCount(0);

    await sender.reload();
    await expect(sender.getByRole("button", { name: "Connected", exact: true })).toBeVisible();

    const send = async (page: Page, text: string) => {
      await page.getByRole("textbox", { name: "Message", exact: true }).fill(text);
      await page.getByRole("button", { name: "Send message", exact: true }).click();
      await expect(page.getByRole("log").getByText(text, { exact: true })).toBeVisible();
    };
    await sender.getByRole("button", { name: "Message", exact: true }).click();
    const greeting = "Could you review the illustration?";
    await send(sender, greeting);
    await recipient.goto("/#messenger");
    await recipient.getByRole("button", { name: /Alice Sender/ }).click();
    await expect(recipient.getByRole("log").getByText(greeting, { exact: true })).toBeVisible();
    const reply = "Yes, I can review it today.";
    await send(recipient, reply);
    await sender.reload();
    await expect(sender.getByRole("log").getByText(reply, { exact: true })).toBeVisible();
  } finally {
    await recipient.close();
  }
});
