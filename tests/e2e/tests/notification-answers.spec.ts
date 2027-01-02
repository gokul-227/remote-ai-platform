import { expect, test } from "@playwright/test";
import { apiAs, signUp, unique } from "./support";

test("a notification is answered in place and opens the exact task", async ({ page, browser, request }) => {
  test.setTimeout(90_000);
  await signUp(page, { as: "professional", name: "Notice Sender", email: unique("notice-sender") });
  const baseURL = test.info().project.use.baseURL;
  const otherContext = await browser.newContext({ baseURL });
  const other = await otherContext.newPage();
  await signUp(other, { as: "professional", name: "Notice Reader", email: unique("notice-reader") });
  const reader = await (await apiAs(request, other, "get", "/auth/me")).json();
  const invite = await (await apiAs(request, page, "post", "/connections", { receiver_id: reader.id })).json();
  expect((await apiAs(request, other, "patch", `/connections/${invite.id}`, { status: "ACCEPTED" })).ok()).toBe(true);
  const conv = await (await apiAs(request, page, "post", "/conversations", { participant_id: reader.id })).json();
  await apiAs(request, page, "post", `/conversations/${conv.id}/messages`, { content: "Free at three?" });
  const project = await (
    await apiAs(request, page, "post", "/projects", { title: "Notice board", description: "Notification check" })
  ).json();
  await apiAs(request, page, "post", `/projects/${project.id}/members`, { user_id: reader.id });
  const task = await (
    await apiAs(request, page, "post", "/projects/tasks", {
      project_id: project.id,
      title: "Check the numbers",
      assigned_user_id: reader.id,
    })
  ).json();

  await other.goto("/#notifications");
  const message = other.locator("li").filter({ hasText: "Free at three?" });
  await message.getByRole("button", { name: "Reply" }).click();
  await other.getByRole("textbox", { name: "Your reply" }).fill("Three works");
  await other.getByRole("button", { name: "Send", exact: true }).click();
  await expect(message.getByRole("status")).toHaveText(/Reply sent/);
  const sent = await (await apiAs(request, page, "get", `/conversations/${conv.id}/messages`)).json();
  expect(JSON.stringify(sent)).toContain("Three works");

  await other.locator("li").filter({ hasText: "You have a new task" }).getByRole("button").first().click();
  await expect(other).toHaveURL(new RegExp(`item=${task.id}`));
  await expect(other.getByRole("dialog", { name: "Check the numbers" })).toBeVisible();
  await otherContext.close();
});
