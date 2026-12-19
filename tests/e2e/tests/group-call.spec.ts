import { test, expect, type Browser, type Page } from "@playwright/test";
import { apiAs, signUp, unique } from "./support";

/**
 * A three-person video call in the app: the host turns on the waiting room, admits the others,
 * everyone sees the other two, and the host shares their screen. Chromium's fake camera,
 * microphone and screen stand in for real devices.
 */
test.use({
  launchOptions: {
    args: [
      "--use-fake-ui-for-media-stream",
      "--use-fake-device-for-media-stream",
      "--auto-select-desktop-capture-source=Entire screen",
    ],
  },
  permissions: ["camera", "microphone"],
});
test.setTimeout(240_000);

async function person(browser: Browser, name: string): Promise<{ page: Page; id: string }> {
  const page = await (await browser.newContext({ permissions: ["camera", "microphone"] })).newPage();
  await signUp(page, { as: "professional", name, email: unique(name.split(" ")[0].toLowerCase()) });
  const me = await (await apiAs(page.request, page, "get", "/auth/me")).json();
  return { page, id: me.id };
}

const remoteVideos = (page: Page) =>
  page
    .locator(".rap-call-grid > div:not(:first-child) video")
    .evaluateAll(
      (videos) =>
        videos.filter((v) => (v as HTMLVideoElement).srcObject && (v as HTMLVideoElement).readyState >= 2).length,
    );

test("three people meet in a call behind a waiting room", async ({ browser }) => {
  const host = await person(browser, "Hana Host");
  const guests = [await person(browser, "Gil Guest"), await person(browser, "Gwen Guest")];
  for (const guest of guests) {
    const sent = await apiAs(guest.page.request, guest.page, "post", "/connections", { receiver_id: host.id });
    expect(sent.status()).toBe(201);
    const id = (await sent.json()).id;
    expect(
      (await apiAs(host.page.request, host.page, "patch", `/connections/${id}`, { status: "ACCEPTED" })).ok(),
    ).toBe(true);
  }
  const now = Date.now();
  const created = await apiAs(host.page.request, host.page, "post", "/meetings", {
    title: "Three-way sync",
    starts_at: new Date(now - 60_000).toISOString(),
    ends_at: new Date(now + 30 * 60_000).toISOString(),
    participant_ids: guests.map((g) => g.id),
    waiting_room: true,
  });
  expect(created.status()).toBe(201);
  const meeting = (await created.json()).id;

  // Guests ask to come in and wait; joining is refused until the host admits them.
  for (const guest of guests) {
    await guest.page.goto("/#meetings");
    const card = guest.page.locator("li, article").filter({ hasText: "Three-way sync" }).first();
    await card.getByText("Request meeting admission").click();
    await card.getByRole("button", { name: "Check or request admission" }).click();
    await expect(card.getByText(/Waiting for the host to admit you/)).toBeVisible();
    expect((await apiAs(guest.page.request, guest.page, "get", `/meetings/${meeting}/join`)).status()).toBe(403);
  }
  await host.page.goto("/#meetings");
  const hostCard = host.page.locator("li, article").filter({ hasText: "Three-way sync" }).first();
  await hostCard.getByText("Meeting access and waiting room").click();
  await hostCard.getByRole("button", { name: "Refresh waiting room" }).click();
  for (let i = 0; i < 2; i++) {
    await hostCard.getByRole("button", { name: "Admit", exact: true }).first().click();
    await expect(hostCard.getByRole("status").getByText("Participant admitted.")).toBeVisible();
  }

  await hostCard.getByRole("button", { name: "Start", exact: true }).click();
  for (const guest of guests) {
    await guest.page.reload();
    const card = guest.page.locator("li, article").filter({ hasText: "Three-way sync" }).first();
    await card.getByRole("button", { name: "Join", exact: true }).click();
  }
  // Everyone sees the other two people's video.
  for (const p of [host.page, ...guests.map((g) => g.page)])
    await expect.poll(() => remoteVideos(p), { timeout: 90_000, intervals: [1000] }).toBe(2);

  // The host shares their screen; their own tile says so and the guests still see two people.
  await host.page.getByRole("button", { name: "Share screen" }).click();
  await expect(host.page.getByText("You · sharing screen")).toBeVisible();
  await expect(host.page.getByRole("button", { name: "Stop sharing" })).toBeVisible();
  for (const guest of guests) await expect.poll(() => remoteVideos(guest.page), { timeout: 30_000 }).toBe(2);
  await host.page.getByRole("button", { name: "Stop sharing" }).click();
  await expect(host.page.getByRole("button", { name: "Share screen" })).toBeVisible();
});
