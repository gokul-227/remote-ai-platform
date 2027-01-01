import { fireEvent, render, screen } from "@testing-library/react";
import { it, expect, vi } from "vitest";
import { inviteHeaders, inviteMoment, rememberInvite } from "@/lib/referral";
import { ReferralCard } from "./ReferralCard";
vi.mock("./live", () => ({ useApi: () => ({ data: { total: 1, names: ["A colleague"], code: "x".repeat(24) } }) }));
it("accepts only a valid first party code for one hour", () => {
  rememberInvite("?ref=https://example.com");
  expect(inviteHeaders()).toEqual({});
  vi.useFakeTimers();
  try {
    const code = "a".repeat(24);
    rememberInvite("?ref=" + code);
    expect(inviteHeaders()).toEqual({ "X-RAP-Referral": code });
    vi.advanceTimersByTime(3600001);
    expect(inviteHeaders()).toEqual({});
  } finally {
    vi.useRealTimers();
  }
});
it("only prompts when a shared space is created, never on saving a job", () => {
  for (const path of ["/projects", "/channels"]) expect(inviteMoment("post", path)).toBe(true);
  expect(inviteMoment("post", "/saved-jobs/123")).toBe(false);
  expect(inviteMoment("delete", "/saved-jobs/123")).toBe(false);
  expect(inviteMoment("post", "/channels/123/messages")).toBe(false);
});
it("shows names and shares the personal link", async () => {
  render(<ReferralCard list />);
  expect(screen.getByText("People you invited (1)")).toBeTruthy();
  expect(screen.getByText("A colleague")).toBeTruthy();
  fireEvent.click(screen.getByText("Share invite"));
  const writeText = vi.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
  fireEvent.click(screen.getByText("Copy link"));
  await screen.findByText("Copied");
  expect(writeText).toHaveBeenCalledWith(location.origin + "/join?ref=" + "x".repeat(24));
  expect(screen.getByText("Email").getAttribute("href")).toMatch(/^mailto:/);
});
