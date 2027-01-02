import { expect, test } from "@playwright/test";
import { signUp, unique } from "./support";

/* A brand-new person on Home: the welcome card says what the place is, asks what brings them here and
   gives one next step for the answer. Here for a team: name a board, Enter, and the board is open. */
test("a new person picks 'With my team' and has a board in two steps", async ({ page }) => {
  await signUp(page, { as: "professional", name: "First Visit", email: unique("firstvisit") });
  await page.goto("/#feed");
  const card = page.getByRole("region", { name: "Welcome" });
  await expect(card).toBeVisible();
  const goals = card.getByRole("group", { name: "What brings you here?" });
  await goals.getByRole("button", { name: "With my team" }).click();
  await expect(card.getByRole("heading", { name: "Make your first board" })).toBeVisible();
  await card.getByRole("textbox", { name: "Board name" }).fill("Launch plan");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/#projects\/[\w-]+/);
  await expect(page.getByRole("button", { name: "Launch plan" })).toBeVisible();
  await expect(page.getByRole("textbox", { name: "New item in To do" })).toBeVisible();
});

test("the welcome card's meet answer opens the message picker straight away", async ({ page }) => {
  await signUp(page, { as: "professional", name: "First Chat", email: unique("firstchat") });
  await page.goto("/#feed");
  const card = page.getByRole("region", { name: "Welcome" });
  await card.getByRole("button", { name: "Meet people" }).click();
  await card.getByRole("link", { name: /Send a message/ }).click();
  await expect(page.getByRole("searchbox", { name: "Search people by name" })).toBeVisible();
});
